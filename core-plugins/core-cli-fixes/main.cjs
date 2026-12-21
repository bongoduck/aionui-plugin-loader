"use strict";
// Core Plugin: CLI Compatibility Fixes (main)
// Provides:
// 1. Read-only Codex rollout parsing for clickable async question cards (`request_user_input_async`).
// 2. Deduplicated Windows system notification when a new Codex async question arrives.
// 3. Hot-loaded fix ensuring Windows notification clicks restore & foreground AionUI main window.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const NOTIF_PATCH_SYM = Symbol.for("aionui.coreCliFixes.notifShowPatched");
const RETENTION_TTL_MS = 10 * 60 * 1000;

function snapshotWindow(w) {
  let url = "";
  let title = "";
  try { url = String(w?.webContents?.getURL?.() || ""); } catch {}
  try { title = String(w?.getTitle?.() || ""); } catch {}
  let isMinimized = null;
  let isVisible = null;
  let isFocused = null;
  try { isMinimized = typeof w?.isMinimized === "function" ? w.isMinimized() : null; } catch {}
  try { isVisible = typeof w?.isVisible === "function" ? w.isVisible() : null; } catch {}
  try { isFocused = typeof w?.isFocused === "function" ? w.isFocused() : null; } catch {}
  return {
    id: w?.id ?? null,
    title,
    url: url.slice(0, 160),
    isMinimized,
    isVisible,
    isFocused,
  };
}

function pickMainWindow(BrowserWindow) {
  const rawWins = BrowserWindow && typeof BrowserWindow.getAllWindows === "function"
    ? BrowserWindow.getAllWindows()
    : [];
  const alive = rawWins.filter((w) => w && !(typeof w.isDestroyed === "function" && w.isDestroyed()));
  const windows = alive.map((w) => ({ win: w, snap: snapshotWindow(w) }));
  if (!windows.length) return { win: null, snap: null, allWindows: [] };

  const isDevTools = (u) => /^devtools:\/\//i.test(u || "");
  const isMainAppUrl = (u) => {
    if (!u || isDevTools(u)) return false;
    return /index\.html/i.test(u) || /^aionui:/i.test(u) || /^https?:\/\/(127\.0\.0\.1|localhost)\b/i.test(u);
  };

  const chosen =
    windows.find((x) => isMainAppUrl(x.snap.url) && x.snap.isVisible) ||
    windows.find((x) => isMainAppUrl(x.snap.url)) ||
    windows.find((x) => !isDevTools(x.snap.url) && x.snap.isVisible) ||
    windows[0];

  return { win: chosen.win, snap: chosen.snap, allWindows: windows.map((x) => x.snap) };
}

function retainNotification(notif, { activeSet, lifecycleAttached } = {}) {
  if (!notif || !(activeSet instanceof Set)) return;
  activeSet.add(notif);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeSet.delete(notif);
    clearTimeout(ttlTimer);
  };
  const ttlTimer = setTimeout(release, RETENTION_TTL_MS);
  ttlTimer?.unref?.();

  if (lifecycleAttached instanceof WeakSet && !lifecycleAttached.has(notif) && typeof notif.on === "function") {
    lifecycleAttached.add(notif);
    notif.on("close", release);
    notif.on("failed", release);
    notif.on("click", () => {
      const postClickTimer = setTimeout(release, 1500);
      postClickTimer?.unref?.();
    });
  }
}

