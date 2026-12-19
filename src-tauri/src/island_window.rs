use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, WebviewWindow};

static LOW_MEM_ACTIVE: AtomicBool = AtomicBool::new(false);
static VIEW_COMPACT: AtomicBool = AtomicBool::new(true);
static EQ_ACTIVE: AtomicBool = AtomicBool::new(false);
static ISLAND_HIDDEN: AtomicBool = AtomicBool::new(false);
const PREWARM_HALO_PX: f64 = 24.0;

// Fixed transparent window so CSS animations never fight HWND resizes.
pub const FIXED_WIN_W: f64 = 820.0; // max width at 140% scale + spring headroom
pub const FIXED_WIN_H: f64 = 500.0; // max height at 140% scale + headroom
static HIT: std::sync::Mutex<(f64, f64)> = std::sync::Mutex::new((316.0, 44.0));

#[tauri::command]
pub fn set_island_hit(width: f64, height: f64) {
    if let Ok(mut h) = HIT.lock() {
        *h = (width, height);
    }
}

#[tauri::command]
pub fn set_island_hidden(window: WebviewWindow, hidden: bool) {
    ISLAND_HIDDEN.store(hidden, Ordering::Release);
    if hidden {
        let _ = window.set_ignore_cursor_events(true);
    }
}

#[cfg(any(target_os = "windows", test))]
pub(crate) fn compute_hit_test(
    hidden: bool,
    hit_size: (f64, f64),
    cursor: (f64, f64),
    win_bounds: (f64, f64, f64),
    scale: f64,
) -> (bool, bool) {
    let (hw, hh) = hit_size;
    if hidden || hw <= 0.0 || hh <= 0.0 {
        return (false, false);
    }
    let (px, py) = cursor;
    let (win_left, win_right, win_top) = win_bounds;
    let cx = (win_left + win_right) / 2.0;
    let left = cx - hw * scale / 2.0;
    let right = cx + hw * scale / 2.0;
    let top = win_top;
    let bottom = top + hh * scale;
    let inside = px >= left && px <= right && py >= top && py <= bottom;
    let m = halo_margin_px(scale);
    let near = px >= left - m && px <= right + m && py >= top - m && py <= bottom + m;
    (inside, near)
}

// Returns window-relative cursor position and global idle ms (click-through windows miss mousemove).
#[cfg(target_os = "windows")]
#[tauri::command]
pub fn pet_probe(window: tauri::WebviewWindow) -> Option<(f64, f64, u32)> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
    let mut p = POINT::default();
    unsafe { GetCursorPos(&mut p).ok()?; }
    let pos = window.outer_position().ok()?;
    let sf = window.scale_factor().ok()?;
    let mut li = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    let _ = unsafe { GetLastInputInfo(&mut li) };
    let idle = if li.dwTime == 0 { 0 } else { unsafe { GetTickCount() }.wrapping_sub(li.dwTime) };
    Some(((p.x - pos.x) as f64 / sf, (p.y - pos.y) as f64 / sf, idle))
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn pet_probe() -> Option<(f64, f64, u32)> {
    None
}

#[cfg(target_os = "windows")]
pub fn start_hit_poller(window: WebviewWindow, win_logical_w: f64) {
    use windows::Win32::Foundation::{HWND, POINT, RECT};
    use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetWindowRect};
    let hwnd_val: isize = match window.hwnd() {
        Ok(h) => h.0 as isize,
        Err(_) => return,
    };
    std::thread::spawn(move || {
        let mut ignoring: Option<bool> = None;
        loop {
            let (hw, hh) = HIT.lock().map(|g| *g).unwrap_or((316.0, 44.0));
            let hwnd = HWND(hwnd_val as *mut core::ffi::c_void);
            let mut p = POINT::default();
            let mut r = RECT::default();
            let ok = unsafe { GetCursorPos(&mut p).is_ok() && GetWindowRect(hwnd, &mut r).is_ok() };
            let mut near = false;
            if ok {
                let phys_w = (r.right - r.left) as f64;
                let scale = if win_logical_w > 0.0 { phys_w / win_logical_w } else { 1.0 };
                let (inside, is_near) = compute_hit_test(
                    ISLAND_HIDDEN.load(Ordering::Acquire),
                    (hw, hh),
                    (p.x as f64, p.y as f64),
                    (r.left as f64, r.right as f64, r.top as f64),
                    scale,
                );
                near = is_near;
                let want_ignore = !inside;
                if ignoring != Some(want_ignore)
                    && window.set_ignore_cursor_events(want_ignore).is_ok()
                {
                    ignoring = Some(want_ignore);
                    let _ = window.emit("island_pointer", !want_ignore);
                }
            }
            std::thread::sleep(Duration::from_millis(if near { 16 } else { 100 }));
        }
    });
}

#[cfg(not(target_os = "windows"))]
pub fn start_hit_poller(_window: WebviewWindow, _win_logical_w: f64) {}

