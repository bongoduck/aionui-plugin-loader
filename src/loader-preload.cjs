"use strict";
// AionUI Plugin Loader v1.0.1 - Sandboxed Preload Runtime (zero Node fs dependency!)
// Works cleanly under Electron's default sandbox:true by receiving hot-plugin bundles via IPC from main.

(() => {
  if (typeof window === "undefined" || window.top !== window) return;
  if (window.__aionPluginLoaderMounted) return;
  window.__aionPluginLoaderMounted = true;

  const electron = require("electron");
  const { ipcRenderer } = electron;
  const settingListeners = new Set();
  const settingsMap = new Map();

  let bootInfo = { ok: false, safeMode: false, plugins: [] };
  try {
    bootInfo = ipcRenderer.sendSync("aion-loader:bootstrap-sync") || bootInfo;
  } catch (e) {
    console.error("[AionUI-Loader] bootstrap-sync failed:", e && e.message ? e.message : e);
  }

  for (const p of bootInfo.plugins || []) {
    settingsMap.set(p.id, { ...(p.values || {}) });
  }

  ipcRenderer.on("aion-loader:setting-changed", (_ev, msg) => {
    if (!msg || !msg.id) return;
    settingsMap.set(msg.id, { ...(msg.values || {}) });
    for (const fn of settingListeners) {
      try { fn(msg); } catch {}
    }
  });

  const host = {
    version: bootInfo.loaderVersion || "1.0.1",
    safeMode: Boolean(bootInfo.safeMode),
    pluginsDir: bootInfo.pluginsDir || "",
    ipc: ipcRenderer,
    listPlugins: () => ipcRenderer.invoke("aion-loader:list"),
    togglePlugin: (id, enabled) => ipcRenderer.invoke("aion-loader:toggle", id, enabled),
    saveSetting: (id, key, value) => ipcRenderer.invoke("aion-loader:save-setting", id, key, value),
    openPluginsDir: () => ipcRenderer.invoke("aion-loader:open-dir"),
    getSetting: (id, key, fallback) => {
      const m = settingsMap.get(id);
      return m && Object.prototype.hasOwnProperty.call(m, key) ? m[key] : fallback;
    },
    getAllSettings: (id) => ({ ...(settingsMap.get(id) || {}) }),
    onSettingChange: (fn) => {
      settingListeners.add(fn);
      return () => settingListeners.delete(fn);
    },
    getLang: () => {
      try {
        const s = localStorage.getItem("i18nextLng");
        if (s && s.trim()) return s.trim();
      } catch {}
      if (typeof window.__initialLanguage === "string" && window.__initialLanguage.trim()) {
        return window.__initialLanguage.trim();
      }
      return (typeof navigator !== "undefined" && navigator.language) || "en-US";
    },
  };
  window.__aionPluginHost = host;

  function runPluginBundle(bundle, pluginMeta) {
    const files = bundle.files || {};
    const modCache = new Map();
    const localRequire = (spec) => {
      if (spec === "electron") return electron;
      const norm = spec.startsWith("./") ? spec : "./" + spec;
      if (modCache.has(norm)) return modCache.get(norm).exports;
      const key = [norm, norm + ".cjs", norm + ".js", norm + ".json"].find((k) =>
        Object.prototype.hasOwnProperty.call(files, k)
      );
      if (!key) throw new Error("Module not found in plugin bundle: " + spec);
      if (key.endsWith(".json")) {
        const parsed = JSON.parse(files[key]);
        modCache.set(norm, { exports: parsed });
        return parsed;
      }
      const mod = { exports: {} };
      modCache.set(norm, mod);
      const fn = new Function("require", "module", "exports", files[key]);
      fn(localRequire, mod, mod.exports);
      return mod.exports;
    };

    const entryMod = { exports: {} };
    const entryFn = new Function("require", "module", "exports", bundle.entry);
    entryFn(localRequire, entryMod, entryMod.exports);
    const initFn =
      typeof entryMod.exports === "function"
        ? entryMod.exports
        : entryMod.exports?.init || entryMod.exports?.default;
    if (typeof initFn === "function") initFn(host, pluginMeta);
  }

  if (bootInfo.safeMode) return;

  for (const p of bootInfo.plugins || []) {
    if (!p.enabled || !p.preloadBundle || p.status === "error") continue;
    try {
      runPluginBundle(p.preloadBundle, p);
    } catch (e) {
      const msg = e?.message || String(e);
      console.error(`[AionUI-Loader] Plugin "${p.id}" preload failed:`, msg);
      void ipcRenderer.invoke("aion-loader:report-preload-error", p.id, msg).catch(() => {});
    }
  }
})();
