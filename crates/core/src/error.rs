#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("{0}")]
    Message(String),
    #[error("{0} is not installed")]
    NotInstalled(&'static str),
    #[error("file error: {0}")]
    Io(#[from] std::io::Error),
    #[error("could not read JSON: {0}")]
    Json(#[from] serde_json::Error),
    #[error("could not read profile: {0}")]
    TomlRead(#[from] toml::de::Error),
    #[error("could not write profile: {0}")]
    TomlWrite(#[from] toml::ser::Error),
}

impl Error {
    pub fn msg(text: impl Into<String>) -> Self {
        Self::Message(text.into())
    }
}

pub type Result<T> = std::result::Result<T, Error>;
