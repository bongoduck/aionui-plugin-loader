# AionUI Plugin Loader

English | [繁體中文](docs/README.zh-TW.md) | [简体中文](docs/README.zh-CN.md) | [日本語](docs/README.ja-JP.md) | [한국어](docs/README.ko-KR.md) | [Русский](docs/README.ru-RU.md) | [Deutsch](docs/README.de-DE.md) | [Español](docs/README.es-ES.md)

A lightweight, zero-dependency hot-loading plugin runtime for [AionUi](https://github.com/iOfficeAI/AionUi).

Patch `app.asar` once, then install, toggle, or upgrade community plugins directly from `<userData>/aionui-plugins/` — fully compatible with Electron's default `sandbox: true` security model.

![AionUI Plugin Loader Overview](docs/assets/preview.svg)

## Features

- **Sandbox-Safe Hot Loading**: Bundles plugin preload scripts inside Electron's main process and delivers them over IPC without disabling `sandbox: true`.
- **Fault Isolation**: Every plugin loads inside an isolated error boundary so a faulty plugin never blocks AionUI or other plugins.
- **Safe Mode Kill-Switch**: Create an empty `SAFE_MODE` file inside `<userData>/aionui-plugins/` to temporarily bypass all plugins on next launch.
- **Unified Settings Store**: Automatically persists per-plugin enable states and `manifest.json` preferences in `<userData>/aionui-plugins/_settings/loader-settings.json`.

## Built-in Core Modules (`core-plugins/`)

All three built-in modules install as standard hot-loadable plugins and can be individually toggled or removed at any time:

| Module | What It Does |
|---|---|
| **`core-workspace-tree-ux`** | Full-row folder click in the workspace file tree, Expand All / Collapse All toolbar buttons, and `Esc` to clear tree search. |
| **`core-safe-delete-guard`** | Cleans up orphaned session files when a conversation is deleted — moves to OS Recycle Bin by default (or optional Quarantine with auto-prune), handles Windows NTFS junctions safely, and keeps a deletion ledger. |
| **`core-slash-commands`** | In-chat `/` command palette above the input box (`/compact`, `/compact --idle`, `/undo-compact`, `/usage`, `/status`, `/sessions`) while leaving native CLI commands intact. |

## Quick Start (Node.js >= 20, No `npm install`)

### Windows
- Double-click `scripts/APPLY.cmd` to install the loader and core modules (verifies archive integrity byte-for-byte and restarts AionUI).
- Double-click `scripts/STATUS.cmd` to inspect active plugins.
- Double-click `scripts/UNINSTALL.cmd` to remove the loader patch cleanly.

### Command Line (Windows / macOS / Linux)
```bash
node src/loader-cli.mjs apply
node src/loader-cli.mjs apply --no-core   # Install runtime only
node src/loader-cli.mjs status
node src/loader-cli.mjs uninstall
```

> After updating AionUI itself, run `APPLY.cmd` (or `node src/loader-cli.mjs apply`) once to reattach the loader. All installed plugins and settings are preserved.

## Platform Support

| Platform | Status |
|---|---|
| Windows 11 (x64) | Verified (AionUI 2.2.2) |
| macOS / Linux | Experimental (includes ad-hoc macOS `codesign`) |

## Companion Plugins

- [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) — Real-time multi-provider AI quota sidebar with per-provider auto-sized layout, Today-Reset highlight, drag-and-drop ordering, and 13 languages.
- [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) — Native Mission Control view with local Ollama manager, streaming workbench, active conversations & tasks, one-click CLI updater, plugin manager, and extension browser.

## License

[MIT](LICENSE)
