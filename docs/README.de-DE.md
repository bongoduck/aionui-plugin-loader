# AionUI Plugin Loader

[English](../README.md) | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja-JP.md) | [한국어](README.ko-KR.md) | [Русский](README.ru-RU.md) | **Deutsch** | [Español](README.es-ES.md)

Eine schlanke Hot-Loading-Plugin-Runtime ohne externe Abhängigkeiten für [AionUi](https://github.com/iOfficeAI/AionUi).

`app.asar` wird nur einmal gepatcht; danach lassen sich Plugins direkt im Ordner `<userData>/aionui-plugins/` bei aktivem Electron `sandbox: true` verwalten.

![AionUI Plugin Loader Übersicht](assets/preview.svg)

## Funktionen

- **Sandbox-kompatibles Hot-Loading**: Preload-Skripte werden im Main-Prozess gebündelt und per IPC geladen.
- **Fehlerisolation**: Ein fehlerhaftes Plugin beeinträchtigt weder AionUI noch andere Plugins.
- **Safe Mode**: Eine leere Datei `SAFE_MODE` im Ordner `<userData>/aionui-plugins/` deaktiviert beim nächsten Start alle Plugins.
- **Einheitliche Einstellungen**: Speichert Aktivierung und `manifest.json`-Optionen automatisch.

## Integrierte Kernmodule (`core-plugins/`)

| Modul | Beschreibung |
|---|---|
| **`core-workspace-tree-ux`** | Vollzeilen-Klick für Ordner, Alle auf-/zuklappen, `Esc` zum Zurücksetzen der Suche. |
| **`core-safe-delete-guard`** | Bereinigt verwaiste Sitzungsdateien beim Löschen eines Chats (Papierkorb oder Quarantäne, NTFS-Junction-sicher). |
| **`core-slash-commands`** | Native `/`-Befehlspalette direkt über dem Chat-Eingabefeld (`/compact`, `/usage`, `/status`, `/sessions`). |

## Schnellstart (Node.js >= 20, kein `npm install`)

- Windows: Doppelklick auf `scripts/APPLY.cmd` (`STATUS.cmd` / `UNINSTALL.cmd`).
- CLI: `node src/loader-cli.mjs apply` / `status` / `uninstall`

## Begleit-Plugins

- [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) — Multi-Provider-KI-Kontingent-Seitenleiste (13 Sprachen)
- [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) — Natives Mission Control (Ollama-Manager, Streaming-Workbench, 1-Klick-CLI-Updater, Erweiterungs-Hub)

## Lizenz

[MIT](../LICENSE)
