<div align="center">

# ✨ Clipnova

### The clipboard manager you didn't know you needed.

**Mission Control for everything you copy.**

[![Built with Tauri](https://img.shields.io/badge/Tauri_2-FFC131?style=for-the-badge&logo=tauri&logoColor=white)](https://tauri.app)
[![React 19](https://img.shields.io/badge/React_19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white)](https://www.rust-lang.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)

<br>

<img src="screenshots/dashboard.png" alt="Clipnova Dashboard" width="100%" />

<br>

*20 beautiful themes · AI-powered categorization · OCR · Source tracking · Quick Paste overlay*

---

</div>

## 🤔 What is Clipnova?

Clipnova captures **everything** you copy — text, images, links, code, colors — and turns it into a **searchable, categorized knowledge base** with AI analysis, OCR text recognition, and smart actions.

Think of it as **Spotlight meets clipboard history meets Notion**, built natively with Tauri + Rust for blazing performance and zero cloud dependency.

> **Your data never leaves your machine.** No servers. No accounts. No telemetry.

<br>

## ⚡ Quick Start

```bash
git clone https://github.com/silenthillzeroq-code/clipnova.git
cd clipnova
npm install
npm run tauri dev
```

<details>
<summary><b>📦 Prerequisites</b></summary>

| Requirement | Version |
|------------|---------|
| **Windows** | 10+ |
| **Rust** | 1.75+ |
| **Node.js** | 20+ |

> ⚠️ **macOS & Linux** — Tauri supports them in theory, but Clipnova is currently developed and tested on **Windows only**. Community PRs for other platforms are welcome!



</details>

<br>

## 🎯 Features

### 📋 Smart Clipboard History

Everything you copy is saved with full context — the source app, page URL, timestamp, and AI-generated category. Images get OCR'd automatically.

<img src="screenshots/timeline.png" alt="Timeline View" width="100%" />

<br>

### 🔍 Instant Search

Full-text search across all your clips, including text extracted from images. Filter by category, app, date, or content type.

<img src="screenshots/search.png" alt="Search View" width="100%" />

<br>

### 🛠 Built-in Developer Tools

18 utilities at your fingertips — UUID generator, Base64 encoder, JSON formatter, regex tester, hash calculator, color converter, and more. No more googling for simple tools.

<img src="screenshots/tools.png" alt="Tools View" width="100%" />

<br>

### ⚡ Transform Pipelines

Chain text transformations together. Use quick presets like "For code" (trim → lowercase → snake_case) or build custom pipelines.

<img src="screenshots/transform.png" alt="Transform View" width="100%" />

<br>

### 🎨 20 Stunning Themes

From deep space to sakura blossom, each theme features animated particle backgrounds, custom color palettes, and glassmorphism effects.

<img src="screenshots/settings.png" alt="Settings & Themes" width="100%" />

<br>

### 🚀 Quick Paste Overlay

Press `Ctrl+Space` anywhere — a sleek overlay appears near your cursor with instant access to recent clips, search, and one-click paste. Replaces Win+V entirely.

<br>

## 🧩 Full Feature List

<table>
<tr>
<td width="50%">

#### 🧠 AI & Intelligence
- **AI Auto-categorization** — Gemini, GPT-4o, Claude, or Ollama
- **Smart Intent** — phone → "call", address → "open in maps"
- **Session Memory** — AI understands your recent work context
- **Privacy Guard** — detects passwords/tokens, blocks or encrypts

</td>
<td>

#### 📸 Media & OCR
- **Gemini Vision OCR** — AI-powered text extraction from images
- **Windows OCR fallback** — built-in WinRT engine, works offline
- **Image Source Tracking** — saves preview + source URL
- **Image Editor** — crop, rotate, annotate before saving
- **QR Code Generator** — generate QR for any clip

</td>
</tr>
<tr>
<td>

#### 📂 Organization
- **Collections** — group clips into named folders
- **Template Clips** — snippets with `{{placeholders}}`
- **Pinned Clips** — keep important items always accessible
- **Tags** — AI-generated and custom tags
- **Calendar View** — browse clips by date

</td>
<td>

#### ⚙️ Power Features
- **Global Hotkey** — `Ctrl+Space` quick paste popup
- **Multi-Select** — bulk delete, pin, export
- **Clip Merge** — combine multiple clips into one
- **Link Previews** — rich previews for URLs
- **Transform Pipelines** — chain text operations
- **18 Dev Tools** — UUID, hash, JSON, regex, etc.

</td>
</tr>
<tr>
<td>

#### 🌍 Internationalization
- 🇬🇧 English
- 🇷🇺 Русский
- 🇺🇦 Українська
- 🇩🇪 Deutsch
- 🇫🇷 Français
- 🇪🇸 Español
- 🇯🇵 日本語
- 🇨🇳 中文

</td>
<td>

#### 🔒 Security & Privacy
- **PIN Lock** — protect app with a PIN code
- **Auto-clear Clipboard** — wipe system clipboard on timer
- **API Key Encryption** — keys stored encrypted
- **100% Offline** — AI keys go direct from your machine
- **No Telemetry** — zero data collection

</td>
</tr>
</table>

<br>

## 🤖 AI Providers

Bring your own API key. All requests go **directly from your machine** to the provider — no Clipnova servers involved.

| Provider | Model | Notes |
|----------|-------|-------|
| **Google** | Gemini 2.0 Flash | ⭐ Recommended — fast & affordable |
| **OpenAI** | GPT-4o mini | Great quality, higher cost |
| **Anthropic** | Claude Haiku | Fast, good for categorization |
| **Ollama** | Any local model | 100% offline, no API key needed |

<br>

## 🎨 Theme Gallery

Clipnova ships with **20 handcrafted themes**, each with animated particle effects:

| Theme | Style | Effect |
|-------|-------|--------|
| 🌸 Sakura | Light pink, warm | Falling petals |
| 🌊 Deep Ocean | Dark blue, cyan | Bubbles |
| 🚀 Deep Space | Dark, cosmic | Floating particles |
| 🌙 Moonlight | Silver, dark | Fireflies |
| 🌿 Forest | Green, earthy | Fireflies |
| ☕ Mocha | Brown, warm | Particles |
| 🌅 Sunset | Orange, red | Waves |
| 🔮 Cyberpunk | Neon pink/cyan | Matrix rain |
| ❄️ Arctic | Ice blue, white | Snowfall |
| 🌋 Volcano | Dark red, lava | Lava blobs |
| 💎 Crystal | Purple, glass | Crystals |
| 🌌 Aurora | Dark, northern lights | Aurora bands |
| ⚡ Neon Grid | Retro, grid | Retro grid |
| 🖥 Terminal | Green on black | Code rain |
| 🎃 Halloween | Orange, spooky | Particles |
| 📜 Parchment | Sepia, classic | None |
| 🏖 Tropical | Teal, coral | Waves |
| 💜 Velvet | Purple, luxe | Particles |
| 🌈 Hologram | Rainbow, scan | Hologram scan |
| 🧊 Frosted | Glass, minimal | Snow |

<br>

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl + Space` | Open Quick Paste overlay |
| `1-9` | Paste Nth clip (in overlay) |
| `Esc` | Close overlay / modal |
| `Ctrl + F` | Focus search |
| `Ctrl + D` | Toggle details panel |

<br>

## 🏗 Tech Stack

| Layer | Technology |
|-------|-----------|
| **Framework** | [Tauri 2](https://tauri.app) — native window, system tray, hotkeys |
| **Frontend** | [React 19](https://react.dev) + [TypeScript](https://www.typescriptlang.org) |
| **Backend** | [Rust](https://www.rust-lang.org) — clipboard monitoring, OCR, crypto |
| **Animations** | [Framer Motion](https://www.framer.com/motion/) + Canvas particle engine |
| **Database** | SQLite via `rusqlite` — all data stored locally |
| **OCR** | Gemini Vision + [Windows OCR](https://learn.microsoft.com/en-us/windows/uwp/audio-video-camera/optical-character-recognition) (WinRT) |
| **AI** | Direct API calls — Gemini, GPT, Claude, Ollama |
| **i18n** | [i18next](https://www.i18next.com/) — 8 languages |

<br>

## 📁 Project Structure

```
clipnova/
├── src/                    # React frontend
│   ├── components/         # UI components (clips, settings, layout)
│   ├── views/              # Page views (Dashboard, Timeline, Tools...)
│   ├── store/              # Zustand state management
│   ├── i18n/locales/       # 8 language files
│   └── styles/themes/      # 20 CSS theme files
├── src-tauri/              # Rust backend
│   └── src/
│       ├── lib.rs          # Tauri plugin setup
│       ├── commands.rs     # 60+ IPC commands
│       ├── clipboard.rs    # Clipboard monitoring
│       └── db.rs           # SQLite operations
└── screenshots/            # README screenshots
```

<br>

## 🛠 Development

```bash
# Dev mode with hot-reload
npm run tauri dev

# Production build
npm run tauri build

# Type checking
npx tsc --noEmit

# Rust check
cd src-tauri && cargo check
```

<br>

## 📄 Documentation

| Doc | Description |
|-----|-------------|
| [AGENTS.md](./AGENTS.md) | AI agent instructions |
| [CHECKLIST.md](./CHECKLIST.md) | Development checklist |
| [APP_MAP.md](./APP_MAP.md) | Component map & DB schema |
| [DESIGN.md](./DESIGN.md) | Design system, themes & tokens |

<br>

## 💖 Support

If Clipnova saves you time, consider supporting development:

<a href="https://ko-fi.com/clipnova">
    <img src="https://img.shields.io/badge/Support_on_Ko--fi-FF5E5B?style=for-the-badge&logo=ko-fi&logoColor=white" alt="Support on Ko-fi" />
</a>

<br>

## 📜 License

MIT — use it however you want.

---

<div align="center">

**Built with ❤️ and Rust**

*If you find Clipnova useful, give it a ⭐ — it helps others discover it!*

</div>
