<div align="center">

# AionUI Plugin Loader

**Runtime de plugins hot-loadable sin dependencias y compatible con sandbox para [AionUi](https://github.com/iOfficeAI/AionUi)**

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
  <a href="README.ru-RU.md">Русский</a> ·
  <a href="README.de-DE.md">Deutsch</a> ·
  <strong>Español</strong>
</p>

<br>

<img src="assets/preview.svg" alt="AionUI Plugin Loader" width="900">

</div>

<br>

Parchea `app.asar` **una sola vez** y después instala, activa, configura o actualiza plugins directamente en `<userData>/aionui-plugins/` manteniendo intacto `sandbox: true` de Electron.

> [!IMPORTANT]
> **Seguridad ante todo**: el código preload se empaqueta en el proceso principal de Electron y se entrega vía IPC con validación `senderFrame`. Sin desactivar `sandbox: true` y con cero dependencias `npm`.

---

## Características

- **Hot-loading seguro con `sandbox: true`** — Parche único verificado byte a byte; las futuras actualizaciones de plugins no vuelven a reempaquetar `app.asar`.
- **Aislamiento de fallos** — Cada plugin se carga en su propio límite de error sin bloquear AionUI.
- **Modo seguro (Safe Mode)** — Crea un archivo vacío `SAFE_MODE` en `<userData>/aionui-plugins/` para omitir todos los plugins al iniciar.
- **Configuración unificada** — El estado se guarda en `loader-state.json` y las preferencias por plugin en `_settings/<plugin-id>.json`.

---

## Módulos integrados (`core-plugins/`)

| Módulo | Descripción |
|---|---|
| **`core-workspace-tree-ux`** | Clic en fila completa en el árbol de archivos, botones **Expandir / Contraer todo** y `Esc` para limpiar búsqueda. |
| **`core-aionui-normalizer`** *(experimental)* | Actualiza la visualización del modelo/esfuerzo guardado al abrir un chat y normaliza opcionalmente rutas en el historial antes de agrupar sin alterar metadatos persistidos. [Detalles](../core-plugins/core-aionui-normalizer/README.md) |
| **`core-cli-fixes`** | Renderiza tarjetas interactivas y notificaciones deduplicadas para preguntas asíncronas de Codex (`request_user_input_async`), y corrige los clics en notificaciones de Windows para restaurar, traer al frente y abrir la conversación en AionUI. [Detalles](../core-plugins/core-cli-fixes/README.md) |
| **`core-safe-delete-guard`** | Limpia `aionrs-sessions` y `session-skills/user_*/<id>` huérfanos al borrar chats (Papelera por defecto o Cuarentena), desvincula junctions NTFS de Windows con seguridad, limpia índices Codex sin uso y mantiene registro. |
| **`core-slash-commands`** | Paleta nativa `/` sobre la caja de chat (`/compact`, `/usage`, `/status`, `/sessions`) sin interferir con comandos CLI nativos. |

---

## Inicio rápido en 3 pasos

### Opción A · Deja que tu agente de IA lo instale (más rápido)
Pega la URL de este repositorio en **AionUI**, **Antigravity**, **Codex CLI** o **Claude Code** y envía:
> Instala https://github.com/bongoduck/aionui-plugin-loader en este equipo: clónalo localmente, verifica Node.js >= 20, revisa el script, ejecuta `node src/loader-cli.mjs apply` (añadiendo `--asar` si AionUI está en una ruta personalizada) y muestra el resultado de status.

### Opción B · Instalación manual en 3 pasos

#### Paso 1 · Requisitos previos
- Aplicación de escritorio **[AionUi](https://github.com/iOfficeAI/AionUi)** instalada.
- **Node.js `>= 20`** disponible en PATH (verificar con `node -v`). No requiere `npm install`.

#### Paso 2 · Obtener el repositorio
```bash
git clone https://github.com/bongoduck/aionui-plugin-loader.git
cd aionui-plugin-loader
```
*(O descarga y descomprime el ZIP desde **Releases** / **Code → Download ZIP**.)*

#### Paso 3 · Instalar y reiniciar AionUI
- **Windows (1 clic)**: Doble clic en `scripts/APPLY.cmd` (instala el cargador + 5 módulos integrados y reinicia AionUI). Estado: `scripts/STATUS.cmd`, desinstalar: `scripts/UNINSTALL.cmd`.
- **CLI multiplataforma (Windows / macOS / Linux)**: 
```bash
node src/loader-cli.mjs apply
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs status
node src/loader-cli.mjs uninstall
```

> [!TIP]
> **Tras actualizar AionUI**: ejecuta `APPLY.cmd` (o `node src/loader-cli.mjs apply`) una vez para reconectar el cargador; tus plugins y ajustes permanecen intactos.

---

## Plataformas compatibles

| Plataforma | Estado | Notas |
|---|---|---|
| **Windows 11 (x64)** | Verificado | Probado en AionUI 2.2.2 (estándar y portable, incluye control de permisos) |
| **macOS** | Experimental | Incluye firma ad-hoc `codesign` tras parchear `app.asar` |
| **Linux** | Experimental | Detecta `/opt/AionUi` y admite `--asar` personalizado |

---

## Preguntas frecuentes y solución de problemas

<details>
<summary><strong>Opciones CLI avanzadas y rutas personalizadas</strong></summary>

```bash
node src/loader-cli.mjs apply --no-core
node src/loader-cli.mjs apply --asar "/path/to/AionUi/resources/app.asar"
node src/loader-cli.mjs apply --user-data "/path/to/userData" --no-relaunch
```

</details>

<details>
<summary><strong>Omisión de emergencia (Safe Mode)</strong></summary>

Crea el archivo vacío `<userData>/aionui-plugins/SAFE_MODE` y reinicia AionUI para omitir todos los plugins sin perder configuraciones.

</details>

<details>
<summary><strong>Permisos en Program Files (Windows)</strong></summary>

Si AionUI está instalado en `C:\Program Files\`, ejecuta `APPLY.cmd` como administrador.

</details>

---

## Ecosistema complementario

| Repositorio | Rol | Destacado |
|---|---|---|
| **`aionui-plugin-loader`** *(este repo)* | Runtime base | Hot-loader compatible con `sandbox: true` + árbol de archivos, Safe Delete Guard y comandos `/` |
| [`aionui-quota-sidebar`](https://github.com/bongoduck/aionui-quota-sidebar) | Monitor de cuotas | Barra lateral multi-proveedor en tiempo real, altura automática, resaltado de reinicio hoy, reordenación por arrastre, 13 idiomas |
| [`aionui-mission-control`](https://github.com/bongoduck/aionui-mission-control) | Centro de control | Hub nativo completo: Ollama GPU, banco de trabajo streaming, chats y tareas, actualizador CLI en 1 clic, gestor de plugins y Safe Delete, 13 idiomas + RTL |

---

## Licencia

Licenciado bajo [Apache License 2.0 (Apache-2.0)](../LICENSE).