function bringMainWindowToFront({ BrowserWindow, app, convId, platform } = {}) {
  const { win, snap: targetBefore } = pickMainWindow(BrowserWindow);
  if (!win) {
    return { ok: false, focused: false, convId: convId ? String(convId) : null, windowId: null };
  }

  try {
    const targetPlatform = platform || process.platform;
    if (targetPlatform === "win32") {
      // Strengthened Windows foreground sequence to overcome SetForegroundWindow focus-steal lock.
      try { win.setAlwaysOnTop?.(true, "screen-saver"); } catch { win.setAlwaysOnTop?.(true); }
      if (typeof win.isMinimized === "function" && win.isMinimized()) {
        win.restore?.();
      }
      win.show?.();
      win.moveTop?.();
      try { app?.focus?.({ steal: true }); } catch {}
      win.focus?.();
      try { win.webContents?.focus?.(); } catch {}
      const timer = setTimeout(() => {
        try {
          if (!(typeof win.isDestroyed === "function" && win.isDestroyed())) {
            win.setAlwaysOnTop?.(false);
            win.focus?.();
          }
        } catch {}
      }, 200);
      timer?.unref?.();
    } else {
      if (typeof win.isMinimized === "function" && win.isMinimized()) {
        win.restore?.();
      }
      win.show?.();
      try { app?.focus?.({ steal: true }); } catch {}
      win.focus?.();
    }
    const cleanConvId = String(convId || "").trim();
    if (
      cleanConvId &&
      win.webContents &&
      !(typeof win.webContents.isDestroyed === "function" && win.webContents.isDestroyed()) &&
      typeof win.webContents.send === "function"
    ) {
      win.webContents.send("aion-cli-fixes:navigate-conv", cleanConvId);
    }
    return { ok: true, focused: true, convId: cleanConvId || null, windowId: targetBefore?.id ?? null };
  } catch (e) {
    return { ok: false, focused: false, error: e?.message || String(e), convId: convId ? String(convId) : null, windowId: targetBefore?.id ?? null };
  }
}

function patchNotificationPrototype({
  NotificationClass,
  isEnabled,
  onFocus,
  ownNotifications,
  activeNotifications,
  lifecycleAttached,
} = {}) {
  const proto = NotificationClass && NotificationClass.prototype;
  if (!proto || typeof proto.show !== "function") return false;

  const ownSet = ownNotifications instanceof WeakSet ? ownNotifications : new WeakSet();
  const activeSet = activeNotifications instanceof Set ? activeNotifications : new Set();
  const lifeSet = lifecycleAttached instanceof WeakSet ? lifecycleAttached : new WeakSet();

  if (proto[NOTIF_PATCH_SYM]) {
    const state = proto[NOTIF_PATCH_SYM];
    state.isEnabled = typeof isEnabled === "function" ? isEnabled : () => true;
    state.onFocus = typeof onFocus === "function" ? onFocus : () => {};
    state.ownNotifications = ownSet;
    state.activeNotifications = activeSet;
    state.lifecycleAttached = lifeSet;
    return true;
  }

  const origShow = proto.show;
  const attachedInstances = new WeakSet();
  const state = {
    isEnabled: typeof isEnabled === "function" ? isEnabled : () => true,
    onFocus: typeof onFocus === "function" ? onFocus : () => {},
    ownNotifications: ownSet,
    activeNotifications: activeSet,
    lifecycleAttached: lifeSet,
    origShow,
  };
  proto[NOTIF_PATCH_SYM] = state;

  proto.show = function patchedShow(...args) {
    try {
      const isOwn = state.ownNotifications.has(this);
      if (!isOwn) {
        // Retain strong reference so V8 GC cannot collect Electron Notification before Windows toast click.
        retainNotification(this, {
          activeSet: state.activeNotifications,
          lifecycleAttached: state.lifecycleAttached,
        });
        if (!attachedInstances.has(this) && typeof this.on === "function") {
          attachedInstances.add(this);
          this.on("click", () => {
            try {
              if (!state.ownNotifications.has(this) && Boolean(state.isEnabled())) {
                state.onFocus({ source: "patchedShow" });
              }
            } catch {}
          });
        }
      }
    } catch {}
    return origShow.apply(this, args);
  };
  return true;
}

