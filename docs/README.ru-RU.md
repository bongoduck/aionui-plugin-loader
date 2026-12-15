# AionUI Plugin Loader

[English](../README.md) | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja-JP.md) | [한국어](README.ko-KR.md) | **Русский** | [Deutsch](README.de-DE.md) | [Español](README.es-ES.md)

Лёгкая среда горячей загрузки плагинов для [AionUi](https://github.com/iOfficeAI/AionUi) без внешних зависимостей.

Достаточно пропатчить `app.asar` один раз — затем плагины можно устанавливать, отключать и обновлять прямо в папке `<userData>/aionui-plugins/` с полной поддержкой `sandbox: true` в Electron.

![Обзор AionUI Plugin Loader](assets/preview.svg)

## Возможности

- **Горячая загрузка с `sandbox: true`**: preload-скрипты собираются в главном процессе и передаются по IPC.
- **Изоляция сбоев**: ошибка одного плагина не влияет на AionUI и остальные плагины.
- **Безопасный режим**: пустой файл `SAFE_MODE` в `<userData>/aionui-plugins/` временно отключает все плагины.
- **Единое хранилище настроек**: автоматическое сохранение параметров `manifest.json`.

## Встроенные базовые модули (`core-plugins/`)

| Модуль | Назначение |
|---|---|
| **`core-workspace-tree-ux`** | Клик по всей строке папки в дереве файлов, кнопки «Развернуть / Свернуть всё», сброс фильтра по `Esc`. |
| **`core-safe-delete-guard`** | Безопасная очистка осиротевших файлов сессий при удалении чата (Корзина или карантин, защита NTFS junction). |
| **`core-slash-commands`** | Палитра команд `/` прямо над полем ввода чата (`/compact`, `/usage`, `/status`, `/sessions`). |

## Быстрая установка (Node.js >= 20, без `npm install`)

- Windows: запустите `scripts/APPLY.cmd` (`STATUS.cmd` для проверки, `UNINSTALL.cmd` для удаления).
- CLI: `node src/loader-cli.mjs apply` / `status` / `uninstall`

## Совместимые плагины

- [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) — Панель квот ИИ-провайдеров в реальном времени (13 языков)
- [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) — Нативный центр управления (Ollama, потоковая рабочая область, обновление CLI в один клик, каталог расширений)

## Лицензия

[MIT](../LICENSE)
