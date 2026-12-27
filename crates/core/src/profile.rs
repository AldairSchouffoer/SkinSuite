use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Tool id -> item ids. Tools that are absent are left untouched.
pub type Selection = BTreeMap<String, Vec<String>>;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Profile {
    pub name: String,
    pub items: Selection,
}

/// File name for a profile. Rejects names that can't safely be a file.
pub(crate) fn file_stem(name: &str) -> Option<String> {
    let mut stem = String::new();
    for c in name.trim().to_lowercase().chars() {
        if c.is_alphanumeric() {
            stem.push(c);
        } else if !stem.is_empty() && !stem.ends_with('-') {
            stem.push('-');
        }
    }
    let stem = stem.trim_end_matches('-').to_string();
    let reserved = matches!(stem.as_str(), "con" | "prn" | "aux" | "nul")
        || (stem.len() == 4 && (stem.starts_with("com") || stem.starts_with("lpt")));
    (!stem.is_empty() && !reserved && stem.len() <= 80).then_some(stem)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_names_are_safe() {
        assert_eq!(file_stem("Late Night!").as_deref(), Some("late-night"));
        assert_eq!(file_stem("..\\..\\evil").as_deref(), Some("evil"));
        assert_eq!(file_stem("../"), None);
        assert_eq!(file_stem("CON"), None);
    }
}
