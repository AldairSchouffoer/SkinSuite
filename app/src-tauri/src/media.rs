//! What Spotify or another player is playing. Players tell Windows, so this needs no account.

use serde::Serialize;

#[derive(Serialize)]
pub struct Playing {
    title: String,
    artist: String,
    album: String,
    playing: bool,
    /// Seconds. Some players don't say, and then the duration is 0.
    position: f64,
    duration: f64,
    /// The cover, as a picture file.
    cover: Option<Vec<u8>>,
}

#[cfg(not(windows))]
pub fn now(_cover: bool) -> Option<Playing> {
    None
}

#[cfg(not(windows))]
pub fn press(_button: &str) {}

/// `cover` asks for the picture too, which is only needed when the track changes.
#[cfg(windows)]
pub fn now(cover: bool) -> Option<Playing> {
    let session = windows_media::session()?;
    windows_media::read(&session, cover).ok()
}

/// "toggle", "next" or "previous".
#[cfg(windows)]
pub fn press(button: &str) {
    let Some(session) = windows_media::session() else { return };
    let asked = match button {
        "toggle" => session.TryTogglePlayPauseAsync(),
        "next" => session.TrySkipNextAsync(),
        "previous" => session.TrySkipPreviousAsync(),
        _ => return,
    };
    let _ = asked.and_then(|a| a.get());
}

#[cfg(windows)]
mod windows_media {
    use std::time::{Duration, SystemTime, UNIX_EPOCH};

    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Storage::Streams::DataReader;
    use windows::core::Result;

    use super::Playing;

    /// Windows counts in steps of 100 nanoseconds, and dates from the year 1601.
    const STEPS: f64 = 1e7;
    const FROM_1601: f64 = 11_644_473_600.0;
    const LARGEST_COVER: u64 = 8_000_000;

    fn is_playing(session: &Session) -> bool {
        session.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).is_ok_and(|s| s == Status::Playing)
    }

    /// The player to show: one that is playing, Spotify first, and otherwise the last one used.
    pub fn session() -> Option<Session> {
        let manager = Manager::RequestAsync().ok()?.get().ok()?;
        let all: Vec<Session> = manager.GetSessions().ok()?.into_iter().collect();
        let spotify = |s: &&Session| {
            s.SourceAppUserModelId().is_ok_and(|id| id.to_string().to_lowercase().contains("spotify"))
        };
        all.iter()
            .find(|s| spotify(s) && is_playing(s))
            .or_else(|| all.iter().find(|s| is_playing(s)))
            .or_else(|| all.iter().find(spotify))
            .cloned()
            .or_else(|| manager.GetCurrentSession().ok())
    }

    pub fn read(session: &Session, cover: bool) -> Result<Playing> {
        let about = session.TryGetMediaPropertiesAsync()?.get()?;
        let playing = is_playing(session);
        let (mut position, mut duration) = (0.0, 0.0);
        if let Ok(line) = session.GetTimelineProperties() {
            position = line.Position()?.Duration as f64 / STEPS;
            duration = line.EndTime()?.Duration as f64 / STEPS;
            // Players only report now and then, so add the time since.
            let told = line.LastUpdatedTime()?.UniversalTime as f64 / STEPS - FROM_1601;
            let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or(Duration::ZERO);
            if playing && told > 0.0 {
                position += (now.as_secs_f64() - told).max(0.0);
            }
        }
        Ok(Playing {
            title: about.Title()?.to_string(),
            artist: about.Artist()?.to_string(),
            album: about.AlbumTitle()?.to_string(),
            playing,
            position: position.min(duration),
            duration,
            cover: if cover { picture(&about).ok() } else { None },
        })
    }

    fn picture(
        about: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties,
    ) -> Result<Vec<u8>> {
        let stream = about.Thumbnail()?.OpenReadAsync()?.get()?;
        let size = stream.Size()?.min(LARGEST_COVER) as u32;
        let reader = DataReader::CreateDataReader(&stream)?;
        let size = reader.LoadAsync(size)?.get()?;
        let mut bytes = vec![0; size as usize];
        reader.ReadBytes(&mut bytes)?;
        Ok(bytes)
    }
}
