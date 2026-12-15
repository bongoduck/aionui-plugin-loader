# AionUI Plugin Loader

[English](../README.md) | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja-JP.md) | **한국어** | [Русский](README.ru-RU.md) | [Deutsch](README.de-DE.md) | [Español](README.es-ES.md)

[AionUi](https://github.com/iOfficeAI/AionUi)용 경량 무의존성 핫로드 플러그인 런타임입니다.

`app.asar`를 한 번만 패치하면 이후에는 `<userData>/aionui-plugins/` 폴더에서 Electron 기본 `sandbox: true` 보안을 유지한 채 플러그인을 자유롭게 설치·전환·업데이트할 수 있습니다.

![AionUI Plugin Loader 개요](assets/preview.svg)

## 주요 기능

- **샌드박스 호환 핫로드**: 메인 프로세스에서 preload 스크립트를 번들링해 IPC로 전달합니다.
- **플러그인별 오류 격리**: 한 플러그인에 오류가 발생해도 AionUI 본체나 다른 플러그인에 영향을 주지 않습니다.
- **안전 모드**: `<userData>/aionui-plugins/`에 빈 `SAFE_MODE` 파일을 생성하면 다음 실행 시 모든 플러그인을 일시 비활성화합니다.
- **통합 설정 저장소**: 플러그인 활성화 여부와 `manifest.json` 옵션을 자동 저장합니다.

## 기본 내장 코어 모듈 (`core-plugins/`)

| 모듈 | 설명 |
|---|---|
| **`core-workspace-tree-ux`** | 파일 트리 전체 행 클릭 펼침/접기, 모두 펼치기/접기 버튼, `Esc` 검색 초기화. |
| **`core-safe-delete-guard`** | 대화 삭제 시 잔여 세션 파일 정리(기본 휴지통 이동 또는 격리 폴더 선택, NTFS 정션 안전 처리). |
| **`core-slash-commands`** | 채팅 입력창 위 네이티브 `/` 슬래시 명령 팔레트(`/compact`, `/usage`, `/status`, `/sessions`). |

## 빠른 설치 (Node.js >= 20, `npm install` 불필요)

- Windows: `scripts/APPLY.cmd` 더블클릭 (`STATUS.cmd`, `UNINSTALL.cmd` 제공)
- CLI: `node src/loader-cli.mjs apply` / `status` / `uninstall`

## 함께 사용하는 플러그인

- [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) — 멀티 프로바이더 실시간 AI 할당량 사이드바 (13개 언어)
- [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) — 네이티브 미션 컨트롤 (Ollama 관리, 스트리밍 워크벤치, 원클릭 CLI 업데이트, 확장 허브)

## 라이선스

[MIT](../LICENSE)
