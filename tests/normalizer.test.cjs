"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { pathToFileURL } = require("node:url");
const base = "../core-plugins/core-aionui-normalizer/";
const { normalizeWorkspacePath: normalize, conversationIdFromUrl: getId, selectModel, normalizeThoughtOptions } = require(base + "normalizers.cjs");
const { synchronizeOpenedConversation: sync } = require(base + "renderer.cjs");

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
  assert.equal(persisted.level, "high");
  assert.equal(persisted.source, "conversation-settings");
  assert.equal(persisted.options[1].options.length, 0, "Persisted fallback must not invent editable effort levels");
  assert.equal(normalizeThoughtOptions([], "low", "xhigh").level, "xhigh");
  assert.equal(normalizeThoughtOptions([], "<invalid>").level, null);
  assert.equal(normalizeThoughtOptions([], null).options.length, 0);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aion-normalizer-test-"));
  try {
    const app = path.join(tmp, "app"), data = path.join(tmp, "data"), assets = path.join(app, "out", "renderer", "assets");
    fs.mkdirSync(assets, { recursive: true });
    fs.writeFileSync(path.join(assets, "index-fixture.js"), 'Kt as H Eu as K aCa=(e,t)=>');
    fs.writeFileSync(path.join(assets, "RuntimeSelectorPill-fixture.js"), '["acp-config-options",e]');
    const url = pathToFileURL(path.join(app, "out", "renderer", "index.html")).href + "#/conversation/c-one";
    const journalPath = path.join(data, "aionui-normalizer", "workspace-journal.json");
    let workspace = variants[0], modelNumber = 0, mutations = [], current = true;
    const shared = {
      H: {
        get: { invoke: async () => ({ type: "acp", extra: { workspace, current_model_id: "stale-initial", thought_level: "high", privateField: "DO_NOT_EXPORT" } }) },
        update: { invoke: async arg => {
          const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
          assert.equal(journal.entries["c-one"].state, "prepared", "Before-image must exist before metadata update");
          assert.deepEqual(Object.keys(arg.updates), ["extra"]);
          assert.equal(arg.merge_extra, true);
          workspace = arg.updates.extra.workspace;
        } },
        ensureRuntime: { invoke: async () => ({ config_options: [{ id: "model", category: "model", type: "select", current_value: "runtime-" + (++modelNumber), options: [] }] }) },
      },
      K: async (...args) => { mutations.push(args); },
    };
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
    assert.equal(first.model, "runtime-1");
    assert.equal(first.thoughtLevel, "high");
    assert.equal(first.thoughtLevelSource, "conversation-settings");
    assert.equal(first.workspaceChanged, true);
    assert.equal(workspace, normalize(variants[0]));
    assert.equal(JSON.parse(fs.readFileSync(journalPath, "utf8")).entries["c-one"].original, variants[0]);
    assert(!JSON.stringify(first).includes("DO_NOT_EXPORT"));
    assert(!JSON.stringify(first).includes("workspaceBefore"));
    assert.equal(mutations[0][0][0], "acp-config-options");
    assert.equal(mutations[0][0][1], "c-one");
    assert.equal(mutations[0][2].revalidate, false);
    const second = await call();
    assert.equal(second.model, "runtime-2", "Every open must refresh, not reuse the initial assistant value");
    assert.equal(second.workspaceChanged, false);
    assert.equal(JSON.parse(fs.readFileSync(journalPath, "utf8")).entries["c-one"].original, variants[0]);
    const realUpdate = shared.H.update.invoke;
    workspace = variants[0];
    shared.H.update.invoke = async () => {}; // An acknowledged but ineffective write is not success.
    assert.equal((await call()).code, "WORKSPACE_VERIFY_FAILED");
    assert.equal(JSON.parse(fs.readFileSync(journalPath, "utf8")).entries["c-one"].state, "not-confirmed");
    shared.H.update.invoke = realUpdate;
    workspace = normalize(variants[0]);
    const rejected = await handlers.get("core-normalizer:sync-open")({ trusted: false, sender }, "c-one");
    assert.equal(rejected.code, "UNTRUSTED_ORIGIN");
    assert.equal((await handlers.get("core-normalizer:sync-open")({ trusted: true, sender }, "../../bad")).code, "INVALID_CONVERSATION");
    assert.equal((await handlers.get("core-normalizer:sync-open")({ trusted: true, sender }, "c-other")).code, "STALE_NAVIGATION");
    settings = { refreshModelOnOpen: false, normalizeWorkspaceOnOpen: false };
    assert.equal((await call()).code, "DISABLED");
    const count = mutations.length;
    shared.H.ensureRuntime.invoke = async () => { current = false; return { config_options: [{ id: "model", current_value: "late" }] }; };
    const late = await sync(shared, "c-one", { refreshModel: true }, () => current, selectModel, normalizeThoughtOptions);
    assert.equal(late.code, "STALE_NAVIGATION");
    assert.equal(mutations.length, count);
    current = true;
    shared.H.ensureRuntime.invoke = async () => ({ config_options: [] });
    assert.equal((await sync(shared, "c-one", { refreshModel: true }, () => current, selectModel, normalizeThoughtOptions)).code, "NO_RUNTIME_MODEL");
    const conflict = await sync(shared, "c-one", { workspaceBefore: "other", workspaceAfter: "new" }, () => true, selectModel, normalizeThoughtOptions);
    assert.equal(conflict.code, "WORKSPACE_CHANGED_EXTERNALLY");
    fs.writeFileSync(path.join(assets, "index-fixture.js"), "unknown build");
    settings = {};
    assert.equal((await call()).code, "UNSUPPORTED_OR_UNAVAILABLE");
    // Preload navigation lifecycle: re-opening the same chat after leaving refreshes again.
    let observed, timerFn, settingListener, unloaded, calls = 0, disconnected = false;
    const document = { documentElement: { dataset: {} } };
    const window = { location: { href: url }, addEventListener: (name, fn) => { if (name === "unload") unloaded = fn; }, removeEventListener() {} };
    window.top = window;
    const preload = fs.readFileSync(path.join(__dirname, base, "preload.cjs"), "utf8");
    const sandbox = { window, document, module: { exports: {} }, require: () => ({ conversationIdFromUrl: getId }),
      MutationObserver: class { constructor(fn) { observed = fn; } observe() {} disconnect() { disconnected = true; } },
      setTimeout: fn => { timerFn = fn; return 1; }, clearTimeout() {} };
    vm.runInNewContext(preload, sandbox);
    let enabled = true, unsubscribed = false;
    sandbox.module.exports({ getSetting: () => enabled, ipc: { invoke: async () => { calls++; return { ok: true }; } },
      onSettingChange: fn => { settingListener = fn; return () => { unsubscribed = true; }; } });
    await timerFn(); assert.equal(calls, 1);
    observed(); await timerFn(); assert.equal(calls, 1);
    window.location.href = url.replace("/conversation/c-one", "/settings"); observed(); await timerFn();
    window.location.href = url; observed(); await timerFn(); assert.equal(calls, 2);
    enabled = false; settingListener({ id: "core-aionui-normalizer" }); await timerFn(); assert.equal(calls, 2);
    enabled = true; settingListener({ id: "core-aionui-normalizer" }); await timerFn(); assert.equal(calls, 3);
    unloaded(); assert(disconnected && unsubscribed);
    console.log("[6] Conversation normalizer (paths, per-open runtime refresh, native cache, journal, origin/stale/build guards): PASS");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};

if (require.main === module) module.exports().catch(error => { console.error(error); process.exitCode = 1; });
