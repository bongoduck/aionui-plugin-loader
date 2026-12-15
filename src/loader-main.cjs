"use strict";
// AionUI Plugin Loader v1.0 - Main Process Runtime (~130 lines, zero dependencies)
// Loads hot-pluggable community plugins from <userData>/aionui-plugins/<plugin-id>/
// Features: Safe Mode kill-switch, per-plugin try/catch fault isolation, unified settings store & IPC.

function aionPluginLoaderMain({ app, appPath, ipcMain, BrowserWindow, shell, httpRequest, userDataDir } = {}) {
  const fs = require("node:fs");
  const path = require("node:path");
  const os = require("node:os");
  const { fileURLToPath } = require("node:url");

  const resolvedUserData =
    userDataDir ||
    (app && typeof app.getPath === "function" ? app.getPath("userData") : path.join(os.homedir(), ".aionui-plugins-data"));
  const resolvedAppPath =
    appPath || (app && typeof app.getAppPath === "function" ? app.getAppPath() : process.cwd());

  const pluginsDir = path.join(resolvedUserData, "aionui-plugins");
  const settingsDir = path.join(pluginsDir, "_settings");
  const statePath = path.join(pluginsDir, "loader-state.json");
  const safeModeFlag = path.join(pluginsDir, "SAFE_MODE");

  fs.mkdirSync(pluginsDir, { recursive: true });
  fs.mkdirSync(settingsDir, { recursive: true });

  function isTrustedSender(event, allowBootstrapBlank = false) {
    try {
      if (!event?.senderFrame || event.senderFrame !== event.sender?.mainFrame) return false;
      const rawUrl = String(event.senderFrame.url || "");
      if (allowBootstrapBlank && (!rawUrl || rawUrl === "about:blank")) return true;
      const u = new URL(rawUrl);
      if (u.protocol === "file:" && resolvedAppPath) {
        return (
          path.resolve(fileURLToPath(u)).toLowerCase() ===
          path.resolve(resolvedAppPath, "out/renderer/index.html").toLowerCase()
        );
      }
      if (u.protocol === "aionui:") return true;
      return (u.protocol === "http:" || u.protocol === "https:") && (u.hostname === "127.0.0.1" || u.hostname === "localhost");
    } catch {
      return false;
    }
  }

  function readState() {
    try {
      if (fs.existsSync(statePath)) return JSON.parse(fs.readFileSync(statePath, "utf8"));
    } catch {}
    return { disabled: {} };
  }

  function writeState(st) {
    const tmp = statePath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(st, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, statePath);
  }

  function readPluginSettings(id, schema = []) {
    const out = {};
    for (const s of schema || []) out[s.key] = s.default;
    const p = path.join(settingsDir, `${id}.json`);
    try {
      if (fs.existsSync(p)) Object.assign(out, JSON.parse(fs.readFileSync(p, "utf8")));
    } catch {}
    return out;
  }

  function writePluginSetting(id, key, value, schema = []) {
    const cur = readPluginSettings(id, schema);
    cur[key] = value;
    const p = path.join(settingsDir, `${id}.json`);
    const tmp = p + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(cur, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, p);
    return cur;
  }

  function broadcast(channel, payload) {
    if (!BrowserWindow || typeof BrowserWindow.getAllWindows !== "function") return;
    for (const w of BrowserWindow.getAllWindows()) {
      try {
        if (!w.isDestroyed() && w.webContents && !w.webContents.isDestroyed()) {
          w.webContents.send(channel, payload);
        }
      } catch {}
    }
  }

  const registry = new Map();
  const safeMode = fs.existsSync(safeModeFlag);

  function discoverAndLoad() {
    const st = readState();
    let entries = [];
    try {
      entries = fs.readdirSync(pluginsDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith("_") || ent.name.startsWith(".")) continue;
      const dir = path.join(pluginsDir, ent.name);
      const manifestPath = path.join(dir, "manifest.json");
      if (!fs.existsSync(manifestPath)) continue;

      let manifest;
      try {
        manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      } catch (e) {
        registry.set(ent.name, {
          id: ent.name,
          name: ent.name,
          version: "0.0.0",
          description: "",
          dir,
          enabled: false,
          status: "error",
          error: "Invalid manifest.json: " + e.message,
          settings: [],
          values: {},
        });
        continue;
      }

      const id = String(manifest.id || ent.name);
      const disabledFlag = st.disabled?.[id];
      const enabled = disabledFlag === undefined ? manifest.enabledByDefault !== false : !disabledFlag;
      const values = readPluginSettings(id, manifest.settings || []);

      const record = {
        id,
        name: String(manifest.name || id),
        version: String(manifest.version || "1.0.0"),
        description: String(manifest.description || ""),
        author: String(manifest.author || ""),
        homepage: String(manifest.homepage || ""),
        dir,
        mainFile: manifest.main ? path.join(dir, manifest.main) : null,
        preloadFile: manifest.preload ? path.join(dir, manifest.preload) : null,
        enabled,
        status: safeMode ? "safe-mode" : enabled ? "loaded" : "disabled",
        error: null,
        settings: Array.isArray(manifest.settings) ? manifest.settings : [],
        values,
      };
      registry.set(id, record);

      if (!safeMode && enabled && record.mainFile && fs.existsSync(record.mainFile)) {
        try {
          const mod = require(record.mainFile);
          const initFn = typeof mod === "function" ? mod : mod?.init || mod?.default;
          if (typeof initFn === "function") {
            initFn({
              app,
              appPath: resolvedAppPath,
              userDataDir: resolvedUserData,
              pluginDir: dir,
              ipcMain,
              BrowserWindow,
              shell,
              httpRequest,
              isTrustedSender,
              getSettings: () => readPluginSettings(id, record.settings),
              saveSetting: (k, v) => {
                const updated = writePluginSetting(id, k, v, record.settings);
                record.values = updated;
                broadcast("aion-loader:setting-changed", { id, key: k, value: v, values: updated });
                return updated;
              },
            });
          }
        } catch (e) {
          record.status = "error";
          record.error = e?.message || String(e);
          console.error(`[AionUI-Loader] Plugin "${id}" main failed:`, record.error);
        }
      }
    }
  }

  function readPreloadBundle(rec) {
    if (!rec.preloadFile || !fs.existsSync(rec.preloadFile)) return null;
    try {
      const entry = fs.readFileSync(rec.preloadFile, "utf8");
      const files = {};
      const baseDir = path.dirname(rec.preloadFile);
      for (const ent of fs.readdirSync(baseDir, { withFileTypes: true })) {
        if (!ent.isFile() || !/\.(cjs|js|json)$/i.test(ent.name)) continue;
        const fp = path.join(baseDir, ent.name);
        if (path.resolve(fp) === path.resolve(rec.preloadFile)) continue;
        files["./" + ent.name] = fs.readFileSync(fp, "utf8");
      }
      return { entry, files };
    } catch (e) {
      rec.status = "error";
      rec.error = "Preload read failed: " + (e?.message || String(e));
      return null;
    }
  }

  function listPublic(includeBundles = false) {
    return {
      ok: true,
      loaderVersion: "1.0.1",
      safeMode,
      pluginsDir,
      plugins: Array.from(registry.values()).map(r => ({
        id: r.id,
        name: r.name,
        version: r.version,
        description: r.description,
        author: r.author,
        homepage: r.homepage,
        enabled: r.enabled,
        status: r.status,
        error: r.error,
        settings: r.settings,
        values: readPluginSettings(r.id, r.settings),
        hasPreload: Boolean(r.preloadFile && fs.existsSync(r.preloadFile)),
        preloadFile: r.preloadFile && fs.existsSync(r.preloadFile) ? r.preloadFile : null,
        preloadBundle: includeBundles && !safeMode && r.enabled && r.status !== "error" ? readPreloadBundle(r) : null,
      })),
    };
  }

  discoverAndLoad();

  if (ipcMain) {
    const handle = (ch, fn) => {
      try { ipcMain.removeHandler(ch); } catch {}
      ipcMain.handle(ch, async (event, ...args) => {
        if (!isTrustedSender(event)) return { ok: false, error: "UNTRUSTED_ORIGIN" };
        return fn(event, ...args);
      });
    };

    // Synchronous bootstrap channel so sandboxed preload receives hot-plugin bundles directly from main
    try { ipcMain.removeAllListeners("aion-loader:bootstrap-sync"); } catch {}
    ipcMain.on("aion-loader:bootstrap-sync", event => {
      if (!isTrustedSender(event, true)) { event.returnValue = { ok: false, plugins: [] }; return; }
      event.returnValue = listPublic(true);
    });

    handle("aion-loader:list", () => listPublic());
    handle("aion-loader:toggle", (_e, id, enabled) => {
      const rec = registry.get(String(id));
      if (!rec) return { ok: false, error: "Plugin not found" };
      const st = readState();
      st.disabled = st.disabled || {};
      st.disabled[rec.id] = !enabled;
      writeState(st);
      rec.enabled = Boolean(enabled);
      rec.status = enabled ? "pending-restart" : "disabled";
      broadcast("aion-loader:plugins-changed", listPublic());
      return { ok: true, restartRequired: true, state: listPublic() };
    });
    handle("aion-loader:save-setting", (_e, id, key, value) => {
      const rec = registry.get(String(id));
      if (!rec) return { ok: false, error: "Plugin not found" };
      const updated = writePluginSetting(rec.id, String(key), value, rec.settings);
      rec.values = updated;
      broadcast("aion-loader:setting-changed", { id: rec.id, key: String(key), value, values: updated });
      return { ok: true, values: updated };
    });
    handle("aion-loader:report-preload-error", (_e, id, errMsg) => {
      const rec = registry.get(String(id));
      if (rec) {
        rec.status = "error";
        rec.error = "Preload: " + String(errMsg || "unknown error");
      }
      return { ok: true };
    });
    handle("aion-loader:open-dir", async () => {
      if (shell?.openPath) await shell.openPath(pluginsDir);
      return { ok: true, pluginsDir };
    });
  }

  return { pluginsDir, safeMode, listPublic, readPluginSettings, writePluginSetting };
}

if (typeof module !== "undefined" && require.main !== module && /loader-main\.cjs$/i.test(module.filename)) {
  module.exports = { aionPluginLoaderMain };
}
