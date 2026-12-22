<div align="center">

# AionUI Plugin Loader

**专为 [AionUi](https://github.com/iOfficeAI/AionUi) 打造的零依赖、沙盒兼容热加载插件底座**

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
  <strong>简体中文</strong> ·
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

只需修补 `app.asar` **一次**，后续即可在 `<userData>/aionui-plugins/` 目录中直接安装、开关、配置或升级社区插件，完整保留 Electron 默认 `sandbox: true` 安全模型。

> [!IMPORTANT]
> **安全优先**：插件 preload 脚本在 Electron 主进程打包，并通过来源校验 IPC（检查 `senderFrame`）安全投递；不关闭 `sandbox: true`，不向渲染器暴露 `fs`，零第三方 `npm` 依赖。

---

## 核心特性

- **兼容 `sandbox: true` 热加载** — 逐字节校验的 ASAR 重打包仅执行一次，后续安装或更新插件不再重打包 `app.asar`。
- **单插件故障隔离** — 每个插件都在独立错误边界内加载，单个插件异常不会影响 AionUI 本体或其他插件。
- **安全模式开关** — 在 `<userData>/aionui-plugins/` 创建空文件 `SAFE_MODE`，下次启动即可临时跳过全部插件。
- **统一配置持久化** — 启停状态保存至 `<userData>/aionui-plugins/loader-state.json`，各插件设置保存至 `<userData>/aionui-plugins/_settings/<plugin-id>.json`。

---

## 内置五大核心体验模块（`core-plugins/`）

| 模块 | 功能说明 |
|---|---|
| **`core-workspace-tree-ux`** | 工作区文件树整行点击展开/折叠、工具栏**全部展开 / 全部折叠**按钮、按 `Esc` 清除搜索。 |
| **`core-aionui-normalizer`**（实验性） | 打开对话时即时读取已保存的模型与思考程度并刷新原生显示；启用后在历史列表进入原生分组前规范化路径，不改写持久化工作区元数据。不支持的宿主版本自动停用。[行为与恢复边界](../core-plugins/core-aionui-normalizer/README.md)。 |
| **`core-cli-fixes`** | 为 Codex 异步提问（`request_user_input_async`）补渲染可点击交互卡片与去重系统通知，并修复 Windows 点击通知后可靠还原、置顶并跳转回对应对话。[功能与设置说明](../core-plugins/core-cli-fixes/README.md)。 |
| **`core-safe-delete-guard`** | 删除对话时自动清理孤立的 `aionrs-sessions` 与 `session-skills/user_*/<id>`（默认移至系统回收站，或可选隔离区定期清理），安全解除 Windows NTFS 联接点不伤目标、清理未引用 Codex 索引并保留记录。 |
| **`core-slash-commands`** | 对话输入框上方原生 `/` 斜杠命令面板（`/compact`、`/compact --idle`、`/undo-compact`、`/usage`、`/status`、`/sessions`），不干扰各 CLI 原生命令。 |

---

## 三步快速安装

### 方式 A · 直接交给 AI 代理安装（最快）
直接把本仓库 GitHub 链接发给 **AionUI**、**Antigravity**、**Codex CLI** 或 **Claude Code**，并发送：
> 请帮我安装 https://github.com/bongoduck/aionui-plugin-loader：clone 到本地目录、确认 Node.js >= 20、检查安装脚本后执行 `node src/loader-cli.mjs apply`（如 AionUI 在自定义路径请附带 `--asar`），并汇报 status 结果。

### 方式 B · 手动三步安装

#### 步骤 1 · 前置要求
- 已安装 **[AionUi](https://github.com/iOfficeAI/AionUi)** 桌面应用。
- 系统 PATH 中已安装 **Node.js `>= 20`**（可通过 `node -v` 确认），**无需 `npm install`**。

#### 步骤 2 · 获取项目
```bash
git clone https://github.com/bongoduck/aionui-plugin-loader.git
cd aionui-plugin-loader
```
*（或直接从 **Releases** / **Code → Download ZIP** 下载并解压。）*

#### 步骤 3 · 安装并重启 AionUI
- **Windows 一键安装**：双击 `scripts/APPLY.cmd`（逐字节校验 `app.asar`、安装底座与五大核心模块并重启 AionUI）；查看状态 `scripts/STATUS.cmd`、干净卸载 `scripts/UNINSTALL.cmd`。
- **跨平台命令行（Windows / macOS / Linux）**：
```bash
node src/loader-cli.mjs apply
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs status
node src/loader-cli.mjs uninstall
```

> [!TIP]
> **AionUI 升级后**：本体更新会覆盖 `app.asar`，重新运行一次 `APPLY.cmd`（或 `node src/loader-cli.mjs apply`）即可重新接入底座，所有已装插件与配置完整保留。

---

## 支持平台

| 平台 | 状态 | 说明 |
|---|---|---|
| **Windows 11 (x64)** | 已实机验证 | 支持标准版与便携版 AionUI 2.2.2，内置写入权限检测 |
| **macOS** | 实验性支持 | 修补 `app.asar` 后自动执行 ad-hoc `codesign` |
| **Linux** | 实验性支持 | 自动检测 `/opt/AionUi` 并支持 `--asar` 自定义路径 |

---

## 常见问题与进阶配置

<details>
<summary><strong>进阶 CLI 参数与自定义路径</strong></summary>

```bash
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs apply --asar "/path/to/AionUi/resources/app.asar"
node src/loader-cli.mjs apply --user-data "/path/to/userData" --no-relaunch
node src/loader-cli.mjs install-plugin "/path/to/plugin-folder"
node src/loader-cli.mjs uninstall-plugin "<plugin-id>"
```
也支持环境变量 `AIONUI_ASAR` 或 `AIONUI_USER_DATA`。

</details>

<details>
<summary><strong>紧急跳过所有插件（Safe Mode）</strong></summary>

若第三方插件导致启动异常，在 `<userData>/aionui-plugins/` 创建空文件 `SAFE_MODE` 后重启 AionUI 即可安全绕过所有插件，排查后删除该文件即可恢复。

</details>

<details>
<summary><strong>Windows 权限与 Program Files 目录</strong></summary>

若 AionUI 安装在 `C:\Program Files\`，请以管理员身份运行 `APPLY.cmd`。全部脚本均为纯 Node.js 与 `.cmd` 源码，无黑箱二进制文件。

</details>

---

## 同系列开源生态

| 仓库 | 定位 | 亮点 |
|---|---|---|
| **`aionui-plugin-loader`** *(当前仓库)* | 核心底座 | 兼容 `sandbox: true` 热加载底座 + 文件树增强、安全删除保护、对话内 `/` 斜杠命令 |
| [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) | 额度监控 | 实时多供应商 AI 额度侧边栏、单页自适应高度、今日重置高亮、拖拽排序、13 种语言 |
| [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) | 主控中心 | 原生全画布主控页：本地 Ollama GPU 管理、流式工作台、活跃对话与任务、一键更新、插件与安全删除管理、13 种语言 + RTL |

---

## 许可证

本项目基于 [Apache License 2.0 (Apache-2.0)](../LICENSE) 开源许可。
