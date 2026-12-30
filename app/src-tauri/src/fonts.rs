//! The fonts installed on this PC.

#[cfg(not(windows))]
pub fn all() -> Vec<String> {
    Vec::new()
}

#[cfg(windows)]
pub fn all() -> Vec<String> {
    use std::collections::BTreeSet;

    use windows::Win32::Foundation::LPARAM;
    use windows::Win32::Graphics::Gdi::{
        DEFAULT_CHARSET, EnumFontFamiliesExW, GetDC, LOGFONTW, ReleaseDC, TEXTMETRICW,
    };

    unsafe extern "system" fn add(
        font: *const LOGFONTW,
        _: *const TEXTMETRICW,
        _: u32,
        names: LPARAM,
    ) -> i32 {
        // SAFETY: Windows passes a valid font, and `names` is the set below, which outlives the call.
        let (font, names) = unsafe { (&*font, &mut *(names.0 as *mut BTreeSet<String>)) };
        let length = font.lfFaceName.iter().position(|c| *c == 0).unwrap_or(font.lfFaceName.len());
        let name = String::from_utf16_lossy(&font.lfFaceName[..length]);
        // Names with an @ are the same fonts turned for vertical text.
        if !name.is_empty() && !name.starts_with('@') {
            names.insert(name);
        }
        1
    }

    let mut names = BTreeSet::new();
    let wanted = LOGFONTW { lfCharSet: DEFAULT_CHARSET, ..Default::default() };
    // SAFETY: `add` gets the set it expects, and the screen is released again.
    unsafe {
        let screen = GetDC(None);
        EnumFontFamiliesExW(screen, &wanted, Some(add), LPARAM(&raw mut names as isize), 0);
        ReleaseDC(None, screen);
    }
    names.into_iter().collect()
}
