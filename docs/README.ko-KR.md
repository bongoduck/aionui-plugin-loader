<div align="center">

# AionUI Plugin Loader

**[AionUi](https://github.com/iOfficeAI/AionUi)를 위한 무의존성·샌드박스 호환 핫로드 플러그인 런타임**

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
  <strong>한국어</strong> ·
  <a href="README.ru-RU.md">Русский</a> ·
  <a href="README.de-DE.md">Deutsch</a> ·
  <a href="README.es-ES.md">Español</a>
</p>

<br>

<img src="assets/preview.svg" alt="AionUI Plugin Loader" width="900">

</div>

<br>

`app.asar` 패치는 **단 한 번만** 실행하세요. 이후에는 Electron 기본 `sandbox: true` 보안을 유지한 채 `<userData>/aionui-plugins/` 폴더에서 플러그인을 자유롭게 설치·전환·업데이트할 수 있습니다.

> [!IMPORTANT]
> **보안 우선**: 플러그인 preload 코드는 Electron 메인 프로세스에서 번들되어 `senderFrame` 검증 IPC로 전달됩니다. `sandbox: true`를 해제하지 않으며 외부 `npm` 의존성이 전혀 없습니다.

---

## 핵심 기능

- **`sandbox: true` 호환 핫 로딩** — 바이트 검증 ASAR 리팩은 최초 1회만 수행되며 이후 플러그인 업데이트는 `app.asar`를 건드리지 않습니다.
- **플러그인별 장애 격리** — 개별 오류 경계로 격리되어 플러그인 오류가 AionUI 본체를 멈추지 않습니다.
- **세이프 모드 킬스위치** — `<userData>/aionui-plugins/`에 빈 `SAFE_MODE` 파일을 두면 다음 실행 시 모든 플러그인을 건너뜁니다.
- **통합 설정 저장소** — 활성화 상태는 `loader-state.json`, 플러그인별 설정은 `_settings/<plugin-id>.json`에 저장됩니다.

---

## 내장 핵심 모듈 (`core-plugins/`)

| 모듈 | 설명 |
|---|---|
| **`core-workspace-tree-ux`** | 파일 트리 전체 행 클릭, **모두 펼치기 / 접기** 버튼, `Esc` 검색 초기화. |
| **`core-aionui-normalizer`** *(실험적)* | 대화 열기 시 저장된 모델/사고 수준 표시를 즉시 갱신하고, 선택적으로 기록 목록 그룹화 전 경로 표기를 정규화합니다(저장 메타데이터 미변경). 미지원 빌드는 안전 차단. [자세히](../core-plugins/core-aionui-normalizer/README.md) |
| **`core-cli-fixes`** | Codex 비동기 질문(`request_user_input_async`) 클릭형 대화 카드 및 중복 방지 시스템 알림을 제공하고, Windows 알림 클릭 시 AionUI 복원·최상단 포커스·대화 이동을 수정합니다. [자세히](../core-plugins/core-cli-fixes/README.md) |
| **`core-safe-delete-guard`** | 대화 삭제 시 고아 `aionrs-sessions` 및 `session-skills/user_*/<id>` 자동 정리(기본 휴지통 또는 격리 모드 선택), Windows NTFS 정션 안전 해제 및 미사용 Codex 인덱스 정리. |
| **`core-slash-commands`** | 채팅 입력창 위 네이티브 `/` 명령 팔레트(`/compact`, `/usage`, `/status`, `/sessions` 등) 제공. |

---

## 3단계 빠른 설치

### 방법 A · AI 에이전트에게 맡겨 자동 설치 (가장 빠름)
이 저장소 GitHub URL을 **AionUI**, **Antigravity**, **Codex CLI** 또는 **Claude Code**에 붙여넣고 아래처럼 요청하세요:
> https://github.com/bongoduck/aionui-plugin-loader 를 이 PC에 설치해 줘. 로컬에 clone하고 Node.js >= 20 확인 후 설치 스크립트를 점검한 다음 `node src/loader-cli.mjs apply` 를 실행하고(사용자 지정 경로면 `--asar` 전달) status 결과를 알려 줘.

### 방법 B · 수동 3단계 설치

#### 1단계 · 사전 요구 사항
- **[AionUi](https://github.com/iOfficeAI/AionUi)** 데스크톱 앱이 설치되어 있어야 합니다.
- **Node.js `>= 20`** 이 PATH에 설정되어 있어야 합니다(`node -v` 확인). `npm install` 불필요.

#### 2단계 · 저장소 내려받기
```bash
git clone https://github.com/bongoduck/aionui-plugin-loader.git
cd aionui-plugin-loader
```
*(또는 **Releases** / **Code → Download ZIP**에서 압축을 내려받아 풀 수 있습니다.)*

#### 3단계 · 설치 및 AionUI 재시작
- **Windows (원클릭)**: `scripts/APPLY.cmd` 더블 클릭(로더 + 5대 핵심 모듈 설치 및 AionUI 재시작). 상태 확인: `scripts/STATUS.cmd`, 제거: `scripts/UNINSTALL.cmd`.
- **크로스 플랫폼 CLI (Windows / macOS / Linux)**: 
```bash
node src/loader-cli.mjs apply
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs status
node src/loader-cli.mjs uninstall
```

> [!TIP]
> **AionUI 업데이트 후**: 본체 업데이트 뒤 `APPLY.cmd`(또는 `node src/loader-cli.mjs apply`)를 한 번만 다시 실행하면 모든 플러그인과 설정이 그대로 복원됩니다.

---

## 지원 플랫폼

| 플랫폼 | 상태 | 비고 |
|---|---|---|
| **Windows 11 (x64)** | 검증 완료 | 표준 및 포터블 AionUI 2.2.2 검증 완료(쓰기 권한 검사 포함) |
| **macOS** | 실험적 지원 | `app.asar` 패치 후 ad-hoc `codesign` 자동 수행 |
| **Linux** | 실험적 지원 | `/opt/AionUi` 자동 감지 및 `--asar` 경로 지정 지원 |

---

## FAQ 및 문제 해결

<details>
<summary><strong>고급 CLI 옵션 및 사용자 지정 경로</strong></summary>

```bash
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs apply --asar "/path/to/AionUi/resources/app.asar"
node src/loader-cli.mjs apply --user-data "/path/to/userData" --no-relaunch
```

</details>

<details>
<summary><strong>긴급 우회 (Safe Mode)</strong></summary>

플러그인 충돌 시 `<userData>/aionui-plugins/SAFE_MODE` 빈 파일을 생성하고 AionUI를 재시작하세요. 설정을 유지한 채 모든 플러그인이 비활성화됩니다.

</details>

<details>
<summary><strong>Windows 권한 문제</strong></summary>

`C:\Program Files\` 경로에 설치된 경우 `APPLY.cmd`를 관리자 권한으로 실행하세요.

</details>

---

## 동일 생태계 저장소

| 저장소 | 역할 | 주요 기능 |
|---|---|---|
| **`aionui-plugin-loader`** *(현재 저장소)* | 코어 런타임 | `sandbox: true` 호환 핫 로더 + 파일 트리 UX, 안전 삭제 가드, `/` 슬래시 명령 |
| [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) | 할당량 모니터 | 실시간 멀티 프로바이더 AI 할당량 사이드바, 자동 높이, 오늘 리셋 강조, 드래그 정렬, 13개 언어 |
| [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) | 미션 컨트롤 | 네이티브 통합 허브: 로컬 Ollama GPU 관리, 스트리밍 워크벤치, 대화/작업, 원클릭 업데이트, 플러그인 및 안전 삭제 관리, 13개 언어 + RTL |

---

## 라이선스

[Apache License 2.0 (Apache-2.0)](../LICENSE) 라이선스를 따릅니다.
