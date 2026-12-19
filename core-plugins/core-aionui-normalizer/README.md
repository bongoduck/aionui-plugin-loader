# Conversation Normalizer (experimental)

Apache-2.0. An optional desktop plugin; no application archive repacking, global transport interception, credential access, or direct database writes.

## Behavior

- On opening an ACP conversation, read its metadata using the existing host module.
- Refresh its model configuration using the same `ensureRuntime` operation as the native selector, then notify the native selector's SWR cache. This operation can prepare **that conversation's** CLI runtime, just as opening it normally does. It never creates a conversation or selects a different model.
- Normalize runtime reasoning/thought option aliases into the native selector's `thought_level` display category while retaining their actual option IDs and valid choices. If the runtime omits effort, a freshly read per-conversation `thought_level` is a display-only fallback with no invented editable choices. Explicit runtime values take priority. No global defaults, credentials, or inferred effort levels are used. Unknown effort stays unknown.
- On Windows hosts only, normalize unambiguous absolute Windows drive/UNC workspace spelling through the normal conversation update API (`merge_extra: true`). This is a **persisted metadata correction**, not just hiding a duplicate folder. Other metadata is retained. Existing spelling variants converge as their conversations are opened; there is no bulk migration. Other operating systems leave workspace metadata unchanged.
- Persist a private before-image journal **before** any workspace update. It contains workspace paths and conversation IDs and must never be included in a public issue, repository, or diagnostic export.
- Skip POSIX/relative/device/URL paths and paths with dot segments. Never resolve symlinks or lowercase directory names. No files are moved or deleted.

## Compatibility and boundaries

This experimental adapter uses the existing renderer module exports, **not an official stable plugin API**. It checks the module signatures, native model-cache key, export shapes, origin and currently opened conversation; unfamiliar host builds fail closed. It does not copy or modify host JavaScript. No raw event stream, message text, assistant rules, keys or environment values are exported.

The stock loader initializes main modules at application startup. Copying these files does not reload an already running main module. Allow the application to start naturally under the user's control; installers must not terminate/relaunch it automatically. Actual rendered labels and merged sidebar groups require desktop acceptance testing; unit tests alone are not that evidence.

There are separate settings for model refresh and workspace normalization. Workspace metadata changes are **opt-in and off by default** in the public manifest; enable them only with the user's permission. Disabling the features prevents subsequent operations; an already submitted host API operation is not cancelled retroactively. No model-setting endpoint is called.

## Restore

The workspace before-image journal is stored under the application's user-data directory at `aionui-normalizer/workspace-journal.json`, outside this repository. Each conversation retains its first `original` path, the latest before/after values, and an operation state. A `prepared` or `not-confirmed` entry requires inspecting the current host metadata before deciding whether restoration is necessary.

Disabling the plugin stops future normalization but does **not** automatically restore deliberately corrected workspace spellings. After user confirmation, restore only an entry whose current path still equals its recorded `after`, through the normal conversation API with `merge_extra: true`; never overwrite newer edits and never write the database directly. Keep the private journal until acceptance. Removing a newly installed plugin directory requires the user's separate deletion approval.

## Development

Run the repository's complete `npm test` suite. It includes synthetic tests for path roots/UNC/idempotence, fresh runtime values instead of stale assistant defaults, native cache notification, before-image ordering, preserved metadata, untrusted origins, navigation races, unsupported builds, disabled settings and unavailable models. No live application API is invoked by these tests.
