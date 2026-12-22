<div align="center">

# AionUI Plugin Loader

**[AionUi](https://github.com/iOfficeAI/AionUi) 向けゼロ依存・サンドボックス対応ホットロード基盤**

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
  <strong>日本語</strong> ·
  <a href="README.ko-KR.md">한국어</a> ·
  <a href="README.ru-RU.md">Русский</a> ·
  <a href="README.de-DE.md">Deutsch</a> ·
  <a href="README.es-ES.md">Español</a>
</p>

<br>

<img src="assets/preview.svg" alt="AionUI Plugin Loader" width="900">

</div>

<br>

`app.asar` への適用は**初回 1 回だけ**。以後は Electron 標準の `sandbox: true` を維持したまま `<userData>/aionui-plugins/` からプラグインを追加・切替・更新できます。

> [!IMPORTANT]
> **セキュリティ重視**：preload スクリプトは Electron メインプロセスでバンドルし、`senderFrame` 検証済み IPC で配信。`sandbox: true` は無効化せず、外部 `npm` 依存もゼロです。

---

## 主な機能

- **`sandbox: true` 対応ホットロード** — バイト単位検証付き ASAR 再パックは初回のみ。以降のプラグイン更新では `app.asar` を触りません。
- **プラグイン単位の障害分離** — 各プラグインを独立したエラー境界で読み込み、異常時も AionUI 本体を止めません。
- **セーフモード** — `<userData>/aionui-plugins/` に空の `SAFE_MODE` ファイルを作成すると次回起動時に全プラグインをスキップします。
- **統合設定ストア** — 有効／無効は `loader-state.json`、各プラグイン設定は `_settings/<plugin-id>.json` に保存されます。

---

## 標準コアモジュール（`core-plugins/`）

| モジュール | 機能概要 |
|---|---|
| **`core-workspace-tree-ux`** | ファイルツリー行全体クリック、**すべて展開／折りたたみ**ボタン、`Esc` での検索クリア。 |
| **`core-aionui-normalizer`** *(実験的)* | 会話を開いた直後に保存済みモデル／思考レベル表示を更新し、任意で履歴一覧のグループ化前にパス表記を正規化（保存済みメタデータ未変更）。未対応ビルドでは安全に無効化。[詳細](../core-plugins/core-aionui-normalizer/README.md) |
| **`core-cli-fixes`** | Codex 非同期質問（`request_user_input_async`）のクリック可能な対話カードと重複排除通知を描画し、Windows 通知クリック時の AionUI 復元・前面化・会話ジャンプを修正。[詳細](../core-plugins/core-cli-fixes/README.md) |
| **`core-safe-delete-guard`** | 会話削除時に孤立した `aionrs-sessions` と `session-skills/user_*/<id>` を自動整理（標準はごみ箱、隔離モード選択可）。Windows NTFS ジャンクションを安全に解除し、未使用 Codex 索引も整理します。 |
| **`core-slash-commands`** | チャット入力欄上にネイティブ `/` コマンドパレット（`/compact`、`/usage`、`/status`、`/sessions` 等）を追加。 |

---

## 3ステップ クイックスタート

### 方法 A · AI エージェントに任せて自動インストール（最速）
このリポジトリの URL を **AionUI** / **Antigravity** / **Codex CLI** / **Claude Code** に貼り付けて次を送信してください：
> https://github.com/bongoduck/aionui-plugin-loader をこのマシンにインストールしてください。ローカルに clone し、Node.js >= 20 を確認、スクリプトを確認後に `node src/loader-cli.mjs apply` を実行し（カスタム配置なら `--asar` を指定）、status 結果を報告してください。

### 方法 B · 手動 3 ステップ導入

#### ステップ 1 · 前提条件
- **[AionUi](https://github.com/iOfficeAI/AionUi)** デスクトップアプリがインストール済みであること。
- **Node.js `>= 20`** が PATH にあること（`node -v` で確認）。`npm install` 不要。

#### ステップ 2 · リポジトリ取得
```bash
git clone https://github.com/bongoduck/aionui-plugin-loader.git
cd aionui-plugin-loader
```
*（または **Releases** / **Code → Download ZIP** から ZIP を展開してください。）*

#### ステップ 3 · インストール＆AionUI 再起動
- **Windows（ワンクリック）**：`scripts/APPLY.cmd` をダブルクリック（ローダーと 5 コアモジュールを導入して AionUI を再起動）。状態確認：`scripts/STATUS.cmd`、削除：`scripts/UNINSTALL.cmd`。
- **クロスプラットフォーム CLI（Windows / macOS / Linux）**：
```bash
node src/loader-cli.mjs apply
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs status
node src/loader-cli.mjs uninstall
```

> [!TIP]
> **AionUI 本体アップデート後**：`APPLY.cmd`（または `node src/loader-cli.mjs apply`）を 1 回再実行するだけで再接続でき、全プラグインと設定は保持されます。

---

## 対応プラットフォーム

| プラットフォーム | ステータス | 備考 |
|---|---|---|
| **Windows 11 (x64)** | 検証済み | 標準／ポータブル版 AionUI 2.2.2 で動作確認済み（書き込み権限チェック付） |
| **macOS** | 実験的サポート | `app.asar` 更新後に ad-hoc `codesign` を自動実行 |
| **Linux** | 実験的サポート | `/opt/AionUi` 自動検出および `--asar` 指定に対応 |

---

## FAQ・トラブルシューティング

<details>
<summary><strong>高度な CLI オプションとカスタムパス</strong></summary>

```bash
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs apply --asar "/path/to/AionUi/resources/app.asar"
node src/loader-cli.mjs apply --user-data "/path/to/userData" --no-relaunch
```

</details>

<details>
<summary><strong>緊急バイパス（Safe Mode）</strong></summary>

起動問題が発生した場合は `<userData>/aionui-plugins/SAFE_MODE`（空ファイル）を作成して再起動してください。設定を消さずに全プラグインを停止できます。

</details>

<details>
<summary><strong>Windows 権限エラーの対処</strong></summary>

`C:\Program Files\` 配下にインストールされている場合は `APPLY.cmd` を管理者として実行してください。

</details>

---

## コンパニオン・エコシステム

| リポジトリ | 役割 | 主な機能 |
|---|---|---|
| **`aionui-plugin-loader`** *(本リポジトリ)* | コア基盤 | `sandbox: true` 対応ホットローダー＋ツリー UX・安全削除・`/` スラッシュコマンド |
| [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) | クォータ監視 | マルチプロバイダ AI クォータサイドバー、自動高さ調整、当日リセット強調、ドラッグ並び替え、13 言語 |
| [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) | ミッションコントロール | ネイティブ統合ハブ：ローカル Ollama GPU 管理、ストリーミング作業台、会話＆タスク、ワンクリック更新、プラグイン＆安全削除管理、13 言語＋RTL |

---

## ライセンス

[Apache License 2.0 (Apache-2.0)](../LICENSE) の下でライセンスされています。
