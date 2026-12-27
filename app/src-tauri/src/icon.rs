//! The icon Windows shows for a file, as PNG.

#[cfg(windows)]
pub fn png(path: &str) -> Option<Vec<u8>> {
    use std::ffi::c_void;
    use windows::core::HSTRING;
    use windows::Win32::Graphics::Gdi::{
        DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, DIB_RGB_COLORS,
    };
    use windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES;
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON};
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, ICONINFO};

    // SAFETY: buffers match the sizes passed, and every handle received is freed.
    let (mut pixels, width, height) = unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let mut file = SHFILEINFOW::default();
        let size = size_of::<SHFILEINFOW>() as u32;
        let flags = SHGFI_ICON | SHGFI_LARGEICON;
        let no_attributes = FILE_FLAGS_AND_ATTRIBUTES(0);
        SHGetFileInfoW(&HSTRING::from(path), no_attributes, Some(&mut file), size, flags);
        if file.hIcon.is_invalid() {
            return None;
        }
        let mut icon = ICONINFO::default();
        let found = GetIconInfo(file.hIcon, &mut icon).is_ok();
        let _ = DestroyIcon(file.hIcon);
        if !found {
            return None;
        }
        let mut bitmap = BITMAP::default();
        let bitmap_size = size_of::<BITMAP>() as i32;
        GetObjectW(icon.hbmColor.into(), bitmap_size, Some((&raw mut bitmap).cast::<c_void>()));
        let (w, h) = (bitmap.bmWidth.max(0), bitmap.bmHeight.max(0));
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h, // top row first
                biPlanes: 1,
                biBitCount: 32,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut pixels = vec![0u8; (w * h * 4) as usize];
        let dc = GetDC(None);
        let buffer = Some(pixels.as_mut_ptr().cast::<c_void>());
        let rows = GetDIBits(dc, icon.hbmColor, 0, h as u32, buffer, &mut info, DIB_RGB_COLORS);
        ReleaseDC(None, dc);
        let _ = DeleteObject(icon.hbmColor.into());
        let _ = DeleteObject(icon.hbmMask.into());
        if rows == 0 || pixels.is_empty() {
            return None;
        }
        (pixels, w as u32, h as u32)
    };
    // Old icons have no transparency information at all.
    let opaque = pixels.chunks_exact(4).all(|p| p[3] == 0);
    for p in pixels.chunks_exact_mut(4) {
        p.swap(0, 2);
        if opaque {
            p[3] = 255;
        }
    }
    let mut out = Vec::new();
    let mut encoder = png::Encoder::new(&mut out, width, height);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    encoder.write_header().ok()?.write_image_data(&pixels).ok()?;
    Some(out)
}

#[cfg(not(windows))]
pub fn png(_path: &str) -> Option<Vec<u8>> {
    None
}

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn reads_a_real_icon() {
        let icon = super::png("C:\\Windows\\explorer.exe").unwrap();
        assert!(icon.starts_with(b"\x89PNG"));
        assert!(super::png("C:\\does\\not\\exist.exe").is_none());
    }
}
