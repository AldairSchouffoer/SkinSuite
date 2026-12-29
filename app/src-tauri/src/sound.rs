//! How loud the PC's sound is from low to high notes, for visualizers.
//!
//! It listens to what the speakers get, and only while a visualizer asks for it.

use std::collections::HashSet;
use std::f32::consts::PI;
use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

pub const BANDS: usize = 48;
/// How many samples are looked at together. A power of two.
const WINDOW: usize = 2048;
const FRAME: Duration = Duration::from_millis(33);

/// The windows with a visualizer in view.
#[derive(Default)]
pub struct Listeners(Mutex<Wanted>);

#[derive(Default)]
struct Wanted {
    windows: HashSet<String>,
    running: bool,
}

pub fn listen(app: &AppHandle, window: String, on: bool) {
    let listeners = app.state::<Listeners>();
    let mut wanted = crate::lock(&listeners.0);
    if on { wanted.windows.insert(window) } else { wanted.windows.remove(&window) };
    if !wanted.windows.is_empty() && !wanted.running {
        wanted.running = true;
        let app = app.clone();
        std::thread::spawn(move || run(&app));
    }
}

/// Goes on until no window wants it any more.
fn run(app: &AppHandle) {
    let mut heard = Heard::default();
    let mut quiet = 0;
    // `None` once nobody listens.
    let mut frame = |samples: &[f32], rate: f32| -> Option<()> {
        let windows: Vec<String> = {
            let listeners = app.state::<Listeners>();
            let mut wanted = crate::lock(&listeners.0);
            // A closed window can't say that it stopped.
            wanted.windows.retain(|label| app.get_webview_window(label).is_some());
            if wanted.windows.is_empty() {
                wanted.running = false;
                return None;
            }
            wanted.windows.iter().cloned().collect()
        };
        let bands = heard.add(samples, rate);
        // Say once that it is quiet, and then nothing.
        quiet = if bands.iter().all(|b| *b < 0.01) { quiet + 1 } else { 0 };
        if quiet < 2 {
            for window in windows {
                let _ = app.emit_to(window, "sound", &bands);
            }
        }
        Some(())
    };
    while frame(&[], 48_000.0).is_some() {
        // Ends when the speakers change, and then starts on the new ones.
        if speakers::follow(&mut frame).is_err() {
            std::thread::sleep(Duration::from_secs(1));
        }
    }
}

struct Heard {
    last: Vec<f32>,
    /// The loudest lately, so quiet music also moves.
    peak: f32,
}

impl Default for Heard {
    fn default() -> Self {
        Self { last: vec![0.0; WINDOW], peak: 0.0 }
    }
}

impl Heard {
    /// Take in new samples and give the loudness of each band, from 0 to 1.
    fn add(&mut self, samples: &[f32], rate: f32) -> Vec<f32> {
        if samples.is_empty() {
            // Speakers send nothing at all while it is silent.
            self.last.fill(0.0);
            return vec![0.0; BANDS];
        }
        let new = samples.len().min(WINDOW);
        self.last.drain(..new);
        self.last.extend(&samples[samples.len() - new..]);
        let notes = spectrum(&self.last);
        let (low, high) = (40.0f32, 14_000.0f32.min(rate / 2.0));
        let edge = |b: usize| low * (high / low).powf(b as f32 / BANDS as f32) * WINDOW as f32 / rate;
        let loud: Vec<f32> = (0..BANDS)
            .map(|b| {
                let from = (edge(b) as usize).clamp(1, notes.len() - 1);
                let to = (edge(b + 1).ceil() as usize).clamp(from + 1, notes.len());
                let top = notes[from..to].iter().copied().fold(0.0, f32::max);
                // High notes carry less energy, and ears hear loudness in steps.
                let lift = 1.0 + 3.0 * b as f32 / BANDS as f32;
                (top * lift).sqrt()
            })
            .collect();
        let top = loud.iter().copied().fold(0.0, f32::max);
        self.peak = top.max(self.peak * 0.995).max(0.02);
        loud.iter().map(|l| (l / self.peak).powf(1.4).min(1.0)).collect()
    }
}

/// The strength of each frequency, up to half the sample rate.
fn spectrum(samples: &[f32]) -> Vec<f32> {
    let n = samples.len();
    let bits = n.trailing_zeros();
    let mut re = vec![0.0f32; n];
    let mut im = vec![0.0f32; n];
    for (i, s) in samples.iter().enumerate() {
        // Fade the ends out, because the sound doesn't stop there.
        let fade = 0.5 - 0.5 * (2.0 * PI * i as f32 / n as f32).cos();
        re[i.reverse_bits() >> (usize::BITS - bits)] = s * fade;
    }
    let mut size = 2;
    while size <= n {
        let half = size / 2;
        for k in 0..half {
            let (sin, cos) = (-2.0 * PI * k as f32 / size as f32).sin_cos();
            for a in (k..n).step_by(size) {
                let b = a + half;
                let (x, y) = (re[b] * cos - im[b] * sin, re[b] * sin + im[b] * cos);
                (re[b], im[b]) = (re[a] - x, im[a] - y);
                (re[a], im[a]) = (re[a] + x, im[a] + y);
            }
        }
        size *= 2;
    }
    (0..n / 2).map(|i| re[i].hypot(im[i]) * 4.0 / n as f32).collect()
}

