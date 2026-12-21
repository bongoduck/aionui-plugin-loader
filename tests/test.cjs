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

  // 5. Core Plugin: Safe Delete Guard end-to-end tests
  const { execFileSync } = require("node:child_process");
  const { DatabaseSync } = require("node:sqlite");
  const { aionSafeDeleteHook } = require("../core-plugins/core-safe-delete-guard/main.cjs");
  const sdTmp = fs.mkdtempSync(path.join(os.tmpdir(), "aionui-sd-test-"));
  const sdEvil = sdTmp + "-evil";
  async function runSafeDeleteTests() {
    try {
      const aionDir = path.join(sdTmp, "aionui");
      const codexDir = path.join(sdTmp, "codex");
      fs.mkdirSync(aionDir, { recursive: true });
      fs.mkdirSync(codexDir, { recursive: true });

      const db = new DatabaseSync(path.join(aionDir, "aionui-backend.db"));
      db.exec("CREATE TABLE conversations (id TEXT PRIMARY KEY, name TEXT, type TEXT, extra TEXT)");
      const ins = db.prepare("INSERT INTO conversations VALUES (?, ?, ?, ?)");
      ins.run("c-trash", "Trash Chat", "codex", JSON.stringify({ codexSessionId: "sid-rm" }));
      ins.run("c-quar", "Quarantine Chat", "acp", JSON.stringify({ acpSessionId: "sid-shared" }));
      ins.run("c-keep", "Keep Chat", "acp", JSON.stringify({ acpSessionId: "sid-shared" }));

      // Create aionrs-sessions + AionUI 2.2.2 user-scoped session-skills with nested NTFS junction / symlink
      const rsTrash = path.join(aionDir, "aionrs-sessions", "sessions", "c-trash");
      const rsQuar = path.join(aionDir, "aionrs-sessions", "sessions", "c-quar");
      fs.mkdirSync(rsTrash, { recursive: true });
      fs.writeFileSync(path.join(rsTrash, "state.json"), '{"v":1}', "utf8");
      fs.mkdirSync(rsQuar, { recursive: true });
      fs.writeFileSync(path.join(rsQuar, "state.json"), '{"v":2}', "utf8");

      const preciousTarget = path.join(sdTmp, "builtin-skills-target");
      fs.mkdirSync(preciousTarget, { recursive: true });
      fs.writeFileSync(path.join(preciousTarget, "KEEP.txt"), "precious", "utf8");

      const nestedSkillsDir = path.join(aionDir, "session-skills", "user_test01", "c-trash", "skills");
      fs.mkdirSync(nestedSkillsDir, { recursive: true });
      const nestedLink = path.join(nestedSkillsDir, "demo-skill");
      if (process.platform === "win32") {
        execFileSync("cmd.exe", ["/c", "mklink", "/J", nestedLink, preciousTarget], { stdio: "pipe" });
      } else {
        fs.symlinkSync(preciousTarget, nestedLink, "dir");
      }

      const idxPath = path.join(codexDir, "session_index.jsonl");
      fs.writeFileSync(
        idxPath,
        [JSON.stringify({ id: "sid-rm" }), JSON.stringify({ id: "sid-shared" })].join("\n") + "\n",
        "utf8"
      );

      const handlers = new Map();
      const trashed = [];
      let sdCfg = { mode: "trash", retentionDays: 14 };
      const hook = aionSafeDeleteHook({
        userDataDir: sdTmp,
        codexHomeDir: codexDir,
        ipcMain: { removeHandler: c => handlers.delete(c), handle: (c, f) => handlers.set(c, f) },
        shell: {
          trashItem: async p => { trashed.push(p); fs.rmSync(p, { recursive: true, force: true }); },
          openPath: async () => "",
        },
        isTrustedSender: () => true,
        getSettings: () => sdCfg,
      });

      await hook.scanOnce();
      db.prepare("DELETE FROM conversations WHERE id = 'c-trash'").run();
      const resTrash = await hook.scanOnce();
      assert.strictEqual(resTrash.deleted, 1);
      assert.strictEqual(fs.existsSync(rsTrash), false, "aionrs-sessions orphan must be trashed");
      assert.strictEqual(fs.existsSync(path.join(aionDir, "session-skills", "user_test01", "c-trash")), false, "user-scoped session-skills must be cleaned");
      assert.strictEqual(fs.existsSync(path.join(preciousTarget, "KEEP.txt")), true, "Junction target must remain intact");
      const idxAfter = fs.readFileSync(idxPath, "utf8");
      assert(!idxAfter.includes("sid-rm") && idxAfter.includes("sid-shared"), "Codex index must remove only unreferenced session");

      // Open-folder on trashed item MUST NOT recreate deleted directory
      const openRes = await handlers.get("aion-safe-delete:open-folder")({}, rsTrash);
      assert.strictEqual(openRes.ok, true);
      assert.strictEqual(openRes.existed, false);
      assert.strictEqual(fs.existsSync(rsTrash), false, "open-folder must never recreate deleted path");

      // Path containment must reject sibling prefix bypass (sdTmp-evil)
      fs.mkdirSync(sdEvil, { recursive: true });
      const evilFile = path.join(sdEvil, "outside.txt");
      fs.writeFileSync(evilFile, "keep", "utf8");
      const bypassRes = await handlers.get("aion-safe-delete:trash-item")({}, evilFile);
      assert.strictEqual(bypassRes.ok, false, "Must reject sibling prefix path outside userData");
      assert.strictEqual(fs.existsSync(evilFile), true, "File outside userData must never be deleted");

      // Quarantine mode + restore + overwrite guard + empty stageDir cleanup
      sdCfg = { mode: "quarantine", retentionDays: 14 };
      db.prepare("DELETE FROM conversations WHERE id = 'c-quar'").run();
      await hook.scanOnce();
      assert.strictEqual(fs.existsSync(rsQuar), false);
      assert(fs.readFileSync(idxPath, "utf8").includes("sid-shared"), "Shared Codex session must stay intact");

      const list1 = await handlers.get("aion-safe-delete:list")({});
      const qItem = list1.ledger.find(x => x.convId === "c-quar");
      assert(qItem && qItem.restorable && qItem.existsInStage, "Quarantined item must be restorable");

      // Refuses overwrite if destination already exists
      fs.mkdirSync(rsQuar, { recursive: true });
      const overwriteRes = await handlers.get("aion-safe-delete:restore")({}, qItem.stagedPath, qItem.originalPath);
      assert.strictEqual(overwriteRes.ok, false, "Restore must refuse overwriting existing destination");
      fs.rmSync(rsQuar, { recursive: true, force: true });

      const restoreOk = await handlers.get("aion-safe-delete:restore")({}, qItem.stagedPath, qItem.originalPath);
      assert.strictEqual(restoreOk.ok, true, "Restore must succeed when destination is free");
      assert.strictEqual(fs.existsSync(path.join(rsQuar, "state.json")), true, "Restored file must exist");
      assert.strictEqual(fs.existsSync(qItem.stageDir), false, "Empty quarantine stageDir must be cleaned after restore");

      const list2 = await handlers.get("aion-safe-delete:list")({});
      const qAfter = list2.ledger.find(x => x.convId === "c-quar");
      assert.strictEqual(qAfter.action, "restored");
      assert.strictEqual(qAfter.restorable, false);

      // Deleting a chat with 0 leftover files still records a transparent clean_verified entry
      db.prepare("DELETE FROM conversations WHERE id = 'c-keep'").run();
      await hook.scanOnce();
      const list3 = await handlers.get("aion-safe-delete:list")({});
      const vEntry = list3.ledger.find(x => x.convId === "c-keep");
      assert(vEntry && vEntry.action === "clean_verified", "Zero-orphan deletion must record clean_verified ledger entry");

      db.close();
      console.log("[5] Core Safe Delete Guard (trash, quarantine, user_* skills + junction safety, boundary & restore): PASS");
      await require("./normalizer.test.cjs")();
      await require("./cli-fixes.test.cjs")();
      console.log("PLUGIN_LOADER_TESTS_PASSED");
    } finally {
      fs.rmSync(sdTmp, { recursive: true, force: true });
      fs.rmSync(sdEvil, { recursive: true, force: true });
    }
  }
  runSafeDeleteTests().catch(err => {
    console.error(err);
    process.exit(1);
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
