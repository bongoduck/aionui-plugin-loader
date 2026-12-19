"use strict";
const { conversationIdFromUrl } = require("./normalizers.cjs");

module.exports = function init(host) {
  if (window.top !== window || window.__aionNormalizerMounted) return;
  window.__aionNormalizerMounted = true;
  let lastId = null, timer = null, epoch = 0, stopped = false;
  const enabled = () => host.getSetting("core-aionui-normalizer", "refreshModelOnOpen", true) !== false || host.getSetting("core-aionui-normalizer", "normalizeWorkspaceOnOpen", false) === true;
  async function check() {
    timer = null;
    if (stopped) return;
    const id = conversationIdFromUrl(window.location.href);
    if (!enabled() || !id) { lastId = null; epoch++; return; }
    if (id === lastId) return;
    lastId = id;
    const currentEpoch = ++epoch;
    try {
      const result = await host.ipc.invoke("core-normalizer:sync-open", id);
      if (stopped || currentEpoch !== epoch || conversationIdFromUrl(window.location.href) !== id) return;
      document.documentElement.dataset.aionNormalizerStatus = result?.code || (result?.ok ? "SYNCED" : "UNAVAILABLE");
    } catch {
      if (!stopped && currentEpoch === epoch) document.documentElement.dataset.aionNormalizerStatus = "UNAVAILABLE";
    }
  }
  const schedule = () => { if (!stopped && timer === null) timer = setTimeout(check, 700); };
  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("popstate", schedule);
  window.addEventListener("hashchange", schedule);
  const unsubscribe = host.onSettingChange?.(event => {
    if (event.id !== "core-aionui-normalizer") return;
    lastId = null;
    epoch++;
    schedule();
  });
  window.addEventListener("unload", () => {
    stopped = true;
    epoch++;
    observer.disconnect();
    clearTimeout(timer);
    window.removeEventListener("popstate", schedule);
    window.removeEventListener("hashchange", schedule);
    unsubscribe?.();
  }, { once: true });
  schedule();
};
