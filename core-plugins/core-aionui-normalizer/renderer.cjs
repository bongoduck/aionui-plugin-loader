"use strict";

// Runs in the existing renderer module graph, never wraps fetch/WebSocket or reads credentials.
async function readOpenedConversation(shared, id, stillCurrent) {
  if (!stillCurrent()) return { ok: false, code: "STALE_NAVIGATION" };
  const conversation = await shared.H.get.invoke({ id });
  if (!stillCurrent()) return { ok: false, code: "STALE_NAVIGATION" };
  if (!conversation || !["acp", "antigravity"].includes(conversation.type) || conversation.extra?.team_id || conversation.extra?.teamId) {
    return { ok: false, code: "UNSUPPORTED_CONVERSATION" };
  }
  const extra = conversation.extra || {};
  const model = extra.current_model_id;
  const thoughtLevel = extra.thought_level ?? extra.reasoning_effort;
  return { ok: true, workspace: typeof extra.workspace === "string" ? extra.workspace : "",
    settings: {
      model: typeof model === "string" && /^[a-z0-9][a-z0-9._:/+ -]{0,159}$/i.test(model) ? model : null,
      thoughtLevel: typeof thoughtLevel === "string" && /^[a-z0-9_-]{1,32}$/i.test(thoughtLevel) ? thoughtLevel : null,
    } };
}

async function synchronizeOpenedConversation(shared, id, plan, stillCurrent, applyConversationSettings) {
  const result = { ok: true, workspaceChanged: false, modelRefreshed: false, source: "unavailable" };
  if (!stillCurrent()) return { ok: false, code: "STALE_NAVIGATION" };
  if (!plan.refreshModel || !stillCurrent()) return result;
  try {
    const settings = plan.settings;
    if (!settings?.model) return { ...result, code: "NO_CONVERSATION_MODEL" };
    let applied;
    // One conversation read, followed by an in-place native selector refresh.
    // No runtime-start, model-set or effort-set request is needed.
    await shared.K(["acp-config-options", id], current => {
      if (!stillCurrent()) return current;
      applied = applyConversationSettings(current, settings);
      return applied.options;
    }, { revalidate: false });
    if (!stillCurrent()) return { ...result, code: "STALE_NAVIGATION" };
    if (!applied) return { ...result, code: "CACHE_UPDATE_UNAVAILABLE" };
    let displayObserved = null;
    if (typeof document !== "undefined" && typeof requestAnimationFrame === "function") {
      await new Promise(resolve => {
        let done = false;
        const finish = () => { if (!done) { done = true; clearTimeout(timeout); resolve(); } };
        const timeout = setTimeout(finish, 500);
        requestAnimationFrame(() => requestAnimationFrame(finish));
      });
      if (!stillCurrent()) return { ...result, code: "STALE_NAVIGATION" };
      const header = document.querySelector(".header-model-btn");
      const normalize = value => String(value || "").toLowerCase().replace(/[\s·_()\-]/g, "");
      const visible = normalize(header?.textContent);
      const effortMatches = applied.effortLabel ? visible.includes(normalize(applied.effortLabel)) : visible === normalize(applied.modelLabel);
      displayObserved = Boolean(header && visible.includes(normalize(applied.modelLabel)) && effortMatches);
    }
    return { ...result, modelRefreshed: true, model: settings.model, source: "conversation-settings",
      thoughtLevel: settings.thoughtLevel, thoughtLevelSource: settings.thoughtLevel ? "conversation-settings" : "unavailable", displayObserved,
      ...(displayObserved === false ? { code: "DISPLAY_NOT_CONFIRMED" } : {}) };
  } catch { return { ...result, code: "SELECTOR_REFRESH_UNAVAILABLE" }; }
}

// Project only history-list responses before the native store/grouping sees them.
// Never change persisted workspace metadata or globally wrap transport functions.
function configureWorkspaceProjection(shared, _id, enabled, projectHistory, normalizePath) {
  const port = shared.eq?.getUserConversations;
  const bus = shared.o;
  if (!port || typeof port.invoke !== "function" || typeof bus?.emit !== "function") {
    return { ok: !enabled, code: enabled ? "UNSUPPORTED_HISTORY_ADAPTER" : "DISABLED", historyProjection: false };
  }
  const key = Symbol.for("aionui.normalizer.history-projection");
  const old = port[key];
  if (!enabled) {
    if (old) {
      old.enabled = false;
      if (port.invoke === old.wrapper) { port.invoke = old.original; delete port[key]; }
      bus.emit("chat.history.refresh");
    }
    return { ok: true, historyProjection: false };
  }
  if (old) {
    if (port.invoke !== old.wrapper) return { ok: false, code: "HISTORY_ADAPTER_CONFLICT", historyProjection: false };
    old.enabled = true;
    return { ok: true, historyProjection: true };
  }
  const state = { enabled: true, original: port.invoke, wrapper: null };
  state.wrapper = async function (...args) {
    const payload = await state.original.apply(this, args);
    return state.enabled ? projectHistory(payload, normalizePath) : payload;
  };
  Object.defineProperty(port, key, { value: state, configurable: true });
  port.invoke = state.wrapper;
  bus.emit("chat.history.refresh");
  return { ok: true, historyProjection: true };
}

module.exports = { readOpenedConversation, synchronizeOpenedConversation, configureWorkspaceProjection };
