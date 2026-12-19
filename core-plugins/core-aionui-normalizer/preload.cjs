"use strict";
const { conversationIdFromUrl } = require("./normalizers.cjs");

module.exports = function init(host) {
  if (window.top !== window || window.__aionNormalizerMounted) return;
  window.__aionNormalizerMounted = true;
  let lastId = null, activeId = null, timer = null, epoch = 0, stopped = false, attempts = 0, observing = false, lastResult = null, inFlight = null, needsCheck = false;
  const permanent = new Set(["UNTRUSTED_ORIGIN", "INVALID_CONVERSATION", "UNSUPPORTED_CONVERSATION", "OUTDATED_RUNTIME", "DISABLED"]);
  const enabled = () => host.getSetting("core-aionui-normalizer", "refreshModelOnOpen", true) !== false || host.getSetting("core-aionui-normalizer", "normalizeWorkspaceOnOpen", false) === true;
  function renderStatus(result) {
    if (!document.documentElement) return;
    document.documentElement.dataset.aionNormalizerStatus = result?.code || (result?.modelRefreshed ? "SYNCED" : "UNAVAILABLE");
    document.documentElement.dataset.aionNormalizerThought = result?.thoughtLevel || "unknown";
    // Keep the native header layout unchanged; remove the old diagnostic badge.
    document.getElementById?.("aion-normalizer-state")?.remove();
  }
  const configureHistory = () => host.ipc.invoke("core-normalizer:configure-history").catch(() => {});
  async function check() {
    timer = null;
    if (stopped) return;
    const id = conversationIdFromUrl(window.location.href);
    if (id !== activeId) { activeId = id; lastId = null; attempts = 0; lastResult = null; epoch++; }
    if (!enabled() || !id) { lastId = null; epoch++; document.getElementById?.("aion-normalizer-state")?.remove(); return; }
    if (id === lastId) { renderStatus(lastResult); return; }
    if (inFlight?.id === id) { needsCheck = true; return; }
    attempts++;
    const currentEpoch = ++epoch;
    const call = { id, epoch: currentEpoch };
    inFlight = call;
    let result;
    try {
      result = await host.ipc.invoke("core-normalizer:sync-open", id);
      if (result?.pluginVersion !== "0.1.5") result = { ok: false, code: "OUTDATED_RUNTIME" };
    } catch {
      result = { ok: false, code: "UNAVAILABLE" };
    } finally { if (inFlight === call) inFlight = null; }
    const queued = inFlight === null && needsCheck;
    if (inFlight === null) needsCheck = false;
    if (stopped || currentEpoch !== epoch || conversationIdFromUrl(window.location.href) !== id) {
      if (!stopped) schedule(0);
      return;
    }
    lastResult = result;
    renderStatus(result);
    if ((result?.modelRefreshed && result.displayObserved !== false) || permanent.has(result?.code) || attempts >= 3) lastId = id;
    else timer = setTimeout(check, attempts === 1 ? 600 : 1500);
    if (queued) schedule();
  }
  const schedule = (delay = 120) => {
    const id = conversationIdFromUrl(window.location.href);
    if (id && id === lastId) return;
    if (inFlight?.id === id && id) { needsCheck = true; return; }
    if (!stopped && timer === null) timer = setTimeout(check, delay);
  };
  const navigate = () => {
    // A new route must not inherit the old route's debounce/retry timer or request.
    clearTimeout(timer);
    timer = null;
    schedule(0);
  };
  const observer = new MutationObserver(() => schedule());
  const start = () => {
    if (stopped || observing || !document.documentElement) return;
    observing = true;
    observer.observe(document.documentElement, { childList: true, subtree: true });
    void host.ipc.invoke("core-normalizer:report-status", { stage: "preload-ready" }).catch(() => {});
    void configureHistory();
    schedule(0);
  };
  if (document.documentElement) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
  window.addEventListener("popstate", navigate);
  window.addEventListener("hashchange", navigate);
  const unsubscribe = host.onSettingChange?.(event => {
    if (event.id !== "core-aionui-normalizer") return;
    void configureHistory();
    lastId = null;
    attempts = 0;
    epoch++;
    navigate();
  });
  window.addEventListener("unload", () => {
    stopped = true;
    epoch++;
    observer.disconnect();
    document.removeEventListener("DOMContentLoaded", start);
    clearTimeout(timer);
    window.removeEventListener("popstate", navigate);
    window.removeEventListener("hashchange", navigate);
    unsubscribe?.();
  }, { once: true });
};
