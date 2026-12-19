# Conversation Normalizer (experimental)

Apache-2.0. Optional desktop adapter; no host archive repacking, credentials, global transport interception or direct database writes.

## Behavior

- Conversation route events request refresh on the next task rather than waiting a fixed 700 ms. A slow reply from a previous route does not block the newly opened conversation; stale replies remain guarded. Mutation-only fallback retains a short debounce and transient errors have bounded retries. Host-module signatures are cached while file size/mtime stay unchanged, and revalidated if assets change. Private `durationMs` records only the main synchronization duration, not end-to-end desktop latency.
- Each conversation open reads its saved model and thought level through the host API and refreshes the existing native selector cache. Values represent saved configuration, not proof of the actual inference engine. Never invent High, assistant defaults or editable runtime choices; missing thought level removes stale effort.
- With workspace normalization enabled on Windows, wrap only the existing history-list module operation (`getUserConversations.invoke`). Every response is projected into a new list with canonical absolute Windows workspace spellings **before** the native history store/grouping uses it. Repeated list refreshes, completion events and incoming old spellings therefore use the same grouping identity. Cached projected rows remain normalized during subsequent calculations. The original response objects, conversation IDs, model fields, pagination and persisted metadata are unchanged.
- Canonicalize redundant/mixed separators, trailing separators and drive-letter case, preserving UNC roots. Do not lowercase directory names, resolve links, merge by folder basename, or normalize POSIX, relative, device or dot-segment paths. Different drives/parents remain distinct; team and non-custom workspace rows are untouched.
- This replaces the former one-time workspace metadata rewrite. It no longer calls the conversation update API for workspace repair. Existing private workspace journals from older versions are retained, not overwritten or deleted.
- Activation refreshes the existing native history event bus, without reloading the application. The adapter is idempotent; disabling restores the original operation when still owned and disables projection of in-flight results. It never overwrites another plugin's replacement.

## Compatibility and safety

This is a build-checked adapter to existing renderer module exports, **not a stable public host API**. Validate expected signatures, exports, cache keys and trusted renderer origin; unfamiliar builds/conflicting adapters fail closed. No raw message stream, credentials, workspace paths or personal IDs are exported in status diagnostics. The private status file contains only whitelisted version/stage/result/model/effort/display and projection flags.

Model refresh and history projection have independent settings. Workspace projection is opt-in (off by default publicly), applies to history list responses, and does not modify files or persistent workspace settings. On unsupported platforms it stays disabled. Disabling affects future and in-flight projection; a new native history refresh restores raw display inputs.

The stock loader still loads main/preload at application startup: copying a new version does not replace running code. Never terminate/restart the application automatically. Installation-byte checks, mocked lifecycle tests and packed native grouping/formatting probes are not live desktop acceptance. Verify real grouped navigation after the user naturally restarts.

## Restore

Disable history projection to unwrap the operation and refresh the native history list; no workspace database restoration is necessary for this version. Keep any legacy private journal until older persisted corrections are accepted. Do not restore a legacy entry over newer user edits; use the normal host API after separate user confirmation, never the database directly. Test rollback scripts on disposable marked copies only.

## Development

Run the complete `npm test` suite. Tests cover repeated old-spelling input across 100 refreshes, same-name different-drive separation, immutable payloads, preserved pagination/metadata, opt-out and in-flight disable, unsupported hosts, trusted origins, navigation races, DOM readiness, bounded retries and saved model/effort display. Synthetic tests do not call live application APIs.