// Centers the island at the top of the primary monitor. Returns false if no monitor is known yet
// (can happen right after boot), so the caller can retry.
pub fn place_island(window: &WebviewWindow, width: f64, height: f64) -> bool {
    let monitor = window
        .primary_monitor()
        .ok()
        .flatten()
        .or_else(|| window.current_monitor().ok().flatten());
    if let Some(monitor) = monitor {
        let scale = monitor.scale_factor();
        let screen_width = monitor.size().width as f64 / scale;
        let left = monitor.position().x as f64 / scale;
        let top = monitor.position().y as f64 / scale;
        let x = left + (screen_width - width) / 2.0;
        // Keep size and position in one SetWindowPos call to avoid single-frame lateral jumps.
        #[cfg(target_os = "windows")]
        {
            use windows::Win32::Foundation::HWND;
            use windows::Win32::UI::WindowsAndMessaging::{
                SetWindowPos, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOZORDER,
            };
            if let Ok(h) = window.hwnd() {
                let hwnd = HWND(h.0);
                let ok = unsafe {
                    SetWindowPos(
                        hwnd,
                        HWND::default(),
                        (x * scale).round() as i32,
                        (top * scale).round() as i32,
                        (width * scale).round() as i32,
                        (height * scale).round() as i32,
                        SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER,
                    )
                    .is_ok()
                };
                if ok {
                    return true;
                }
            }
        }
        let _ = window.set_size(LogicalSize::new(width, height));
        let _ = window.set_position(LogicalPosition::new(x, top));
        return true;
    }
    false
}

#[tauri::command]
pub fn focus_island(window: WebviewWindow) {
    let _ = window.set_focus();
}

#[tauri::command]
pub fn setup_shelf_drop(app: AppHandle) {
    crate::shelf::setup_shelf_drop(app);
}

#[cfg(target_os = "windows")]
pub fn trim_working_set() {
    use windows::Win32::System::Threading::{GetCurrentProcess, SetProcessWorkingSetSize};
    unsafe {
        let _ = SetProcessWorkingSetSize(GetCurrentProcess(), usize::MAX, usize::MAX);
    }
}

#[cfg(not(target_os = "windows"))]
pub fn trim_working_set() {}

// Stay in normal memory mode while the equalizer runs so WebView2 caches don't thrash.
pub(crate) fn desired_low_memory(view_compact: bool, eq_active: bool) -> bool {
    view_compact && !eq_active
}

pub fn sync_webview_low_memory(window: &WebviewWindow) {
    let next_low = desired_low_memory(
        VIEW_COMPACT.load(Ordering::Acquire),
        EQ_ACTIVE.load(Ordering::Acquire),
    );
    set_webview_low_memory(window, next_low);
}

pub fn set_eq_active(window: &WebviewWindow, active: bool) {
    EQ_ACTIVE.store(active, Ordering::Release);
    sync_webview_low_memory(window);
}

#[cfg(any(target_os = "windows", test))]
pub(crate) fn halo_margin_px(scale: f64) -> f64 {
    PREWARM_HALO_PX * scale.max(1.0)
}

#[cfg(target_os = "windows")]
pub fn set_webview_low_memory(window: &WebviewWindow, low: bool) {
    if LOW_MEM_ACTIVE.swap(low, Ordering::AcqRel) == low {
        return;
    }
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    let _ = window.with_webview(move |wv| unsafe {
        if let Ok(core) = wv.controller().CoreWebView2() {
            if let Ok(wv19) = windows_core_062::Interface::cast::<ICoreWebView2_19>(&core)
            {
                let level = if low {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                } else {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                };
                let _ = wv19.SetMemoryUsageTargetLevel(level);
            }
        }
    });
}

#[cfg(not(target_os = "windows"))]
pub fn set_webview_low_memory(_window: &WebviewWindow, _low: bool) {}

#[tauri::command]
pub fn set_idle_memory_mode(window: WebviewWindow, low: bool) {
    VIEW_COMPACT.store(low, Ordering::Release);
    sync_webview_low_memory(&window);
}

#[cfg(test)]
mod tests {
    use super::{compute_hit_test, desired_low_memory, halo_margin_px, PREWARM_HALO_PX};

    #[test]
    fn low_memory_follows_compact_view_without_equalizer_thrashing() {
        assert!(desired_low_memory(true, false));
        assert!(!desired_low_memory(true, true));
        assert!(!desired_low_memory(false, false));
        assert!(!desired_low_memory(false, true));
    }

    #[test]
    fn tight_hover_halo_scales_cleanly() {
        const { assert!(PREWARM_HALO_PX <= 32.0) };
        assert_eq!(halo_margin_px(1.5), PREWARM_HALO_PX * 1.5);
    }

    #[test]
    fn hidden_island_never_captures_cursor_events() {
        let bounds = (550.0, 1370.0, 0.0);
        // Visible island hits when cursor is inside the centered pill
        assert_eq!(compute_hit_test(false, (200.0, 40.0), (960.0, 20.0), bounds, 1.0), (true, true));
        // Smart-hidden island never hits or triggers near-halo polling even right over the pill
        assert_eq!(compute_hit_test(true, (200.0, 40.0), (960.0, 20.0), bounds, 1.0), (false, false));
        // Zero-sized hit box never hits even on the exact center pixel
        assert_eq!(compute_hit_test(false, (0.0, 0.0), (960.0, 0.0), bounds, 1.0), (false, false));
    }
}
