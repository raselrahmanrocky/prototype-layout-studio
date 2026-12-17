#[cfg(target_os = "windows")]
pub fn apply_titlebar_theme(is_dark: bool) {
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM};
    use windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute;
    use windows_sys::Win32::System::Threading::GetCurrentProcessId;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowThreadProcessId, SetWindowPos, SWP_FRAMECHANGED, SWP_NOMOVE,
        SWP_NOSIZE, SWP_NOZORDER,
    };

    const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;
    const DWMWA_USE_IMMERSIVE_DARK_MODE_OLD: u32 = 19;

    struct EnumState {
        pid: u32,
        dark: BOOL,
    }

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let state = &*(lparam as *const EnumState);
        let mut window_pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut window_pid);
        if window_pid == state.pid {
            let val = state.dark;
            let hr = DwmSetWindowAttribute(
                hwnd,
                DWMWA_USE_IMMERSIVE_DARK_MODE,
                &val as *const BOOL as *const _,
                std::mem::size_of::<BOOL>() as u32,
            );
            if hr != 0 {
                let _ = DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_USE_IMMERSIVE_DARK_MODE_OLD,
                    &val as *const BOOL as *const _,
                    std::mem::size_of::<BOOL>() as u32,
                );
            }
            SetWindowPos(
                hwnd,
                std::ptr::null_mut(),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED,
            );
        }
        1
    }

    let state = EnumState {
        pid: unsafe { GetCurrentProcessId() },
        dark: if is_dark { 1 } else { 0 },
    };

    unsafe {
        EnumWindows(Some(enum_proc), &state as *const EnumState as LPARAM);
    }
}

#[cfg(not(target_os = "windows"))]
pub fn apply_titlebar_theme(_is_dark: bool) {}
