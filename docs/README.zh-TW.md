<div align="center">

# AionUI Plugin Loader

**專為 [AionUi](https://github.com/iOfficeAI/AionUi) 打造的零外部依賴、相容沙盒熱載入外掛底座**

<p>
  <a href="https://github.com/bongoduck/aionui-plugin-loader/tags"><img src="https://img.shields.io/github/v/tag/bongoduck/aionui-plugin-loader?label=version&style=flat-square&color=2f6f62" alt="Version"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square" alt="License: Apache-2.0"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 20">
  <img src="https://img.shields.io/badge/dependencies-0-2f9e6f?style=flat-square" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/Electron-sandbox%3A%20true-3f4a59?style=flat-square" alt="Electron sandbox: true">
</p>

<p>
  <a href="../README.md">English</a> ·
  <strong>繁體中文</strong> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.ja-JP.md">日本語</a> ·
  <a href="README.ko-KR.md">한국어</a> ·
  <a href="README.ru-RU.md">Русский</a> ·
  <a href="README.de-DE.md">Deutsch</a> ·
  <a href="README.es-ES.md">Español</a>
</p>

<br>

<img src="assets/preview.svg" alt="AionUI Plugin Loader" width="900">

</div>

<br>

只需修補 `app.asar` **一次**，往後即可在 `<userData>/aionui-plugins/` 資料夾直接安裝、開關、設定或升級社群外掛，完整維持 Electron 預設 `sandbox: true` 安全模型。

> [!IMPORTANT]
> **安全優先**：外掛 preload 程式碼於 Electron 主程序打包，並透過來源驗證 IPC（檢查 `senderFrame`）安全傳遞；絕不關閉 `sandbox: true`、不暴露 `fs` 至前端、零第三方 `npm` 依賴。

---

## 核心特色

- **相容 `sandbox: true` 熱載入** — 透過逐位元組校驗的 ASAR 重打包機制只修補一次，後續安裝或更新外掛皆不重包 `app.asar`。
- **獨立錯誤隔離** — 每個外掛在獨立錯誤邊界內載入，單一外掛故障絕不影響 AionUI 本體或其他外掛。
- **安全模式開關** — 於 `<userData>/aionui-plugins/` 建立空白 `SAFE_MODE` 檔案，下次啟動即可暫時繞過所有外掛。
- **統一設定持久化** — 啟停狀態存於 `<userData>/aionui-plugins/loader-state.json`，各外掛偏好設定存於 `<userData>/aionui-plugins/_settings/<plugin-id>.json`。

---

## 內建五大核心體驗模組（`core-plugins/`）

| 模組 | 功能說明 |
|---|---|
| **`core-workspace-tree-ux`** | 工作區檔案樹整列點擊展開／收合、工具列**全部展開／全部收合**按鈕、按 `Esc` 清除搜尋。 |
| **`core-aionui-normalizer`**（實驗性） | 開啟對話時即刻讀取已儲存的模型與思考程度，更新原生顯示；經啟用後在每次歷史清單進入原生分組前正規化路徑，不改寫對話工作區設定。不支援的宿主版本不執行。[功能與回復邊界](../core-plugins/core-aionui-normalizer/README.md)。 |
| **`core-cli-fixes`** | 為 Codex 非同步提問（`request_user_input_async`）補渲染可點選互動卡與去重系統通知，並修復 Windows 點擊通知後可靠還原、置頂並跳轉回該對話。[功能與設定說明](../core-plugins/core-cli-fixes/README.md)。 |
| **`core-safe-delete-guard`** | 刪除對話時自動清理孤立的 `aionrs-sessions` 與 `session-skills/user_*/<id>`（預設移至系統資源回收筒，或可選隔離區定期清理），安全解除 Windows NTFS 聯結點而不傷目標、清理未引用 Codex 索引並保留帳本。 |
| **`core-slash-commands`** | 在對話輸入框上方提供原生 `/` 斜線指令面板（`/compact`、`/compact --idle`、`/undo-compact`、`/usage`、`/status`、`/sessions`），不干擾各 CLI 原生指令。 |

---

## 三步驟快速安裝

### 方式 A · 直接交給 AI 代理安裝（最快）
直接把本倉庫 GitHub 網址貼給 **AionUI**、**Antigravity**、**Codex CLI** 或 **Claude Code**，並傳送：
> 請幫我安裝 https://github.com/bongoduck/aionui-plugin-loader：clone 到本機資料夾、確認 Node.js >= 20、檢查安裝腳本後執行 `node src/loader-cli.mjs apply`（若 AionUI 在自訂路徑請自動加上 `--asar`），並回報 status 結果。

### 方式 B · 手動三步驟安裝

#### 步驟 1 · 前置需求
- 已安裝 **[AionUi](https://github.com/iOfficeAI/AionUi)** 桌面應用程式。
- 系統 PATH 已安裝 **Node.js `>= 20`**（可用 `node -v` 確認），**免 `npm install`**。

#### 步驟 2 · 取得專案
```bash
git clone https://github.com/bongoduck/aionui-plugin-loader.git
cd aionui-plugin-loader
```
*（或直接從 **Releases**／**Code → Download ZIP** 下載並解壓縮。）*

#### 步驟 3 · 安裝並重啟 AionUI
- **Windows 一鍵安裝**：雙擊 `scripts/APPLY.cmd`（逐位元組校驗 `app.asar`、安裝底座與五大核心模組並重啟 AionUI）；狀態檢視 `scripts/STATUS.cmd`、乾淨移除 `scripts/UNINSTALL.cmd`。
- **跨平台指令（Windows / macOS / Linux）**：
```bash
node src/loader-cli.mjs apply
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs status
node src/loader-cli.mjs uninstall
```

> [!TIP]
> **AionUI 升級後**：本體更新會覆蓋 `app.asar`，只需再執行一次 `APPLY.cmd`（或 `node src/loader-cli.mjs apply`）即可重新接回底座，所有已裝外掛與設定皆完整保留。

---

## 支援平台

| 平台 | 狀態 | 說明 |
|---|---|---|
| **Windows 11 (x64)** | 已實機驗證 | 支援標準與可攜版 AionUI 2.2.2，內建寫入權限檢查 |
| **macOS** | 實驗性支援 | 修補 `app.asar` 後自動執行 ad-hoc `codesign` |
| **Linux** | 實驗性支援 | 自動偵測 `/opt/AionUi` 並支援 `--asar` 自訂路徑 |

---

## 常見問題與進階設定

<details>
<summary><strong>進階 CLI 參數與自訂路徑</strong></summary>

```bash
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs apply --asar "/path/to/AionUi/resources/app.asar"
node src/loader-cli.mjs apply --user-data "/path/to/userData" --no-relaunch
node src/loader-cli.mjs install-plugin "/path/to/plugin-folder"
node src/loader-cli.mjs uninstall-plugin "<plugin-id>"
```
亦可設定環境變數 `AIONUI_ASAR` 或 `AIONUI_USER_DATA`。

</details>

<details>
<summary><strong>緊急繞過所有外掛（Safe Mode）</strong></summary>

若第三方外掛導致啟動異常，請於 `<userData>/aionui-plugins/` 建立空白檔案 `SAFE_MODE` 並重啟 AionUI，即可完整停用所有外掛而不遺失設定；排除後刪除該檔即可恢復。

</details>

<details>
<summary><strong>Windows 權限與安裝於 Program Files</strong></summary>

若 AionUI 安裝在 `C:\Program Files\`，請以系統管理員身分執行 `APPLY.cmd` 以取得 `app.asar` 寫入權限。全專案為純 Node.js 與 `.cmd` 原始碼，無任何黑箱二進位檔。

</details>

---

## 同系列開源生態系

| 倉庫 | 定位 | 亮點 |
|---|---|---|
| **`aionui-plugin-loader`** *(本倉庫)* | 核心底座 | 相容 `sandbox: true` 熱載入底座＋檔案樹體驗、安全刪除保護、對話內 `/` 斜線指令 |
| [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) | 額度監控 | 即時多供應商 AI 額度側邊欄、單頁自適應高度、今日刷新高亮、拖曳排序、13 語系 |
| [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) | 主控中心 | 原生全畫布主控頁：本機 Ollama GPU 管理、串流工作台、活躍對話與任務、一鍵更新、外掛設定與安全刪除檢視、13 語系＋RTL |

---

## 授權條款

本專案採用 [Apache License 2.0 (Apache-2.0)](../LICENSE) 授權。
