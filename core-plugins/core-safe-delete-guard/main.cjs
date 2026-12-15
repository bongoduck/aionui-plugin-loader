"use strict";
// Core Plugin: Safe Delete Guard (main process)

function aionSafeDeleteHook({ app, userDataDir, codexHomeDir, ipcMain, shell, isTrustedSender, getSettings } = {}) {
  const fs = require("node:fs");
  const path = require("node:path");
  const os = require("node:os");

  const resolvedUserData =
    userDataDir ||
    (app && typeof app.getPath === "function" ? app.getPath("userData") : path.join(os.homedir(), ".aionui-safe-delete"));
  const aionuiDir = path.join(resolvedUserData, "aionui");
  const dbPath = path.join(aionuiDir, "aionui-backend.db");
  const hookDir = path.join(resolvedUserData, "aionui-safe-delete");
  const stagingRoot = path.join(hookDir, "_trash_staging");
  const statePath = path.join(hookDir, "known-conversations.json");
  const ledgerPath = path.join(hookDir, "cleanup-ledger.json");
  const codexHome = codexHomeDir || process.env.CODEX_HOME || path.join(os.homedir(), ".codex");

  function cfg() {
    const s = typeof getSettings === "function" ? (getSettings() || {}) : {};
    return {
      mode: s.mode === "quarantine" ? "quarantine" : "trash",
      retentionDays: Number.isFinite(Number(s.retentionDays)) ? Number(s.retentionDays) : 14,
    };
  }

  function isReparseOrLink(p) {
    try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; }
  }

  function isPathWithin(targetPath, baseDir, allowEqual = false) {
    if (!targetPath || !baseDir) return false;
    const normTarget = path.resolve(String(targetPath));
    const normBase = path.resolve(String(baseDir));
    const cmpTarget = process.platform === "win32" ? normTarget.toLowerCase() : normTarget;
    const cmpBase = process.platform === "win32" ? normBase.toLowerCase() : normBase;
    const rel = path.relative(cmpBase, cmpTarget);
    if (rel === "") return Boolean(allowEqual);
    return !rel.startsWith("..") && !path.isAbsolute(rel);
  }

  function unlinkLinkSafe(linkPath) {
    try {
      fs.unlinkSync(linkPath);
      return true;
    } catch (e) {
      if (e && (e.code === "EPERM" || e.code === "EISDIR")) {
        try {
          fs.rmdirSync(linkPath);
          return true;
        } catch {}
      }
      return false;
    }
  }

  function unlinkNestedLinks(dirPath) {
    let removed = 0;
    try {
      const st = fs.lstatSync(dirPath);
      if (st.isSymbolicLink() || !st.isDirectory()) return 0;
      for (const ent of fs.readdirSync(dirPath, { withFileTypes: true })) {
        const full = path.join(dirPath, ent.name);
        let childSt;
        try { childSt = fs.lstatSync(full); } catch { continue; }
        if (childSt.isSymbolicLink()) {
          if (unlinkLinkSafe(full)) removed++;
        } else if (childSt.isDirectory()) {
          removed += unlinkNestedLinks(full);
        }
      }
    } catch {}
    return removed;
  }

  function calcSizeBytes(p) {
    try {
      const st = fs.lstatSync(p);
      if (st.isSymbolicLink() || !st.isDirectory()) return st.size;
      let total = 0;
      for (const ent of fs.readdirSync(p, { withFileTypes: true })) {
        total += calcSizeBytes(path.join(p, ent.name));
      }
      return total;
    } catch {
      return 0;
    }
  }

  function moveRobust(src, dst) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    try {
      fs.renameSync(src, dst);
      return true;
    } catch (e) {
      if (e.code === "EXDEV" || e.code === "EPERM" || e.code === "EBUSY") {
        try {
          fs.cpSync(src, dst, { recursive: true, force: true, verbatimSymlinks: true });
          fs.rmSync(src, { recursive: true, force: true });
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }
  }

  function readLedger() {
    try {
      if (fs.existsSync(ledgerPath)) return JSON.parse(fs.readFileSync(ledgerPath, "utf8"));
    } catch {}
    return [];
  }

  function writeLedger(list) {
    fs.mkdirSync(hookDir, { recursive: true });
    const tmp = ledgerPath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(list.slice(0, 120), null, 2) + "\n", "utf8");
    fs.renameSync(tmp, ledgerPath);
  }

  function appendLedger(entry) {
    try {
      const list = readLedger();
      list.unshift(entry);
      writeLedger(list);
    } catch {}
  }

  function findSessionSkillDirs(convId) {
    const base = path.join(aionuiDir, "session-skills");
    if (!fs.existsSync(base)) return [];
    const found = [];
    const direct = path.join(base, convId);
    if (fs.existsSync(direct)) found.push(direct);
    try {
      for (const ent of fs.readdirSync(base, { withFileTypes: true })) {
        if (!ent.isDirectory() || ent.name === convId) continue;
        const nested = path.join(base, ent.name, convId);
        if (fs.existsSync(nested)) found.push(nested);
      }
    } catch {}
    return found;
  }

  function cleanCodexIndex(sessionId) {
    if (!sessionId) return false;
    const idxPath = path.join(codexHome, "session_index.jsonl");
    if (!fs.existsSync(idxPath)) return false;
    try {
      const lines = fs.readFileSync(idxPath, "utf8").split(/\r?\n/);
      let removed = false;
      const kept = [];
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const j = JSON.parse(line);
          if (j.id === sessionId || j.session_id === sessionId) { removed = true; continue; }
        } catch {}
        kept.push(line);
      }
      if (removed) {
        const tmp = idxPath + ".safedelete.tmp";
        fs.writeFileSync(tmp, kept.join("\n") + (kept.length ? "\n" : ""), "utf8");
        fs.renameSync(tmp, idxPath);
      }
      return removed;
    } catch {
      return false;
    }
  }

  function readLiveConversations() {
    if (!fs.existsSync(dbPath)) return null;
    try {
      const { DatabaseSync } = require("node:sqlite");
      const db = new DatabaseSync(dbPath, { open: true, readOnly: true });
      try {
        const rows = db.prepare("SELECT id, name, type, extra FROM conversations").all();
        const map = {};
        for (const r of rows) {
          let extra = {};
          try { extra = typeof r.extra === "string" ? JSON.parse(r.extra) : (r.extra || {}); } catch {}
          map[String(r.id)] = {
            id: String(r.id),
            name: String(r.name || r.id),
            type: String(r.type || "chat"),
            acpSessionId: extra.acpSessionId || extra.sessionId || null,
            codexSessionId: extra.codexSessionId || null,
            workspace: extra.workspace || null,
          };
        }
        return map;
      } finally {
        db.close();
      }
    } catch {
      return null;
    }
  }

  function readSavedMap() {
    try { if (fs.existsSync(statePath)) return JSON.parse(fs.readFileSync(statePath, "utf8")); } catch {}
    return null;
  }

  function saveMap(map) {
    fs.mkdirSync(hookDir, { recursive: true });
    const tmp = statePath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(map, null, 2), "utf8");
    fs.renameSync(tmp, statePath);
  }

  async function processDeletedConversation(deletedItem, liveMap) {
    const id = deletedItem.id;
    const { mode } = cfg();
    const stillUsedSessions = new Set();
    for (const v of Object.values(liveMap)) {
      if (v.acpSessionId) stillUsedSessions.add(v.acpSessionId);
      if (v.codexSessionId) stillUsedSessions.add(v.codexSessionId);
    }

    const candidates = [];
    const rsDir = path.join(aionuiDir, "aionrs-sessions", "sessions", id);
    if (fs.existsSync(rsDir)) {
      candidates.push({
        path: rsDir,
        label: "aionrs",
        role: "Session Cache (aionrs-sessions)",
        reason: "Source conversation deleted (orphaned session)",
      });
    }

    const skDirs = findSessionSkillDirs(id);
    let unlinkedDirectCount = 0;
    for (let idx = 0; idx < skDirs.length; idx++) {
      const skDir = skDirs[idx];
      if (isReparseOrLink(skDir)) {
        if (unlinkLinkSafe(skDir)) {
          unlinkedDirectCount++;
          appendLedger({
            id: `${Date.now()}-${id}-link-${idx}`,
            time: new Date().toISOString(),
            convId: id,
            convName: deletedItem.name,
            agent: deletedItem.type,
            role: "Session Skill Junction (session-skills)",
            reason: "Source conversation deleted (junction unlinked safely)",
            action: "unlinked_junction",
            originalPath: skDir,
            stagedPath: null,
            sizeBytes: 0,
            restorable: false,
          });
        }
      } else {
        const unlinkedChildren = unlinkNestedLinks(skDir);
        const suffix = unlinkedChildren > 0 ? `; ${unlinkedChildren} nested skill junction(s) unlinked safely` : "";
        candidates.push({
          path: skDir,
          label: skDirs.length > 1 ? `session-skills-${idx}` : "session-skills",
          role: "Session Skills Folder (session-skills)",
          reason: `Source conversation deleted (orphaned skill folder${suffix})`,
        });
      }
    }

    const codexSid = deletedItem.codexSessionId || deletedItem.acpSessionId;
    let codexCleaned = false;
    if (codexSid && !stillUsedSessions.has(codexSid)) {
      codexCleaned = cleanCodexIndex(codexSid);
    }

    let movedCount = 0;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const stageDir = path.join(stagingRoot, `${stamp}_${id}`);

    for (const c of candidates) {
      const sizeBytes = calcSizeBytes(c.path);
      if (mode === "trash" && shell && typeof shell.trashItem === "function") {
        try {
          await shell.trashItem(c.path);
          movedCount++;
          appendLedger({
            id: `${Date.now()}-${id}-${c.label}`,
            time: new Date().toISOString(),
            convId: id,
            convName: deletedItem.name,
            agent: deletedItem.type,
            role: c.role,
            reason: c.reason,
            action: "trashed_os",
            originalPath: c.path,
            stagedPath: null,
            sizeBytes,
            restorable: false,
          });
          continue;
        } catch {}
      }
      // Quarantine mode (or fallback if shell.trashItem unavailable in headless test)
      const dst = path.join(stageDir, `${c.label}_${path.basename(c.path)}`);
      if (moveRobust(c.path, dst)) {
        movedCount++;
        const manifestPath = path.join(stageDir, "manifest.json");
        let existingItems = [];
        try {
          if (fs.existsSync(manifestPath)) existingItems = JSON.parse(fs.readFileSync(manifestPath, "utf8")).items || [];
        } catch {}
        existingItems.push({ original: c.path, staged: dst, role: c.role, reason: c.reason, sizeBytes });
        fs.writeFileSync(
          manifestPath,
          JSON.stringify({
            convId: id,
            convName: deletedItem.name,
            agent: deletedItem.type,
            createdAt: new Date().toISOString(),
            items: existingItems,
          }, null, 2),
          "utf8"
        );
        fs.writeFileSync(
          path.join(stageDir, "restore.mjs"),
          [
            'import fs from "node:fs";',
            'import path from "node:path";',
            'import { fileURLToPath } from "node:url";',
            'const dir = path.dirname(fileURLToPath(import.meta.url));',
            'const m = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));',
            'for (const it of m.items || []) {',
            '  if (!it.staged || !it.original || !fs.existsSync(it.staged)) continue;',
            '  fs.mkdirSync(path.dirname(it.original), { recursive: true });',
            '  fs.renameSync(it.staged, it.original);',
            '  console.log("Restored:", it.original);',
            '}',
          ].join("\n") + "\n",
          "utf8"
        );
        appendLedger({
          id: `${Date.now()}-${id}-${c.label}`,
          time: new Date().toISOString(),
          convId: id,
          convName: deletedItem.name,
          agent: deletedItem.type,
          role: c.role,
          reason: c.reason,
          action: "quarantined",
          originalPath: c.path,
          stagedPath: dst,
          stageDir,
          sizeBytes,
          restorable: true,
        });
      }
    }
    if (movedCount === 0 && unlinkedDirectCount === 0) {
      appendLedger({
        id: `${Date.now()}-${id}-verified`,
        time: new Date().toISOString(),
        convId: id,
        convName: deletedItem.name,
        agent: deletedItem.type,
        role: "Deletion Verified",
        reason: codexCleaned
          ? "Conversation deleted; unused Codex index cleaned (0 orphaned session files)"
          : "Conversation deleted cleanly (0 orphaned session files left)",
        action: "clean_verified",
        originalPath: aionuiDir,
        stagedPath: null,
        sizeBytes: 0,
        restorable: false,
      });
    }
    return { moved: movedCount, codexCleaned };
  }

  function pruneOldQuarantine() {
    const { retentionDays } = cfg();
    if (!retentionDays || retentionDays <= 0 || !fs.existsSync(stagingRoot)) return 0;
    const cutoff = Date.now() - retentionDays * 86400 * 1000;
    let pruned = 0;
    for (const ent of fs.readdirSync(stagingRoot, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const full = path.join(stagingRoot, ent.name);
      try {
        const st = fs.statSync(full);
        if (st.mtimeMs < cutoff) {
          fs.rmSync(full, { recursive: true, force: true });
          pruned++;
        }
      } catch {}
    }
    return pruned;
  }

  // Also scan legacy backup artifacts (e.g., *.bak in aionuiDir) so UI can show them transparently
  function listArtifacts() {
    const ledger = readLedger().map(item => ({
      ...item,
      existsInStage: Boolean(item.stagedPath && fs.existsSync(item.stagedPath)),
    }));
    const backups = [];
    try {
      if (fs.existsSync(aionuiDir)) {
        for (const ent of fs.readdirSync(aionuiDir, { withFileTypes: true })) {
          if (ent.isFile() && /\.bak$/i.test(ent.name)) {
            const full = path.join(aionuiDir, ent.name);
            const st = fs.statSync(full);
            backups.push({
              id: "bak-" + ent.name,
              time: st.mtime.toISOString(),
              convId: "-",
              convName: ent.name,
              agent: "AionUI DB",
              role: "Legacy Backup File (.bak)",
              reason: "Backup only (safe to remove if app runs normally)",
              action: "backup_file",
              originalPath: full,
              stagedPath: full,
              sizeBytes: st.size,
              existsInStage: true,
              restorable: false,
            });
          }
        }
      }
    } catch {}
    return { ok: true, mode: cfg().mode, retentionDays: cfg().retentionDays, stagingRoot, ledger, backups };
  }

  async function scanOnce() {
    const live = readLiveConversations();
    if (!live) return { checked: false, deleted: 0 };
    const prev = readSavedMap();
    if (!prev) { saveMap(live); return { checked: true, deleted: 0, initialized: true }; }
    let deletedCount = 0;
    for (const [id, item] of Object.entries(prev)) {
      if (!Object.prototype.hasOwnProperty.call(live, id)) {
        await processDeletedConversation(item, live);
        deletedCount++;
      }
    }
    if (deletedCount > 0 || Object.keys(live).length !== Object.keys(prev).length) saveMap(live);
    return { checked: true, deleted: deletedCount };
  }

  let lastSig = "";
  function getSig() {
    let s = "";
    for (const p of [dbPath, dbPath + "-wal"]) {
      try { const st = fs.statSync(p); s += `${st.size}:${Math.floor(st.mtimeMs)}|`; } catch { s += "0|"; }
    }
    return s;
  }

  function start() {
    pruneOldQuarantine();
    void scanOnce();
    lastSig = getSig();
    const timer = setInterval(() => {
      const sig = getSig();
      if (sig === lastSig) return;
      lastSig = sig;
      void scanOnce();
    }, 4000);
    if (timer.unref) timer.unref();
  }

  if (ipcMain) {
    const guard = ev => (typeof isTrustedSender === "function" ? isTrustedSender(ev) : true);
    const reg = (ch, fn) => {
      try { ipcMain.removeHandler(ch); } catch {}
      ipcMain.handle(ch, async (ev, ...args) => (guard(ev) ? fn(ev, ...args) : { ok: false, error: "UNTRUSTED_ORIGIN" }));
    };
    reg("aion-safe-delete:list", () => listArtifacts());
    reg("aion-safe-delete:open-folder", async (_e, targetPath) => {
      if (!targetPath) {
        fs.mkdirSync(stagingRoot, { recursive: true });
        if (shell?.openPath) await shell.openPath(stagingRoot);
        return { ok: true, openedPath: stagingRoot, existed: true };
      }
      const p = path.resolve(String(targetPath));
      if (!isPathWithin(p, resolvedUserData, true)) {
        return { ok: false, error: "Path outside AionUI userData" };
      }
      if (fs.existsSync(p)) {
        const dir = fs.lstatSync(p).isFile() ? path.dirname(p) : p;
        if (shell?.openPath) await shell.openPath(dir);
        return { ok: true, openedPath: dir, existed: true };
      }
      // Never recreate deleted directories; walk up to the nearest existing parent inside userData
      let cur = path.dirname(p);
      while (cur && isPathWithin(cur, resolvedUserData, true)) {
        if (fs.existsSync(cur)) {
          if (shell?.openPath) await shell.openPath(cur);
          return { ok: true, openedPath: cur, existed: false };
        }
        const next = path.dirname(cur);
        if (next === cur) break;
        cur = next;
      }
      fs.mkdirSync(stagingRoot, { recursive: true });
      if (shell?.openPath) await shell.openPath(stagingRoot);
      return { ok: true, openedPath: stagingRoot, existed: false };
    });
    reg("aion-safe-delete:restore", (_e, stagedPath, originalPath) => {
      if (!stagedPath || !originalPath) return { ok: false, error: "Missing restore path" };
      const sp = path.resolve(String(stagedPath));
      const op = path.resolve(String(originalPath));
      if (!isPathWithin(sp, stagingRoot, false)) return { ok: false, error: "Staged path outside quarantine" };
      if (!isPathWithin(op, resolvedUserData, false)) return { ok: false, error: "Restore target outside AionUI userData" };
      if (!fs.existsSync(sp)) return { ok: false, error: "File not found in quarantine" };
      if (fs.existsSync(op)) return { ok: false, error: "Destination already exists (refusing to overwrite)" };
      const ok = moveRobust(sp, op);
      if (!ok) return { ok: false, error: "Restore move failed" };
      try {
        const list = readLedger();
        let changed = false;
        const cmpSp = process.platform === "win32" ? sp.toLowerCase() : sp;
        for (const it of list) {
          const itemSp = it.stagedPath ? path.resolve(String(it.stagedPath)) : "";
          if (itemSp && (process.platform === "win32" ? itemSp.toLowerCase() : itemSp) === cmpSp) {
            it.action = "restored";
            it.restorable = false;
            it.restoredAt = new Date().toISOString();
            changed = true;
          }
        }
        if (changed) writeLedger(list);
      } catch {}
      try {
        const stageDir = path.dirname(sp);
        if (isPathWithin(stageDir, stagingRoot, false) && fs.existsSync(stageDir)) {
          const rem = fs.readdirSync(stageDir).filter(n => n !== "manifest.json" && n !== "restore.mjs");
          if (rem.length === 0) fs.rmSync(stageDir, { recursive: true, force: true });
        }
      } catch {}
      return { ok: true };
    });
    reg("aion-safe-delete:trash-item", async (_e, targetPath) => {
      const p = path.resolve(String(targetPath || ""));
      if (!isPathWithin(p, resolvedUserData, false)) return { ok: false, error: "Path outside AionUI userData" };
      if (!fs.existsSync(p)) return { ok: false, error: "Not found" };
      if (isReparseOrLink(p)) {
        unlinkLinkSafe(p);
        return { ok: true };
      }
      unlinkNestedLinks(p);
      if (shell?.trashItem) await shell.trashItem(p);
      else fs.rmSync(p, { recursive: true, force: true });
      return { ok: true };
    });
    reg("aion-safe-delete:clear-ledger", () => {
      try {
        const list = readLedger();
        const kept = list.filter(it => it.stagedPath && fs.existsSync(it.stagedPath));
        writeLedger(kept);
        return { ok: true, cleared: list.length - kept.length, remaining: kept.length };
      } catch (e) {
        return { ok: false, error: e.message || String(e) };
      }
    });
    reg("aion-safe-delete:delete-perm", (_e, targetPath) => {
      const p = path.resolve(String(targetPath || ""));
      if (!isPathWithin(p, resolvedUserData, false)) return { ok: false, error: "Path outside AionUI userData" };
      if (!fs.existsSync(p)) return { ok: false, error: "Not found" };
      if (isReparseOrLink(p)) {
        unlinkLinkSafe(p);
        return { ok: true };
      }
      unlinkNestedLinks(p);
      fs.rmSync(p, { recursive: true, force: true });
      return { ok: true };
    });
  }

  return { start, scanOnce, pruneOldQuarantine, listArtifacts, cleanCodexIndex, isReparseOrLink, isPathWithin, unlinkNestedLinks, findSessionSkillDirs, moveRobust };
}

module.exports = function init(ctx) {
  const hook = aionSafeDeleteHook(ctx);
  hook.start();
  return hook;
};
module.exports.aionSafeDeleteHook = aionSafeDeleteHook;
