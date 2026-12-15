"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { aionPluginLoaderMain } = require("../src/loader-main.cjs");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aionui-loader-test-"));
try {
  const pluginsDir = path.join(tmp, "aionui-plugins");
  fs.mkdirSync(path.join(pluginsDir, "healthy-plugin"), { recursive: true });
  fs.mkdirSync(path.join(pluginsDir, "crashing-plugin"), { recursive: true });

  // 1. Healthy plugin with settings schema
  fs.writeFileSync(
    path.join(pluginsDir, "healthy-plugin", "manifest.json"),
    JSON.stringify({
      id: "healthy-plugin",
      name: "Healthy Plugin",
      version: "1.0.0",
      main: "main.cjs",
      settings: [{ key: "autoFollow", type: "boolean", default: true, label: "Auto follow" }],
    }),
    "utf8"
  );
  fs.writeFileSync(
    path.join(pluginsDir, "healthy-plugin", "main.cjs"),
    `module.exports = function init(ctx) { globalThis.__healthyInit = ctx.getSettings().autoFollow; ctx.saveSetting("autoFollow", false); };`,
    "utf8"
  );

  // 2. Deliberately crashing plugin to prove fault isolation
  fs.writeFileSync(
    path.join(pluginsDir, "crashing-plugin", "manifest.json"),
    JSON.stringify({ id: "crashing-plugin", name: "Broken Plugin", version: "0.1.0", main: "main.cjs" }),
    "utf8"
  );
  fs.writeFileSync(
    path.join(pluginsDir, "crashing-plugin", "main.cjs"),
    `module.exports = function init() { throw new Error("INTENTIONAL_CRASH_TEST"); };`,
    "utf8"
  );

  // Run loader — MUST NOT throw despite crashing-plugin!
  const loader = aionPluginLoaderMain({ userDataDir: tmp });
  const pub = loader.listPublic();
  const healthy = pub.plugins.find(p => p.id === "healthy-plugin");
  const broken = pub.plugins.find(p => p.id === "crashing-plugin");

  assert.strictEqual(globalThis.__healthyInit, true, "Healthy plugin must initialize with default setting");
  assert.strictEqual(healthy.status, "loaded");
  assert.strictEqual(healthy.values.autoFollow, false, "Setting persistence must update live");
  assert.strictEqual(broken.status, "error", "Broken plugin must be isolated in error state");
  assert(broken.error.includes("INTENTIONAL_CRASH_TEST"), "Error message must be recorded cleanly");
  console.log("[1] Fault isolation & unified settings persistence: PASS");

  // 3. Sandboxed Electron preload simulation (ONLY require("electron") allowed, node:fs MUST fail!)
  fs.rmSync(path.join(pluginsDir, "SAFE_MODE"), { force: true });
  fs.writeFileSync(
    path.join(pluginsDir, "healthy-plugin", "manifest.json"),
    JSON.stringify({
      id: "healthy-plugin",
      name: "Healthy Plugin",
      version: "1.0.0",
      main: "main.cjs",
      preload: "preload.cjs",
      settings: [{ key: "autoFollow", type: "boolean", default: true, label: "Auto follow" }],
    }),
    "utf8"
  );
  fs.writeFileSync(
    path.join(pluginsDir, "healthy-plugin", "helper.cjs"),
    `module.exports = { greeting: "SANDBOX_OK" };`,
    "utf8"
  );
  fs.writeFileSync(
    path.join(pluginsDir, "healthy-plugin", "preload.cjs"),
    `const h = require("./helper.cjs"); module.exports = (host) => { window.__sandboxLoaded = h.greeting + ":" + host.version; };`,
    "utf8"
  );
  const vm = require("node:vm");
  const bootLoader = aionPluginLoaderMain({ userDataDir: tmp });
  const bootPayload = bootLoader.listPublic(true);
  const preSrc = fs.readFileSync(path.join(__dirname, "..", "src", "loader-preload.cjs"), "utf8");
  const fakeWindow = { top: null };
  fakeWindow.top = fakeWindow;
  const sandbox = {
    window: fakeWindow,
    console,
    navigator: { language: "zh-TW" },
    require: (id) => {
      if (id === "electron") {
        return {
          ipcRenderer: {
            sendSync: (ch) => (ch === "aion-loader:bootstrap-sync" ? bootPayload : null),
            on: () => {},
            invoke: async () => ({ ok: true }),
          },
        };
      }
      throw new Error("SANDBOX_FORBIDS_REQUIRE:" + id);
    },
  };
  vm.runInNewContext(preSrc, sandbox);
  assert.strictEqual(fakeWindow.__sandboxLoaded, "SANDBOX_OK:1.0.1", "Preload bundle must load cleanly under strict sandbox:true");
  console.log("[3] Strict Electron sandbox:true preload bundle test: PASS");

  // 4. Safe Mode kill-switch test
  delete globalThis.__healthyInit;
  fs.writeFileSync(path.join(pluginsDir, "SAFE_MODE"), "", "utf8");
  const safeLoader = aionPluginLoaderMain({ userDataDir: tmp });
  const safePub = safeLoader.listPublic();
  assert.strictEqual(safePub.safeMode, true);
  assert.strictEqual(globalThis.__healthyInit, undefined, "Safe Mode must skip executing plugin code");
  assert(safePub.plugins.every(p => p.status === "safe-mode"));
  console.log("[4] Safe Mode kill-switch: PASS");

  console.log("PLUGIN_LOADER_TESTS_PASSED");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
