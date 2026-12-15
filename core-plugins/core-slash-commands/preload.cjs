"use strict";
// Core Plugin: In-Chat Native CLI Slash Commands (preload)

function initCoreSlashCommandsPreload(host) {
  if (typeof window === "undefined" || window.top !== window) return;
  if (window.__aionCoreSlashMounted) return;
  window.__aionCoreSlashMounted = true;

  const ipc = host?.ipc || require("electron").ipcRenderer;
  const CHANNEL = "aion-slash:v1";

  const ALL_CMDS = [
    { cmd: "/compact", agyOnly: true, descZh: "壓縮 Antigravity 對話上下文（保留備份）", descEn: "Compact Antigravity conversation (keeps backup)" },
    { cmd: "/compact --idle", agyOnly: true, descZh: "壓縮所有閒置的 Antigravity 歷史對話以省空間", descEn: "Compact all idle Antigravity conversations" },
    { cmd: "/undo-compact", agyOnly: true, descZh: "從備份還原上次壓縮的對話", descEn: "Restore last compacted conversation from backup" },
    { cmd: "/usage", agyOnly: false, descZh: "即時查詢目前 Antigravity 額度與重設時間", descEn: "Query live Antigravity quota & reset time" },
    { cmd: "/status", agyOnly: false, descZh: "顯示目前對話、代理類型與本機 CLI 狀態", descEn: "Show current conversation, agent & CLI status" },
    { cmd: "/sessions", agyOnly: true, descZh: "列出近期 Antigravity 對話與磁碟占用", descEn: "List recent Antigravity saved conversations" },
  ];

  let activeConvId = null;
  let convCtx = { isAgy: true, isCodex: false };
  let paletteEl = null;
  let toastCardEl = null;
  let activeInput = null;
  let matchedCmds = [];
  let selIdx = 0;
  let toastTimer = null;

  function isZh() {
    const l = (host?.getLang?.() || navigator.language || "").toLowerCase();
    return l.startsWith("zh");
  }

  function getRouteConvId() {
    const m = ((location.hash || "") + " " + (location.pathname || "")).match(/conversation\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : null;
  }

  async function refreshConvCtx() {
    const cid = getRouteConvId();
    if (cid === activeConvId) return;
    activeConvId = cid;
    if (!cid) { convCtx = { isAgy: false, isCodex: false }; return; }
    try {
      const r = await ipc.invoke(CHANNEL, "context", cid);
      if (r?.ok && r.info) convCtx = r.info;
    } catch {}
  }

  function isChatInput(el) {
    if (!el || el.closest?.("#as-host-page, #aqo-panel, .arco-modal")) return false;
    if (el.tagName === "TEXTAREA") return true;
    if (el.getAttribute && el.getAttribute("contenteditable") === "true") return true;
    return false;
  }

  function getInputValue(el) {
    if (!el) return "";
    return el.tagName === "TEXTAREA" ? String(el.value || "") : String(el.textContent || "");
  }

  function setInputValue(el, nextVal) {
    if (!el) return;
    if (el.tagName === "TEXTAREA") {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
      if (setter) setter.call(el, nextVal);
      else el.value = nextVal;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      el.textContent = nextVal;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function injectStyle() {
    if (document.getElementById("acs-style")) return;
    const st = document.createElement("style");
    st.id = "acs-style";
    st.textContent = `
      #acs-palette{position:fixed;z-index:10020;width:360px;max-width:calc(100vw - 24px);background:var(--bg-base,#fff);color:var(--color-text-1,#1d2129);border:1px solid var(--color-border-2,#e5e7eb);border-radius:10px;box-shadow:0 12px 32px rgba(15,23,42,.14);padding:5px;font-family:inherit;font-size:12.5px;display:none}
      body[arco-theme="dark"] #acs-palette,[data-theme="dark"] #acs-palette{background:var(--bg-2,#22242a)}
      #acs-palette.open{display:block}
      .acs-hd{font-size:10.5px;color:var(--color-text-3,#86909c);padding:3px 8px 5px;display:flex;justify-content:space-between}
      .acs-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 9px;border-radius:7px;cursor:pointer;transition:background .1s}
      .acs-item:hover,.acs-item.sel{background:var(--color-fill-2,#f1f3f6)}
      .acs-cmd{font-family:'Cascadia Mono','Consolas',monospace;font-weight:600;font-size:12px;color:var(--color-text-1,#1d2129);white-space:nowrap}
      .acs-desc{font-size:11.5px;color:var(--color-text-3,#6b7280);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #acs-result{position:fixed;z-index:10025;width:440px;max-width:calc(100vw - 28px);background:var(--bg-base,#fff);color:var(--color-text-1,#1d2129);border:1px solid var(--color-border-2,#e5e7eb);border-radius:11px;box-shadow:0 12px 34px rgba(15,23,42,.15);padding:11px 14px;font-family:inherit;display:none}
      body[arco-theme="dark"] #acs-result,[data-theme="dark"] #acs-result{background:var(--bg-2,#22242a)}
      #acs-result.open{display:block}
      .acs-res-hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:12.5px;font-weight:600}
      .acs-res-x{border:0;background:transparent;color:var(--color-text-3,#86909c);cursor:pointer;font-size:15px;line-height:1;padding:2px 5px;border-radius:5px}
      .acs-res-x:hover{background:var(--color-fill-2,#f1f3f6);color:var(--color-text-1,#1d2129)}
      .acs-res-body{margin:0;font-family:'Cascadia Mono','Consolas',monospace;font-size:11.5px;line-height:1.55;white-space:pre-wrap;word-break:break-word;color:var(--color-text-2,#4b5563);max-height:220px;overflow-y:auto}
    `;
    document.head.appendChild(st);
  }

  function ensureUI() {
    injectStyle();
    if (!paletteEl) {
      paletteEl = document.createElement("div");
      paletteEl.id = "acs-palette";
      paletteEl.addEventListener("pointerdown", e => e.preventDefault());
      document.body.appendChild(paletteEl);
    }
    if (!toastCardEl) {
      toastCardEl = document.createElement("div");
      toastCardEl.id = "acs-result";
      document.body.appendChild(toastCardEl);
    }
  }

  function positionAboveInput(el, inputEl) {
    if (!el || !inputEl) return;
    const r = inputEl.getBoundingClientRect();
    el.style.left = Math.max(12, Math.min(r.left, window.innerWidth - 380)) + "px";
    el.style.bottom = Math.max(12, window.innerHeight - r.top + 10) + "px";
  }

  function hidePalette() {
    matchedCmds = [];
    paletteEl?.classList.remove("open");
  }

  function showResult(title, body, inputEl, ok = true) {
    ensureUI();
    clearTimeout(toastTimer);
    const esc = s => String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
    toastCardEl.innerHTML = `
      <div class="acs-res-hd">
        <span style="color:${ok ? "var(--color-text-1,#1d2129)" : "#c84b4b"}">${esc(title)}</span>
        <button class="acs-res-x" type="button" aria-label="Close">×</button>
      </div>
      <pre class="acs-res-body">${esc(body)}</pre>
    `;
    toastCardEl.querySelector(".acs-res-x")?.addEventListener("click", () => toastCardEl.classList.remove("open"));
    positionAboveInput(toastCardEl, inputEl || activeInput);
    toastCardEl.classList.add("open");
    toastTimer = setTimeout(() => toastCardEl.classList.remove("open"), 14000);
  }

  function availableCommands() {
    // Keep Codex/Copilot native /compact untouched; only expose Antigravity-specific commands in AGY chats
    return ALL_CMDS.filter(c => !(c.agyOnly && convCtx.isCodex));
  }

  function renderPalette(inputEl, raw) {
    if (host && host.getSetting("core-slash-commands", "showPalette", true) === false) { hidePalette(); return; }
    const val = raw.trim();
    if (!val.startsWith("/") || val.includes("\n")) { hidePalette(); return; }
    const low = val.toLowerCase();
    matchedCmds = availableCommands().filter(c => c.cmd.startsWith(low) || low.startsWith(c.cmd.split(" ")[0]));
    if (!matchedCmds.length) { hidePalette(); return; }
    if (selIdx >= matchedCmds.length) selIdx = 0;

    ensureUI();
    const zh = isZh();
    paletteEl.innerHTML = `
      <div class="acs-hd"><span>${zh ? "本機原生 CLI 指令" : "Local Native CLI Commands"}</span><span>Enter 執行 · Esc 關閉</span></div>
      ${matchedCmds.map((c, i) => `
        <div class="acs-item ${i === selIdx ? "sel" : ""}" data-acs-idx="${i}">
          <span class="acs-cmd">${c.cmd}</span>
          <span class="acs-desc">${zh ? c.descZh : c.descEn}</span>
        </div>
      `).join("")}
    `;
    paletteEl.querySelectorAll(".acs-item").forEach(el => {
      el.addEventListener("click", () => {
        const picked = matchedCmds[Number(el.dataset.acsIdx)];
        if (picked) void executeRaw(picked.cmd, inputEl);
      });
    });
    positionAboveInput(paletteEl, inputEl);
    paletteEl.classList.add("open");
  }

  async function executeRaw(rawText, inputEl) {
    const clean = String(rawText || "").trim();
    const parts = clean.split(/\s+/);
    const cmd = (parts[0] || "").toLowerCase();
    const args = parts.slice(1).join(" ");

    hidePalette();
    setInputValue(inputEl, "");
    showResult(cmd, isZh() ? "執行中…" : "Running...", inputEl, true);
    try {
      const res = await ipc.invoke(CHANNEL, "run", { convId: getRouteConvId(), command: cmd, args });
      showResult(res?.title || cmd, res?.body || res?.error || "Done", inputEl, Boolean(res?.ok));
    } catch (e) {
      showResult(cmd, e?.message || String(e), inputEl, false);
    }
  }

  function matchInterceptable(rawText) {
    const clean = String(rawText || "").trim();
    if (!clean.startsWith("/") || clean.includes("\n")) return false;
    const cmd = clean.split(/\s+/)[0].toLowerCase();
    const allowed = new Set(availableCommands().map(c => c.cmd.split(" ")[0]));
    return allowed.has(cmd);
  }

  document.addEventListener("input", e => {
    const el = e.target;
    if (!isChatInput(el)) return;
    activeInput = el;
    void refreshConvCtx();
    renderPalette(el, getInputValue(el));
  }, true);

  document.addEventListener("keydown", e => {
    const el = e.target;
    if (!isChatInput(el)) return;
    activeInput = el;
    const val = getInputValue(el);

    if (paletteEl?.classList.contains("open") && matchedCmds.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); selIdx = (selIdx + 1) % matchedCmds.length; renderPalette(el, val); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); selIdx = (selIdx - 1 + matchedCmds.length) % matchedCmds.length; renderPalette(el, val); return; }
      if (e.key === "Escape") { e.preventDefault(); hidePalette(); return; }
      if (e.key === "Tab") { e.preventDefault(); setInputValue(el, matchedCmds[selIdx].cmd); renderPalette(el, matchedCmds[selIdx].cmd); return; }
    }
    if (e.key === "Escape" && toastCardEl?.classList.contains("open")) {
      toastCardEl.classList.remove("open");
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      if (paletteEl?.classList.contains("open") && matchedCmds.length && val.trim() === "/") {
        e.preventDefault();
        e.stopImmediatePropagation();
        void executeRaw(matchedCmds[selIdx].cmd, el);
        return;
      }
      if (matchInterceptable(val)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        void executeRaw(val, el);
      }
    }
  }, true);

  window.addEventListener("hashchange", () => void refreshConvCtx());
  window.addEventListener("popstate", () => void refreshConvCtx());
  void refreshConvCtx();
}

module.exports = function init(host) {
  initCoreSlashCommandsPreload(host);
};
