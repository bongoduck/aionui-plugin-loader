# AionUI Plugin Loader

[English](../README.md) | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md) | **日本語** | [한국어](README.ko-KR.md) | [Русский](README.ru-RU.md) | [Deutsch](README.de-DE.md) | [Español](README.es-ES.md)

[AionUi](https://github.com/iOfficeAI/AionUi) 向けの軽量・ゼロ依存ホットロードプラグインランタイムです。

`app.asar` へのパッチは一度だけで済み、以降は `<userData>/aionui-plugins/` フォルダから Electron 標準の `sandbox: true` を維持したままプラグインを追加・切替・更新できます。

![AionUI Plugin Loader 概要](assets/preview.svg)

## 主な機能

- **サンドボックス対応ホットロード**：メインプロセス側で preload をバンドルし IPC 経由で読み込むため、`sandbox: true` を無効化しません。
- **プラグイン単位の障害分離**：1 つのプラグインでエラーが発生しても AionUI 本体や他プラグインへ波及しません。
- **セーフモード**：`<userData>/aionui-plugins/` に空の `SAFE_MODE` ファイルを置くだけで全プラグインを一時停止できます。
- **統合設定ストア**：有効状態と `manifest.json` 設定を `loader-settings.json` に自動保存します。

## 同梱コアモジュール（`core-plugins/`）

| モジュール | 機能 |
|---|---|
| **`core-workspace-tree-ux`** | ワークスペースツリーの行全体クリック開閉、すべて展開／折りたたみボタン、`Esc` 検索クリア。 |
| **`core-safe-delete-guard`** | 会話削除時の孤立セッション整理（標準はゴミ箱移動／隔離フォルダ選択可、NTFS ジャンクション保護）。 |
| **`core-slash-commands`** | チャット入力欄上にネイティブ `/` コマンドパレット（`/compact`, `/usage`, `/status`, `/sessions` など）を表示。 |

## クイックスタート（Node.js >= 20、`npm install` 不要）

- Windows：`scripts/APPLY.cmd` をダブルクリック（`STATUS.cmd` で状態確認、`UNINSTALL.cmd` で解除）。
- CLI：`node src/loader-cli.mjs apply` / `status` / `uninstall`

## 関連プラグイン

- [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) — マルチプロバイダー AI クォータ監視サイドバー（13 言語対応）
- [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) — ネイティブ統合ミッションコントロール（Ollama 管理・ストリーミング作業台・ワンクリック更新・拡張ハブ）

## ライセンス

[MIT](../LICENSE)
