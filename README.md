<div align="center">

# Inex Island 🏝️

**A Dynamic Island and control center for Windows 10 & 11.**  
Built with Tauri 2 and Rust.

![Platform](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?style=flat-square&logo=windows)
![Tauri](https://img.shields.io/badge/Tauri-2-FFC131?style=flat-square&logo=tauri)
![Rust](https://img.shields.io/badge/Rust-2021-DEA584?style=flat-square&logo=rust)
![Version](https://img.shields.io/badge/version-1.2.11-brightgreen?style=flat-square)
![License](https://img.shields.io/badge/license-GPLv3-blue?style=flat-square)

<br/>

### Showcase
<img src="assets/inex-island-showcase.gif" alt="Inex Island v1.2.10 Animated Showcase" width="92%" />

<details>
  <summary>Static overview collage</summary>
  <br />
  <img src="assets/inex-island-overview.png" alt="Inex Island v1.2.10 Overview Collage" width="92%" />
</details>

</div>

---

## Features

### The Island (Notch)

- Three display styles: **Bezel** (flat notch on screen top), **Curved** (smooth concave curved ears), and **Floating** (standalone capsule pill below the top edge).
- Three window modes: **Smart** (auto-hides in fullscreen apps and games), **Fixed** (stays visible), and **Ghost** (subtle transparent outline).
- Resting pill content: Clock, Weather, CPU %, RAM %, Battery %, Companion Pet, or an automatic cycle timer.
- Hover expansion widgets: Stretching the pill on hover reveals customizable left and right widgets (defaulting to **CPU** on the left and **RAM** on the right, with Weather, GPU, Battery, Disk, and Network speed selectable).
- Microphone privacy indicator: Displays a dot next to the clock whenever any application records audio via Windows Core Audio sessions.
- Appearance customization: Island background color picker, opacity slider, 13 custom font pairings, and UI zoom scaling (100% to 140%).
- Notch media expansion: Switchable **Glass Media Card** (default frosted glass player with blurred album art backdrop, canvas animated sine-wave progress bar, source app badge, and active audio device label) or **Classic** dark ambient card, both with progress seek, 5-band visualizer, audio device selector, and inline volume slider.
- **Animations System**: Dedicated Tray Drop, File Receive (choose between **Radar Card** or classic **Notch Prompt**), and File Send animations — enabled by default and individually configurable with live visual previews in Settings.
- Focus timer & Prayer alerts: Shows active timer countdown directly on the pill, plus offline solar/prayer times with a full-length sequential alert loop.

### Pop-ups & System HUDs

- Power & battery alerts: Charger connected / disconnected status, live charging percentage, and customizable low-battery warnings.
- Bluetooth HUD: Device connection alerts with live battery level rings.
- Clipboard toast: Subtle "Copied" alert on clipboard text changes.
- In-session Passkey & Windows Hello HUD: Shows scanning and result states driven by Windows `WebAuthN` and `Biometrics` event logs.
- File transfer toasts: Incoming file notifications, progress tracking, and transfer complete confirmations.
- Wellness reminders: Water, eye-rest, and posture stretch reminder alerts.
- Configurable sound effects: Individual audio toggle switches for power, Bluetooth, file transfer (both sending and receiving in Quick Share & P2P Link with a synthesized completion chime), and lock states.

### Control Menus

Two distinct layouts, switchable from Settings:

- **Classic Menu**:
  - Wireless tiles: Wi-Fi, Bluetooth, Inex Drop, and File Tray.
  - Smooth volume and brightness slider bars with hardware sync.
  - Audio output device switcher menu.
  - Configurable 7-slot quick action bar (Keep Awake, Mic Mute, Snip Tool, Calendar, Focus Timer, Clipboard, Lock PC, Settings, Calculator, Restart, Quick Notes).

- **Control Deck**:
  - Top header strip with system clock, weather status, **Quick Notes** toggle, compact monochrome battery gauge, and widget toggle.
  - **Spotlight Search**: Smart local search for installed Windows & Store/MSIX apps (with native icons), folders, files, and quick math calculations—plus an integrated browser switcher & dedicated web search mode (Chrome, Edge, Firefox, Brave, Opera, Vivaldi) with keyboard navigation and auto-reset.
  - System performance card: CPU and RAM load rings, battery state, and disk space usage.
  - Action tiles and sliders for network, Bluetooth, P2P transfer, volume, and brightness (with **Keep Awake** in the bottom quick-action row).
  - **Quick Notes & Per-Note Screenshots**: Disk-backed markdown notes (`note.md`, `meta.json`, and per-note `shots/*.png`) with Windows Snip capture (`ms-screenclip:`) auto-attach, clipboard PNG paste (`Ctrl+V`), inline gallery thumbnails and lightbox preview, configurable Win32 global hotkey (`RegisterHotKey`), and a dedicated **Quick Notes** Settings tab.
  - Multi-tab **Widgets Deck**: Black-styled **Weather Deck** (sky solar arc + dark metric cards with unified coordinate/cache sync), Screen Time tracking overview, interactive world clock, speed test tool, Quick Notes, and prayer times.

### Media & Audio

- Windows Media Integration: Reads title, artist, playback status, timeline progress, duration, and album art from active media sessions (Spotify, YouTube / Chrome browsers, media players).
- 5-band audio visualizer driven by WASAPI loopback audio; pauses when media stops, when Smart Mode hides the island, or on views without equalizer bars.
- Real-time volume and mute synchronization across Windows audio sessions.
- Audio output switcher: Switches between default playback devices, synchronized with the Classic/Glass media theme.
- Hardware brightness control with backend detection (`Wmi` on laptops, `Ddc` on desktop monitors, or `Gamma` fallback), synced with Windows brightness controls.

### Connectivity & File Transfer

- **Inex Drop (Quick Share)**: Native Rust implementation of Google Nearby / Quick Share protocols using mDNS discovery, Bluetooth LE beacons, UKEY2 SHA-512 commitment verification, strict sequence-number replay protection, clean transfer disconnect handshakes (`request_safe_to_disconnect`), encrypted peer-to-peer Wi-Fi channels, and completion chimes on both send and receive. Compatible with Android and Windows Quick Share without third-party phone utilities.
- **P2P Link**: Direct PC-to-PC WebRTC encrypted data channel connection with completion sound alerts on send and receive. Establishes serverless connections via compact Base62 short-code exchange (click to copy or `Ctrl+V` / button paste).
- **File Tray**: Drag-and-drop file parking shelf on the island. Retains absolute file paths without duplication, enabling drag-out to desktop, file explorer, or apps. Includes color-coded file type icons (`.fico`) with extension badges for documents, media, archives, and code.

### Screen Time & Analytics

- Local disk-backed Screen Time tracking engine in Rust with live midnight rollover (`00:00`) while running continuously.
- Tracks active foreground application usage with 30-day rolling history, automatic pruning, and filtering of temporary installers, uninstallers, setup stubs, and `%TEMP%` paths in both live tracking and stored history.
- Resolves desktop and UWP Store application icons (with cached path lookup).
- Master toggle switch in Settings to pause or resume tracking without deleting saved history (displays `Screen time is off` while disabled).
- Summary display in Settings and Control Deck widgets.

---

## Tech Stack

| Component | Technologies |
| --- | --- |
| **Backend** | Rust (2021 edition), Tauri 2, Windows API (`windows` crate: Core Audio, WLAN, Bluetooth, WinRT Media, Shell, Registry, Windows Event Log), `wmi`, `rustfft`, `tokio` |
| **Quick Share** | `prost` (Protobuf), `p256`, `hkdf`, `aes`, `hmac`, `mdns-sd`, `socket2`, BLE advertisement |
| **Frontend** | Strict TypeScript (ES2022 modules), Vite 8 bundler, modular CSS transitions, WebView2 runtime |
| **File Transfer** | Quick Share (Rust), WebRTC data channels for P2P Link |
| **Signaling** | Serverless WebRTC signaling via compact Base62 short-code exchange (copy & paste) |
| **Testing & CI** | Vitest (TypeScript unit tests), Cargo `#[test]` suite, Clippy (`-D warnings`), Playwright + Pixelmatch golden visual regression harness, GitHub Actions |
| **Packaging** | WiX Toolset (`.msi`) and NSIS (`.exe`) installers |

Minimum system requirement: Windows 10 (version 1903+) or Windows 11 with WebView2 Runtime.

---

## Architecture & Privacy

- **Fixed-Size Overlay Window**: [`src-tauri/src/island_window.rs`](src-tauri/src/island_window.rs) keeps one transparent Win32 window positioned via `SetWindowPos` and toggles `set_ignore_cursor_events` as the pointer enters or leaves the island bounds, avoiding repeated HWND resizes during animations.
- **Event-Driven OS Integrations**: Power state, radio toggles and adapter changes (`live.rs`), display brightness (`brightness.rs`), audio volume and output device changes (`audio_events.rs`), Wi-Fi updates (`wifi.rs`), Bluetooth watchers (`bluetooth.rs`), and Win32 hotkeys, fullscreen checks, and `wevtapi` auth notifications (`native_events.rs`) react to Windows callbacks. System stats (`sys_stats.rs`) are queried while hovered or inside Control Deck, and the audio visualizer (`visualizer.rs`) pauses when playback stops or is hidden.
- **Local Storage & Network Access**: Settings live in WebView2 `localStorage` (`inex.settings.v1`), Quick Notes save locally as Markdown and PNG files, and Screen Time and app icon caches stay in `%LOCALAPPDATA%`. Network requests are limited to optional widget lookups (`open-meteo.com`, `wttr.in`, `nominatim.openstreetmap.org`, IP geolocation fallbacks for Weather/City/Prayer, `speed.cloudflare.com` for Speed Test), allowlisted widget feeds (`open.er-api.com`, `api.coingecko.com`, `query1.finance.yahoo.com`), Google Fonts stylesheets, and `tauri-plugin-updater` checks against GitHub Releases. Quick Share runs on the local LAN, and browser launches only allow `http(s)://` URLs.

For deeper component details, see [ARCHITECTURE.md](ARCHITECTURE.md) and [SECURITY.md](SECURITY.md).

---

## Project Structure

```
inex-island/
├── styles-parts/       Modular CSS sheets, assembled into src/styles.css
├── scripts/            Style assembly (build-styles.mjs) and Playwright Golden UI harness
├── tests/              Vitest unit test suite (settings, solar/prayer, currency, spotlight, clipboard, notes, p2p-codec, nexus-share, locker-prompt, weather-sync, brightness-screentime, curved-hud-sizing)
├── src/
│   ├── js/
│   │   ├── core/       Strict TypeScript core (DOM utilities, typed EventBus, state store, Tauri bridge, views)
│   │   ├── features/   Modular feature engines (animations, spotlight, media, media-glass, notes, tray, controls, widgets, prayer, etc.)
│   │   └── settings/   Modular Settings window pages, Quick Notes manager, live previews, and state bindings
│   ├── types/          Shared domain models and global window augmentation (.d.ts)
│   ├── index.html      Island, Control Deck, and Notch markup
│   ├── settings.html   Standalone Settings application window
│   ├── main.ts         Island entrypoint
│   ├── settings.ts     Settings window bootstrap and event wiring
│   └── shared.ts       Theme token computation, defaults, migrations, and cross-window sync
└── src-tauri/
    ├── src/
    │   ├── main.rs     Tauri setup, command dispatch, window management, system tray
    │   ├── actions.rs  Power/snip/URL/quick actions
    │   ├── audio.rs    Core Audio session endpoints and device switcher
    │   ├── audio_events.rs Core Audio endpoint/volume change notifications
    │   ├── bluetooth.rs Native Windows Bluetooth LE discovery and SetupAPI battery inspection
    │   ├── brightness.rs First-install WMI/DDC/Gamma brightness controller with event-driven OS sync
    │   ├── clipboard.rs Clipboard history watcher and DIB/file reader
    │   ├── island_window.rs Fixed window sizing, click-through hit-testing, and cursor probe
    │   ├── live.rs     System event listeners (power, radios, media)
    │   ├── media.rs    Windows SMTC media status, artwork, timeline & browser source detection
    │   ├── native_events.rs Win32 fullscreen/hotkey hooks and `wevtapi` Passkey/Biometrics events
    │   ├── notes.rs    Disk-backed Quick Notes storage, screenshot management, and settings sync
    │   ├── radios.rs   Wi-Fi & Bluetooth adapter state control
    │   ├── screentime.rs Local foreground process monitor, midnight rollover & rolling history
    │   ├── session_history.rs Native Windows Event Log (`wevtapi`) PC session reader
    │   ├── settings_win.rs Settings window lifecycle & sync
    │   ├── sounds.rs   Synthesized status SFX, completion chime, and repeating alarm player
    │   ├── spotlight/  Smart local search index, Windows AppsFolder & icon resolver, math evaluator, and browser launcher
    │   ├── sys_stats.rs CPU, RAM, GPU, disk, battery, and network telemetry
    │   ├── visualizer.rs System output capture and 5-band FFT pipeline
    │   ├── volume.rs   System & per-app audio session volume control
    │   ├── webget.rs   Allowlisted HTTPS widget fetcher
    │   ├── wifi.rs     WLAN scanning and profile management
    │   └── quick_share/ Google Nearby protocol implementation
    ├── Cargo.toml
    └── tauri.conf.json
```

---

## Building & Testing from Source

### Prerequisites
- [Node.js](https://nodejs.org/) (v20 LTS)
- [Rust](https://rustup.rs/) (stable toolchain with `clippy`)
- Visual Studio C++ Build Tools with the Windows 10/11 SDK

### Build & Verification Commands

```bash
# Clone the repository
git clone https://github.com/inrwxyz/inex-island.git
cd inex-island

# Install dependencies
npm ci

# Run in live development mode (Vite dev server + Tauri)
npm run dev

# Static typechecking, frontend production bundle, and unit tests
npm run typecheck
npm test
npm run build:frontend

# Rust unit tests & strict lints
npm run test:rust
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings

# Playwright visual regression + UI interaction harness (requires Microsoft Edge on Windows)
npm run test:golden

# Compile release binaries and installers (.exe and .msi)
npm run build
```

The compiled release installers are generated in:
- `src-tauri/target/release/bundle/nsis/Inex Island_1.2.11_x64-setup.exe`
- `src-tauri/target/release/bundle/msi/Inex Island_1.2.11_x64_en-US.msi`

---

## License

GNU General Public License v3.0 (GPL-3.0-or-later). See [LICENSE](LICENSE) for details.

Developed by [@inrwxyz](https://github.com/inrwxyz).
