// Screen brightness controller with first-install capability detection and zero-polling sync.
//
// At first run after installation, Inex Island detects once how brightness works on this PC
// and persists the result in `brightness_mode.txt`:
//   - Wmi   : Laptop internal panel via WMI (`WmiMonitorBrightness` / `WmiSetBrightness`)
//             with pure event-driven `WmiMonitorBrightnessEvent` OS sync (no polling loops).
//   - Ddc   : External desktop monitor via Win32 DDC/CI (`SetMonitorBrightness`).
//   - Gamma : Last-resort GPU gamma ramp fallback only when neither WMI nor DDC/CI exists.
//
// Subsequent launches load the cached mode directly without re-probing or touching other
// backends.
//
// Event: "brightness-changed" with the new level (0-100).

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicI64, AtomicU32, Ordering};
use std::sync::{mpsc, OnceLock};
use tauri::AppHandle;
#[allow(unused_imports)]
use tauri::Emitter;

const UNKNOWN: u32 = u32::MAX;
const ECHO_WINDOW_MS: i64 = 2000;
static CURRENT: AtomicU32 = AtomicU32::new(UNKNOWN);
static LAST_SET_MS: AtomicI64 = AtomicI64::new(0);
static LAST_SET_LEVEL: AtomicU32 = AtomicU32::new(UNKNOWN);
static TX: OnceLock<mpsc::Sender<u32>> = OnceLock::new();
static MODE: OnceLock<BrightnessMode> = OnceLock::new();

#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub(crate) enum BrightnessMode {
    Wmi,
    Ddc,
    Gamma,
}

fn mode_path() -> PathBuf {
    crate::startup::data_dir().join("brightness_mode.txt")
}

pub(crate) fn parse_mode(raw: &str) -> Option<BrightnessMode> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "wmi" => Some(BrightnessMode::Wmi),
        "ddc" => Some(BrightnessMode::Ddc),
        "gamma" => Some(BrightnessMode::Gamma),
        _ => None,
    }
}

pub(crate) fn mode_as_str(mode: BrightnessMode) -> &'static str {
    match mode {
        BrightnessMode::Wmi => "wmi",
        BrightnessMode::Ddc => "ddc",
        BrightnessMode::Gamma => "gamma",
    }
}

pub(crate) fn resolve_mode(has_wmi: bool, has_ddc: bool) -> BrightnessMode {
    if has_wmi {
        BrightnessMode::Wmi
    } else if has_ddc {
        BrightnessMode::Ddc
    } else {
        BrightnessMode::Gamma
    }
}

pub(crate) fn should_ignore_echo(level: u32, last_set_level: u32, elapsed_ms: i64) -> bool {
    last_set_level != UNKNOWN
        && level == last_set_level
        && (0..ECHO_WINDOW_MS).contains(&elapsed_ms)
}

fn load_saved_mode() -> Option<BrightnessMode> {
    std::fs::read_to_string(mode_path())
        .ok()
        .and_then(|s| parse_mode(&s))
}

fn save_mode(mode: BrightnessMode) {
    let _ = std::fs::write(mode_path(), mode_as_str(mode));
}

fn now_ms() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn default_true() -> bool {
    true
}

#[cfg(target_os = "windows")]
#[derive(Deserialize, Debug)]
#[serde(rename = "WmiMonitorBrightness")]
#[serde(rename_all = "PascalCase")]
struct MonitorBrightness {
    #[serde(default = "default_true")]
    active: bool,
    current_brightness: u8,
}

#[cfg(target_os = "windows")]
#[derive(Deserialize, Debug)]
#[serde(rename = "WmiMonitorBrightnessEvent")]
#[serde(rename_all = "PascalCase")]
struct BrightnessEvent {
    brightness: u8,
}

#[cfg(target_os = "windows")]
#[derive(Deserialize, Debug)]
#[serde(rename = "WmiMonitorBrightnessMethods")]
#[serde(rename_all = "PascalCase")]
struct MonitorMethods {
    #[serde(rename = "__Path")]
    path: String,
    #[serde(default = "default_true")]
    active: bool,
}

#[cfg(target_os = "windows")]
#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
struct SetBrightnessIn {
    // WMI IWbemClassObject::Put requires VT_I4 for uint32 Timeout and VT_UI1 for uint8 Brightness.
    timeout: i32,
    brightness: u8,
}

/// Last known brightness (0-100). None when brightness is not yet initialized.
pub fn current() -> Option<u32> {
    let v = CURRENT.load(Ordering::Relaxed);
    if v == UNKNOWN {
        None
    } else {
        Some(v)
    }
}

