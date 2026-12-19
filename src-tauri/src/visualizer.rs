//! System audio visualizer using WASAPI loopback and a 5-band FFT.
//! Sleeps while paused or hidden and fades to flat on silence.

use rustfft::{num_complex::Complex, Fft, FftPlanner};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use windows::Win32::Media::Audio::{
    eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator, MMDeviceEnumerator,
    AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED,
};

pub static VISUALIZER_ACTIVE: AtomicBool = AtomicBool::new(false);

/// Set (by audio_events.rs) when Windows switched the default output device.
static OUTPUT_CHANGED: AtomicBool = AtomicBool::new(false);

// Wake-up counter + condition variable: the capture thread sleeps here instead of using timers.
static SIGNAL: (Mutex<u64>, Condvar) = (Mutex::new(0), Condvar::new());

fn signal_gen() -> u64 {
    *SIGNAL.0.lock().unwrap_or_else(|e| e.into_inner())
}

fn signal() {
    let mut g = SIGNAL.0.lock().unwrap_or_else(|e| e.into_inner());
    *g += 1;
    SIGNAL.1.notify_all();
}

/// Sleep until signal() is called again (returns at once if it already was since `seen`).
fn wait_signal(seen: u64) {
    let mut g = SIGNAL.0.lock().unwrap_or_else(|e| e.into_inner());
    while *g == seen {
        g = SIGNAL.1.wait(g).unwrap_or_else(|e| e.into_inner());
    }
}

/// Called when Core Audio reports a device change or new default output.
pub fn device_event(default_output_changed: bool) {
    if default_output_changed {
        OUTPUT_CHANGED.store(true, Ordering::SeqCst);
    }
    signal();
}

#[derive(Clone, serde::Serialize)]
pub struct AudioVisualizationData {
    pub frequencies: Vec<f32>,
}

#[tauri::command]
pub fn set_visualizer_active(window: tauri::WebviewWindow, active: bool) {
    crate::island_window::set_eq_active(&window, active);
    VISUALIZER_ACTIVE.store(active, Ordering::SeqCst);
    signal();
}

const BANDS: usize = 5;
const FFT_LEN: usize = 512;
const FLOOR: f32 = 0.18;
const SILENCE_AMP: f32 = 0.004;
const PEAK_DECAY: f32 = 0.997;
const ATTACK: f32 = 0.70;
const RELEASE: f32 = 0.28;

const POLL_ACTIVE: Duration = Duration::from_millis(40);
const POLL_FADE: Duration = Duration::from_millis(60);
const POLL_IDLE: Duration = Duration::from_millis(150);
const EMIT_EVERY: Duration = Duration::from_millis(38);
const QUIET_AFTER: Duration = Duration::from_millis(1200);
const FLAT_FRAMES: u32 = 60;
const BUFFER_100NS: i64 = 5_000_000; // 0.5 s loopback buffer
const SILENT_FLAG: u32 = 0x2; // AUDCLNT_BUFFERFLAGS_SILENT

#[derive(Clone, Copy)]
enum Encoding {
    Float32,
    Int16,
    Int24,
    Int32,
}

struct Layout {
    rate: u32,
    channels: usize,
    width: usize,  // bytes per sample
    stride: usize, // bytes per frame
    encoding: Encoding,
}

// Unaligned read of WAVEFORMATEX / WAVEFORMATEXTENSIBLE fields.
unsafe fn read_layout(fmt: *const u8) -> Option<Layout> {
    let tag = (fmt as *const u16).read_unaligned();
    let channels = (fmt.add(2) as *const u16).read_unaligned() as usize;
    let rate = (fmt.add(4) as *const u32).read_unaligned();
    let bits = (fmt.add(14) as *const u16).read_unaligned();
    let extra = (fmt.add(16) as *const u16).read_unaligned();

    let mut float = tag == 3; // WAVE_FORMAT_IEEE_FLOAT
    if tag == 0xFFFE && extra >= 22 {
        // extensible: the first dword of SubFormat says PCM (1) or float (3)
        float = (fmt.add(24) as *const u32).read_unaligned() == 3;
    }

    let encoding = match (float, bits) {
        (true, 32) => Encoding::Float32,
        (false, 16) => Encoding::Int16,
        (false, 24) => Encoding::Int24,
        (false, 32) => Encoding::Int32,
        _ => return None,
    };
    if channels == 0 || rate == 0 {
        return None;
    }
    let width = (bits / 8) as usize;
    Some(Layout { rate, channels, width, stride: width * channels, encoding })
}

