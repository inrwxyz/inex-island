use tauri::{
    window::Color, AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

static SETTINGS_OPEN_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[cfg(target_os = "windows")]
fn accent_gradient_color(dark: bool) -> u32 {
    let (r, g, b): (u32, u32, u32) = if dark { (32, 36, 38) } else { (243, 246, 248) };
    r | (g << 8) | (b << 16) | (1 << 24)
}

#[cfg(target_os = "windows")]
fn apply_dwm_glass(window: &WebviewWindow, dark: bool) -> bool {
    use std::ffi::c_void;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE,
    };
    use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryA};

    #[repr(C)]
    struct AccentPolicy {
        accent_state: u32,
        accent_flags: u32,
        gradient_color: u32,
        animation_id: u32,
    }
    #[repr(C)]
    struct WindowCompositionAttribData {
        attrib: u32,
        pv_data: *mut c_void,
        cb_data: usize,
    }
    type SetWcaFn = unsafe extern "system" fn(HWND, *mut WindowCompositionAttribData) -> i32;

    let Ok(raw) = window.hwnd() else {
        return false;
    };
    let hwnd = HWND(raw.0 as *mut _);
    unsafe {
        let dark_val: i32 = if dark { 1 } else { 0 };
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark_val as *const i32 as *const _,
            std::mem::size_of::<i32>() as u32,
        );
        // DWMWCP_ROUND = 2 matches the 8px CSS border-radius on Windows 11.
        let corner_round: i32 = 2;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &corner_round as *const i32 as *const _,
            std::mem::size_of::<i32>() as u32,
        );
        // Apply SWCA acrylic blur without frame extension so custom titlebars keep clean bounds.
        let lib = LoadLibraryA(windows::core::s!("user32.dll"));
        let Ok(hmod) = lib else {
            return false;
        };
        let Some(proc_addr) = GetProcAddress(hmod, windows::core::s!("SetWindowCompositionAttribute"))
        else {
            return false;
        };
        let set_wca: SetWcaFn = std::mem::transmute(proc_addr);
        let mut policy = AccentPolicy {
            accent_state: 4, // ACCENT_ENABLE_ACRYLICBLURBEHIND
            accent_flags: 0,
            gradient_color: accent_gradient_color(dark),
            animation_id: 0,
        };
        let mut data = WindowCompositionAttribData {
            attrib: 19, // WCA_ACCENT_POLICY
            pv_data: &mut policy as *mut _ as *mut c_void,
            cb_data: std::mem::size_of::<AccentPolicy>(),
        };
        set_wca(hwnd, &mut data) != 0
    }
}

#[tauri::command]
pub fn set_settings_glass(window: WebviewWindow, dark: bool) -> bool {
    #[cfg(target_os = "windows")]
    {
        apply_dwm_glass(&window, dark)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, dark);
        false
    }
}

pub fn show_settings_window(app: &AppHandle) {
    let _guard = SETTINGS_OPEN_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.emit("settings-opened", ());
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        return;
    }
    if let Ok(w) = WebviewWindowBuilder::new(
        app,
        "settings",
        WebviewUrl::App("settings.html".into()),
    )
    .title("Inex Island Settings")
    .inner_size(980.0, 680.0)
    .center()
    .decorations(false)
    .transparent(true)
    .background_color(Color(0, 0, 0, 0))
    .resizable(false)
    .shadow(true)
    .skip_taskbar(false)
    .visible(true)
    .focused(true)
    .build()
    {
        #[cfg(target_os = "windows")]
        {
            let _ = apply_dwm_glass(&w, true);
        }
        let _ = w.set_focus();
    }
}

#[tauri::command]
pub async fn open_settings(app: AppHandle) {
    show_settings_window(&app);
}

#[tauri::command]
pub fn close_settings(app: AppHandle) {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.close();
    }
}

#[tauri::command]
pub fn drag_settings(window: WebviewWindow) {
    let _ = window.start_dragging();
}

