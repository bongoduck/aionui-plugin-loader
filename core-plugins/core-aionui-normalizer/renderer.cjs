"use strict";

// Runs in the existing renderer module graph, never wraps fetch/WebSocket or reads credentials.
async function readOpenedConversation(shared, id, stillCurrent) {
  if (!stillCurrent()) return { ok: false, code: "STALE_NAVIGATION" };
  const conversation = await shared.H.get.invoke({ id });
  if (!stillCurrent()) return { ok: false, code: "STALE_NAVIGATION" };
  if (!conversation || !["acp", "antigravity"].includes(conversation.type) || conversation.extra?.team_id || conversation.extra?.teamId) {
    return { ok: false, code: "UNSUPPORTED_CONVERSATION" };
  }
  const savedThought = conversation.extra?.thought_level ?? conversation.extra?.reasoning_effort;
  return { ok: true, workspace: typeof conversation.extra?.workspace === "string" ? conversation.extra.workspace : "",
    thoughtLevel: typeof savedThought === "string" && /^[a-z0-9_-]{1,32}$/i.test(savedThought) ? savedThought : null };
}

async function synchronizeOpenedConversation(shared, id, plan, stillCurrent, selectModel, normalizeThoughtOptions) {
  const result = { ok: true, workspaceChanged: false, modelRefreshed: false, source: "unavailable" };
  if (!stillCurrent()) return { ok: false, code: "STALE_NAVIGATION" };
  if (plan.workspaceBefore !== undefined && plan.workspaceAfter !== plan.workspaceBefore) {
    const fresh = await shared.H.get.invoke({ id });
    if (!stillCurrent()) return { ok: false, code: "STALE_NAVIGATION" };
    if (fresh?.extra?.workspace !== plan.workspaceBefore) return { ok: false, code: "WORKSPACE_CHANGED_EXTERNALLY" };
    await shared.H.update.invoke({ id, updates: { extra: { workspace: plan.workspaceAfter } }, merge_extra: true });
    const verified = await shared.H.get.invoke({ id });
    if (verified?.extra?.workspace !== plan.workspaceAfter) return { ...result, ok: false, code: "WORKSPACE_VERIFY_FAILED" };
    result.workspaceChanged = true;
  }
  if (!plan.refreshModel || !stillCurrent()) return result;
  try {
    // Same host operation used by its native selector on opening a conversation.
    // It can prepare THIS conversation's CLI runtime; never creates a new conversation.
    const runtime = await shared.H.ensureRuntime.invoke({ conversation_id: id });
    if (!stillCurrent()) return { ...result, code: "STALE_NAVIGATION" };
    const model = selectModel(runtime?.config_options);
    if (!model) return { ...result, code: "NO_RUNTIME_MODEL" };
    const thought = normalizeThoughtOptions(runtime.config_options, plan.thoughtLevel,
      runtime.thought_level ?? runtime.reasoning_effort);
    // Notify the native React/SWR selector instead of replacing its DOM text.
    await shared.K(["acp-config-options", id], thought.options, { revalidate: false });
    return { ...result, modelRefreshed: true, model, source: "runtime-config",
      thoughtLevel: thought.level, thoughtLevelSource: thought.source };
  } catch { return { ...result, code: "RUNTIME_UNAVAILABLE" }; }
}

module.exports = { readOpenedConversation, synchronizeOpenedConversation };
