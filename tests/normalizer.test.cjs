"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { pathToFileURL } = require("node:url");
const base = "../core-plugins/core-aionui-normalizer/";
const { normalizeWorkspacePath: normalize, conversationIdFromUrl: getId, selectModel, normalizeThoughtOptions, applyConversationSettings, projectWorkspaceHistory } = require(base + "normalizers.cjs");
const { synchronizeOpenedConversation: sync, configureWorkspaceProjection: configureHistory } = require(base + "renderer.cjs");

module.exports = async function testNormalizer() {
  const variants = [String.raw`d:\Work\\Project` + "\\", "D:/Work/Project/", String.raw`D:\Work\Project`];
  assert.equal(new Set(variants).size, 3);
  assert.equal(new Set(variants.map(normalize)).size, 1);
  assert.equal(normalize("e:/"), "E:\\");
  assert.equal(normalize(String.raw`\\server\\share\\folder\\`), String.raw`\\server\share\folder`);
  assert.equal(normalize("//server/share/"), "\\\\server\\share\\");
  for (const value of ["C:relative", "/tmp/A", "/tmp/a", "file:///C:/Work", String.raw`\\?\C:\Work\\a`, String.raw`C:\Work\..\a`, "foo\\bar", null]) {
    assert.equal(normalize(value), value);
  }
  for (const value of variants) assert.equal(normalize(normalize(value)), normalize(value));
  assert.equal(getId("file:///app/index.html#/conversation/c-one"), "c-one");
  assert.equal(getId("https://example.test/conversation/c-two?x=1"), "c-two");
  assert.equal(getId("file:///app/index.html#/settings"), null);
  assert.equal(selectModel([{ id: "model", selected_value: "runtime-model" }]), "runtime-model");
  assert.equal(selectModel([{ id: "model", current_value: "<bad>" }]), null);
  const effort = { id: "model_reasoning_effort", category: "reasoning_effort", type: "select", currentValue: "high", options: [{ value: "high", label: "High" }] };
  const normalized = normalizeThoughtOptions([effort], "low");
  assert.equal(normalized.level, "high");
  assert.equal(normalized.source, "runtime-config");
  assert.equal(normalized.options[0].category, "thought_level");
  assert.equal(normalized.options[0].id, "model_reasoning_effort", "Native setter must retain the actual advertised ID");
  assert.equal(normalized.options[0].options[0].label, "High");
  assert.equal(effort.category, "reasoning_effort", "Do not mutate runtime response objects");
  const persisted = normalizeThoughtOptions([{ id: "model", current_value: "gpt-fixture" }], "high");
  assert.equal(persisted.level, null);
  assert.equal(persisted.source, "unavailable");
  assert.equal(persisted.options.length, 1, "Historical high must not be presented as a current runtime setting");
  for (const level of ["minimal", "low", "medium", "high", "xhigh"]) {
    assert.equal(normalizeThoughtOptions([{ id: "reasoning_effort", current_value: level }], "high").level, level);
  }
  assert.equal(normalizeThoughtOptions([], "low", "xhigh").level, "xhigh");
  assert.equal(normalizeThoughtOptions([], "<invalid>").level, null);
  assert.equal(normalizeThoughtOptions([], null).options.length, 0);

  const staleCache = [
    { id: "model", category: "model", current_value: "wrong-model", options: [{ value: "configured-one", label: "Configured One" }] },
    { id: "model_reasoning_effort", current_value: "high", options: [{ value: "low", label: "Low" }] },
    { id: "mode", category: "mode", current_value: "default", options: [] },
  ];
  const before = JSON.stringify(staleCache);
  for (const level of ["minimal", "low", "medium", "high", "xhigh"]) {
    const applied = applyConversationSettings(staleCache, { model: "configured-one", thoughtLevel: level });
    assert.equal(selectModel(applied.options), "configured-one");
    assert.equal(applied.options.find(x => x.category === "thought_level").current_value, level);
    assert.equal(applied.options.find(x => x.category === "thought_level").id, "model_reasoning_effort");
    assert.equal(applied.options.find(x => x.category === "mode"), staleCache[2]);
  }
  assert.equal(JSON.stringify(staleCache), before, "Never mutate the previous cache objects");
  assert.deepEqual(applyConversationSettings([], { model: "unadvertised", thoughtLevel: "low" }).options.map(x => x.options), [[], []], "Never invent editable runtime choices from saved scalars");
  const withoutEffort = applyConversationSettings(staleCache, { model: "configured-one", thoughtLevel: null });
  assert.equal(withoutEffort.options.length, 2);
  assert.equal(withoutEffort.effortLabel, null);
  assert.equal(withoutEffort.modelLabel, "Configured One");

  // Every native history-list read is projected, even if incoming old spellings recur.
  let incoming = { cursor: "retained", items: [
    { id: "one", extra: { custom_workspace: true, workspace: variants[0], model: "untouched" } },
    { id: "two", extra: { custom_workspace: true, workspace: variants[1] } },
    { id: "other", extra: { custom_workspace: true, workspace: "E:/Other/Project" } },
  ] };
  const originalList = JSON.stringify(incoming);
  let emitted = 0;
  const historyPort = { invoke: async () => incoming };
  const nativeRead = historyPort.invoke;
  const historyShared = { eq: { getUserConversations: historyPort }, o: { emit: () => { emitted++; } } };
  assert.equal(configureHistory(historyShared, null, true, projectWorkspaceHistory, normalize).historyProjection, true);
  const wrapped = historyPort.invoke;
  for (let i = 0; i < 100; i++) {
    const projected = await historyPort.invoke();
    assert.equal(new Set(projected.items.map(x => x.extra.workspace)).size, 2, "Equivalent paths merge; other drives stay separate");
    assert.equal(JSON.stringify(incoming), originalList, "Never mutate host responses or stored metadata");
    assert.equal(projected.cursor, "retained");
    assert.equal(projected.items[0].extra.model, "untouched");
  }
  configureHistory(historyShared, null, true, projectWorkspaceHistory, normalize);
  assert.equal(historyPort.invoke, wrapped); assert.equal(emitted, 1);
  configureHistory(historyShared, null, false, projectWorkspaceHistory, normalize);
  assert.equal(historyPort.invoke, nativeRead);
  assert.equal(await historyPort.invoke(), incoming);
  assert.equal(emitted, 2);
  let release;
  historyPort.invoke = () => new Promise(resolve => { release = resolve; });
  configureHistory(historyShared, null, true, projectWorkspaceHistory, normalize);
  const pendingRead = historyPort.invoke();
  configureHistory(historyShared, null, false, projectWorkspaceHistory, normalize);
  release(incoming); assert.equal(await pendingRead, incoming, "Disable also covers an in-flight response");
  assert.equal(configureHistory({}, null, true, projectWorkspaceHistory, normalize).code, "UNSUPPORTED_HISTORY_ADAPTER");
  assert.equal(projectWorkspaceHistory({ items: null }, normalize).items, null);
  const excluded = { items: [{ extra: { custom_workspace: true, team_id: "fixture", workspace: variants[0] } }, { extra: { workspace: variants[0] } }] };
  assert.equal(projectWorkspaceHistory(excluded, normalize), excluded);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aion-normalizer-test-"));
  try {
    const app = path.join(tmp, "app"), data = path.join(tmp, "data"), assets = path.join(app, "out", "renderer", "assets");
    fs.mkdirSync(assets, { recursive: true });
    fs.writeFileSync(path.join(assets, "index-fixture.js"), 'Kt as H Eu as K aCa=(e,t)=> P$ as eq si as o P$.getUserConversations.invoke({limit:1e4})');
    fs.writeFileSync(path.join(assets, "RuntimeSelectorPill-fixture.js"), '["acp-config-options",e]');
    const url = pathToFileURL(path.join(app, "out", "renderer", "index.html")).href + "#/conversation/c-one";
    let historyRefreshes = 0;
    let workspace = variants[0], configuredModel = "configured-one", configuredEffort = "low", mutations = [], current = true, cached = [];
    const shared = {
      H: {
        get: { invoke: async () => ({ type: "acp", extra: { workspace, current_model_id: configuredModel, thought_level: configuredEffort, privateField: "DO_NOT_EXPORT" } }) },
        update: { invoke: async () => { throw new Error("Workspace persistence must not be changed"); } },
        ensureRuntime: { invoke: async () => { throw new Error("Must not start or configure the runtime"); } },
      },
      K: async (...args) => { mutations.push(args); cached = args[1](cached); return cached; },
    };
    shared.eq = { getUserConversations: { invoke: async () => ({ items: [] }) } };
    shared.o = { emit: event => { assert.equal(event, "chat.history.refresh"); historyRefreshes++; } };
    const handlers = new Map();
    let settings = { normalizeWorkspaceOnOpen: true };
    require(base + "main.cjs")({ appPath: app, userDataDir: data, platform: "win32", ipcMain: { handle: (k, fn) => handlers.set(k, fn) },
      isTrustedSender: e => e.trusted, getSettings: () => settings });
    const sender = { id: 1, getURL: () => url, executeJavaScript: async code => {
      const runnable = code.replace(/const shared=await import\([^;]+\);/, "const shared=globalThis.__shared;");
      return vm.runInNewContext(runnable, { __shared: shared, location: { href: url }, URL });
    } };
    const call = () => handlers.get("core-normalizer:sync-open")({ trusted: true, sender }, "c-one");
    const first = await call();
    assert.equal(first.ok, true);
    assert.equal(first.model, "configured-one");
    assert.equal(first.thoughtLevel, "low");
    assert.equal(first.thoughtLevelSource, "conversation-settings");
    const status = JSON.parse(fs.readFileSync(path.join(data, "aionui-normalizer", "status.json"), "utf8"));
    assert.equal(status.version, "0.1.5");
    assert.equal(status.thoughtLevel, "low");
    assert(!JSON.stringify(status).includes("DO_NOT_EXPORT"));
    assert.equal(first.workspaceChanged, false);
    assert.equal(workspace, variants[0], "History projection must not rewrite persisted workspace");
    assert.equal(first.historyProjection, true);
    assert.equal(historyRefreshes, 1);
    assert(!JSON.stringify(first).includes("DO_NOT_EXPORT"));
    assert(!JSON.stringify(first).includes("workspaceBefore"));
    assert.equal(mutations[0][0][0], "acp-config-options");
    assert.equal(mutations[0][0][1], "c-one");
    assert.equal(mutations[0][2].revalidate, false);
    configuredModel = "configured-two"; configuredEffort = "xhigh";
    const second = await call();
    assert.equal(second.model, "configured-two", "Every open must read the conversation settings again");
    assert.equal(second.thoughtLevel, "xhigh");
    assert.equal(cached.find(x => x.category === "thought_level").current_value, "xhigh");
    assert.equal(second.workspaceChanged, false);
    const originalRead = fs.readFileSync;
    let repeatedAssetReads = 0;
    try {
      fs.readFileSync = function(file, ...args) {
        if (typeof file === "string" && file.startsWith(assets)) repeatedAssetReads++;
        return originalRead.call(this, file, ...args);
      };
      await call(); await call();
    } finally { fs.readFileSync = originalRead; }
    assert.equal(repeatedAssetReads, 0, "Unchanged host assets must not be rescanned on every open");
    const rejected = await handlers.get("core-normalizer:sync-open")({ trusted: false, sender }, "c-one");
    assert.equal(rejected.code, "UNTRUSTED_ORIGIN");
    assert.equal((await handlers.get("core-normalizer:sync-open")({ trusted: true, sender }, "../../bad")).code, "INVALID_CONVERSATION");
    assert.equal((await handlers.get("core-normalizer:sync-open")({ trusted: true, sender }, "c-other")).code, "STALE_NAVIGATION");
    settings = { refreshModelOnOpen: false, normalizeWorkspaceOnOpen: false };
    assert.equal((await call()).code, "MODEL_REFRESH_DISABLED");
    const count = mutations.length;
    current = false;
    const late = await sync(shared, "c-one", { refreshModel: true, settings: { model: "late", thoughtLevel: "low" } }, () => current, applyConversationSettings);
    assert.equal(late.code, "STALE_NAVIGATION");
    assert.equal(mutations.length, count);
    current = true;
    assert.equal((await sync(shared, "c-one", { refreshModel: true }, () => current, applyConversationSettings)).code, "NO_CONVERSATION_MODEL");
    const oldMutate = shared.K;
    shared.K = async (_key, updater) => { current = false; assert.equal(updater(cached), cached); };
    assert.equal((await sync(shared, "c-one", { refreshModel: true, settings: { model: "late" } }, () => current, applyConversationSettings)).code, "STALE_NAVIGATION");
    current = true; shared.K = oldMutate;
    fs.writeFileSync(path.join(assets, "index-fixture.js"), "unknown build");
    settings = {};
    assert.equal((await call()).code, "UNSUPPORTED_HISTORY_ADAPTER");
    // Preload navigation lifecycle: re-opening the same chat after leaving refreshes again.
    let observed, timerFn, settingListener, unloaded, calls = 0, disconnected = false;
    const document = { documentElement: { dataset: {} }, removeEventListener() {} };
    const window = { location: { href: url }, addEventListener: (name, fn) => { if (name === "unload") unloaded = fn; }, removeEventListener() {} };
    window.top = window;
    const preload = fs.readFileSync(path.join(__dirname, base, "preload.cjs"), "utf8");
    const sandbox = { window, document, module: { exports: {} }, require: () => ({ conversationIdFromUrl: getId }),
      MutationObserver: class { constructor(fn) { observed = fn; } observe() {} disconnect() { disconnected = true; } },
      setTimeout: fn => { timerFn = fn; return 1; }, clearTimeout() {} };
    vm.runInNewContext(preload, sandbox);
    let enabled = true, unsubscribed = false;
    sandbox.module.exports({ getSetting: () => enabled, ipc: { invoke: async channel => { if (channel === "core-normalizer:sync-open") calls++; return { ok: true, pluginVersion: "0.1.5", modelRefreshed: true }; } },
      onSettingChange: fn => { settingListener = fn; return () => { unsubscribed = true; }; } });
    await timerFn(); assert.equal(calls, 1);
    observed(); await timerFn(); assert.equal(calls, 1);
    window.location.href = url.replace("/conversation/c-one", "/settings"); observed(); await timerFn();
    window.location.href = url; observed(); await timerFn(); assert.equal(calls, 2);
    enabled = false; settingListener({ id: "core-aionui-normalizer" }); await timerFn(); assert.equal(calls, 2);
    enabled = true; settingListener({ id: "core-aionui-normalizer" }); await timerFn(); assert.equal(calls, 3);
    unloaded(); assert(disconnected && unsubscribed);

    // Electron preload can run before documentElement exists. Transient startup failures retry.
    let ready, watched = false, initCalls = 0, earlySettingsChange, failForever = false;
    const timers = [];
    const earlyDocument = { documentElement: null, addEventListener: (n, fn) => { if (n === "DOMContentLoaded") ready = fn; },
      removeEventListener() {}, querySelector() { return null; }, getElementById() { return null; } };
    const earlyWindow = { location: { href: url }, addEventListener() {}, removeEventListener() {} };
    earlyWindow.top = earlyWindow;
    const earlySandbox = { window: earlyWindow, document: earlyDocument, module: { exports: {} }, require: () => ({ conversationIdFromUrl: getId }),
      MutationObserver: class { observe(node) { assert(node, "Never observe a null DOM root"); watched = true; } disconnect() {} },
      setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {} };
    vm.runInNewContext(preload, earlySandbox);
    earlySandbox.module.exports({ getSetting: (_i, _k, fallback) => fallback, onSettingChange: fn => { earlySettingsChange = fn; return () => {}; },
      ipc: { invoke: async channel => {
        if (channel !== "core-normalizer:sync-open") return { ok: true };
        initCalls++;
        if (initCalls === 1 || failForever) throw new Error("TRANSIENT_STARTUP");
        return { ok: true, pluginVersion: "0.1.5", modelRefreshed: true, thoughtLevel: "low" };
      } } });
    assert.equal(watched, false);
    assert.equal(initCalls, 0);
    earlyDocument.documentElement = { dataset: {} };
    ready();
    while (timers.length) await timers.shift()();
    assert.equal(watched, true);
    assert.equal(initCalls, 2, "A transient failure must not permanently mark the chat as synchronized");
    assert.equal(earlyDocument.documentElement.dataset.aionNormalizerThought, "low");
    failForever = true;
    earlySettingsChange({ id: "core-aionui-normalizer" });
    while (timers.length) await timers.shift()();
    assert.equal(initCalls, 5, "Persistent failure must stop after three attempts, not poll forever");

    // Route changes bypass fixed debounce and do not wait for an older slow request.
    let tick = 0, nextTimer = 0, releaseOld;
    const fastTimers = new Map(), routeEvents = {}, fastCalls = [];
    const fastDocument = { documentElement: { dataset: {} }, getElementById: () => null, removeEventListener() {} };
    const fastWindow = { location: { href: url }, addEventListener: (name, fn) => { routeEvents[name] = fn; }, removeEventListener() {} };
    fastWindow.top = fastWindow;
    const fastSandbox = { window: fastWindow, document: fastDocument, module: { exports: {} }, require: () => ({ conversationIdFromUrl: getId }),
      MutationObserver: class { observe() {} disconnect() {} },
      setTimeout: (fn, delay = 0) => { fastTimers.set(++nextTimer, { fn, due: tick + delay }); return nextTimer; }, clearTimeout: id => fastTimers.delete(id) };
    const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
    const advance = async limit => {
      for (let step = 0; step < 30; step++) {
        const readyTimers = [...fastTimers].filter(([, v]) => v.due <= limit).sort((a, b) => a[1].due - b[1].due);
        if (!readyTimers.length) break;
        const [id, timer] = readyTimers[0]; fastTimers.delete(id); tick = timer.due;
        void timer.fn(); await flush();
      }
      tick = limit; await flush();
    };
    vm.runInNewContext(preload, fastSandbox);
    fastSandbox.module.exports({ getSetting: (_i, _k, fallback) => fallback, ipc: { invoke: async (channel, id) => {
      if (channel !== "core-normalizer:sync-open") return { ok: true };
      fastCalls.push({ id, at: tick });
      if (id === "c-one") await new Promise(resolve => { releaseOld = resolve; });
      return { ok: true, pluginVersion: "0.1.5", modelRefreshed: true, displayObserved: true, thoughtLevel: id === "c-two" ? "low" : "high" };
    } } });
    await advance(0);
    assert.equal(fastCalls[0]?.at, 0, "No fixed 700ms wait on opening");
    fastWindow.location.href = url.replace("c-one", "c-two"); routeEvents.hashchange();
    await advance(0);
    assert.equal(fastCalls[1]?.id, "c-two", "A new route cannot be blocked by an old request");
    assert.equal(fastDocument.documentElement.dataset.aionNormalizerThought, "low");
    releaseOld(); await flush(); await advance(120);
    assert.equal(fastDocument.documentElement.dataset.aionNormalizerThought, "low", "Late old replies must not overwrite the new display");
    routeEvents.unload();

    const domSettings = { model: "gpt-fixture", thoughtLevel: "low" };
    const domShared = { K: async (_key, updater) => updater([]) };
    const domContext = { __shared: domShared, __apply: applyConversationSettings, __settings: domSettings,
      document: { querySelector: () => ({ textContent: "GPT-Fixture · low" }) }, requestAnimationFrame: fn => fn(), setTimeout, clearTimeout };
    const runDom = () => vm.runInNewContext(`(${sync.toString()})(__shared,"c-one",{refreshModel:true,settings:__settings},()=>true,__apply)`, domContext);
    assert.equal((await runDom()).displayObserved, true);
    domContext.document.querySelector = () => ({ textContent: "GPT-Fixture · high" });
    const staleDisplay = await runDom();
    assert.equal(staleDisplay.displayObserved, false);
    assert.equal(staleDisplay.code, "DISPLAY_NOT_CONFIRMED");
    domSettings.thoughtLevel = null;
    const absentButVisibleHigh = await runDom();
    assert.equal(absentButVisibleHigh.thoughtLevel, null);
    assert.equal(absentButVisibleHigh.displayObserved, false, "A leftover High label must not survive missing conversation effort");
    assert(!preload.includes("createElement"), "Never add a second header label or link");
    console.log("[6] Conversation normalizer (per-open conversation settings, effort levels, native cache, per-refresh history projection, no metadata writes, origin/stale/build guards): PASS");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};

if (require.main === module) module.exports().catch(error => { console.error(error); process.exitCode = 1; });
