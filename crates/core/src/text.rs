//! Reading the text formats other tools write.

/// Decode a file that may be UTF-16LE (Rainmeter's default) or UTF-8.
pub fn decode(bytes: &[u8]) -> String {
    match bytes {
        [0xFF, 0xFE, rest @ ..] => {
            let units: Vec<u16> = rest
                .chunks_exact(2)
                .map(|b| u16::from_le_bytes([b[0], b[1]]))
                .collect();
            String::from_utf16_lossy(&units)
        }
        [0xEF, 0xBB, 0xBF, rest @ ..] => String::from_utf8_lossy(rest).into_owned(),
        _ => String::from_utf8_lossy(bytes).into_owned(),
    }
}

/// `(section, key, value)` for every setting, in file order.
pub fn ini_entries(text: &str) -> Vec<(String, String, String)> {
    let mut section = String::new();
    let mut out = Vec::new();
    for line in text.lines().map(str::trim) {
        if let Some(name) = line.strip_prefix('[').and_then(|l| l.strip_suffix(']')) {
            section = name.to_string();
        } else if line.starts_with(';') {
            continue;
        } else if let Some((key, value)) = line.split_once('=') {
            out.push((section.clone(), key.trim().into(), value.trim().into()));
        }
    }
    out
}

/// Library folders from Steam's `libraryfolders.vdf`.
pub fn steam_libraries(vdf: &str) -> Vec<String> {
    vdf.lines()
        .filter_map(|line| {
            let parts: Vec<&str> = line.trim().split('"').collect();
            (parts.len() >= 4 && parts[1] == "path").then(|| parts[3].replace("\\\\", "\\"))
        })
        .collect()
}

/// The value of the first `"key" "value"` line in one of Steam's own files.
pub fn vdf_value(vdf: &str, key: &str) -> Option<String> {
    let start = format!("\"{key}\"");
    let line = vdf.lines().map(str::trim).find(|l| {
        l.get(..start.len()).is_some_and(|s| s.eq_ignore_ascii_case(&start))
    })?;
    let value = line[start.len()..].trim().strip_prefix('"')?.strip_suffix('"')?;
    Some(value.replace("\\\"", "\"").replace("\\\\", "\\"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_utf16_ini() {
        let mut bytes = vec![0xFF, 0xFE];
        for u in "[illustro\\Clock]\r\nActive=1\r\n".encode_utf16() {
            bytes.extend(u.to_le_bytes());
        }
        assert_eq!(
            ini_entries(&decode(&bytes)),
            [("illustro\\Clock".into(), "Active".into(), "1".into())]
        );
    }

    #[test]
    fn finds_steam_libraries() {
        let vdf = "\"libraryfolders\"\n{\n\"0\"\n{\n\t\"path\"\t\t\"D:\\\\Games\"\n\"label\" \"\"\n}}";
        assert_eq!(steam_libraries(vdf), ["D:\\Games"]);
    }
}