function parseCodexAsyncQuestions(jsonlText) {
  const items = [];
  const text = String(jsonlText || "");
  if (!text) return { items, latestPending: null };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line[0] !== "{") continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (!entry || typeof entry !== "object") continue;

    // A later user message marks every earlier async question as answered.
    const isUserEventMsg =
      entry.type === "event_msg" &&
      entry.payload?.type === "item_completed" &&
      entry.payload?.item?.type === "UserMessage";
    const isUserResponseItem =
      entry.type === "response_item" &&
      entry.payload?.type === "message" &&
      entry.payload?.role === "user";

    if (isUserEventMsg || isUserResponseItem) {
      for (const it of items) it.answered = true;
      continue;
    }

    if (
      entry.type === "event_msg" &&
      entry.payload?.type === "item_completed" &&
      entry.payload?.item?.type === "AgentMessage" &&
      entry.payload?.item?.delivery === "async" &&
      Array.isArray(entry.payload?.item?.questions) &&
      entry.payload.item.questions.length > 0
    ) {
      const item = entry.payload.item;
      const questions = item.questions
        .filter((q) => q && typeof q === "object" && q.title)
        .map((q) => ({
          title: String(q.title),
          options: Array.isArray(q.options) && q.options.length > 0 ? q.options.map(String) : null,
        }));
      if (!questions.length) continue;

      const msgText = Array.isArray(item.content)
        ? item.content.map((c) => (c && typeof c.text === "string" ? c.text : "")).filter(Boolean).join("\n")
        : "";

      items.push({
        id: String(item.id || `async-${entry.ordinal ?? items.length}`),
        turnId: String(entry.payload?.turn_id || ""),
        timestamp: String(entry.timestamp || ""),
        text: msgText,
        questions,
        answered: false,
      });
    }
  }

  let latestPending = null;
  for (let i = items.length - 1; i >= 0; i--) {
    if (!items[i].answered) {
      latestPending = items[i];
      break;
    }
  }
  return { items, latestPending };
}

function findPortableRoot(startDir) {
  let cur = path.resolve(startDir || "");
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(cur, "Codex", "Home"))) return cur;
    const next = path.dirname(cur);
    if (next === cur) break;
    cur = next;
  }
  return "";
}

