<div align="center">

# AionUI Plugin Loader

**Лёгкий hot-loading рантайм плагинов без зависимостей для [AionUi](https://github.com/iOfficeAI/AionUi) с полной поддержкой `sandbox: true`**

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
  <strong>Русский</strong> ·
  <a href="README.de-DE.md">Deutsch</a> ·
  <a href="README.es-ES.md">Español</a>
</p>

<br>

<img src="assets/preview.svg" alt="AionUI Plugin Loader" width="900">

</div>

<br>

Патч `app.asar` выполняется **один раз** — дальше плагины устанавливаются, включаются и обновляются прямо из `<userData>/aionui-plugins/` без ослабления песочницы Electron.

> [!IMPORTANT]
> **Безопасность прежде всего**: preload-скрипты плагинов собираются в главном процессе Electron и передаются через IPC с проверкой `senderFrame`. `sandbox: true` не отключается, внешних `npm`-зависимостей нет.

---

## Возможности

- **Hot-loading с `sandbox: true`** — минимальный байт-верифицированный патч ставится один раз; дальнейшие обновления плагинов не трогают `app.asar`.
- **Изоляция сбоев** — каждый плагин загружается в собственной границе ошибок и не ломает AionUI.
- **Безопасный режим (Safe Mode)** — создайте пустой файл `SAFE_MODE` в `<userData>/aionui-plugins/`, чтобы отключить все плагины при следующем запуске.
- **Единое хранилище настроек** — состояние включения хранится в `loader-state.json`, настройки плагинов — в `_settings/<plugin-id>.json`.

---

## Встроенные базовые модули (`core-plugins/`)

| Модуль | Назначение |
|---|---|
| **`core-workspace-tree-ux`** | Клик по всей строке папки в дереве файлов, кнопки **Развернуть всё / Свернуть всё**, сброс поиска по `Esc`. |
| **`core-aionui-normalizer`** *(экспериментально)* | Мгновенно обновляет отображение сохранённой модели/усилия и опционально нормализует пути в списке истории перед группировкой без изменения сохранённых метаданных. [Подробнее](../core-plugins/core-aionui-normalizer/README.md) |
| **`core-cli-fixes`** | Отображает интерактивные карточки и дедуплицированные системные уведомления для асинхронных вопросов Codex (`request_user_input_async`), а также исправляет клик по уведомлениям Windows для надёжного восстановления, вывода на передний план и перехода к диалогу в AionUI. [Подробнее](../core-plugins/core-cli-fixes/README.md) |
| **`core-safe-delete-guard`** | Очистка осиротевших `aionrs-sessions` и `session-skills/user_*/<id>` при удалении чата (Корзина ОС по умолчанию или Карантин с автоочисткой), безопасное отвязывание NTFS-связей Windows, чистка индекса Codex и журнал операций. |
| **`core-slash-commands`** | Нативная палитра `/` команд над полем ввода (`/compact`, `/compact --idle`, `/undo-compact`, `/usage`, `/status`, `/sessions`) без конфликта с CLI-агентами. |

---

## Быстрый старт за 3 шага

### Вариант A · Установка через AI-агента (быстрее всего)
Просто отправьте ссылку на этот репозиторий в **AionUI**, **Antigravity**, **Codex CLI** или **Claude Code** с запросом:
> Установи https://github.com/bongoduck/aionui-plugin-loader на этом ПК: клонируй репозиторий локально, проверь Node.js >= 20, просмотри скрипт установки, выполни `node src/loader-cli.mjs apply` (указав `--asar` при нестандартном пути) и выведи результат status.

### Вариант B · Ручная установка за 3 шага

#### Шаг 1 · Требования
- Установленное настольное приложение **[AionUi](https://github.com/iOfficeAI/AionUi)**.
- **Node.js `>= 20`** в PATH (проверьте через `node -v`). `npm install` не требуется.

#### Шаг 2 · Получить проект
```bash
git clone https://github.com/bongoduck/aionui-plugin-loader.git
cd aionui-plugin-loader
```
*(Или скачайте и распакуйте ZIP из **Releases** / **Code → Download ZIP**.)*

#### Шаг 3 · Установить и перезапустить AionUI
- **Windows (в 1 клик)**: Двойной клик по `scripts/APPLY.cmd` (проверяет `app.asar` побайтово, ставит загрузчик + 5 базовых модулей и перезапускает AionUI). Статус: `scripts/STATUS.cmd`, удаление: `scripts/UNINSTALL.cmd`.
- **Кроссплатформенный CLI (Windows / macOS / Linux)**: 
```bash
node src/loader-cli.mjs apply
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs status
node src/loader-cli.mjs uninstall
```

> [!TIP]
> **После обновления AionUI**: просто запустите `APPLY.cmd` (или `node src/loader-cli.mjs apply`) один раз — все плагины и настройки сохраняются.

---

## Поддержка платформ

| Платформа | Статус | Примечания |
|---|---|---|
| **Windows 11 (x64)** | Проверено | Протестировано на AionUI 2.2.2 (обычная и portable-установка, проверка прав записи) |
| **macOS** | Экспериментально | Включает автоматический ad-hoc `codesign` после патча `app.asar` |
| **Linux** | Экспериментально | Автопоиск `/opt/AionUi` и ручное указание `--asar` |

---

## FAQ и решение проблем

<details>
<summary><strong>Расширенные флаги CLI и пути</strong></summary>

```bash
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs apply --asar "/path/to/AionUi/resources/app.asar"
node src/loader-cli.mjs apply --user-data "/path/to/userData" --no-relaunch
```

</details>

<details>
<summary><strong>Аварийное отключение (Safe Mode)</strong></summary>

Создайте пустой файл `<userData>/aionui-plugins/SAFE_MODE` и перезапустите AionUI — все плагины будут безопасно пропущены без потери настроек.

</details>

<details>
<summary><strong>Права доступа в Program Files (Windows)</strong></summary>

Если AionUI установлен в `C:\Program Files\`, запустите `APPLY.cmd` от имени администратора.

</details>

---

## Экосистема репозиториев

| Репозиторий | Роль | Ключевые возможности |
|---|---|---|
| **`aionui-plugin-loader`** *(этот репозиторий)* | Базовый рантайм | Hot-loader с поддержкой `sandbox: true` + UX дерева файлов, Safe Delete Guard, `/` слэш-команды |
| [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) | Монитор квот | Панель квот AI в реальном времени, автовысота, подсветка сброса сегодня, drag-and-drop, 13 языков |
| [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) | Центр управления | Нативный хаб: Ollama GPU, потоковый верстак, чаты и задачи, обновление CLI в 1 клик, настройки плагинов и Safe Delete, 13 языков + RTL |

---

## Лицензия

Распространяется под лицензией [Apache License 2.0 (Apache-2.0)](../LICENSE).
