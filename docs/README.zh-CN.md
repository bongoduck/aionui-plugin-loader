# AionUI Plugin Loader

[English](../README.md) | [繁體中文](README.zh-TW.md) | **简体中文** | [日本語](README.ja-JP.md) | [한국어](README.ko-KR.md) | [Русский](README.ru-RU.md) | [Deutsch](README.de-DE.md) | [Español](README.es-ES.md)

专为 [AionUi](https://github.com/iOfficeAI/AionUi) 打造的轻量级、零外部依赖热加载插件运行时。

只需修补 `app.asar` 一次，之后即可直接在 `<userData>/aionui-plugins/` 文件夹安装、开关或升级各类社区插件，完整兼容 Electron 默认的 `sandbox: true` 安全模型。

![AionUI Plugin Loader 架构总览](assets/preview.svg)

## 核心特性

- **兼容 `sandbox: true` 热加载**：在 Electron 主进程打包插件 preload 并通过 IPC 分发，无需降低沙盒安全性。
- **单插件故障隔离**：每个插件均在独立错误边界内运行，单个插件异常不会影响 AionUI 本体或其他插件。
- **安全模式开关**：在 `<userData>/aionui-plugins/` 创建空文件 `SAFE_MODE`，即可在下次启动时临时绕过全部插件。
- **统一配置持久化**：自动保存各插件启停状态与 `manifest.json` 选项至 `<userData>/aionui-plugins/_settings/loader-settings.json`。

## 内置三大核心体验模块（`core-plugins/`）

| 模块 | 功能说明 |
|---|---|
| **`core-workspace-tree-ux`** | 工作区文件树整行点击展开／折叠、一键全部展开／折叠按钮、`Esc` 清空筛选。 |
| **`core-safe-delete-guard`** | 删除会话时自动清理孤立会话文件（默认移入系统回收站，可选隔离区定期清理），安全处理 Windows NTFS 联接点并记录台账。 |
| **`core-slash-commands`** | 在聊天输入框上方提供原生 `/` 斜杠命令面板（`/compact`、`/compact --idle`、`/undo-compact`、`/usage`、`/status`、`/sessions`），不干扰其他 CLI 原生命令。 |

## 快速安装（Node.js >= 20，无需 `npm install`）

### Windows
- 双击 `scripts/APPLY.cmd` 安装底座与核心模块（逐字节校验并自动重启 AionUI）。
- 双击 `scripts/STATUS.cmd` 查看当前已加载插件。
- 双击 `scripts/UNINSTALL.cmd` 干净卸载底座修补。

### 跨平台命令行（Windows / macOS / Linux）
```bash
node src/loader-cli.mjs apply
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs status
node src/loader-cli.mjs uninstall
```

## 同系列插件

- [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) — 实时多供应商 AI 额度侧边栏（按供应商自适应高度、今日重置高亮、拖拽排序、13 种语言）。
- [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) — 原生风格主控中心（本地 Ollama 管理、流式工作台、活跃会话与任务、一键 CLI 更新、插件管理与扩展浏览）。

## 开源协议

[MIT](../LICENSE)
