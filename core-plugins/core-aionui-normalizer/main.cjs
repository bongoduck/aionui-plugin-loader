"use strict";
const { normalizeWorkspacePath, conversationIdFromUrl, selectModel, normalizeThoughtOptions } = require("./normalizers.cjs");
const { readOpenedConversation, synchronizeOpenedConversation } = require("./renderer.cjs");

module.exports = function init({ appPath, userDataDir, ipcMain, isTrustedSender, getSettings, platform = process.platform } = {}) {
  const fs = require("node:fs");
  const path = require("node:path");
  const { pathToFileURL } = require("node:url");
  const rendererDir = path.join(appPath, "out", "renderer");
  const entryUrl = pathToFileURL(path.join(rendererDir, "index.html"));
  const journalPath = path.join(userDataDir, "aionui-normalizer", "workspace-journal.json");
  const pending = new Set();

  function moduleUrl() {
    const assets = path.join(rendererDir, "assets");
    const hits = fs.readdirSync(assets).filter(n => /^index-[\w-]+\.js$/.test(n)).filter(n => {
      const text = fs.readFileSync(path.join(assets, n), "utf8");
      return text.includes("Kt as H") && text.includes("Eu as K") && text.includes('aCa=(e,t)=>');
    });
    const runtime = fs.readdirSync(assets).find(n => /^RuntimeSelectorPill-[\w-]+\.js$/.test(n));
    if (hits.length !== 1 || !runtime) throw new Error("UNSUPPORTED_HOST_BUILD");
    const runtimeText = fs.readFileSync(path.join(assets, runtime), "utf8");
    if (!runtimeText.includes('["acp-config-options",e]')) throw new Error("UNSUPPORTED_HOST_BUILD");
    return pathToFileURL(path.join(assets, hits[0])).href;
  }

  function saveJournal(id, before, after, state) {
    let journal = { version: 1, entries: {} };
    if (fs.existsSync(journalPath)) journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
    if (journal.version !== 1 || !journal.entries || typeof journal.entries !== "object") throw new Error("INVALID_JOURNAL");
    const previous = journal.entries[id];
    journal.entries[id] = { original: previous?.original ?? before, before, after, state, updatedAt: new Date().toISOString() };
    fs.mkdirSync(path.dirname(journalPath), { recursive: true });
    const temp = journalPath + ".tmp";
    fs.writeFileSync(temp, JSON.stringify(journal, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    fs.renameSync(temp, journalPath);
  }

  const channel = "core-normalizer:sync-open";
  ipcMain.handle(channel, async (event, id) => {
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
    let plan, journalPrepared = false;
    try {
      const settings = getSettings?.() || {};
      if (settings.refreshModelOnOpen === false && settings.normalizeWorkspaceOnOpen !== true) return { ok: true, code: "DISABLED" };
      const url = moduleUrl();
      const guard = `()=>(${conversationIdFromUrl.toString()})(location.href)===${JSON.stringify(id)}`;
      const run = (fn, args) => event.sender.executeJavaScript(`(async()=>{const shared=await import(${JSON.stringify(url)});if(typeof shared.H?.get?.invoke!=="function"||typeof shared.H?.update?.invoke!=="function"||typeof shared.H?.ensureRuntime?.invoke!=="function"||typeof shared.K!=="function")return {ok:false,code:"UNSUPPORTED_HOST_BUILD"};return (${fn.toString()})(shared,${JSON.stringify(id)},${args});})()`);
      const snapshot = await run(readOpenedConversation, guard);
      if (!snapshot?.ok) return snapshot || { ok: false, code: "NO_METADATA" };
      plan = { refreshModel: settings.refreshModelOnOpen !== false, thoughtLevel: snapshot.thoughtLevel };
      if (platform === "win32" && settings.normalizeWorkspaceOnOpen === true) {
        const after = normalizeWorkspacePath(snapshot.workspace);
        if (after !== snapshot.workspace) {
          plan.workspaceBefore = snapshot.workspace;
          plan.workspaceAfter = after;
          // Durable before-image BEFORE the host API can change any metadata.
          saveJournal(id, snapshot.workspace, after, "prepared");
          journalPrepared = true;
        }
      }
      const result = await run(synchronizeOpenedConversation, `${JSON.stringify(plan)},${guard},${selectModel.toString()},${normalizeThoughtOptions.toString()}`);
      if (journalPrepared) saveJournal(id, plan.workspaceBefore, plan.workspaceAfter, result?.workspaceChanged ? "applied" : "not-confirmed");
      return result || { ok: false, code: "NO_RESULT" };
    } catch {
      // A prepared entry remains available even if the renderer or API failed.
      return { ok: false, code: journalPrepared ? "PREPARED_CHECK_JOURNAL" : "UNSUPPORTED_OR_UNAVAILABLE" };
    } finally { pending.delete(key); }
  });
};
