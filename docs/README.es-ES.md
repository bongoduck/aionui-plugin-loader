# AionUI Plugin Loader

[English](../README.md) | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja-JP.md) | [한국어](README.ko-KR.md) | [Русский](README.ru-RU.md) | [Deutsch](README.de-DE.md) | **Español**

Entorno de ejecución ligero y sin dependencias para cargar complementos en caliente en [AionUi](https://github.com/iOfficeAI/AionUi).

Parchea `app.asar` una sola vez y gestiona complementos directamente desde `<userData>/aionui-plugins/` manteniendo intacto el modo `sandbox: true` de Electron.

![Resumen de AionUI Plugin Loader](assets/preview.svg)

## Características

- **Carga en caliente compatible con `sandbox: true`**: empaqueta scripts preload en el proceso principal mediante IPC.
- **Aislamiento de fallos**: un error en un complemento no afecta a AionUI ni a otros complementos.
- **Modo seguro**: crea un archivo vacío `SAFE_MODE` en `<userData>/aionui-plugins/` para desactivar todos los complementos temporalmente.
- **Ajustes unificados**: guarda el estado y preferencias de `manifest.json` automáticamente.

## Módulos principales incluidos (`core-plugins/`)

| Módulo | Función |
|---|---|
| **`core-workspace-tree-ux`** | Clic en toda la fila de carpeta, botones Expandir/Contraer todo y `Esc` para limpiar la búsqueda. |
| **`core-safe-delete-guard`** | Limpia archivos de sesión huérfanos al borrar chats (Papelera o Cuarentena, seguro con junctions NTFS). |
| **`core-slash-commands`** | Paleta nativa de comandos `/` sobre la caja de texto del chat (`/compact`, `/usage`, `/status`, `/sessions`). |

## Inicio rápido (Node.js >= 20, sin `npm install`)

- Windows: doble clic en `scripts/APPLY.cmd` (`STATUS.cmd` / `UNINSTALL.cmd`).
- CLI: `node src/loader-cli.mjs apply` / `status` / `uninstall`

## Complementos relacionados

- [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) — Barra lateral de cuotas de IA multiproveedor (13 idiomas)
- [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) — Mission Control nativo (Ollama, mesa de trabajo en streaming, actualizador CLI en un clic y centro de extensiones)

## Licencia

[MIT](../LICENSE)