#[tauri::command]
pub fn restart_app(app: AppHandle) {
    crate::volume::unmute_mic_if_muted_by_app();
    crate::screentime::save();
    app.restart();
}

#[tauri::command]
pub fn settings_changed(app: AppHandle, json: String) {
    let _ = app.emit("settings-changed", json);
}

#[tauri::command]
pub fn trigger_companion_demo(app: AppHandle, kind: String) {
    let _ = app.emit("companion-demo", kind);
}

#[tauri::command]
pub fn trigger_animation_demo(app: AppHandle, category: String, id: String) {
    let _ = app.emit("animation-demo", serde_json::json!({ "category": category, "id": id }));
}

// Autostart lives in two HKCU keys: Run (the command) and StartupApproved\Run (the on/off flag
// shown in Windows' Startup Apps list). Both are read and written with the registry API.
#[cfg(target_os = "windows")]
const RUN_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(target_os = "windows")]
const APPROVED_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
#[cfg(target_os = "windows")]
const AUTOSTART_NAME: &str = "Inex Island";

// The exe that should start at login. A dev build (target\debug) can not start alone, so for
// dev the real release exe (made by `npm run build`) is used instead.
#[cfg(target_os = "windows")]
fn autostart_exe() -> Option<String> {
    let cur = std::env::current_exe().ok()?;
    let s = cur.to_string_lossy().to_string();
    if s.to_lowercase().contains("\\target\\debug\\") {
        let rel = cur
            .parent()
            .and_then(|d| d.parent())
            .map(|t| t.join("release").join("inex-island.exe"))?;
        if rel.exists() {
            return Some(rel.to_string_lossy().to_string());
        }
        return None;
    }
    Some(s)
}

// Writes the Run entry AND marks it "enabled" for Windows' own Startup Apps list.
#[cfg(target_os = "windows")]
pub(crate) fn register_autostart() -> bool {
    let exe = match autostart_exe() {
        Some(e) => e,
        None => {
            crate::startup::log("autostart: no release exe found (run `npm run build` first)");
            return false;
        }
    };
    let value = format!("\"{}\" --autostart", exe);
    let ok = crate::winreg::set_string(RUN_SUBKEY, AUTOSTART_NAME, &value);
    // 02 00 00 00 ... = enabled (Windows writes 03 when the user/Windows disabled it)
    let _ = crate::winreg::set_binary(APPROVED_SUBKEY, AUTOSTART_NAME, &[0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    crate::startup::log(&format!("autostart: register {} -> {}", value, ok));
    ok
}

#[tauri::command]
pub fn set_autostart(on: bool) -> bool {
    #[cfg(target_os = "windows")]
    {
        let marker = crate::startup::data_dir().join("autostart.on");
        if on {
            let ok = register_autostart();
            if ok {
                let _ = std::fs::write(&marker, b"1");
            }
            ok
        } else {
            let _ = std::fs::remove_file(&marker);
            let _ = crate::winreg::delete_value(RUN_SUBKEY, AUTOSTART_NAME);
            let _ = crate::winreg::delete_value(APPROVED_SUBKEY, AUTOSTART_NAME);
            true
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = on;
        false
    }
}

// If an earlier dev build registered itself for startup, remove that dead entry
#[cfg(target_os = "windows")]
pub(crate) fn drop_stale_autostart() {
    if let Some(text) = crate::winreg::get_string(RUN_SUBKEY, AUTOSTART_NAME) {
        if text.to_lowercase().contains("\\target\\debug\\") {
            let _ = crate::winreg::delete_value(RUN_SUBKEY, AUTOSTART_NAME);
        }
    }
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::accent_gradient_color;

    #[test]
    fn encodes_swca_abgr_tint_with_minimal_alpha() {
        assert_eq!(accent_gradient_color(true), 0x0126_2420);
        assert_eq!(accent_gradient_color(false), 0x01F8_F6F3);
    }
}