#[cfg(windows)]
mod speakers {
    use windows::core::Result;
    use windows::Win32::Media::Audio::{
        eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDevice, IMMDeviceEnumerator,
        MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_LOOPBACK,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED,
    };

    pub fn device() -> Result<IMMDevice> {
        // SAFETY: plain calls; COM is ready on this thread, or says so with an error.
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            all.GetDefaultAudioEndpoint(eRender, eConsole)
        }
    }

    fn name(device: &IMMDevice) -> Result<String> {
        // SAFETY: Windows gives us the text, and we give it back.
        unsafe {
            let id = device.GetId()?;
            let text = id.to_string().unwrap_or_default();
            CoTaskMemFree(Some(id.0.cast()));
            Ok(text)
        }
    }

    pub fn follow(frame: &mut impl FnMut(&[f32], f32) -> Option<()>) -> Result<()> {
        let device = device()?;
        let id = name(&device)?;
        // SAFETY: the format is freed after use, and samples are only read between
        // GetBuffer and ReleaseBuffer, within the size that GetBuffer gave.
        unsafe {
            let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
            let format = client.GetMixFormat()?;
            let (channels, rate, bits) =
                ((*format).nChannels as usize, (*format).nSamplesPerSec as f32, (*format).wBitsPerSample);
            let ready = client.Initialize(
                AUDCLNT_SHAREMODE_SHARED,
                AUDCLNT_STREAMFLAGS_LOOPBACK,
                2_000_000, // 0.2 seconds
                0,
                format,
                None,
            );
            CoTaskMemFree(Some(format.cast()));
            ready?;
            let capture: IAudioCaptureClient = client.GetService()?;
            client.Start()?;
            let mut samples: Vec<f32> = Vec::new();
            let mut empty = 0;
            for tick in 1u32.. {
                std::thread::sleep(super::FRAME);
                if tick % 60 == 0 && super::speakers::device().and_then(|d| name(&d))? != id {
                    break;
                }
                samples.clear();
                while capture.GetNextPacketSize()? > 0 {
                    let (mut data, mut count, mut flags) = (std::ptr::null_mut(), 0, 0);
                    capture.GetBuffer(&mut data, &mut count, &mut flags, None, None)?;
                    let total = count as usize * channels;
                    if flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 || data.is_null() {
                        samples.extend(std::iter::repeat_n(0.0, count as usize));
                    } else if bits == 32 {
                        let all = std::slice::from_raw_parts(data.cast::<f32>(), total);
                        samples.extend(all.chunks_exact(channels).map(|c| c.iter().sum::<f32>() / channels as f32));
                    } else if bits == 16 {
                        let all = std::slice::from_raw_parts(data.cast::<i16>(), total);
                        let one = |c: &[i16]| c.iter().map(|s| f32::from(*s) / 32768.0).sum::<f32>() / channels as f32;
                        samples.extend(all.chunks_exact(channels).map(one));
                    }
                    capture.ReleaseBuffer(count)?;
                }
                // Packets don't come at exactly our pace, so one empty round is not silence.
                empty = if samples.is_empty() { empty + 1 } else { 0 };
                if empty > 0 && empty < 6 {
                    continue;
                }
                if frame(&samples, rate).is_none() {
                    break;
                }
                // A game or film fills the screen, so nobody sees the widgets.
                while tick % 30 == 0 && crate::update::busy() {
                    std::thread::sleep(std::time::Duration::from_secs(1));
                    if frame(&[], rate).is_none() {
                        return client.Stop();
                    }
                }
            }
            client.Stop()
        }
    }
}

#[cfg(windows)]
pub use speakers::device;

#[cfg(not(windows))]
mod speakers {
    pub fn follow(_: &mut impl FnMut(&[f32], f32) -> Option<()>) -> Result<(), ()> {
        Err(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(hertz: f32) -> Vec<f32> {
        (0..WINDOW).map(|i| (2.0 * PI * hertz * i as f32 / 48_000.0).sin() * 0.3).collect()
    }

    #[test]
    fn higher_notes_are_in_higher_bands() {
        let loudest = |hertz| {
            let bands = Heard::default().add(&tone(hertz), 48_000.0);
            assert!(bands.iter().all(|b| (0.0..=1.0).contains(b)));
            (0..BANDS).max_by(|a, b| bands[*a].total_cmp(&bands[*b])).unwrap()
        };
        let (low, middle, high) = (loudest(80.0), loudest(900.0), loudest(9_000.0));
        assert!(low < 8 && (20..30).contains(&middle) && high > 40, "{low} {middle} {high}");
    }

    #[test]
    fn a_spectrum_has_the_strength_of_the_tone() {
        let notes = spectrum(&tone(48_000.0 * 100.0 / WINDOW as f32));
        assert!((notes[100] - 0.3).abs() < 0.02 && notes[300] < 0.01, "{}", notes[100]);
    }

    #[test]
    fn silence_is_quiet() {
        let mut heard = Heard::default();
        heard.add(&tone(500.0), 48_000.0);
        assert!(heard.add(&[], 48_000.0).iter().all(|b| *b == 0.0));
    }
}
