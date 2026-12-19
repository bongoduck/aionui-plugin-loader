"use strict";
const { normalizeWorkspacePath, conversationIdFromUrl, applyConversationSettings, projectWorkspaceHistory } = require("./normalizers.cjs");
const { readOpenedConversation, synchronizeOpenedConversation, configureWorkspaceProjection } = require("./renderer.cjs");

module.exports = function init({ appPath, userDataDir, ipcMain, isTrustedSender, getSettings, platform = process.platform } = {}) {
  const fs = require("node:fs");
  const path = require("node:path");
  const { pathToFileURL } = require("node:url");
  const rendererDir = path.join(appPath, "out", "renderer");
  const entryUrl = pathToFileURL(path.join(rendererDir, "index.html"));
  const statusPath = path.join(userDataDir, "aionui-normalizer", "status.json");
  const version = "0.1.5";
  const pending = new Set();
  let historyProjection = false;
  let cachedModule = null;

  function writeStatus(data) {
    try {
      const record = { version, recordedAt: new Date().toISOString(), stage: data.stage,
        code: data.code || null, model: data.model || null, thoughtLevel: data.thoughtLevel || null,
        thoughtLevelSource: data.thoughtLevelSource || "unavailable", displayObserved: data.displayObserved ?? null, historyProjection,
        durationMs: Number.isFinite(data.durationMs) ? data.durationMs : null };
      fs.mkdirSync(path.dirname(statusPath), { recursive: true });
      fs.writeFileSync(statusPath + ".tmp", JSON.stringify(record, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
      fs.renameSync(statusPath + ".tmp", statusPath);
    } catch { /* Diagnostics must not prevent a working synchronization. */ }
  }
  writeStatus({ stage: "main-ready" });
  ipcMain.handle("core-normalizer:report-status", (event, data) => {
    if (typeof isTrustedSender !== "function" || !isTrustedSender(event)) return { ok: false };
    if (data?.stage !== "preload-ready") return { ok: false };
    writeStatus({ stage: "preload-ready" });
    return { ok: true, pluginVersion: version };
  });

  const fileStamp = file => { const stat = fs.statSync(file); return `${stat.size}:${stat.mtimeMs}`; };
  function moduleUrl() {
    if (cachedModule) {
      try {
        if (fileStamp(cachedModule.indexPath) === cachedModule.indexStamp && fileStamp(cachedModule.runtimePath) === cachedModule.runtimeStamp) return cachedModule.url;
      } catch { /* Revalidate signatures if the host files changed or disappeared. */ }
      cachedModule = null;
    }
    const assets = path.join(rendererDir, "assets");
    const hits = fs.readdirSync(assets).filter(n => /^index-[\w-]+\.js$/.test(n)).filter(n => {
      const text = fs.readFileSync(path.join(assets, n), "utf8");
      return text.includes("Kt as H") && text.includes("Eu as K") && text.includes('aCa=(e,t)=>') && text.includes("P$ as eq") && text.includes("si as o") && text.includes("P$.getUserConversations.invoke({limit:1e4})");
    });
    const runtime = fs.readdirSync(assets).find(n => /^RuntimeSelectorPill-[\w-]+\.js$/.test(n));
    if (hits.length !== 1 || !runtime) throw new Error("UNSUPPORTED_HOST_BUILD");
    const runtimeText = fs.readFileSync(path.join(assets, runtime), "utf8");
    if (!runtimeText.includes('["acp-config-options",e]')) throw new Error("UNSUPPORTED_HOST_BUILD");
    const indexPath = path.join(assets, hits[0]), runtimePath = path.join(assets, runtime);
    cachedModule = { url: pathToFileURL(indexPath).href, indexPath, runtimePath,
      indexStamp: fileStamp(indexPath), runtimeStamp: fileStamp(runtimePath) };
    return cachedModule.url;
  }

  function validRenderer(event) {
    if (typeof isTrustedSender !== "function" || !isTrustedSender(event)) return false;
    try { const url = new URL(event.sender.getURL()); return url.protocol === "file:" && url.pathname === entryUrl.pathname; }
    catch { return false; }
  }
  async function configureHistory(event) {
    if (!validRenderer(event)) return { ok: false, code: "UNTRUSTED_ORIGIN" };
    try {
      const enabled = platform === "win32" && getSettings?.().normalizeWorkspaceOnOpen === true;
      const url = moduleUrl();
      const result = await event.sender.executeJavaScript(`(async()=>{const shared=await import(${JSON.stringify(url)});return (${configureWorkspaceProjection.toString()})(shared,null,${enabled},${projectWorkspaceHistory.toString()},${normalizeWorkspacePath.toString()});})()`);
      historyProjection = result?.historyProjection === true;
      return { ...result, pluginVersion: version };
    } catch { historyProjection = false; return { ok: false, code: "UNSUPPORTED_HISTORY_ADAPTER", pluginVersion: version }; }
  }
  ipcMain.handle("core-normalizer:configure-history", configureHistory);

  const channel = "core-normalizer:sync-open";
  const synchronize = async (event, id) => {
    if (typeof isTrustedSender !== "function" || !isTrustedSender(event)) return { ok: false, code: "UNTRUSTED_ORIGIN" };
    if (typeof id !== "string" || !/^[a-z0-9_-]{1,128}$/i.test(id)) return { ok: false, code: "INVALID_CONVERSATION" };
    try {
      const currentUrl = new URL(event.sender.getURL());
      if (currentUrl.protocol !== "file:" || currentUrl.pathname !== entryUrl.pathname || conversationIdFromUrl(currentUrl.href) !== id) {
        return { ok: false, code: "STALE_NAVIGATION" };
      }
    } catch { return { ok: false, code: "UNTRUSTED_ORIGIN" }; }
    const key = event.sender.id + ":" + id;
    if (pending.has(key)) return { ok: false, code: "ALREADY_PENDING" };
    pending.add(key);
    let stage = "resolve-module";
    try {
      const settings = getSettings?.() || {};
      const projection = await configureHistory(event);
      if (!projection.ok) return projection;
      if (settings.refreshModelOnOpen === false) return { ok: true, code: "MODEL_REFRESH_DISABLED", historyProjection };
      const url = moduleUrl();
      const guard = `()=>(${conversationIdFromUrl.toString()})(location.href)===${JSON.stringify(id)}`;
      const run = (fn, args) => event.sender.executeJavaScript(`(async()=>{const shared=await import(${JSON.stringify(url)});if(typeof shared.H?.get?.invoke!=="function"||typeof shared.H?.update?.invoke!=="function"||typeof shared.K!=="function")return {ok:false,code:"UNSUPPORTED_HOST_BUILD"};return (${fn.toString()})(shared,${JSON.stringify(id)},${args});})()`);
      stage = "read-conversation";
      const snapshot = await run(readOpenedConversation, guard);
      if (!snapshot?.ok) return snapshot || { ok: false, code: "NO_METADATA" };
      const plan = { refreshModel: true, settings: snapshot.settings };
      stage = "refresh-selector";
      const result = await run(synchronizeOpenedConversation, `${JSON.stringify(plan)},${guard},${applyConversationSettings.toString()}`);
      return result ? { ...result, historyProjection } : { ok: false, code: "NO_RESULT" };
    } catch {
      return { ok: false, code: "UNSUPPORTED_OR_UNAVAILABLE", failedStage: stage };
    } finally { pending.delete(key); }
  };
  ipcMain.handle(channel, async (event, id) => {
    const started = Date.now();
    const result = await synchronize(event, id);
    if (validRenderer(event) && conversationIdFromUrl(event.sender.getURL()) === id) {
      writeStatus({ stage: result?.failedStage || "result", code: result?.code || (result?.modelRefreshed ? "SYNCED" : "UNAVAILABLE"),
        model: result?.model, thoughtLevel: result?.thoughtLevel, thoughtLevelSource: result?.thoughtLevelSource, displayObserved: result?.displayObserved, durationMs: Math.max(0, Date.now() - started) });
    }
    return { ...result, pluginVersion: version };
  });
};