/// One frame (all channels) averaged to mono, -1.0 ..= 1.0.
unsafe fn frame_mono(frame: *const u8, l: &Layout) -> f32 {
    let mut sum = 0.0f32;
    for ch in 0..l.channels {
        let p = frame.add(ch * l.width);
        sum += match l.encoding {
            Encoding::Float32 => (p as *const f32).read_unaligned(),
            Encoding::Int16 => (p as *const i16).read_unaligned() as f32 / 32768.0,
            Encoding::Int24 => {
                let v = ((*p.add(2) as i8 as i32) << 16) | ((*p.add(1) as i32) << 8) | (*p as i32);
                v as f32 / 8_388_608.0
            }
            Encoding::Int32 => (p as *const i32).read_unaligned() as f32 / 2_147_483_648.0,
        };
    }
    sum / l.channels as f32
}

fn band_bins(rate: u32) -> [(usize, usize); BANDS] {
    const EDGES_HZ: [f32; BANDS + 1] = [60.0, 120.0, 400.0, 1500.0, 5000.0, 16000.0];
    let half = FFT_LEN / 2;
    let per_bin = rate as f32 / FFT_LEN as f32;

    let mut cut = [0usize; BANDS + 1];
    for (i, hz) in EDGES_HZ.iter().enumerate() {
        let wanted = ((hz / per_bin).round() as usize).clamp(1, half);
        cut[i] = if i == 0 { wanted } else { wanted.max(cut[i - 1] + 1) };
    }

    let mut out = [(1usize, 2usize); BANDS];
    for b in 0..BANDS {
        let hi = cut[b + 1].clamp(2, half);
        let lo = cut[b].min(hi - 1);
        out[b] = (lo, hi);
    }
    out
}

struct Analyzer {
    fft: Arc<dyn Fft<f32>>,
    window: Vec<f32>,
    ring: Vec<f32>,
    write: usize,
    filled: usize,
    block: Vec<Complex<f32>>,
    bins: [(usize, usize); BANDS],
    peak: [f32; BANDS],
    level: [f32; BANDS],
    last_loud: Instant,
    last_emit: Instant,
    flat_left: u32,
}