/// Ask for a new brightness (0-100). Returns at once; the worker thread applies it.
pub fn set(level: u32) {
    let level = level.min(100);
    CURRENT.store(level, Ordering::Relaxed);
    LAST_SET_LEVEL.store(level, Ordering::Relaxed);
    LAST_SET_MS.store(now_ms(), Ordering::Relaxed);
    if let Some(tx) = TX.get() {
        let _ = tx.send(level);
    }
}

#[cfg(target_os = "windows")]
fn connect() -> Option<wmi::WMIConnection> {
    let com = wmi::COMLibrary::new().ok()?;
    wmi::WMIConnection::with_namespace_path("root\\WMI", com).ok()
}

#[cfg(target_os = "windows")]
fn read_wmi_brightness(con: &wmi::WMIConnection) -> Option<u32> {
    let list = con.query::<MonitorBrightness>().ok()?;
    list.iter()
        .find(|b| b.active)
        .or_else(|| list.first())
        .map(|b| (b.current_brightness as u32).min(100))
}

#[cfg(target_os = "windows")]
fn has_wmi_methods(con: &wmi::WMIConnection) -> bool {
    con.raw_query::<MonitorMethods>("SELECT * FROM WmiMonitorBrightnessMethods")
        .map(|items| !items.is_empty())
        .unwrap_or(false)
}

#[cfg(target_os = "windows")]
fn exec_wmi_set(con: &wmi::WMIConnection, level: u32) -> Result<bool, String> {
    let items: Vec<MonitorMethods> = con
        .raw_query("SELECT * FROM WmiMonitorBrightnessMethods")
        .map_err(|e| format!("query WmiMonitorBrightnessMethods: {e:?}"))?;
    if items.is_empty() {
        return Ok(false);
    }
    let has_active = items.iter().any(|m| m.active);
    let mut applied = false;
    for m in items.iter().filter(|m| !has_active || m.active) {
        con.exec_instance_method::<MonitorMethods, SetBrightnessIn, ()>(
            "WmiSetBrightness",
            &m.path,
            SetBrightnessIn {
                timeout: 0,
                brightness: level.min(100) as u8,
            },
        )
        .map_err(|e| format!("exec WmiSetBrightness ({}): {e:?}", m.path))?;
        applied = true;
    }
    Ok(applied)
}

#[cfg(target_os = "windows")]
fn apply_wmi_brightness(con: &mut Option<wmi::WMIConnection>, level: u32) {
    if con.is_none() {
        *con = connect();
    }
    let first_ok = match con.as_ref() {
        Some(c) => matches!(exec_wmi_set(c, level), Ok(true)),
        None => false,
    };
    if first_ok {
        return;
    }
    // Reconnect once in case the WMI/COM session went stale after sleep or display reset.
    *con = connect();
    match con.as_ref() {
        Some(c) => {
            if let Err(err) = exec_wmi_set(c, level) {
                crate::startup::log(&format!("brightness: wmi set failed: {err}"));
            }
        }
        None => crate::startup::log("brightness: wmi reconnect failed"),
    }
}

#[cfg(target_os = "windows")]
fn apply_hardware_brightness(level: u32) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Gdi::{GetDC, ReleaseDC, HDC};

    extern "system" {
        fn SetDeviceGammaRamp(
            hdc: HDC,
            lp_ramp: *const std::ffi::c_void,
        ) -> windows::Win32::Foundation::BOOL;
    }

    unsafe {
        let dc = GetDC(HWND::default());
        if !dc.is_invalid() {
            // Last-resort software fallback when neither WMI nor DDC/CI is available.
            let factor = 0.15 + (level.min(100) as f64 / 100.0) * 0.85;
            let mut ramp = [0u16; 768];
            for i in 0..256 {
                let v = ((i as f64) * 256.0 * factor).min(65535.0) as u16;
                ramp[i] = v;          // Red
                ramp[256 + i] = v;    // Green
                ramp[512 + i] = v;    // Blue
            }
            let _ = SetDeviceGammaRamp(dc, ramp.as_ptr() as *const _);
            let _ = ReleaseDC(HWND::default(), dc);
        }
    }
}

