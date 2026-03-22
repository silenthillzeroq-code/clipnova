// ──── Eyedropper with Magnifier ────

use super::tools::rgb_to_hsl;

#[tauri::command]
pub async fn pick_screen_color(app: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    // Hide the quick paste window so user can see the screen
    if let Some(w) = app.get_webview_window("quickpaste") {
        let _ = w.hide();
    }

    // Small delay to let the window hide
    tokio::time::sleep(std::time::Duration::from_millis(200)).await;

    #[cfg(target_os = "windows")]
    {
        let result = std::thread::spawn(|| eyedropper_loop())
            .join()
            .map_err(|_| "Eyedropper thread panicked".to_string())?;

        // Show window back
        if let Some(w) = app.get_webview_window("quickpaste") {
            let _ = w.show();
            let _ = w.set_focus();
        }

        result
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Some(w) = app.get_webview_window("quickpaste") {
            let _ = w.show();
            let _ = w.set_focus();
        }
        Err("Eyedropper is only available on Windows".to_string())
    }
}

#[cfg(target_os = "windows")]
fn eyedropper_loop() -> Result<String, String> {
    use windows_sys::Win32::Foundation::{POINT, RECT};
    use windows_sys::Win32::Graphics::Gdi::*;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    use windows_sys::Win32::UI::WindowsAndMessaging::*;

    const MAG_SIZE: i32 = 143; // 11 pixels * 13x zoom
    const CAPTURE_RADIUS: i32 = 5; // 11x11 region (5 on each side + center)
    const PIXEL_ZOOM: i32 = 13;

    unsafe {
        // Save original cursor and set crosshair
        let _old_cursor = GetCursor();
        let cross_cursor = LoadCursorW(std::ptr::null_mut(), IDC_CROSS);
        SetSystemCursor(CopyIcon(cross_cursor) as HCURSOR, 32512); // OCR_NORMAL

        // Create magnifier window class
        let class_name: Vec<u16> = "ClipnovaMagnifier\0".encode_utf16().collect();
        let wc = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            style: CS_HREDRAW | CS_VREDRAW,
            lpfnWndProc: Some(mag_wnd_proc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: std::ptr::null_mut(),
            hIcon: std::ptr::null_mut(),
            hCursor: std::ptr::null_mut(),
            hbrBackground: std::ptr::null_mut(),
            lpszMenuName: std::ptr::null(),
            lpszClassName: class_name.as_ptr(),
            hIconSm: std::ptr::null_mut(),
        };
        RegisterClassExW(&wc);

        // Create topmost overlay window
        let ex_style = WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
        let style = WS_POPUP | WS_VISIBLE;

        let hwnd_mag = CreateWindowExW(
            ex_style,
            class_name.as_ptr(),
            std::ptr::null(),
            style,
            0,
            0,
            MAG_SIZE + 4,
            MAG_SIZE + 4, // +4 for border
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null(),
        );

        let hdc_screen = GetDC(std::ptr::null_mut());
        let mut result_color: Option<(u8, u8, u8)> = None;
        let mut cancelled = false;

        // Main loop: follow cursor, draw magnifier, wait for click
        loop {
            // Check for click (left mouse button)
            if GetAsyncKeyState(0x01) & 0x01 != 0 {
                // VK_LBUTTON short press
                let mut pt = POINT { x: 0, y: 0 };
                GetCursorPos(&mut pt);
                let color = GetPixel(hdc_screen, pt.x, pt.y);
                if color != 0xFFFFFFFF {
                    // CLR_INVALID
                    let r = (color & 0xFF) as u8;
                    let g = ((color >> 8) & 0xFF) as u8;
                    let b = ((color >> 16) & 0xFF) as u8;
                    result_color = Some((r, g, b));
                }
                break;
            }

            // Check for Escape to cancel
            if GetAsyncKeyState(0x1B) & 0x01 != 0 {
                // VK_ESCAPE
                cancelled = true;
                break;
            }

            // Check for right-click to cancel
            if GetAsyncKeyState(0x02) & 0x01 != 0 {
                // VK_RBUTTON
                cancelled = true;
                break;
            }

            // Get cursor position and move magnifier
            let mut pt = POINT { x: 0, y: 0 };
            GetCursorPos(&mut pt);

            // Position magnifier offset from cursor (so it doesn't cover the target)
            let mag_x = pt.x + 20;
            let mag_y = pt.y + 20;
            SetWindowPos(
                hwnd_mag,
                HWND_TOPMOST,
                mag_x,
                mag_y,
                MAG_SIZE + 4,
                MAG_SIZE + 4,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );

            // Draw magnified pixels
            let hdc_mag = GetDC(hwnd_mag);
            let hdc_mem = CreateCompatibleDC(hdc_screen);
            let capture_size = CAPTURE_RADIUS * 2 + 1; // 11
            let hbm = CreateCompatibleBitmap(hdc_screen, capture_size, capture_size);
            let old_bm = SelectObject(hdc_mem, hbm as _);

            // Capture region around cursor
            BitBlt(
                hdc_mem,
                0,
                0,
                capture_size,
                capture_size,
                hdc_screen,
                pt.x - CAPTURE_RADIUS,
                pt.y - CAPTURE_RADIUS,
                SRCCOPY,
            );

            // Stretch to magnifier size
            SetStretchBltMode(hdc_mag, HALFTONE as i32);
            StretchBlt(
                hdc_mag,
                2,
                2, // offset for border
                MAG_SIZE,
                MAG_SIZE,
                hdc_mem,
                0,
                0,
                capture_size,
                capture_size,
                SRCCOPY,
            );

            // Draw pixel grid lines
            let pen_grid = CreatePen(PS_SOLID as i32, 1, 0x00333333); // dark gray
            let old_pen = SelectObject(hdc_mag, pen_grid as _);
            for i in 0..=capture_size {
                let pos = 2 + i * PIXEL_ZOOM;
                MoveToEx(hdc_mag, pos, 2, std::ptr::null_mut());
                LineTo(hdc_mag, pos, 2 + MAG_SIZE);
                MoveToEx(hdc_mag, 2, pos, std::ptr::null_mut());
                LineTo(hdc_mag, 2 + MAG_SIZE, pos);
            }

            // Draw crosshair (center pixel outline)
            let pen_cross = CreatePen(PS_SOLID as i32, 2, 0x0000FFFF); // cyan
            SelectObject(hdc_mag, pen_cross as _);
            let center_x = 2 + CAPTURE_RADIUS * PIXEL_ZOOM;
            let center_y = 2 + CAPTURE_RADIUS * PIXEL_ZOOM;
            // Rectangle around center pixel
            MoveToEx(hdc_mag, center_x, center_y, std::ptr::null_mut());
            LineTo(hdc_mag, center_x + PIXEL_ZOOM, center_y);
            LineTo(hdc_mag, center_x + PIXEL_ZOOM, center_y + PIXEL_ZOOM);
            LineTo(hdc_mag, center_x, center_y + PIXEL_ZOOM);
            LineTo(hdc_mag, center_x, center_y);

            // Draw border around magnifier
            let pen_border = CreatePen(PS_SOLID as i32, 2, 0x00FF8800); // orange
            SelectObject(hdc_mag, pen_border as _);
            MoveToEx(hdc_mag, 0, 0, std::ptr::null_mut());
            LineTo(hdc_mag, MAG_SIZE + 3, 0);
            LineTo(hdc_mag, MAG_SIZE + 3, MAG_SIZE + 3);
            LineTo(hdc_mag, 0, MAG_SIZE + 3);
            LineTo(hdc_mag, 0, 0);

            // Show current color HEX at bottom of magnifier
            let center_color = GetPixel(hdc_screen, pt.x, pt.y);
            if center_color != 0xFFFFFFFF {
                let cr = (center_color & 0xFF) as u8;
                let cg = ((center_color >> 8) & 0xFF) as u8;
                let cb = ((center_color >> 16) & 0xFF) as u8;
                let hex_str = format!("#{:02X}{:02X}{:02X}\0", cr, cg, cb);
                let hex_wide: Vec<u16> = hex_str.encode_utf16().collect();

                // Background bar for text
                let bar_rect = RECT {
                    left: 2,
                    top: MAG_SIZE - 16,
                    right: MAG_SIZE + 2,
                    bottom: MAG_SIZE + 2,
                };
                let brush_bg = CreateSolidBrush(0x00222222);
                FillRect(hdc_mag, &bar_rect, brush_bg);
                DeleteObject(brush_bg as _);

                // Draw color swatch next to text
                let swatch_rect = RECT {
                    left: 4,
                    top: MAG_SIZE - 14,
                    right: 18,
                    bottom: MAG_SIZE,
                };
                let brush_swatch = CreateSolidBrush(center_color);
                FillRect(hdc_mag, &swatch_rect, brush_swatch);
                DeleteObject(brush_swatch as _);

                // Draw text
                SetBkMode(hdc_mag, 1); // TRANSPARENT
                SetTextColor(hdc_mag, 0x00FFFFFF); // white
                TextOutW(hdc_mag, 22, MAG_SIZE - 15, hex_wide.as_ptr(), 7);
            }

            SelectObject(hdc_mag, old_pen as _);
            DeleteObject(pen_grid as _);
            DeleteObject(pen_cross as _);
            DeleteObject(pen_border as _);
            SelectObject(hdc_mem, old_bm);
            DeleteObject(hbm as _);
            DeleteDC(hdc_mem);
            ReleaseDC(hwnd_mag, hdc_mag);

            std::thread::sleep(std::time::Duration::from_millis(16)); // ~60fps
        }

        // Cleanup
        ReleaseDC(std::ptr::null_mut(), hdc_screen);
        DestroyWindow(hwnd_mag);
        UnregisterClassW(class_name.as_ptr(), std::ptr::null_mut());

        // Restore original cursor
        SystemParametersInfoW(0x0057, 0, std::ptr::null_mut(), 0); // SPI_SETCURSORS - restore all

        if cancelled {
            return Err("Cancelled".to_string());
        }

        match result_color {
            Some((r, g, b)) => {
                let hex = format!("#{:02x}{:02x}{:02x}", r, g, b);
                let (h, s, l) = rgb_to_hsl(r, g, b);
                Ok(format!(
                    "HEX: {}\nRGB: rgb({}, {}, {})\nHSL: hsl({}, {}%, {}%)",
                    hex, r, g, b, h, s, l
                ))
            }
            None => Err("Failed to capture color".to_string()),
        }
    }
}

#[cfg(target_os = "windows")]
unsafe extern "system" fn mag_wnd_proc(
    hwnd: windows_sys::Win32::Foundation::HWND,
    msg: u32,
    wparam: windows_sys::Win32::Foundation::WPARAM,
    lparam: windows_sys::Win32::Foundation::LPARAM,
) -> windows_sys::Win32::Foundation::LRESULT {
    use windows_sys::Win32::UI::WindowsAndMessaging::DefWindowProcW;
    DefWindowProcW(hwnd, msg, wparam, lparam)
}