function coreCliFixesMain({
  app,
  appPath,
  userDataDir,
  codexHomeDir,
  ipcMain,
  BrowserWindow,
  Notification,
  isTrustedSender,
  getSettings,
  platform,
} = {}) {
  const resolvedUserData =
    userDataDir ||
    (app && typeof app.getPath === "function" ? app.getPath("userData") : path.join(os.homedir(), ".aionui-cli-fixes"));
  const resolvedAppPath =
    appPath || (app && typeof app.getAppPath === "function" ? app.getAppPath() : "");
  const dbPath = path.join(resolvedUserData, "aionui", "aionui-backend.db");
  const targetPlatform = platform || process.platform;

  let NotificationClass = Notification || null;
  if (!NotificationClass) {
    try {
      NotificationClass = require("electron").Notification || null;
    } catch {
      NotificationClass = null;
    }
  }

  function readSetting(key, fallback) {
    try {
      if (typeof getSettings === "function") {
        const s = getSettings();
        if (s && s[key] !== undefined) return s[key];
      }
    } catch {}
    return fallback;
  }

  const ownNotifications = new WeakSet();
  const activeNotifications = new Set();
  const lifecycleAttached = new WeakSet();
  const notifiedQuestionIds = new Set();

  if (NotificationClass && NotificationClass.prototype) {
    patchNotificationPrototype({
      NotificationClass,
      ownNotifications,
      activeNotifications,
      lifecycleAttached,
      isEnabled: () => readSetting("fixWindowsNotificationFocus", true) !== false,
      onFocus: () =>
        bringMainWindowToFront({
          BrowserWindow,
          app,
          platform: targetPlatform,
        }),
    });
  }

  function notifyPendingQuestion({ convId, pending } = {}) {
    if (readSetting("notifyCodexAsyncQuestions", true) === false) {
      return { ok: true, notified: false, reason: "disabled" };
    }
    const qid = String(pending?.id || "").trim();
    if (!qid) return { ok: true, notified: false, reason: "missing-id" };

    const cleanConvId = String(convId || "").trim();
    const dedupeKey = `${cleanConvId}:${qid}`;
    if (notifiedQuestionIds.has(dedupeKey)) {
      return { ok: true, notified: false, reason: "duplicate" };
    }
    if (
      !NotificationClass ||
      (typeof NotificationClass.isSupported === "function" && !NotificationClass.isSupported())
    ) {
      return { ok: false, notified: false, reason: "unsupported" };
    }

    const questions = Array.isArray(pending?.questions) ? pending.questions : [];
    const firstTitle = String(questions[0]?.title || "").trim();
    const rawLocale = app && typeof app.getLocale === "function" ? String(app.getLocale() || "") : "";
    const zh = rawLocale
      ? rawLocale.toLowerCase().startsWith("zh")
      : /[\u4e00-\u9fff]/.test(firstTitle);

    const title = zh ? "AionUI · Codex 互動提問" : "AionUI · Codex Question";
    const count = questions.length;
    let body;
    if (firstTitle) {
      body = count > 1
        ? (zh ? `${firstTitle}（共 ${count} 題，點擊前往回覆）` : `${firstTitle} (${count} questions — click to reply)`)
        : (zh ? `${firstTitle}（點擊前往回覆）` : `${firstTitle} (click to reply)`);
    } else {
      body = zh ? "收到新的 Codex 非同步提問，點擊前往回覆。" : "New Codex async question received. Click to reply.";
    }

    try {
      const notif = new NotificationClass({ title, body });
      ownNotifications.add(notif);
      // Retain strong reference until click/close/failed so GC cannot drop the click handler.
      retainNotification(notif, {
        activeSet: activeNotifications,
        lifecycleAttached,
      });
      if (typeof notif.on === "function") {
        notif.on("click", () => {
          bringMainWindowToFront({
            BrowserWindow,
            app,
            convId: cleanConvId,
            platform: targetPlatform,
          });
        });
      }
      notif.show?.();
      notifiedQuestionIds.add(dedupeKey);
      return { ok: true, notified: true, id: qid };
    } catch (e) {
      return { ok: false, notified: false, error: e?.message || String(e) };
    }
  }

  function resolveCodexHome() {
    if (codexHomeDir) return path.resolve(codexHomeDir);
    if (process.env.CODEX_HOME) return path.resolve(process.env.CODEX_HOME);
    const pRoot = findPortableRoot(resolvedAppPath) || findPortableRoot(resolvedUserData);
    if (pRoot) return path.join(pRoot, "Codex", "Home");
    return path.join(os.homedir(), ".codex");
  }

  const rolloutPathCache = new Map();
  const parseCache = new Map();

  function getConversationCodexInfo(convId) {
    const id = String(convId || "").trim();
    if (!id || !fs.existsSync(dbPath)) return { isCodex: false, sessionId: null };
    try {
      const { DatabaseSync } = require("node:sqlite");
      const db = new DatabaseSync(dbPath, { open: true, readOnly: true });
      try {
        const conv = db.prepare("SELECT type, extra FROM conversations WHERE id = ?").get(id);
        if (!conv) return { isCodex: false, sessionId: null };
        let extra = {};
        try { extra = typeof conv.extra === "string" ? JSON.parse(conv.extra) : (conv.extra || {}); } catch {}
        const backend = String(extra.backend || conv.type || "").toLowerCase();
        const isCodex = backend.includes("codex");
        if (!isCodex) return { isCodex: false, sessionId: null };

        let sessionId = extra.codexSessionId || extra.acpSessionId || extra.sessionId || null;
        if (!sessionId) {
          try {
            const hasAcp = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='acp_session'").get();
            if (hasAcp) {
              const row = db.prepare("SELECT session_id FROM acp_session WHERE conversation_id = ? LIMIT 1").get(id);
              if (row?.session_id) sessionId = String(row.session_id);
            }
          } catch {}
        }
        return { isCodex: true, sessionId: sessionId ? String(sessionId) : null };
      } finally {
        db.close();
      }
    } catch {
      return { isCodex: false, sessionId: null };
    }
  }

  function findRolloutFile(sessionId) {
    if (!sessionId) return null;
    const cached = rolloutPathCache.get(sessionId);
    if (cached && fs.existsSync(cached)) return cached;

    const sessionsDir = path.join(resolveCodexHome(), "sessions");
    if (!fs.existsSync(sessionsDir)) return null;

    let found = null;
    const stack = [sessionsDir];
    let visitedDirs = 0;
    while (stack.length && !found && visitedDirs < 400) {
      const dir = stack.pop();
      visitedDirs++;
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (let i = entries.length - 1; i >= 0; i--) {
        const ent = entries[i];
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          stack.push(full);
        } else if (ent.isFile() && ent.name.endsWith(".jsonl") && ent.name.includes(sessionId)) {
          found = full;
          break;
        }
      }
    }
    if (found) rolloutPathCache.set(sessionId, found);
    return found;
  }

  function queryCodexQuestions(convId) {
    const info = getConversationCodexInfo(convId);
    if (!info.isCodex || !info.sessionId) {
      return { ok: true, isCodex: info.isCodex, sessionId: info.sessionId, latestPending: null, totalAsync: 0 };
    }
    const rolloutPath = findRolloutFile(info.sessionId);
    if (!rolloutPath) {
      return { ok: true, isCodex: true, sessionId: info.sessionId, latestPending: null, totalAsync: 0 };
    }
    try {
      const st = fs.statSync(rolloutPath);
      const sig = `${st.mtimeMs}:${st.size}`;
      const cached = parseCache.get(rolloutPath);
      let parsed;
      if (cached && cached.sig === sig) {
        parsed = cached.parsed;
      } else {
        const content = fs.readFileSync(rolloutPath, "utf8");
        parsed = parseCodexAsyncQuestions(content);
        parseCache.set(rolloutPath, { sig, parsed });
      }
      return {
        ok: true,
        isCodex: true,
        sessionId: info.sessionId,
        latestPending: parsed.latestPending,
        totalAsync: parsed.items.length,
      };
    } catch (e) {
      return { ok: false, error: e?.message || String(e), isCodex: true, sessionId: info.sessionId, latestPending: null, totalAsync: 0 };
    }
  }

  if (ipcMain && typeof ipcMain.handle === "function") {
    const guard = (ev) => (typeof isTrustedSender === "function" ? Boolean(isTrustedSender(ev)) : true);
    const register = (ch, fn) => {
      try { ipcMain.removeHandler(ch); } catch {}
      ipcMain.handle(ch, async (ev, payload) => {
        if (!guard(ev)) return { ok: false, error: "UNTRUSTED_ORIGIN" };
        return fn(payload);
      });
    };
    register("aion-cli-fixes:codex-questions", (convId) => queryCodexQuestions(convId));
    register("aion-cli-fixes:focus-window", (payload) => {
      if (readSetting("fixWindowsNotificationFocus", true) === false) {
        return { ok: true, focused: false, reason: "disabled" };
      }
      return bringMainWindowToFront({
        BrowserWindow,
        app,
        convId: payload?.convId,
        platform: targetPlatform,
      });
    });
    register("aion-cli-fixes:notify-question", (payload) => notifyPendingQuestion(payload || {}));
  }

  return {
    queryCodexQuestions,
    getConversationCodexInfo,
    findRolloutFile,
    bringMainWindowToFront: (opts) =>
      bringMainWindowToFront({ BrowserWindow, app, platform: targetPlatform, ...(opts || {}) }),
    notifyPendingQuestion,
    activeNotifications,
  };
}

module.exports = function init(ctx) {
  return coreCliFixesMain(ctx);
};
module.exports.coreCliFixesMain = coreCliFixesMain;
module.exports.parseCodexAsyncQuestions = parseCodexAsyncQuestions;
module.exports.pickMainWindow = pickMainWindow;
module.exports.bringMainWindowToFront = bringMainWindowToFront;
module.exports.patchNotificationPrototype = patchNotificationPrototype;
