# CLI Compatibility Fixes (`core-cli-fixes`)

Apache-2.0. Hot-loaded compatibility fixes for CLI agents inside AionUI without repacking `app.asar` or modifying `aioncore`.

## Behavior

- **Codex Async Question Cards**: Reads Codex rollout files in read-only mode to detect `AgentMessage(delivery: "async", questions: [...])` payloads and marks prompts answered once a matching `UserMessage` arrives. Renders clickable interactive question cards above the chat input inside Electron's `sandbox: true` renderer, supporting either **Auto-send** or **Fill input only** mode.
- **Codex Async Question Notifications**: Emits deduplicated OS notifications keyed by `conversationId:questionId` when new async questions arrive (including while the window is hidden or in the background), with a 90-second startup window guard so older unanswered prompts do not spam on launch. Clicking a notification restores AionUI and navigates directly to the originating conversation.
- **Windows Notification Click Foreground Fix**: Keeps strong references to active Electron `Notification` instances until close/failure/TTL so click listeners are not garbage-collected prematurely, selects the primary application window (skipping DevTools and hidden helper windows), and applies the Win32 foreground sequence (`setAlwaysOnTop` → `restore` → `show` → `moveTop` → `app.focus({ steal: true })` → `focus` → release `alwaysOnTop`) for both main-process notifications and renderer `window.Notification` proxy calls.

## Settings

All options are configurable in Mission Control → Unified Plugin Settings (`_settings/core-cli-fixes.json`):

| Setting | Type | Default | Description |
|---|---|---|---|
| `renderCodexAsyncQuestions` | `boolean` | `true` | Render clickable cards for Codex `request_user_input_async` prompts |
| `autoSubmitCodexAnswer` | `boolean` | `true` | Automatically submit the formatted answer when clicking Submit (disable to populate the input box only) |
| `notifyCodexAsyncQuestions` | `boolean` | `true` | Show an OS notification when a new Codex async question arrives |
| `fixWindowsNotificationFocus` | `boolean` | `true` | Restore and foreground the AionUI window when clicking Windows notifications |

## Compatibility & Safety

- Enforces `senderFrame` origin checks on all IPC handlers and keeps all filesystem reads strictly in Electron's main process.
- Never writes to Codex rollout files, AionUI databases, or `app.asar`.
- Run `npm test` from the repository root to execute unit and strict `sandbox: true` tests (`tests/cli-fixes.test.cjs`).
