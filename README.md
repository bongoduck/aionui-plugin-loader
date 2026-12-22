<div align="center">

# AionUI Plugin Loader

**Zero-dependency, sandbox-safe hot-loading plugin runtime for [AionUi](https://github.com/iOfficeAI/AionUi)**

<p>
  <a href="https://github.com/bongoduck/aionui-plugin-loader/tags"><img src="https://img.shields.io/github/v/tag/bongoduck/aionui-plugin-loader?label=version&style=flat-square&color=2f6f62" alt="Version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square" alt="License: Apache-2.0"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 20">
  <img src="https://img.shields.io/badge/dependencies-0-2f9e6f?style=flat-square" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/Electron-sandbox%3A%20true-3f4a59?style=flat-square" alt="Electron sandbox: true">
</p>

<p>
  <strong>English</strong> ·
  <a href="docs/README.zh-TW.md">繁體中文</a> ·
  <a href="docs/README.zh-CN.md">简体中文</a> ·
  <a href="docs/README.ja-JP.md">日本語</a> ·
  <a href="docs/README.ko-KR.md">한국어</a> ·
  <a href="docs/README.ru-RU.md">Русский</a> ·
  <a href="docs/README.de-DE.md">Deutsch</a> ·
  <a href="docs/README.es-ES.md">Español</a>
</p>

<p>
  <a href="#quick-start">Quick Start</a> ·
  <a href="#built-in-core-modules">Core Modules</a> ·
  <a href="#platform-support">Platforms</a> ·
  <a href="#faq--troubleshooting">FAQ</a> ·
  <a href="#companion-ecosystem">Ecosystem</a>
</p>

<br>

<img src="docs/assets/preview.svg" alt="AionUI Plugin Loader Architecture Overview" width="900">

</div>

<br>

Patch `app.asar` **once**, then install, toggle, configure, or upgrade community plugins directly inside `<userData>/aionui-plugins/` — with Electron's default `sandbox: true` security model kept completely intact.

> [!IMPORTANT]
> **Security First**: Plugin preload code is bundled in Electron's main process and delivered over origin-validated IPC (`senderFrame` checked). No Node.js `fs` exposure in renderers, no weakening of `sandbox: true`, and zero third-party `npm` dependencies.

---

## Why Use AionUI Plugin Loader?

- **Sandbox-Safe Hot Loading** — Injects a minimal, byte-verified loader hook once; subsequent plugin installs or upgrades never repack `app.asar`.
- **Per-Plugin Fault Isolation** — Each plugin loads inside its own error boundary so a broken plugin never blocks AionUI or other plugins.
- **Safe Mode Kill-Switch** — Drop an empty `SAFE_MODE` file inside `<userData>/aionui-plugins/` to bypass all plugins on next launch.
- **Unified Settings Persistence** — Stores enable/disable toggles in `<userData>/aionui-plugins/loader-state.json` and per-plugin `manifest.json` preferences in `<userData>/aionui-plugins/_settings/<plugin-id>.json`.

---

## Built-in Core Modules

All five built-in modules (`core-plugins/`) install as ordinary hot-loadable plugins and can be individually toggled or removed at any time:

| Module | What It Does |
|---|---|
| **`core-workspace-tree-ux`** | Full-row folder click in the workspace file tree, **Expand All / Collapse All** toolbar buttons, and `Esc` to clear tree search. |
| **`core-aionui-normalizer`** *(experimental)* | Refresh saved conversation model/effort settings promptly and optionally normalize every native history-list response before grouping, without changing persisted workspace metadata. Unsupported host builds fail closed. [Behavior and restore boundaries](core-plugins/core-aionui-normalizer/README.md). |
| **`core-cli-fixes`** | Renders clickable interactive cards and deduplicated OS notifications for Codex async questions (`request_user_input_async`), and fixes Windows notification clicks to reliably restore, foreground, and jump to the conversation in AionUI. [Details and settings](core-plugins/core-cli-fixes/README.md). |
| **`core-safe-delete-guard`** | Cleans orphaned `aionrs-sessions` and user-scoped `session-skills` when a conversation is deleted — moves to OS Recycle Bin by default (or optional Quarantine with configurable retention), unlinks Windows NTFS junctions safely without harming targets, cleans unused Codex session index entries, and keeps a deletion ledger. |
| **`core-slash-commands`** | Native `/` command palette above the chat input box (`/compact`, `/compact --idle`, `/undo-compact`, `/usage`, `/status`, `/sessions`) without interfering with CLI agent slash commands. |

---

## Quick Start

### Option A · Let Your AI Agent Install It (Fastest)
Paste this repository URL into **AionUI**, **Antigravity**, **Codex CLI**, or **Claude Code** and send:
> *"Install `https://github.com/bongoduck/aionui-plugin-loader` on this machine: clone it into a local folder, verify Node.js >= 20, inspect `src/loader-cli.mjs`, run `node src/loader-cli.mjs apply` (passing `--asar` if AionUI is in a custom path), and report the `status` output."*

### Option B · Manual 3-Step Install

#### Step 1 · Prerequisites
- **[AionUi](https://github.com/iOfficeAI/AionUi)** desktop app installed.
- **Node.js `>= 20`** available in PATH (verify with `node -v`). No `npm install` required.

#### Step 2 · Get the Repository
```bash
git clone https://github.com/bongoduck/aionui-plugin-loader.git
cd aionui-plugin-loader
```
*(Or download and extract the ZIP from **Releases** / **Code → Download ZIP**.)*

#### Step 3 · Install & Restart AionUI
- **Windows (1-Click)**: Double-click `scripts/APPLY.cmd` (verifies `app.asar` byte-for-byte, installs the loader + 5 built-in core modules, and restarts AionUI).
  - Check status: `scripts/STATUS.cmd` · Clean uninstall: `scripts/UNINSTALL.cmd`
- **Cross-Platform CLI (Windows / macOS / Linux)**:
```bash
node src/loader-cli.mjs apply            # Install loader + 5 built-in core modules
node src/loader-cli.mjs apply --no-core  # Install loader runtime only
node src/loader-cli.mjs status           # Inspect loader & active plugins
node src/loader-cli.mjs uninstall        # Cleanly strip loader patch (keeps plugins folder)
```

> [!TIP]
> **Upgrading AionUI**: After updating AionUI itself, simply run `APPLY.cmd` (or `node src/loader-cli.mjs apply`) once to reattach the loader. All installed plugins and settings are preserved automatically.

---

## Platform Support

| Platform | Status | Notes |
|---|---|---|
| **Windows 11 (x64)** | Verified | Tested on AionUI 2.2.2 (standard & portable installs; includes write-permission check) |
| **macOS** | Experimental | Includes automatic ad-hoc `codesign` after patching `app.asar` |
| **Linux** | Experimental | Auto-detects standard `/opt/AionUi`; supports `--asar` override |

---

## FAQ & Troubleshooting

<details>
<summary><strong>Advanced CLI Flags &amp; Custom Paths</strong></summary>

```bash
node src/loader-cli.mjs apply --asar "/path/to/AionUi/resources/app.asar"
node src/loader-cli.mjs apply --user-data "/path/to/userData" --no-relaunch
node src/loader-cli.mjs install-plugin "/path/to/plugin-folder"
node src/loader-cli.mjs uninstall-plugin "<plugin-id>"
```
You can also set `AIONUI_ASAR` or `AIONUI_USER_DATA` environment variables.

</details>

<details>
<summary><strong>Emergency Bypass (Safe Mode)</strong></summary>

If a third-party plugin causes issues at startup, create an empty file named `SAFE_MODE` inside `<userData>/aionui-plugins/` and restart AionUI. All plugins are bypassed cleanly without removing your settings; delete `SAFE_MODE` when ready.

</details>

<details>
<summary><strong>Writing a Hot-Loadable Plugin (Minimal Structure)</strong></summary>

Create `<userData>/aionui-plugins/my-plugin/manifest.json`:
```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "main": "main.cjs",
  "preload": "preload.cjs",
  "enabledByDefault": true,
  "settings": [
    { "key": "enabledFeature", "type": "boolean", "default": true, "label": "Enable feature" }
  ]
}
```
Supported setting types in Unified Plugin Settings: `boolean`, `select` (with `options`), and `number`.

</details>

<details>
<summary><strong>Windows Permission / Antivirus Prompts</strong></summary>

If AionUI is installed under `C:\Program Files\`, run `APPLY.cmd` as Administrator so `app.asar` can be updated cleanly. Because the scripts are plain Node.js and `.cmd` files with zero external binaries, you can inspect every line directly before running.

</details>

---

## Companion Ecosystem

| Repository | Role | Highlights |
|---|---|---|
| **`aionui-plugin-loader`** *(this repo)* | Core Runtime | Sandbox-safe hot loader + Workspace Tree UX, Safe Delete Guard, In-Chat `/` Commands |
| [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) | Quota Monitor | Real-time multi-provider AI quota sidebar, auto-sized per-provider view, Today-Reset highlight, drag reorder, 13 languages |
| [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) | Mission Control | Native full-canvas hub: local Ollama GPU manager, streaming workbench, active chats & tasks, 1-click CLI updater, plugin & safe-delete manager, 13 languages + RTL |

---

## License

Licensed under the [Apache License 2.0 (Apache-2.0)](LICENSE).