impl Analyzer {
    fn new(rate: u32) -> Analyzer {
        let fft = FftPlanner::<f32>::new().plan_fft_forward(FFT_LEN);
        let window = (0..FFT_LEN)
            .map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / FFT_LEN as f32).cos())
            .collect();
        Analyzer {
            fft,
            window,
            ring: vec![0.0; FFT_LEN],
            write: 0,
            filled: 0,
            block: vec![Complex::new(0.0, 0.0); FFT_LEN],
            bins: band_bins(rate),
            peak: [0.0; BANDS],
            level: [FLOOR; BANDS],
            last_loud: Instant::now(),
            last_emit: Instant::now(),
            flat_left: FLAT_FRAMES,
        }
    }

    /// Forget everything about the previous playback.
    fn reset(&mut self) {
        self.ring.fill(0.0);
        self.write = 0;
        self.filled = 0;
        self.level = [FLOOR; BANDS];
        self.last_loud = Instant::now();
        self.flat_left = FLAT_FRAMES;
    }

    fn push(&mut self, sample: f32) {
        self.ring[self.write] = sample;
        self.write = (self.write + 1) % FFT_LEN;
        if self.filled < FFT_LEN {
            self.filled += 1;
        }
    }

    // Run one FFT over the latest 512 samples right before emitting.
    fn analyse(&mut self) -> [f32; BANDS] {
        let mut out = [0.0f32; BANDS];
        if self.filled < FFT_LEN {
            return out;
        }
        for i in 0..FFT_LEN {
            let idx = (self.write + i) % FFT_LEN;
            self.block[i] = Complex::new(self.ring[idx] * self.window[i], 0.0);
        }
        self.fft.process(&mut self.block);
        // Hann window gain = 0.5 on a two-sided spectrum.
        let scale = 4.0 / FFT_LEN as f32;
        let mut loud = false;
        for b in 0..BANDS {
            let (lo, hi) = self.bins[b];
            let sum: f32 = self.block[lo..hi].iter().map(|c| c.norm()).sum();
            let amp = sum / (hi - lo) as f32 * scale;
            let silence_thresh = if b >= 3 { SILENCE_AMP * 0.45 } else { SILENCE_AMP };
            if amp > silence_thresh {
                loud = true;
            }
            let decay = if b >= 3 { 0.991 } else { PEAK_DECAY };
            self.peak[b] = amp.max(self.peak[b] * decay);
            let pow = match b {
                4 => 0.48,
                3 => 0.56,
                2 => 0.65,
                _ => 0.70,
            };
            out[b] = (amp / self.peak[b].max(silence_thresh)).min(1.0).powf(pow);
        }
        if loud {
            self.last_loud = Instant::now();
        }
        out
    }

    fn quiet(&self) -> bool {
        self.last_loud.elapsed() > QUIET_AFTER
    }

    fn tick(&mut self) -> Option<[f32; BANDS]> {
        if self.last_emit.elapsed() < EMIT_EVERY {
            return None;
        }
        self.last_emit = Instant::now();
        let peaks = self.analyse();

        let mut flat = true;
        for b in 0..BANDS {
            let target = FLOOR + (1.0 - FLOOR) * peaks[b];
            let k = if target > self.level[b] { ATTACK } else { RELEASE };
            self.level[b] = (self.level[b] + (target - self.level[b]) * k).clamp(FLOOR, 1.0);
            if self.level[b] > FLOOR + 0.01 {
                flat = false;
            }
        }
        if flat {
            if self.flat_left == 0 {
                return None;
            }
            self.flat_left -= 1;
        } else {
            self.flat_left = FLAT_FRAMES;
        }
        Some(self.level)
    }
}

unsafe fn drain(capture: &IAudioCaptureClient, layout: &Layout, an: &mut Analyzer) -> Result<(), String> {
    loop {
        let waiting = capture
            .GetNextPacketSize()
            .map_err(|e| format!("packet size: {e:?}"))?;
        if waiting == 0 {
            return Ok(());
        }

        let mut data: *mut u8 = std::ptr::null_mut();
        let mut frames = 0u32;
        let mut flags = 0u32;
        capture
            .GetBuffer(&mut data, &mut frames, &mut flags, None, None)
            .map_err(|e| format!("buffer: {e:?}"))?;

        let silent = data.is_null() || flags & SILENT_FLAG != 0;
        for i in 0..frames as usize {
            let s = if silent { 0.0 } else { frame_mono(data.add(i * layout.stride), layout) };
            an.push(s);
        }
        let _ = capture.ReleaseBuffer(frames);
    }
}

