<div align="center">
  <img src="public/icons/128x128@2x.png" width="128" alt="Clipnova Logo">
  <h1>Clipnova</h1>
  <p><b>A heavy-duty, locally-first clipboard manager, spatial document composer, and developer multi-tool.</b></p>
  
  <a href="https://github.com/your-username/clipnova/releases/latest">
    <img src="https://img.shields.io/github/v/release/your-username/clipnova?style=for-the-badge&color=blue" alt="Latest Release">
  </a>
  <a href="https://github.com/your-username/clipnova/releases">
    <img src="https://img.shields.io/badge/platform-Windows-0078d7?style=for-the-badge&logo=windows" alt="Platform: Windows">
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-GPL_v3-blue.svg?style=for-the-badge" alt="License: GPL v3">
  </a>
</div>

<br/>

**Clipnova** goes far beyond saving text. It's a complete local-first productivity suite for Windows that tracks your clipboard, automatically categorizes content with AI, lets you spatially compose documents from your copied snippets via an infinite canvas, and includes a full toolkit of developer utilities. 

> [!NOTE]
> 📥 **[Download the Windows Installer Setup](https://github.com/your-username/clipnova/releases/latest)**

---

## 🚀 Quick Look

<!-- TODO: INSERT DEMO VIDEO MP4 URL HERE -->
<div align="center">
  <video src="https://github.com/user-attachments/assets/DEMO_VIDEO_ID.mp4" width="100%" controls autoplay loop muted></video>
  <p><em>Clipnova in action: Tracking clips, quick paste popup, and visual canvas composition.</em></p>
</div>

<div align="center">
  <table>
    <tr>
      <td width="50%">
        <!-- TODO: INSERT MAIN SCREENSHOT URL HERE -->
        <img src="https://via.placeholder.com/600x400?text=The+Buffer+Matrix" alt="Buffer Matrix View">
        <br><em>The Buffer Matrix: Masonry grid of your recent clips</em>
      </td>
      <td width="50%">
        <!-- TODO: INSERT COMPOSE SCREENSHOT URL HERE -->
        <img src="https://via.placeholder.com/600x400?text=Clipnova+Compose" alt="Compose Canvas">
        <br><em>Clipnova Compose: Infinite canvas to organize snippets</em>
      </td>
    </tr>
  </table>
</div>

## ⚡ Why Clipnova?

While standard clipboard managers just keep a linear history of text, **Clipnova** acts as an engine for your daily workflow:
- **It’s local and private:** Data never leaves your PC unless you configure BYOK (Bring-Your-Own-Key) AI features.
- **It handles all types of data:** Images, code blocks, links, and rich text are automatically recognized and formatted.
- **It’s an active workspace:** You can merge, edit, filter, and compose complex markdown documents right from your clipboard history.
- **It protects your secrets:** Equipped with Vault Mode, PIN protection, automatic sensitive data expiry, and Windows session-lock wipe.

## ✨ Key Features

<details>
<summary><b>📋 Heavy-Duty Clipboard Monitoring</b></summary>
Tracks text, code, links, files, and images. Automatically deduplicates content, detects programming languages, and extracts source app data. Soft-deletes prevent accidental loss, and performance holds steady up to thousands of clips.
</details>

<details>
<summary><b>🖼️ Clipnova Compose (Spatial Canvas)</b></summary>
A visual node-based editor. Drag and drop your clips onto an infinite canvas. Link them visually with arrows (flow, relates, contains). Edit markdown inline, add footnotes, apply AI transforms, and export the entire layout as a Markdown, HTML, or PDF document.
</details>

<details>
<summary><b>🤖 Bring-Your-Own-Key AI Integrations</b></summary>
Plug in your OpenAI, Gemini, Anthropic, or local Ollama API keys. Clipnova will auto-categorize incoming clips, generate summaries, allow semantic local searches, and perform complex text transformations (translation, report structuring, tone shift).
</details>

<details>
<summary><b>🛠️ Developer Tools Suite</b></summary>
Built-in utilities so you don't have to open web tools:
<ul>
  <li>Color Picker & Converter (HEX/RGB/HSL)</li>
  <li>Timestamp Calculator & Date Formatters</li>
  <li>UUID & Secure Password Generator</li>
  <li>Base64 / URL Encode / Decode</li>
  <li>JSON Formatter & Validator</li>
  <li>Regex Tester & Hash Calculator</li>
</ul>
</details>

<details>
<summary><b>📝 Markdown Notes & Text Expander</b></summary>
A fully functional markdown notebook with version history and rollback capabilities. Plus, a built-in text expander for quick typing shortcuts (e.g., typing <code>;email</code> expands to your address, with support for dynamic variables like <code>{date}</code>).
</details>

<details>
<summary><b>🔒 Vault Mode & Privacy First</b></summary>
Set a PIN to lock the app or specific sensitive clips. Automatically expires sensitive data after a set number of hours. Configure it to wipe the clipboard whenever your Windows session locks.
</details>

## 📸 Interface Gallery

<details>
<summary><b>Click to expand screenshots</b></summary>

<div align="center">
  <p><b>QuickPaste Popup (Alt+V)</b></p>
  <!-- TODO: INSERT QUICK PASTE SCREENSHOT URL -->
  <img src="https://via.placeholder.com/600x400?text=QuickPaste+Popup" width="80%">

  <p><b>Theme Studio & Dark Mode</b></p>
  <!-- TODO: INSERT THEME STUDIO SCREENSHOT URL -->
  <img src="https://via.placeholder.com/600x400?text=Theme+Studio" width="80%">

  <p><b>Developer Tools & Stats Dashboard</b></p>
  <!-- TODO: INSERT TOOLS/STATS SCREENSHOT URL -->
  <img src="https://via.placeholder.com/600x400?text=Stats+Dashboard" width="80%">
</div>
</details>

## 💻 Installation

Clipnova is currently available for **Windows**. 

1. Go to the [Releases page](https://github.com/your-username/clipnova/releases).
2. Download the latest `Clipnova-Setup.exe`.
3. Run the installer.
4. Open the app and press `Ctrl+Shift+A` to bring up the main interface, or `Ctrl+Shift+V` to open the QuickPaste popup.

*(Note: Windows SmartScreen might flag the installer as unrecognized since it is not currently signed with an EV certificate. You can safely click "More info" -> "Run anyway".)*

## 🛠️ Build from Source

If you want to compile Clipnova yourself locally:

### Prerequisites:
1. **Node.js** (v18+) and `npm`
2. **Rust** (Install via [rustup](https://rustup.rs/))
3. **C++ Build Tools** for Windows (Visual Studio Build Tools)

### Steps:
1. Clone the repository:
   ```cmd
   git clone https://github.com/your-username/clipnova.git
   cd clipnova
   ```
2. Install frontend dependencies:
   ```cmd
   npm install
   ```
3. Run locally in Dev Mode (with hot-reload):
   ```cmd
   npm run tauri dev
   ```
4. Build the production installer (NSIS):
   ```cmd
   npm run tauri build
   ```
   The `.exe` installer will be generated in `src-tauri/target/release/bundle/nsis/`.

## 🛠⚙️ How it works (Under the hood)

Clipnova's frontend is built with **React, TypeScript, and Zustand**, styled using a robust vanilla CSS system (Spatial Brutalism). 
The backend rests entirely on **Tauri (Rust)**:
- **Storage:** Local SQLite database with FTS5 search indexing and Write-Ahead Logging.
- **Clipboard Polling:** A dedicated Rust thread securely polls the Windows clipboard API.
- **Window Management:** Uses native Win32 APIs for the eyedropper, QuickPaste cursor alignment, and session lock detection.
- **Network:** Only reaches out to the internet if you explicitly configure cloud AI providers or fetch link previews.

## 🚧 Status & Limitations

Clipnova is fully functional and actively used, however, there are a few areas currently being polished:
- **Browser Extension:** The companion Chrome extension is currently manual-install only (developer mode).
- **AI Constraints:** Semantic search requires an active embedding setup.
- **Platform:** At this time, it is highly optimized for Windows. MacOS/Linux support is theoretically possible via Tauri but strictly unsupported right now due to heavily applied Windows specific APIs (`GetForegroundWindow`, session lock listeners).

## 🗺️ Roadmap
- 📱 Mobile Companion App (Android/iOS)
- 🔄 Universal cross-device Clipboard Sync (P2P/Relay)
- 🎨 Community Themes Marketplace
- 🧩 Custom Plugin System

## ⚖️ License

**Licensed under GPL v3. Third-party licenses: see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).**

See the [LICENSE](LICENSE) file for full details about the GNU General Public License v3.
