# AionUI Plugin Loader

[English](../README.md) | **繁體中文** | [简体中文](README.zh-CN.md) | [日本語](README.ja-JP.md) | [한국어](README.ko-KR.md) | [Русский](README.ru-RU.md) | [Deutsch](README.de-DE.md) | [Español](README.es-ES.md)

專為 [AionUi](https://github.com/iOfficeAI/AionUi) 打造的輕量級、零外部依賴熱載入外掛底座。

只需套用 `app.asar` 一次，往後即可直接於 `<userData>/aionui-plugins/` 資料夾安裝、開關或更新各類外掛，完整相容 Electron 預設 `sandbox: true` 安全沙盒。

![AionUI Plugin Loader 架構總覽](assets/preview.svg)

## 核心特色

- **相容 `sandbox: true` 熱載入**：於 Electron 主程序打包外掛 preload 並透過 IPC 派發，無須關閉沙盒安全性。
- **獨立錯誤隔離**：每個外掛皆在獨立 `try/catch` 邊界內載入，單一外掛異常絕不影響 AionUI 本體或其他外掛。
- **安全模式開關**：在 `<userData>/aionui-plugins/` 建立空白 `SAFE_MODE` 檔案，即可於下次啟動暫時停用所有外掛。
- **統一設定儲存**：自動將各外掛啟停狀態與 `manifest.json` 設定保存於 `<userData>/aionui-plugins/_settings/loader-settings.json`。

## 內建三大核心體驗模組（`core-plugins/`）

全部以標準熱載入外掛形式安裝，可隨時個別開關或移除：

| 模組 | 功能說明 |
|---|---|
| **`core-workspace-tree-ux`** | 工作區檔案樹整列點擊展開／收合、一鍵全部展開／收合按鈕、`Esc` 清除搜尋。 |
| **`core-safe-delete-guard`** | 刪除對話時自動清理殘留工作階段檔案（預設移至系統資源回收筒，或可選隔離區定期清理），安全處理 Windows NTFS 聯結點並保留紀錄。 |
| **`core-slash-commands`** | 在對話輸入框上方提供原生 `/` 斜線指令面板（`/compact`、`/compact --idle`、`/undo-compact`、`/usage`、`/status`、`/sessions`），不干擾其他 CLI 原生指令。 |

## 快速安裝（需 Node.js >= 20，免 `npm install`）

### Windows
- 雙擊 `scripts/APPLY.cmd` 即可安裝底座與三大核心模組（逐位元組校驗並自動重啟 AionUI）。
- 雙擊 `scripts/STATUS.cmd` 檢視目前啟用的外掛。
- 雙擊 `scripts/UNINSTALL.cmd` 乾淨移除底座修補。

### 跨平台指令（Windows / macOS / Linux）
```bash
node src/loader-cli.mjs apply
node src/loader-cli.mjs apply --no-core   # 僅安裝底座，不含內建核心模組
node src/loader-cli.mjs status
node src/loader-cli.mjs uninstall
```

> AionUI 本體升級後，只要再執行一次 `APPLY.cmd`（或 `node src/loader-cli.mjs apply`）即可重新接回底座，所有已裝外掛與設定皆完整保留。

## 同系列外掛

- [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) — 多供應商 AI 額度側邊欄（單頁自適應高度、今日刷新高亮、拖曳排序、13 語系）。
- [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) — 原生對齊主控中心（本機 Ollama 管理、串流工作台、活躍對話與任務、一鍵更新中心、外掛設定與多語外掛庫）。

## 授權條款

[MIT](../LICENSE)