// Runs one capture session; returns Err when the default device changes so the caller restarts.
fn run_session(app: &AppHandle) -> Result<(), String> {
    unsafe {
        let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
            .map_err(|e| format!("enumerator: {e:?}"))?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .map_err(|e| format!("endpoint: {e:?}"))?;
        OUTPUT_CHANGED.store(false, Ordering::SeqCst);

        let client: IAudioClient = device
            .Activate(CLSCTX_ALL, None)
            .map_err(|e| format!("activate: {e:?}"))?;

        let mix = client.GetMixFormat().map_err(|e| format!("mix format: {e:?}"))?;
        let layout = read_layout(mix as *const u8);
        let init = if layout.is_some() {
            client
                .Initialize(
                    AUDCLNT_SHAREMODE_SHARED,
                    AUDCLNT_STREAMFLAGS_LOOPBACK,
                    BUFFER_100NS,
                    0,
                    mix,
                    Some(std::ptr::null()),
                )
                .map_err(|e| format!("initialize: {e:?}"))
        } else {
            Err("unsupported mix format".to_string())
        };
        CoTaskMemFree(Some(mix as *const _));
        init?;
        let layout = layout.ok_or_else(|| "unsupported mix format".to_string())?;

        let capture: IAudioCaptureClient = client
            .GetService()
            .map_err(|e| format!("capture service: {e:?}"))?;

        let mut an = Analyzer::new(layout.rate);
        let mut running = false;

        loop {
            let seen = signal_gen();

            // Windows switched the default output device: start a fresh session on the new one
            if OUTPUT_CHANGED.swap(false, Ordering::SeqCst) {
                return Err("default output device changed".to_string());
            }

            // start / stop the stream when the UI asks
            let wanted = VISUALIZER_ACTIVE.load(Ordering::SeqCst);
            if wanted != running {
                if wanted {
                    let _ = client.Reset();
                    client.Start().map_err(|e| format!("start: {e:?}"))?;
                    an.reset();
                } else {
                    let _ = client.Stop();
                }
                running = wanted;
            }

            if !running {
                wait_signal(seen); // sleep until the UI or Windows wakes us
                continue;
            }

            drain(&capture, &layout, &mut an)?;
            if let Some(levels) = an.tick() {
                let _ = app.emit(
                    "audio-visualization",
                    AudioVisualizationData { frequencies: levels.to_vec() },
                );
            }

            let nap = if !an.quiet() {
                POLL_ACTIVE
            } else if an.flat_left > 0 {
                POLL_FADE
            } else {
                POLL_IDLE
            };
            std::thread::sleep(nap);
        }
    }
}

pub fn setup_audio_visualization(app: AppHandle) {
    let _ = std::thread::Builder::new()
        .name("inex-visualizer".to_string())
        .spawn(move || {
            unsafe {
                let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            }
            loop {
                // an Err just means "start a fresh session" (device switched, driver restarted ...)
                let seen = signal_gen();
                let _ = run_session(&app);
                // session ended (device switched / removed, driver restarted): wait for the next
                // device event or UI request instead of retrying on a timer
                if !OUTPUT_CHANGED.load(Ordering::SeqCst) {
                    wait_signal(seen);
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::{Analyzer, FFT_LEN, FLOOR};

    #[test]
    fn analyzer_runs_fft_from_ring_buffer_and_stays_in_bounds() {
        let mut an = Analyzer::new(48_000);
        // Before 512 samples are queued, output stays at floor.
        an.last_emit = std::time::Instant::now() - std::time::Duration::from_millis(100);
        let empty = an.tick().expect("expected tick after EMIT_EVERY");
        assert!(empty.iter().all(|&v| (FLOOR..=1.0).contains(&v)));

        // Feed a 440 Hz tone exceeding one FFT window and verify finite bounded output.
        for i in 0..(FFT_LEN * 2) {
            let s = (2.0 * std::f32::consts::PI * 440.0 * i as f32 / 48_000.0).sin() * 0.5;
            an.push(s);
        }
        an.last_emit = std::time::Instant::now() - std::time::Duration::from_millis(100);
        let levels = an.tick().expect("expected active tone tick");
        assert!(levels.iter().all(|&v| v.is_finite() && (FLOOR..=1.0).contains(&v)));
        assert!(levels.iter().any(|&v| v > FLOOR + 0.05));
    }
}
