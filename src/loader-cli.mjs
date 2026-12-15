import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { load, bytes, repack, verifyDiff } from "./archive.mjs";

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const LOADER_ID = "aionui-plugin-loader";
const MARKER_START = `/* === AIONUI_PLUGIN:${LOADER_ID}:START === */`;
const MARKER_END = `/* === AIONUI_PLUGIN:${LOADER_ID}:END === */`;

function strip(code) {
  return code
    .replace(/^\s*["']use strict["'];\s*\r?\n?/, "")
    .replace(/\r?\nif\s*\(typeof module\s*!==\s*["']undefined["'][\s\S]*$/, "")
    .trim();
}

export function upsertLoaderBlock(src, body) {
  const full = `${MARKER_START}\n${body.trim()}\n${MARKER_END}`;
  const i0 = src.indexOf(MARKER_START);
  const i1 = src.indexOf(MARKER_END);
  if (i0 !== -1 && i1 !== -1 && i1 > i0) return src.slice(0, i0) + full + src.slice(i1 + MARKER_END.length);
  return src.trimEnd() + "\n\n" + full + "\n";
}

export function removeLoaderBlock(src) {
  const i0 = src.indexOf(MARKER_START);
  const i1 = src.indexOf(MARKER_END);
  if (i0 === -1 || i1 === -1 || i1 <= i0) return { changed: false, code: src };
  const before = src.slice(0, i0).replace(/\s+$/, "");
  const after = src.slice(i1 + MARKER_END.length).replace(/^\s+/, "");
  return { changed: true, code: after ? `${before}\n\n${after}` : `${before}\n` };
}

export function detectAionUiAsar(explicitPath, hintDir = process.cwd()) {
  if (explicitPath) {
    const p = path.resolve(explicitPath);
    if (!fs.existsSync(p)) throw new Error("Specified app.asar not found: " + p);
    return p;
  }
  if (process.env.AIONUI_ASAR && fs.existsSync(process.env.AIONUI_ASAR)) {
    return path.resolve(process.env.AIONUI_ASAR);
  }
  const cands = [];
  if (process.platform === "win32") {
    const localApp = process.env.LOCALAPPDATA || "";
    if (localApp) cands.push(path.join(localApp, "Programs", "AionUi", "resources", "app.asar"));
    cands.push(path.join(process.env.ProgramFiles || "C:\\Program Files", "AionUi", "resources", "app.asar"));
    cands.push(path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "AionUi", "resources", "app.asar"));
    let cur = hintDir;
    for (let i = 0; i < 4; i++) {
      cands.push(path.join(cur, "App", "resources", "app.asar"));
      cands.push(path.join(cur, "resources", "app.asar"));
      cur = path.dirname(cur);
    }
  } else if (process.platform === "darwin") {
    cands.push("/Applications/AionUi.app/Contents/Resources/app.asar");
    cands.push(path.join(os.homedir(), "Applications", "AionUi.app", "Contents", "Resources", "app.asar"));
  } else {
    cands.push("/opt/AionUi/resources/app.asar", "/usr/lib/aionui/resources/app.asar", "/usr/share/aionui/resources/app.asar");
  }
  for (const c of cands) if (c && fs.existsSync(c)) return c;
  throw new Error('Could not auto-detect AionUI app.asar. Pass --asar "<path-to-app.asar>" or set AIONUI_ASAR.');
}

export function detectUserDataDir(asarPath, explicitUserData = "") {
  if (explicitUserData) return path.resolve(explicitUserData);
  if (process.env.AIONUI_USER_DATA) return path.resolve(process.env.AIONUI_USER_DATA);
  // Portable layout check: <root>/App/resources/app.asar -> <root>/Data/AionUI
  const portableRoot = path.dirname(path.dirname(path.dirname(asarPath)));
  const portableData = path.join(portableRoot, "Data", "AionUI");
  if (fs.existsSync(path.join(portableData, "aionui"))) return portableData;
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "AionUi");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "AionUi");
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "AionUi");
}

function checkWritePermission(asarPath) {
  const dir = path.dirname(asarPath);
  const probe = path.join(dir, `.aionui-write-probe-${process.pid}`);
  try {
    fs.writeFileSync(probe, "ok");
    fs.rmSync(probe, { force: true });
  } catch (e) {
    if (e.code === "EACCES" || e.code === "EPERM") {
      throw new Error(
        `Permission denied writing to "${dir}". ` +
          (process.platform === "win32"
            ? "Right-click APPLY.cmd and choose 'Run as administrator' (required when AionUI is installed in Program Files)."
            : "Re-run with elevated permissions (sudo) or install AionUI in a user-writable directory.")
      );
    }
    throw e;
  }
}

function sleepSync(ms) {
  const buf = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(buf, 0, 0, ms);
}

export function stopAionUi(noKill) {
  if (process.platform === "win32") {
    const list = () => {
      const out = execFileSync("tasklist", ["/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true });
      return out.split(/\r?\n/).filter(l => /^"(AionUi\.exe|aioncore\.exe)"/i.test(l));
    };
    if (!list().length) return false;
    if (noKill) { console.log("[ABORT] AionUI is running. Close it first or omit --no-kill."); process.exit(2); }
    console.log("[0/3] Closing running AionUI...");
    const tk = args => { try { execFileSync("taskkill", args, { stdio: "ignore", windowsHide: true }); } catch {} };
    tk(["/IM", "AionUi.exe", "/T"]);
    for (let i = 0; i < 10; i++) { sleepSync(250); if (!list().length) { sleepSync(350); return true; } }
    tk(["/F", "/IM", "AionUi.exe", "/T"]);
    tk(["/F", "/IM", "aioncore.exe", "/T"]);
    for (let i = 0; i < 20; i++) { sleepSync(250); if (!list().length) { sleepSync(400); return true; } }
    if (list().length) throw new Error("Could not close running AionUI processes.");
    return true;
  }
  // macOS / Linux graceful close
  if (noKill) return false;
  try {
    if (process.platform === "darwin") execFileSync("osascript", ["-e", 'tell application "AionUi" to quit'], { stdio: "ignore" });
    else {
      for (const procName of ["aionui", "AionUi"]) {
        try { execFileSync("pkill", ["-x", procName], { stdio: "ignore" }); } catch {}
      }
    }
    sleepSync(1200);
  } catch {}
  return true;
}

function resignMacAppIfNeeded(asarPath) {
  if (process.platform !== "darwin") return;
  const appBundle = path.dirname(path.dirname(path.dirname(asarPath)));
  if (!appBundle.endsWith(".app")) return;
  try {
    execFileSync("codesign", ["--force", "--deep", "--sign", "-", appBundle], { stdio: "inherit" });
    console.log("[macOS] Re-signed AionUi.app ad-hoc for local execution.");
  } catch (e) {
    console.warn("[WARN] macOS codesign failed (you may need Xcode CLT):", e.message);
  }
}

export function relaunchAionUi(asarPath) {
  const appDir = path.dirname(path.dirname(asarPath));
  if (process.platform === "win32") {
    const exe = path.join(appDir, "AionUi.exe");
    if (fs.existsSync(exe)) { spawn(exe, [], { detached: true, stdio: "ignore", windowsHide: false }).unref(); console.log("[LAUNCH] AionUI restarted."); }
  } else if (process.platform === "darwin") {
    const bundle = path.dirname(appDir);
    if (bundle.endsWith(".app")) { spawn("open", [bundle], { detached: true, stdio: "ignore" }).unref(); console.log("[LAUNCH] AionUI restarted."); }
  } else {
    const bin = [path.join(appDir, "aionui"), path.join(appDir, "AionUi")].find(p => fs.existsSync(p));
    if (bin) { spawn(bin, [], { detached: true, stdio: "ignore" }).unref(); console.log("[LAUNCH] AionUI restarted."); }
  }
}

function checkSyntax(map) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aionui-loader-chk-"));
  try {
    for (const [name, code] of Object.entries(map)) {
      const f = path.join(tmp, name);
      fs.writeFileSync(f, code, "utf8");
      execFileSync(process.execPath, ["--check", f], { stdio: "inherit" });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function replaceWithRetry(tmp, dst) {
  let err;
  for (let i = 0; i < 15; i++) {
    try { fs.renameSync(tmp, dst); return; } catch (e) { err = e; sleepSync(250); }
  }
  throw err;
}

export function isLoaderInstalled(asarPath) {
  const arc = load(asarPath);
  const m = bytes(arc, "out/main/index.js").toString("utf8");
  const p = bytes(arc, "out/preload/index.js").toString("utf8");
  return m.includes(MARKER_START) && p.includes(MARKER_START);
}

export function installLoader(asarPath) {
  checkWritePermission(asarPath);
  const t0 = Date.now();
  const arcOld = load(asarPath);
  const mainBody = [
    "try {",
    "  (function() {",
    strip(fs.readFileSync(path.join(SRC_DIR, "loader-main.cjs"), "utf8")),
    "    const __e = require('electron');",
    "    aionPluginLoaderMain({",
    "      app: __e.app,",
    "      appPath: __e.app.getAppPath(),",
    "      ipcMain: __e.ipcMain,",
    "      BrowserWindow: __e.BrowserWindow,",
    "      shell: __e.shell,",
    "      httpRequest: typeof httpRequest === 'function' ? httpRequest : null,",
    "    });",
    "  })();",
    "} catch (e) { console.error('[AionUI-Loader]', e && e.message ? e.message : e); }",
  ].join("\n");
  const preBody = strip(fs.readFileSync(path.join(SRC_DIR, "loader-preload.cjs"), "utf8"));

  const nextMain = upsertLoaderBlock(bytes(arcOld, "out/main/index.js").toString("utf8"), mainBody);
  const nextPre = upsertLoaderBlock(bytes(arcOld, "out/preload/index.js").toString("utf8"), preBody);

  console.log("[1/3] Checking syntax of Loader runtime...");
  checkSyntax({ "main.js": nextMain, "preload.js": nextPre });

  const tmpOut = asarPath + ".loader.tmp";
  console.log("[2/3] Repacking compacted app.asar...");
  repack(arcOld, tmpOut, {
    "out/main/index.js": Buffer.from(nextMain, "utf8"),
    "out/preload/index.js": Buffer.from(nextPre, "utf8"),
  });

  console.log("[3/3] Verifying all leaf members byte-for-byte...");
  const diff = verifyDiff(arcOld, load(tmpOut));
  const allowed = new Set(["out/main/index.js", "out/preload/index.js"]);
  const changed = diff.changed.map(c => (typeof c === "string" ? c : c.path));
  if (diff.added.length !== 0 || diff.removed.length !== 0 || !changed.every(p => allowed.has(p))) {
    fs.rmSync(tmpOut, { force: true });
    throw new Error("Verification failed: unexpected ASAR diff");
  }

  replaceWithRetry(tmpOut, asarPath);
  resignMacAppIfNeeded(asarPath);
  const sec = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`[SUCCESS] AionUI Plugin Loader installed in ${sec}s! (${diff.total} files verified)`);
  return { sec, diff };
}

export function uninstallLoader(asarPath) {
  checkWritePermission(asarPath);
  const t0 = Date.now();
  const arcOld = load(asarPath);
  const m = removeLoaderBlock(bytes(arcOld, "out/main/index.js").toString("utf8"));
  const p = removeLoaderBlock(bytes(arcOld, "out/preload/index.js").toString("utf8"));
  if (!m.changed && !p.changed) { console.log("[OK] Loader is not installed."); return { removed: false }; }
  checkSyntax({ "main.js": m.code, "preload.js": p.code });
  const tmpOut = asarPath + ".loader.uninst.tmp";
  repack(arcOld, tmpOut, {
    "out/main/index.js": Buffer.from(m.code, "utf8"),
    "out/preload/index.js": Buffer.from(p.code, "utf8"),
  });
  const diff = verifyDiff(arcOld, load(tmpOut));
  if (diff.added.length !== 0 || diff.removed.length !== 0) {
    fs.rmSync(tmpOut, { force: true });
    throw new Error("Uninstall verification failed");
  }
  replaceWithRetry(tmpOut, asarPath);
  resignMacAppIfNeeded(asarPath);
  console.log(`[SUCCESS] Loader uninstalled in ${((Date.now() - t0) / 1000).toFixed(2)}s! (Plugins folder preserved)`);
  return { removed: true, diff };
}

export function installPluginFolder(pluginSrcDir, userDataDir) {
  const manifestPath = path.join(pluginSrcDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) throw new Error("Missing manifest.json in " + pluginSrcDir);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const id = String(manifest.id || path.basename(pluginSrcDir));
  const dstDir = path.join(userDataDir, "aionui-plugins", id);
  fs.mkdirSync(path.dirname(dstDir), { recursive: true });
  fs.rmSync(dstDir, { recursive: true, force: true });
  fs.cpSync(pluginSrcDir, dstDir, { recursive: true });
  console.log(`[PLUGIN] Installed "${manifest.name || id}" (${manifest.version || "1.0.0"}) -> ${dstDir}`);
  return { id, dstDir, manifest };
}

export function installCorePlugins(userDataDir) {
  const coreRoot = path.join(path.dirname(SRC_DIR), "core-plugins");
  if (!fs.existsSync(coreRoot)) return [];
  const installed = [];
  for (const ent of fs.readdirSync(coreRoot, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const dir = path.join(coreRoot, ent.name);
    if (fs.existsSync(path.join(dir, "manifest.json"))) {
      installed.push(installPluginFolder(dir, userDataDir));
    }
  }
  return installed;
}

export function uninstallPluginFolder(id, userDataDir) {
  const dstDir = path.join(userDataDir, "aionui-plugins", String(id));
  if (!fs.existsSync(dstDir)) {
    console.log(`[OK] Plugin "${id}" is not installed in ${dstDir}`);
    return { removed: false, dstDir };
  }
  fs.rmSync(dstDir, { recursive: true, force: true });
  console.log(`[PLUGIN] Uninstalled "${id}" -> removed ${dstDir}`);
  return { removed: true, dstDir };
}

export function selfTestPluginFolder(pluginSrcDir) {
  const manifestPath = path.join(pluginSrcDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) throw new Error("Missing manifest.json in " + pluginSrcDir);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (!manifest.id || !manifest.name) throw new Error("manifest.json must define id and name");
  const checked = [];
  for (const ent of fs.readdirSync(pluginSrcDir, { withFileTypes: true })) {
    if (ent.isFile() && /\.(cjs|js|mjs)$/i.test(ent.name)) {
      const fp = path.join(pluginSrcDir, ent.name);
      execFileSync(process.execPath, ["--check", fp], { stdio: "inherit" });
      checked.push(ent.name);
    }
  }
  console.log(`[SELF-TEST OK] ${manifest.id}@${manifest.version || "1.0.0"} (${checked.length} scripts syntax-verified)`);
  return { manifest, checked };
}

export function runPluginBootstrapCli(pluginSrcDir, argv = process.argv.slice(2)) {
  let cmd = "apply", asar = "", userDataArg = "", noKill = false, noRelaunch = false, offline = false;
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--asar" && argv[i + 1]) asar = argv[++i];
    else if (argv[i] === "--user-data" && argv[i + 1]) userDataArg = argv[++i];
    else if (argv[i] === "--no-kill") noKill = true;
    else if (argv[i] === "--no-relaunch") noRelaunch = true;
    else if (argv[i] === "--offline") { offline = true; noRelaunch = true; }
    else if (!argv[i].startsWith("-")) pos.push(argv[i]);
  }
  if (pos[0]) cmd = pos[0].toLowerCase();

  try {
    if (cmd === "self-test") {
      selfTestPluginFolder(pluginSrcDir);
      return;
    }
    const manifest = JSON.parse(fs.readFileSync(path.join(pluginSrcDir, "manifest.json"), "utf8"));
    const asarPath = detectAionUiAsar(asar, path.dirname(pluginSrcDir));
    const userData = detectUserDataDir(asarPath, userDataArg);
    if (cmd === "status") {
      printStatus(asarPath, userData);
      return;
    }
    if (cmd === "apply" || cmd === "install") {
      selfTestPluginFolder(pluginSrcDir);
      const loaderReady = isLoaderInstalled(asarPath);
      if (!offline && (!loaderReady || !noRelaunch)) stopAionUi(noKill);
      if (!loaderReady) {
        console.log("[BOOTSTRAP] First-time setup: installing AionUI Plugin Loader into app.asar...");
        installLoader(asarPath);
      } else {
        console.log("[HOT-INSTALL] AionUI Plugin Loader already active — skipping app.asar repack.");
      }
      installPluginFolder(pluginSrcDir, userData);
      if (!noRelaunch) relaunchAionUi(asarPath);
      return;
    }
    if (cmd === "uninstall" || cmd === "rollback") {
      const wasRunning = !offline && !noRelaunch ? stopAionUi(noKill) : false;
      uninstallPluginFolder(manifest.id, userData);
      if (!noRelaunch && wasRunning) relaunchAionUi(asarPath);
      return;
    }
    console.log("Usage: node src/deploy.mjs [apply|uninstall|status|self-test] [--asar <path>] [--user-data <dir>] [--no-kill] [--no-relaunch]");
    process.exit(1);
  } catch (e) {
    console.error("[ERROR]", e.message || e);
    process.exit(1);
  }
}

export function printStatus(asarPath, userDataDir) {
  const installed = isLoaderInstalled(asarPath);
  const pluginsDir = path.join(userDataDir, "aionui-plugins");
  const safeMode = fs.existsSync(path.join(pluginsDir, "SAFE_MODE"));
  console.log("=== AionUI Plugin Loader Status ===");
  console.log("  app.asar   :", asarPath);
  console.log("  Loader     :", installed ? "INSTALLED" : "NOT INSTALLED (run 'apply' after AionUI updates)");
  console.log("  Plugins dir:", pluginsDir);
  console.log("  Safe Mode  :", safeMode ? "ON (remove SAFE_MODE file to re-enable plugins)" : "OFF");
  if (fs.existsSync(pluginsDir)) {
    const dirs = fs.readdirSync(pluginsDir, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith("_"));
    console.log("  Hot plugins:", dirs.length);
    for (const d of dirs) {
      const mp = path.join(pluginsDir, d.name, "manifest.json");
      if (!fs.existsSync(mp)) continue;
      try {
        const m = JSON.parse(fs.readFileSync(mp, "utf8"));
        console.log(`    - ${m.id} (${m.version}) : ${m.name}`);
      } catch {
        console.log(`    - ${d.name} : [invalid manifest.json]`);
      }
    }
  }
}

// CLI entry point
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const argv = process.argv.slice(2);
  let cmd = "status", asar = "", userDataArg = "", pluginDir = "", noKill = false, noRelaunch = false, offline = false, noCore = false;
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--asar" && argv[i + 1]) asar = argv[++i];
    else if (argv[i] === "--user-data" && argv[i + 1]) userDataArg = argv[++i];
    else if (argv[i] === "--plugin" && argv[i + 1]) pluginDir = argv[++i];
    else if (argv[i] === "--no-kill") noKill = true;
    else if (argv[i] === "--no-relaunch") noRelaunch = true;
    else if (argv[i] === "--no-core") noCore = true;
    else if (argv[i] === "--offline") { offline = true; noRelaunch = true; }
    else if (!argv[i].startsWith("-")) pos.push(argv[i]);
  }
  if (pos[0]) cmd = pos[0].toLowerCase();

  try {
    const asarPath = detectAionUiAsar(asar, path.dirname(SRC_DIR));
    const userData = detectUserDataDir(asarPath, userDataArg);
    if (cmd === "status") {
      printStatus(asarPath, userData);
    } else if (cmd === "apply" || cmd === "install") {
      if (!offline) stopAionUi(noKill);
      installLoader(asarPath);
      if (!noCore) installCorePlugins(userData);
      if (pluginDir) installPluginFolder(path.resolve(pluginDir), userData);
      if (!noRelaunch) relaunchAionUi(asarPath);
    } else if (cmd === "install-plugin") {
      const targetDir = pluginDir || pos[1];
      if (!targetDir) throw new Error("Usage: install-plugin <plugin-folder>");
      installPluginFolder(path.resolve(targetDir), userData);
      if (!isLoaderInstalled(asarPath)) {
        if (!offline) stopAionUi(noKill);
        installLoader(asarPath);
        if (!noRelaunch) relaunchAionUi(asarPath);
      } else {
        console.log("[INFO] Loader already active! Restart AionUI to load the new plugin.");
      }
    } else if (cmd === "uninstall-plugin") {
      const id = pos[1];
      if (!id) throw new Error("Usage: uninstall-plugin <plugin-id>");
      const dst = path.join(userData, "aionui-plugins", id);
      fs.rmSync(dst, { recursive: true, force: true });
      console.log("[OK] Removed plugin folder:", dst);
    } else if (cmd === "uninstall" || cmd === "rollback") {
      if (!offline) stopAionUi(noKill);
      uninstallLoader(asarPath);
      if (!noRelaunch) relaunchAionUi(asarPath);
    } else {
      console.log("Usage: node src/loader-cli.mjs [status|apply|install-plugin <dir>|uninstall-plugin <id>|uninstall] [--asar <path>]");
      process.exit(1);
    }
  } catch (e) {
    console.error("[ERROR]", e.message || e);
    process.exit(1);
  }
}
