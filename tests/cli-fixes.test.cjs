"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { DatabaseSync } = require("node:sqlite");
const {
  coreCliFixesMain,
  parseCodexAsyncQuestions,
  pickMainWindow,
  bringMainWindowToFront,
  patchNotificationPrototype,
} = require("../core-plugins/core-cli-fixes/main.cjs");

module.exports = async function runCliFixesTests() {
  // 1. Parse exact f8373901 async question shape (2 choice + 1 open-ended)
  const asyncLine = JSON.stringify({
    timestamp: "2026-12-21T14:45:24.190Z",
    ordinal: 60,
    type: "event_msg",
    payload: {
      type: "item_completed",
      thread_id: "01a2990e-1ffc-7c62-8fe6-b5a9c2630090",
      turn_id: "01a29910-5f09-7a20-bd69-a698168f4301",
      item: {
        type: "AgentMessage",
        id: "call_610edab316b64b078a7330afeb2f68ee",
        content: [{ type: "Text", text: "驗收目標\n- A\n- B" }],
        phase: "final_answer",
        delivery: "async",
        questions: [
          { title: "驗收目標", options: ["確認原生選項框渲染", "確認回傳答案給代理", "兩者都要"] },
          { title: "下一步偏好", options: ["保持唯讀", "整理成簡短摘要", "結束測試"] },
          { title: "請提供實際路徑", options: null },
        ],
      },
    },
  });
  const parsedPending = parseCodexAsyncQuestions(asyncLine + "\n{bad json");
  assert.strictEqual(parsedPending.items.length, 1);
  assert.ok(parsedPending.latestPending);
  assert.strictEqual(parsedPending.latestPending.questions.length, 3);
  assert.deepStrictEqual(parsedPending.latestPending.questions[0].options, ["確認原生選項框渲染", "確認回傳答案給代理", "兩者都要"]);
  assert.strictEqual(parsedPending.latestPending.questions[2].options, null);

  const userReplyLine = JSON.stringify({
    timestamp: "2026-12-21T14:46:05.898Z",
    type: "event_msg",
    payload: { type: "item_completed", item: { type: "UserMessage", content: [{ type: "text", text: "replied" }] } },
  });
  const parsedAnswered = parseCodexAsyncQuestions(asyncLine + "\n" + userReplyLine);
  assert.strictEqual(parsedAnswered.items.length, 1);
  assert.strictEqual(parsedAnswered.items[0].answered, true);
  assert.strictEqual(parsedAnswered.latestPending, null);

  // 2. End-to-end IPC + SQLite + cache refresh
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aionui-cli-fixes-test-"));
  try {
    const aionDir = path.join(tmp, "aionui");
    const codexSessDir = path.join(tmp, "codex-home", "sessions", "2026", "12", "21");
    fs.mkdirSync(aionDir, { recursive: true });
    fs.mkdirSync(codexSessDir, { recursive: true });

    const db = new DatabaseSync(path.join(aionDir, "aionui-backend.db"));
    db.exec(`
      CREATE TABLE conversations (id TEXT PRIMARY KEY, type TEXT, extra TEXT);
      CREATE TABLE acp_session (conversation_id TEXT PRIMARY KEY, session_id TEXT);
    `);
    db.prepare("INSERT INTO conversations VALUES (?,?,?)").run("conv-codex", "acp", JSON.stringify({ backend: "codex" }));
    db.prepare("INSERT INTO acp_session VALUES (?,?)").run("conv-codex", "sess-uuid-0001");
    db.prepare("INSERT INTO conversations VALUES (?,?,?)").run("conv-agy", "acp", JSON.stringify({ backend: "antigravity" }));
    db.close();

    const rolloutPath = path.join(codexSessDir, "rollout-2026-12-21-sess-uuid-0001.jsonl");
    fs.writeFileSync(rolloutPath, asyncLine + "\n", "utf8");

    const handlers = new Map();
    coreCliFixesMain({
      userDataDir: tmp,
      codexHomeDir: path.join(tmp, "codex-home"),
      ipcMain: { removeHandler: (c) => handlers.delete(c), handle: (c, f) => handlers.set(c, f) },
      isTrustedSender: () => true,
    });
    const handler = handlers.get("aion-cli-fixes:codex-questions");
    assert.ok(handler, "Must register aion-cli-fixes:codex-questions IPC handler");

    const agyRes = await handler({}, "conv-agy");
    assert.strictEqual(agyRes.isCodex, false);
    assert.strictEqual(agyRes.latestPending, null);

    const r1 = await handler({}, "conv-codex");
    assert.strictEqual(r1.ok, true);
    assert.strictEqual(r1.isCodex, true);
    assert.strictEqual(r1.latestPending?.id, "call_610edab316b64b078a7330afeb2f68ee");

    // Append user reply and confirm cache refreshes automatically
    fs.appendFileSync(rolloutPath, userReplyLine + "\n", "utf8");
    const r2 = await handler({}, "conv-codex");
    assert.strictEqual(r2.latestPending, null, "Appended user reply must clear latestPending");
    assert.strictEqual(r2.totalAsync, 1);

    // 3. Strict Electron sandbox:true preload test (must NOT require node:fs)
    const preSrc = fs.readFileSync(path.join(__dirname, "..", "core-plugins", "core-cli-fixes", "preload.cjs"), "utf8");
    const ipcCalls = [];
    const ipcListeners = new Map();
    const mockIpc = {
      on: (ch, fn) => ipcListeners.set(ch, fn),
      invoke: async (ch, arg) => {
        ipcCalls.push({ ch, arg });
        if (ch === "aion-cli-fixes:codex-questions") {
          return {
            ok: true,
            isCodex: true,
            latestPending: {
              id: "q-fresh-1",
              timestamp: new Date().toISOString(),
              questions: [{ title: "選擇模式", options: ["A", "B"] }],
            },
          };
        }
        return { ok: true };
      },
    };
    const fakeNotifListeners = new Map();
    class FakeBrowserNotification {
      constructor(title, opts) { this.title = title; this.opts = opts; }
      addEventListener(ev, fn) { fakeNotifListeners.set(ev, fn); }
      close() {}
    }
    const fakeLocation = { hash: "#/conversation/conv-codex", pathname: "" };
    const fakeWin = { top: null, addEventListener() {}, innerWidth: 1280, innerHeight: 800, Notification: FakeBrowserNotification };
    fakeWin.top = fakeWin;
    const mod = { exports: {} };
    vm.runInNewContext(preSrc, {
      module: mod,
      exports: mod.exports,
      window: fakeWin,
      location: fakeLocation,
      navigator: { language: "zh-TW" },
      document: {
        readyState: "complete",
        hidden: true, // Verify backgrounded/hidden window still polls & emits notification IPC!
        head: { appendChild() {} },
        body: { appendChild() {} },
        addEventListener() {},
        createElement: () => ({
          id: "",
          textContent: "",
          style: {},
          classList: { add() {}, remove() {}, contains: () => false },
          set innerHTML(_v) {},
          querySelector: () => null,
          querySelectorAll: () => [],
          addEventListener() {},
        }),
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
      },
      MutationObserver: class { observe() {} },
      setInterval: () => ({ unref() {} }),
      setTimeout,
      clearTimeout,
      require: (id) => {
        if (id === "electron") return { ipcRenderer: mockIpc };
        throw new Error("SANDBOX_FORBIDS:" + id);
      },
    });
    assert.strictEqual(typeof mod.exports, "function");
    mod.exports({ ipc: mockIpc, getLang: () => "zh-TW", getSetting: () => true });
    assert.strictEqual(fakeWin.__aionCoreCliFixesMounted, true);
    assert.strictEqual(fakeWin.__aionCoreCliFixesNotifPatched, true);

    // Wait a microtask for initial pollOnce while document.hidden === true
    await new Promise((r) => setTimeout(r, 25));
    assert(
      ipcCalls.some((c) => c.ch === "aion-cli-fixes:notify-question" && c.arg?.convId === "conv-codex" && c.arg?.pending?.id === "q-fresh-1"),
      "Preload must emit aion-cli-fixes:notify-question for fresh pending question even when document.hidden"
    );

    // Verify window.Notification wrapper forwards click to main-process focus-window IPC
    new fakeWin.Notification("AionUi", { body: "done" });
    assert.strictEqual(typeof fakeNotifListeners.get("click"), "function");
    fakeNotifListeners.get("click")();
    assert(
      ipcCalls.some((c) => c.ch === "aion-cli-fixes:focus-window" && c.arg?.source === "renderer-proxy"),
      "Notification click must invoke aion-cli-fixes:focus-window with renderer-proxy source"
    );

    // Verify navigate-conv listener updates hash
    const navFn = ipcListeners.get("aion-cli-fixes:navigate-conv");
    assert.strictEqual(typeof navFn, "function");
    navFn({}, "conv-target-9");
    assert.strictEqual(fakeLocation.hash, "#/conversation/conv-target-9");

    // 4. pickMainWindow + strengthened bringMainWindowToFront (Windows sequence + navigate-conv)
    const seq = [];
    const sent = [];
    const devToolsWin = {
      id: 99,
      getTitle: () => "DevTools",
      isDestroyed: () => false,
      isMinimized: () => false,
      isVisible: () => true,
      isFocused: () => false,
      webContents: { getURL: () => "devtools://devtools/bundled/inspector.html" },
    };
    const hiddenHelperWin = {
      id: 2,
      getTitle: () => "Helper",
      isDestroyed: () => false,
      isMinimized: () => false,
      isVisible: () => false,
      isFocused: () => false,
      webContents: { getURL: () => "about:blank" },
    };
    const mockWin = {
      id: 1,
      getTitle: () => "AionUi",
      isDestroyed: () => false,
      isMinimized: () => true,
      isVisible: () => true,
      isFocused: () => false,
      restore: () => seq.push("restore"),
      show: () => seq.push("show"),
      setAlwaysOnTop: (v, lvl) => seq.push(lvl ? `top:${v}:${lvl}` : `top:${v}`),
      focus: () => seq.push("focus"),
      moveTop: () => seq.push("moveTop"),
      webContents: {
        getURL: () => "file:///app/out/renderer/index.html",
        isDestroyed: () => false,
        focus: () => seq.push("wc:focus"),
        send: (ch, payload) => sent.push({ ch, payload }),
      },
    };
    const picked = pickMainWindow({ getAllWindows: () => [devToolsWin, hiddenHelperWin, mockWin] });
    assert.strictEqual(picked.win, mockWin, "pickMainWindow must skip DevTools/hidden windows and choose main index.html window");

    const mockApp = {
      getLocale: () => "zh-TW",
      focus: (opts) => seq.push(`app:focus:${Boolean(opts?.steal)}`),
    };
    const bfRes = bringMainWindowToFront({
      BrowserWindow: { getAllWindows: () => [devToolsWin, mockWin] },
      app: mockApp,
      convId: "conv-jump-1",
      platform: "win32",
      source: "unit-test",
    });
    assert.strictEqual(bfRes.ok, true);
    assert.strictEqual(bfRes.windowId, 1);
    assert.deepStrictEqual(seq, [
      "top:true:screen-saver",
      "restore",
      "show",
      "moveTop",
      "app:focus:true",
      "focus",
      "wc:focus",
    ]);
    assert.deepStrictEqual(sent, [{ ch: "aion-cli-fixes:navigate-conv", payload: "conv-jump-1" }]);
    await new Promise((r) => setTimeout(r, 230));
    assert.deepStrictEqual(seq.slice(-2), ["top:false", "focus"], "Must reset alwaysOnTop(false) and refocus after delay");

    // 5. patchNotificationPrototype + notifyPendingQuestion + strong ref retention + diag log
    const shownNotifs = [];
    class MockElectronNotification {
      static isSupported() { return true; }
      constructor(opts) {
        this.opts = opts;
        this.title = opts?.title;
        this._listeners = new Map();
        this.showCount = 0;
      }
      on(ev, fn) {
        if (!this._listeners.has(ev)) this._listeners.set(ev, []);
        this._listeners.get(ev).push(fn);
      }
      emit(ev, ...args) {
        for (const fn of this._listeners.get(ev) || []) fn(...args);
      }
      show() {
        this.showCount++;
        shownNotifs.push(this);
      }
    }

    let focusCount = 0;
    const mockSettings = { notifyCodexAsyncQuestions: true, fixWindowsNotificationFocus: true };
    const ownSet = new WeakSet();
    const extActiveSet = new Set();
    patchNotificationPrototype({
      NotificationClass: MockElectronNotification,
      ownNotifications: ownSet,
      activeNotifications: extActiveSet,
      isEnabled: () => mockSettings.fixWindowsNotificationFocus,
      onFocus: () => { focusCount++; },
    });
    // Patching twice must remain idempotent
    patchNotificationPrototype({
      NotificationClass: MockElectronNotification,
      ownNotifications: ownSet,
      activeNotifications: extActiveSet,
      isEnabled: () => mockSettings.fixWindowsNotificationFocus,
      onFocus: () => { focusCount++; },
    });
    const externalNotif = new MockElectronNotification({ title: "Turn done" });
    externalNotif.show();
    assert.strictEqual(extActiveSet.has(externalNotif), true, "External notification must be strongly retained until close/failed");
    externalNotif.show(); // calling show twice must attach click listener once
    externalNotif.emit("click");
    assert.strictEqual(focusCount, 1, "External notification click must focus exactly once");
    mockSettings.fixWindowsNotificationFocus = false;
    externalNotif.emit("click");
    assert.strictEqual(focusCount, 1, "Disabled focus fix must not invoke focus");
    mockSettings.fixWindowsNotificationFocus = true;
    externalNotif.emit("close");
    assert.strictEqual(extActiveSet.has(externalNotif), false, "Closed notification must be released from retention Set");

    const notifMainApi = coreCliFixesMain({
      userDataDir: tmp,
      codexHomeDir: path.join(tmp, "codex-home"),
      app: mockApp,
      BrowserWindow: { getAllWindows: () => [devToolsWin, mockWin] },
      Notification: MockElectronNotification,
      ipcMain: { removeHandler: () => {}, handle: () => {} },
      isTrustedSender: () => true,
      getSettings: () => mockSettings,
      platform: "win32",
    });
    const sentBefore = sent.length;
    const n1 = notifMainApi.notifyPendingQuestion({
      convId: "conv-codex",
      pending: { id: "q-id-1", questions: [{ title: "要套用嗎？", options: ["是", "否"] }, { title: "備註", options: null }] },
    });
    assert.strictEqual(n1.notified, true);
    assert.strictEqual(notifMainApi.activeNotifications.size, 1, "Own question notification must be strongly retained");
    const n2 = notifMainApi.notifyPendingQuestion({
      convId: "conv-codex",
      pending: { id: "q-id-1", questions: [{ title: "要套用嗎？", options: ["是", "否"] }] },
    });
    assert.strictEqual(n2.notified, false);
    assert.strictEqual(n2.reason, "duplicate");
    const lastNotif = shownNotifs[shownNotifs.length - 1];
    assert(lastNotif.opts.title.includes("Codex"), "Notification title must mention Codex");
    assert(lastNotif.opts.body.includes("要套用嗎？") && lastNotif.opts.body.includes("2"), "Notification body must show question title and count");
    lastNotif.emit("click");
    assert.strictEqual(sent.length, sentBefore + 1, "Clicking own question notification must navigate once (no double focus)");
    assert.strictEqual(sent[sent.length - 1].payload, "conv-codex");
    await new Promise((r) => setTimeout(r, 230));

    lastNotif.emit("close");
    assert.strictEqual(notifMainApi.activeNotifications.size, 0, "Closing question notification must release strong reference");
    assert.strictEqual(notifMainApi.logPath, undefined, "Temporary diagnostic log must be removed");

    mockSettings.notifyCodexAsyncQuestions = false;
    const n3 = notifMainApi.notifyPendingQuestion({
      convId: "conv-codex",
      pending: { id: "q-id-2", questions: [{ title: "跳過嗎？", options: ["好"] }] },
    });
    assert.strictEqual(n3.notified, false);
    assert.strictEqual(n3.reason, "disabled");

    // 6. Privacy check: zero hardcoded user/drive paths inside core-cli-fixes
    const dir = path.join(__dirname, "..", "core-plugins", "core-cli-fixes");
    const forbidden = [/[A-Z]:\\Users\\[^\\]+/i, /[A-Z]:\\AionUI/i, /[A-Z]:\/AionUI/i];
    for (const fn of fs.readdirSync(dir)) {
      const content = fs.readFileSync(path.join(dir, fn), "utf8");
      for (const re of forbidden) {
        assert(!re.test(content), `Privacy leak (${re}) in core-cli-fixes/${fn}`);
      }
    }

    console.log("[7] Core CLI Fixes (Codex async parser, IPC cache, notifications, GC retention, Win32 focus fix, sandbox preload, privacy): PASS");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};