#[cfg(target_os = "windows")]
fn apply_desktop_monitor_brightness(level: u32) {
    use windows::Win32::Devices::Display::{
        DestroyPhysicalMonitors, GetNumberOfPhysicalMonitorsFromHMONITOR,
        GetPhysicalMonitorsFromHMONITOR, SetMonitorBrightness, PHYSICAL_MONITOR,
    };
    use windows::Win32::Graphics::Gdi::{MonitorFromWindow, MONITOR_DEFAULTTOPRIMARY};
    use windows::Win32::UI::WindowsAndMessaging::GetDesktopWindow;

    unsafe {
        let hwnd = GetDesktopWindow();
        let hmonitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTOPRIMARY);
        let mut count = 0u32;
        if GetNumberOfPhysicalMonitorsFromHMONITOR(hmonitor, &mut count).is_ok() && count > 0 {
            let mut monitors = vec![PHYSICAL_MONITOR::default(); count as usize];
            if GetPhysicalMonitorsFromHMONITOR(hmonitor, &mut monitors).is_ok() {
                for mon in &monitors {
                    let _ = SetMonitorBrightness(mon.hPhysicalMonitor, level.min(100));
                }
                let _ = DestroyPhysicalMonitors(&monitors);
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn get_desktop_monitor_brightness() -> Option<u32> {
    use windows::Win32::Devices::Display::{
        DestroyPhysicalMonitors, GetMonitorBrightness, GetNumberOfPhysicalMonitorsFromHMONITOR,
        GetPhysicalMonitorsFromHMONITOR, PHYSICAL_MONITOR,
    };
    use windows::Win32::Graphics::Gdi::{MonitorFromWindow, MONITOR_DEFAULTTOPRIMARY};
    use windows::Win32::UI::WindowsAndMessaging::GetDesktopWindow;

    unsafe {
        let hwnd = GetDesktopWindow();
        let hmonitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTOPRIMARY);
        let mut count = 0u32;
        if GetNumberOfPhysicalMonitorsFromHMONITOR(hmonitor, &mut count).is_ok() && count > 0 {
            let mut monitors = vec![PHYSICAL_MONITOR::default(); count as usize];
            if GetPhysicalMonitorsFromHMONITOR(hmonitor, &mut monitors).is_ok() {
                let mut min = 0u32;
                let mut cur = 0u32;
                let mut max = 0u32;
                let res = GetMonitorBrightness(monitors[0].hPhysicalMonitor, &mut min, &mut cur, &mut max);
                let _ = DestroyPhysicalMonitors(&monitors);
                if res != 0 {
                    return Some(cur.min(100));
                }
            }
        }
    }
    None
}

#[cfg(target_os = "windows")]
fn detect_mode_and_level() -> (BrightnessMode, Option<u32>, Option<wmi::WMIConnection>) {
    let con = connect();
    let wmi_initial = con
        .as_ref()
        .filter(|c| has_wmi_methods(c))
        .and_then(read_wmi_brightness);
    let ddc_initial = if wmi_initial.is_none() {
        get_desktop_monitor_brightness()
    } else {
        None
    };
    let mode = resolve_mode(wmi_initial.is_some(), ddc_initial.is_some());
    save_mode(mode);
    let _ = MODE.set(mode);
    crate::startup::log(&format!("brightness: detected mode={}", mode_as_str(mode)));
    (mode, wmi_initial.or(ddc_initial), con)
}

#[cfg(target_os = "windows")]
fn ensure_mode() -> BrightnessMode {
    if let Some(&m) = MODE.get() {
        return m;
    }
    if let Some(saved) = load_saved_mode() {
        let _ = MODE.set(saved);
        return saved;
    }
    detect_mode_and_level().0
}

#[cfg(target_os = "windows")]
fn worker(rx: mpsc::Receiver<u32>) {
    let mut con: Option<wmi::WMIConnection> = None;
    while let Ok(first) = rx.recv() {
        // The slider sends bursts while dragging: wait briefly and apply only the latest value.
        std::thread::sleep(std::time::Duration::from_millis(30));
        let mut level = first;
        while let Ok(v) = rx.try_recv() {
            level = v;
        }
        let level = level.min(100);

        match ensure_mode() {
            BrightnessMode::Wmi => apply_wmi_brightness(&mut con, level),
            BrightnessMode::Ddc => apply_desktop_monitor_brightness(level),
            BrightnessMode::Gamma => apply_hardware_brightness(level),
        }
    }
}

#[cfg(target_os = "windows")]
fn emit_level(app: &AppHandle, level: u32) {
    let level = level.min(100);
    if CURRENT.swap(level, Ordering::Relaxed) != level {
        let _ = app.emit("brightness-changed", level);
    }
}

#[cfg(target_os = "windows")]
fn event_thread(app: AppHandle) {
    let saved = load_saved_mode();
    let mut con: Option<wmi::WMIConnection> = None;

    let mode = match saved {
        Some(m) => {
            let _ = MODE.set(m);
            m
        }
        None => {
            // First run after install: detect once which backend this hardware supports.
            let (detected, initial_lvl, c) = detect_mode_and_level();
            con = c;
            if let Some(lvl) = initial_lvl {
                emit_level(&app, lvl);
            }
            detected
        }
    };

    match mode {
        BrightnessMode::Ddc => {
            if CURRENT.load(Ordering::Relaxed) == UNKNOWN {
                let lvl = get_desktop_monitor_brightness().unwrap_or(100);
                emit_level(&app, lvl);
            }
            // Desktop monitor buttons do not push Win32 events: exit with zero background loops.
        }
        BrightnessMode::Gamma => {
            if CURRENT.load(Ordering::Relaxed) == UNKNOWN {
                emit_level(&app, 100);
            }
        }
        BrightnessMode::Wmi => {
            let mut backoff_secs = 5u64;
            loop {
                if con.is_none() {
                    con = connect();
                }
                if let Some(c) = con.as_ref() {
                    if let Some(lvl) = read_wmi_brightness(c) {
                        emit_level(&app, lvl);
                    } else if CURRENT.load(Ordering::Relaxed) == UNKNOWN {
                        emit_level(&app, 100);
                    }

                    if let Ok(events) =
                        c.raw_notification::<BrightnessEvent>("SELECT * FROM WmiMonitorBrightnessEvent")
                    {
                        for item in events {
                            match item {
                                Ok(ev) => {
                                    backoff_secs = 5;
                                    let level = (ev.brightness as u32).min(100);
                                    let elapsed = now_ms() - LAST_SET_MS.load(Ordering::Relaxed);
                                    let last_lvl = LAST_SET_LEVEL.load(Ordering::Relaxed);
                                    if should_ignore_echo(level, last_lvl, elapsed) {
                                        continue;
                                    }
                                    emit_level(&app, level);
                                }
                                // Stop iterating immediately on WMI error instead of spinning in flatten().
                                Err(_) => break,
                            }
                        }
                    }
                } else if CURRENT.load(Ordering::Relaxed) == UNKNOWN {
                    emit_level(&app, 100);
                }

                // Event stream ended or WMI reset (e.g., display sleep/wake): drop stale COM handle and reconnect calmly.
                con = None;
                std::thread::sleep(std::time::Duration::from_secs(backoff_secs));
                backoff_secs = (backoff_secs * 2).min(60);
            }
        }
    }
}

pub fn start(app: AppHandle) {
    #[cfg(target_os = "windows")]
    {
        let (tx, rx) = mpsc::channel::<u32>();
        if TX.set(tx).is_ok() {
            std::thread::spawn(move || worker(rx));
        }
        std::thread::spawn(move || event_thread(app));
    }
    #[cfg(not(target_os = "windows"))]
    let _ = app;
}

// Brightness runs on the detected backend thread (brightness.rs): no PowerShell.
#[tauri::command]
pub fn set_system_brightness(level: u32) {
    set(level);
}

/// Last known brightness, or None when not yet initialized.
#[tauri::command]
pub fn get_system_brightness() -> Option<u32> {
    current()
}

#[cfg(test)]
mod tests {
    use super::{mode_as_str, parse_mode, resolve_mode, should_ignore_echo, BrightnessMode, UNKNOWN};

    #[test]
    fn resolves_and_roundtrips_brightness_modes_exclusively() {
        assert_eq!(resolve_mode(true, true), BrightnessMode::Wmi);
        assert_eq!(resolve_mode(true, false), BrightnessMode::Wmi);
        assert_eq!(resolve_mode(false, true), BrightnessMode::Ddc);
        assert_eq!(resolve_mode(false, false), BrightnessMode::Gamma);

        for mode in [BrightnessMode::Wmi, BrightnessMode::Ddc, BrightnessMode::Gamma] {
            assert_eq!(parse_mode(mode_as_str(mode)), Some(mode));
        }
        assert_eq!(parse_mode(" WMI \n"), Some(BrightnessMode::Wmi));
        assert_eq!(parse_mode("unknown"), None);
    }

    #[test]
    fn ignores_only_matching_recent_self_echo_never_os_changes() {
        assert!(!should_ignore_echo(50, UNKNOWN, 100));
        assert!(should_ignore_echo(50, 50, 200));
        // OS / Fn-key changed to a different level right after slider drag -> must NOT ignore!
        assert!(!should_ignore_echo(70, 50, 200));
        // Outside echo window -> must NOT ignore
        assert!(!should_ignore_echo(50, 50, 2500));
    }
}
