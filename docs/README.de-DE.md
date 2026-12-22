<div align="center">

# AionUI Plugin Loader

**Abhängigkeitsfreie, sandbox-sichere Hot-Loading-Plugin-Runtime für [AionUi](https://github.com/iOfficeAI/AionUi)**

<p>
  <a href="https://github.com/bongoduck/aionui-plugin-loader/tags"><img src="https://img.shields.io/github/v/tag/bongoduck/aionui-plugin-loader?label=version&style=flat-square&color=2f6f62" alt="Version"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square" alt="License: Apache-2.0"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 20">
  <img src="https://img.shields.io/badge/dependencies-0-2f9e6f?style=flat-square" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/Electron-sandbox%3A%20true-3f4a59?style=flat-square" alt="Electron sandbox: true">
</p>

<p>
  <a href="../README.md">English</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.ja-JP.md">日本語</a> ·
  <a href="README.ko-KR.md">한국어</a> ·
  <a href="README.ru-RU.md">Русский</a> ·
  <strong>Deutsch</strong> ·
  <a href="README.es-ES.md">Español</a>
</p>

<br>

<img src="assets/preview.svg" alt="AionUI Plugin Loader" width="900">

</div>

<br>

`app.asar` nur **einmal** patchen — danach lassen sich Community-Plugins direkt in `<userData>/aionui-plugins/` installieren, umschalten und aktualisieren, ohne Electrons `sandbox: true` zu schwächen.

> [!IMPORTANT]
> **Sicherheit zuerst**: Preload-Skripte werden im Main-Prozess gebündelt und über `senderFrame`-geprüfte IPC geliefert. Kein Abschalten von `sandbox: true`, null externe `npm`-Pakete.

---

## Funktionen

- **Sandbox-sicheres Hot-Loading** — Einmaliger byte-verifizierter ASAR-Patch; spätere Plugin-Updates packen `app.asar` nicht neu.
- **Fehlerisolation pro Plugin** — Jedes Plugin läuft in einer eigenen Fehlergrenze und blockiert AionUI nie.
- **Safe-Mode-Notaus** — Eine leere Datei `SAFE_MODE` in `<userData>/aionui-plugins/` umgeht beim nächsten Start alle Plugins.
- **Einheitliche Einstellungen** — Aktivierungsstatus in `loader-state.json`, Plugin-Optionen in `_settings/<plugin-id>.json`.

---

## Integrierte Kernmodule (`core-plugins/`)

| Modul | Funktion |
|---|---|
| **`core-workspace-tree-ux`** | Vollzeilen-Klick im Dateibaum, **Alle auf-/zuklappen**-Buttons, `Esc` zum Leeren der Suche. |
| **`core-aionui-normalizer`** *(experimentell)* | Aktualisiert gespeicherte Modell-/Denktiefe-Anzeigen beim Öffnen und normalisiert optional Verlaufs-Pfade vor der Gruppierung ohne Metadaten zu ändern. Nicht unterstützte Builds bleiben inaktiv. [Details](../core-plugins/core-aionui-normalizer/README.md) |
| **`core-cli-fixes`** | Rendert anklickbare Fragekarten und deduplizierte Systembenachrichtigungen für Codex-Async-Fragen (`request_user_input_async`) und behebt Windows-Benachrichtigungsklicks zum zuverlässigen Wiederherstellen und Fokussieren von AionUI. [Details](../core-plugins/core-cli-fixes/README.md) |
| **`core-safe-delete-guard`** | Bereinigt verwaiste `aionrs-sessions` und `session-skills/user_*/<id>` beim Löschen von Chats (Papierkorb oder Quarantäne), löst Windows-NTFS-Junctions sicher, bereinigt Codex-Indizes und führt ein Protokoll. |
| **`core-slash-commands`** | Native `/`-Befehlspalette über dem Eingabefeld (`/compact`, `/usage`, `/status`, `/sessions`) ohne Konflikt mit CLI-Agenten. |

---

## Schnellstart in 3 Schritten

### Option A · Installation durch deinen AI-Agenten (am schnellsten)
Gib diese GitHub-URL einfach an **AionUI**, **Antigravity**, **Codex CLI** oder **Claude Code** weiter und sende:
> Installiere https://github.com/bongoduck/aionui-plugin-loader auf diesem Rechner: lokal klonen, Node.js >= 20 prüfen, Installationsskript ansehen, `node src/loader-cli.mjs apply` ausführen (bei benutzerdefiniertem Pfad mit `--asar`) und die status-Ausgabe melden.

### Option B · Manuelle Installation in 3 Schritten

#### Schritt 1 · Voraussetzungen
- Installierte **[AionUi](https://github.com/iOfficeAI/AionUi)** Desktop-App.
- **Node.js `>= 20`** im PATH (`node -v` prüfen). Kein `npm install` nötig.

#### Schritt 2 · Repository laden
```bash
git clone https://github.com/bongoduck/aionui-plugin-loader.git
cd aionui-plugin-loader
```
*(Oder ZIP unter **Releases** / **Code → Download ZIP** herunterladen und entpacken.)*

#### Schritt 3 · Installieren & AionUI neu starten
- **Windows (1-Klick)**: Doppelklick auf `scripts/APPLY.cmd` (installiert Loader + 5 Kernmodule und startet AionUI neu). Status: `scripts/STATUS.cmd`, Deinstallation: `scripts/UNINSTALL.cmd`.
- **Plattformübergreifende CLI (Windows / macOS / Linux)**: 
```bash
node src/loader-cli.mjs apply
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs status
node src/loader-cli.mjs uninstall
```

> [!TIP]
> **Nach einem AionUI-Update**: Einfach `APPLY.cmd` (oder `node src/loader-cli.mjs apply`) einmal erneut ausführen — alle Plugins und Einstellungen bleiben erhalten.

---

## Plattform-Unterstützung

| Plattform | Status | Hinweise |
|---|---|---|
| **Windows 11 (x64)** | Verifiziert | Getestet mit AionUI 2.2.2 (Standard & Portable inkl. Schreibrecht-Prüfung) |
| **macOS** | Experimentell | Enthält automatisches ad-hoc `codesign` nach dem `app.asar`-Patch |
| **Linux** | Experimentell | Erkennt `/opt/AionUi` automatisch und unterstützt `--asar` |

---

## FAQ & Fehlerbehebung

<details>
<summary><strong>Erweiterte CLI-Optionen & eigene Pfade</strong></summary>

```bash
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs apply --asar "/path/to/AionUi/resources/app.asar"
node src/loader-cli.mjs apply --user-data "/path/to/userData" --no-relaunch
```

</details>

<details>
<summary><strong>Notfall-Umgehung (Safe Mode)</strong></summary>

Erstelle eine leere Datei `<userData>/aionui-plugins/SAFE_MODE` und starte AionUI neu, um alle Plugins ohne Datenverlust zu umgehen.

</details>

<details>
<summary><strong>Windows-Berechtigungen (Program Files)</strong></summary>

Liegt AionUI unter `C:\Program Files\`, führe `APPLY.cmd` als Administrator aus.

</details>

---

## Begleit-Ökosystem

| Repository | Rolle | Highlights |
|---|---|---|
| **`aionui-plugin-loader`** *(dieses Repo)* | Kern-Runtime | `sandbox: true`-kompatibler Hot-Loader + Dateibaum-UX, Safe Delete Guard, `/` Slash-Befehle |
| [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) | Kontingent-Monitor | Echtzeit-Multi-Provider-KI-Kontingent-Seitenleiste, Auto-Höhe, Heute-Reset-Highlight, Drag-Sortierung, 13 Sprachen |
| [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) | Mission Control | Nativer Hub: Ollama GPU-Manager, Streaming-Workbench, Chats & Aufgaben, 1-Klick-CLI-Updater, Plugin- & Safe-Delete-Verwaltung, 13 Sprachen + RTL |

---

## Lizenz

Lizenziert unter der [Apache License 2.0 (Apache-2.0)](../LICENSE).
