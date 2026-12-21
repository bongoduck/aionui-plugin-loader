"use strict";
// Core Plugin: CLI Compatibility Fixes (preload — strict sandbox:true, zero Node fs imports)
// Renders AionUI-native clickable cards for Codex async questions (`request_user_input_async`)
// so users in Full Access mode can pick options and submit replies without manual typing.

function initCoreCliFixesPreload(host) {
  if (typeof window === "undefined" || window.top !== window) return;
  if (window.__aionCoreCliFixesMounted) return;
  window.__aionCoreCliFixesMounted = true;

  const ipc = host?.ipc || require("electron").ipcRenderer;
  const CHANNEL = "aion-cli-fixes:codex-questions";

  const SVG = {
    check: '<svg class="acf-ic" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
    close: '<svg class="acf-ic" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  };

  let activeConvId = null;
  let currentPending = null;
  let cardEl = null;
  let pollTimer = null;
  let mutationTimer = null;
  let inFlight = false;
  let isCodexRoute = false;
  const dismissedIds = new Set();
  const draftById = new Map();
  const initializedConvs = new Set();
  const notifiedLocalKeys = new Set();
  const FRESH_WINDOW_MS = 90000;

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[m]));
  }

  function isZh() {
    const l = String(host?.getLang?.() || navigator.language || "").toLowerCase();
    return l.startsWith("zh");
  }

  function getRouteConvId() {
    const m = ((location.hash || "") + " " + (location.pathname || "")).match(/conversation\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : null;
  }

  function isEnabled() {
    if (!host || typeof host.getSetting !== "function") return true;
    return host.getSetting("core-cli-fixes", "renderCodexAsyncQuestions", true) !== false;
  }

  function shouldAutoSubmit() {
    if (!host || typeof host.getSetting !== "function") return true;
    return host.getSetting("core-cli-fixes", "autoSubmitCodexAnswer", true) !== false;
  }

  function isNotifyEnabled() {
    if (!host || typeof host.getSetting !== "function") return true;
    return host.getSetting("core-cli-fixes", "notifyCodexAsyncQuestions", true) !== false;
  }

  function isFocusFixEnabled() {
    if (!host || typeof host.getSetting !== "function") return true;
    return host.getSetting("core-cli-fixes", "fixWindowsNotificationFocus", true) !== false;
  }

  function isRecentTimestamp(ts, windowMs) {
    if (!ts) return false;
    const t = Date.parse(String(ts));
    if (!Number.isFinite(t)) return false;
    return Date.now() - t <= windowMs;
  }

  function wrapBrowserNotification() {
    if (window.__aionCoreCliFixesNotifPatched) return;
    if (typeof window.Notification !== "function" || typeof Proxy !== "function") return;
    try {
      const OrigNotification = window.Notification;
      window.Notification = new Proxy(OrigNotification, {
        construct(target, args, newTarget) {
          const inst = Reflect.construct(target, args, newTarget);
          try {
            if (inst && typeof inst.addEventListener === "function") {
              inst.addEventListener("click", () => {
                if (!isFocusFixEnabled()) return;
                try {
                  void ipc.invoke("aion-cli-fixes:focus-window", {
                    source: "renderer-proxy",
                    title: String(args?.[0] || ""),
                  });
                } catch {}
              });
            }
          } catch {}
          return inst;
        },
      });
      window.__aionCoreCliFixesNotifPatched = true;
    } catch {}
  }

  function findChatComposer() {
    const candidates = Array.from(document.querySelectorAll('textarea, [contenteditable="true"]'));
    for (let i = candidates.length - 1; i >= 0; i--) {
      const el = candidates[i];
      if (!el || el.closest?.("#as-host-page, #aqo-panel, #acf-codex-q-card, .arco-modal")) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 80 && r.height > 16) return el;
    }
    return null;
  }

  function setComposerValue(el, nextVal) {
    if (!el) return false;
    if (el.tagName === "TEXTAREA") {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
      if (setter) setter.call(el, nextVal);
      else el.value = nextVal;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }
    el.textContent = nextVal;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }

  function getComposerValue(el) {
    if (!el) return "";
    return el.tagName === "TEXTAREA" ? String(el.value || "") : String(el.textContent || "");
  }

  function findSendButton(composer) {
    const scope = composer?.closest?.("form") || composer?.parentElement?.parentElement?.parentElement;
    if (!scope) return null;
    const btns = Array.from(scope.querySelectorAll("button:not([disabled])"));
    for (let i = btns.length - 1; i >= 0; i--) {
      const b = btns[i];
      if (b.closest("#acf-codex-q-card")) continue;
      const label = ((b.getAttribute("aria-label") || "") + " " + (b.getAttribute("title") || "") + " " + (b.textContent || "")).toLowerCase();
      if (/send|submit|發送|送出|发送/.test(label)) return b;
      if (b.type === "submit") return b;
    }
    return null;
  }

  function injectStyle() {
    if (document.getElementById("acf-style")) return;
    const st = document.createElement("style");
    st.id = "acf-style";
    st.textContent = `
      .acf-ic{width:13px;height:13px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0;display:block}
      #acf-codex-q-card{position:fixed;z-index:9990;width:620px;max-width:calc(100vw - 32px);max-height:44vh;display:none;flex-direction:column;background:var(--bg-base,#fff);color:var(--color-text-1,#1d2129);border:1px solid var(--color-border-2,#e5e7eb);border-radius:12px;box-shadow:0 14px 36px rgba(15,23,42,.14),0 2px 8px rgba(15,23,42,.06);font-family:inherit;font-size:13px;overflow:hidden}
      body[arco-theme="dark"] #acf-codex-q-card,[data-theme="dark"] #acf-codex-q-card{background:var(--bg-2,#23252b);border-color:rgba(255,255,255,.12);box-shadow:0 14px 38px rgba(0,0,0,.48)}
      #acf-codex-q-card.open{display:flex;animation:acfIn .14s ease}
      @keyframes acfIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
      .acf-hd{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 14px;border-bottom:1px solid var(--color-border-2,#eef0f4);flex-shrink:0}
      body[arco-theme="dark"] .acf-hd,[data-theme="dark"] .acf-hd{border-color:rgba(255,255,255,.08)}
      .acf-title-row{display:flex;align-items:center;gap:8px;min-width:0}
      .acf-title{font-weight:600;font-size:13px;color:var(--color-text-1,#1d2129);white-space:nowrap}
      .acf-badge{font-size:11px;font-weight:500;padding:1px 7px;border-radius:6px;background:var(--color-fill-2,#f1f3f6);color:var(--color-text-2,#5c6470);white-space:nowrap}
      body[arco-theme="dark"] .acf-badge,[data-theme="dark"] .acf-badge{background:rgba(255,255,255,.08);color:#cbd5e1}
      .acf-x{width:26px;height:26px;border:0;border-radius:7px;background:transparent;color:var(--color-text-3,#86909c);display:grid;place-items:center;cursor:pointer;flex-shrink:0}
      .acf-x:hover{background:var(--color-fill-2,#f2f3f5);color:var(--color-text-1,#1d2129)}
      .acf-body{padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:13px}
      .acf-q{display:flex;flex-direction:column;gap:7px}
      .acf-q-title{font-size:12.5px;font-weight:600;line-height:1.45;color:var(--color-text-1,#1d2129)}
      .acf-opts{display:flex;flex-wrap:wrap;gap:7px}
      .acf-opt{border:1px solid var(--color-border-2,#dfe3e8);background:var(--bg-1,#f9fafb);color:var(--color-text-1,#1d2129);font-family:inherit;font-size:12.5px;padding:6px 11px;border-radius:8px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;transition:background .12s,border-color .12s,color .12s}
      .acf-opt:hover{background:var(--color-fill-2,#f2f3f5);border-color:var(--color-border-3,#cbd5e1)}
      .acf-opt.sel{background:rgba(78,89,105,.12);border-color:var(--primary-6,#4e5969);color:var(--color-text-1,#111827);font-weight:600}
      body[arco-theme="dark"] .acf-opt,[data-theme="dark"] .acf-opt{background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.12);color:#e5e7eb}
      body[arco-theme="dark"] .acf-opt:hover,[data-theme="dark"] .acf-opt:hover{background:rgba(255,255,255,.09)}
      body[arco-theme="dark"] .acf-opt.sel,[data-theme="dark"] .acf-opt.sel{background:rgba(147,163,184,.2);border-color:#94a3b8;color:#fff}
      .acf-in{width:100%;height:32px;padding:0 10px;border-radius:8px;border:1px solid var(--color-border-2,#dfe3e8);background:var(--bg-1,#f9fafb);color:var(--color-text-1,#1d2129);font-family:inherit;font-size:12.5px;box-sizing:border-box}
      .acf-in:focus{outline:none;border-color:var(--primary-6,#4e5969);box-shadow:0 0 0 2px rgba(78,89,105,.14)}
      body[arco-theme="dark"] .acf-in,[data-theme="dark"] .acf-in{background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.12);color:#f3f4f6}
      .acf-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:10px 14px;border-top:1px solid var(--color-border-2,#eef0f4);flex-shrink:0}
      body[arco-theme="dark"] .acf-foot,[data-theme="dark"] .acf-foot{border-color:rgba(255,255,255,.08)}
      .acf-btn{height:30px;padding:0 13px;border-radius:8px;border:1px solid var(--color-border-2,#dfe3e8);background:var(--bg-base,#fff);color:var(--color-text-1,#1d2129);font-family:inherit;font-size:12.5px;font-weight:500;cursor:pointer;transition:background .12s,border-color .12s}
      .acf-btn:hover{background:var(--color-fill-2,#f2f3f5)}
      .acf-btn:disabled{opacity:.45;cursor:not-allowed}
      .acf-btn.primary{background:#3f4a59;border-color:#3f4a59;color:#fff}
      .acf-btn.primary:hover:not(:disabled){background:#333d4b}
      body[arco-theme="dark"] .acf-btn.primary,[data-theme="dark"] .acf-btn.primary{background:#e5e7eb;border-color:#e5e7eb;color:#111827}
    `;
    document.head.appendChild(st);
  }

  function ensureCard() {
    injectStyle();
    if (!cardEl) {
      cardEl = document.createElement("div");
      cardEl.id = "acf-codex-q-card";
      document.body.appendChild(cardEl);
    }
    return cardEl;
  }

  function positionCard() {
    if (!cardEl || !cardEl.classList.contains("open")) return;
    const composer = findChatComposer();
    if (composer) {
      const r = composer.getBoundingClientRect();
      const targetW = Math.min(Math.max(r.width, 360), 760, window.innerWidth - 32);
      cardEl.style.width = `${Math.round(targetW)}px`;
      const left = Math.max(16, Math.min(r.left, window.innerWidth - targetW - 16));
      cardEl.style.left = `${Math.round(left)}px`;
      cardEl.style.bottom = `${Math.max(16, Math.round(window.innerHeight - r.top + 14))}px`;
    } else {
      cardEl.style.width = `${Math.min(620, window.innerWidth - 32)}px`;
      cardEl.style.left = `${Math.max(16, Math.round((window.innerWidth - Math.min(620, window.innerWidth - 32)) / 2))}px`;
      cardEl.style.bottom = "88px";
    }
  }

  function hideCard() {
    currentPending = null;
    cardEl?.classList.remove("open");
  }

  function getDraft(item) {
    if (!draftById.has(item.id)) {
      draftById.set(item.id, item.questions.map(() => ({ selected: "", text: "" })));
    }
    return draftById.get(item.id);
  }

  function buildReplyText(item, draft) {
    const lines = [];
    item.questions.forEach((q, idx) => {
      const d = draft[idx] || { selected: "", text: "" };
      const custom = String(d.text || "").trim();
      const chosen = String(d.selected || "").trim();
      const ans = chosen && custom ? `${chosen}（${custom}）` : (chosen || custom);
      if (ans) lines.push(`${idx + 1}. ${q.title}：${ans}`);
    });
    return lines.join("\n");
  }

  function renderCard(item) {
    const el = ensureCard();
    const zh = isZh();
    const draft = getDraft(item);
    const replyPreview = buildReplyText(item, draft);

    el.innerHTML = `
      <div class="acf-hd">
        <div class="acf-title-row">
          <span class="acf-title">${zh ? "Codex 互動提問" : "Codex Question"}</span>
          <span class="acf-badge">${zh ? "非同步提問卡 · 點選回覆" : "Async Card · Click to Reply"}</span>
        </div>
        <button type="button" class="acf-x" id="acf-close" aria-label="Close">${SVG.close}</button>
      </div>
      <div class="acf-body">
        ${item.questions.map((q, idx) => {
          const d = draft[idx] || { selected: "", text: "" };
          const hasOpts = Array.isArray(q.options) && q.options.length > 0;
          return `
            <div class="acf-q" data-q-idx="${idx}">
              <div class="acf-q-title">${idx + 1}. ${esc(q.title)}</div>
              ${hasOpts ? `
                <div class="acf-opts">
                  ${q.options.map((opt) => {
                    const sel = d.selected === opt;
                    return `<button type="button" class="acf-opt${sel ? " sel" : ""}" data-q-idx="${idx}" data-opt-val="${esc(opt)}">${sel ? SVG.check : ""}<span>${esc(opt)}</span></button>`;
                  }).join("")}
                </div>
                <input type="text" class="acf-in" data-q-note="${idx}" placeholder="${zh ? "補充說明（選填）" : "Optional note..."}" value="${esc(d.text)}">
              ` : `
                <input type="text" class="acf-in" data-q-note="${idx}" placeholder="${zh ? "輸入回覆內容…" : "Type your answer..."}" value="${esc(d.text)}">
              `}
            </div>
          `;
        }).join("")}
      </div>
      <div class="acf-foot">
        <button type="button" class="acf-btn" id="acf-fill" ${replyPreview ? "" : "disabled"}>${zh ? "填入輸入框" : "Fill Input"}</button>
        <button type="button" class="acf-btn primary" id="acf-send" ${replyPreview ? "" : "disabled"}>${zh ? "送出回覆" : "Send Reply"}</button>
      </div>
    `;

    el.querySelector("#acf-close")?.addEventListener("click", () => {
      dismissedIds.add(item.id);
      hideCard();
    });

    const syncButtons = () => {
      const hasAns = Boolean(buildReplyText(item, draft));
      const fillBtn = el.querySelector("#acf-fill");
      const sendBtn = el.querySelector("#acf-send");
      if (fillBtn) fillBtn.disabled = !hasAns;
      if (sendBtn) sendBtn.disabled = !hasAns;
    };

    el.querySelectorAll(".acf-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.qIdx);
        const val = btn.dataset.optVal;
        draft[idx] = draft[idx] || { selected: "", text: "" };
        draft[idx].selected = draft[idx].selected === val ? "" : val;
        renderCard(item);
      });
    });

    el.querySelectorAll("[data-q-note]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.qNote);
        draft[idx] = draft[idx] || { selected: "", text: "" };
        draft[idx].text = inp.value;
        syncButtons();
      });
      inp.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") {
          dismissedIds.add(item.id);
          hideCard();
        }
      });
    });

    const applyToComposer = (autoSend) => {
      const text = buildReplyText(item, draft);
      if (!text) return;
      const composer = findChatComposer();
      if (!composer) return;
      setComposerValue(composer, text);
      try { composer.focus(); } catch {}
      dismissedIds.add(item.id);
      hideCard();
      if (autoSend && shouldAutoSubmit()) {
        requestAnimationFrame(() => {
          composer.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
          setTimeout(() => {
            if (getComposerValue(composer).trim() === text.trim()) {
              const sendBtn = findSendButton(composer);
              if (sendBtn) sendBtn.click();
            }
          }, 120);
        });
      }
    };

    el.querySelector("#acf-fill")?.addEventListener("click", () => applyToComposer(false));
    el.querySelector("#acf-send")?.addEventListener("click", () => applyToComposer(true));

    el.classList.add("open");
    positionCard();
  }

  async function pollOnce() {
    if (inFlight) return;
    if (document.querySelector("#as-host-page.as-visible")) {
      cardEl?.classList.remove("open");
      return;
    }
    const cid = getRouteConvId();
    if (!cid || !isEnabled()) {
      hideCard();
      return;
    }
    if (cid !== activeConvId) {
      activeConvId = cid;
      isCodexRoute = false;
      hideCard();
    }
    inFlight = true;
    try {
      const res = await ipc.invoke(CHANNEL, cid);
      if (!res?.ok || !res.isCodex) {
        isCodexRoute = false;
        hideCard();
        return;
      }
      isCodexRoute = true;
      const pending = res.latestPending;
      const wasInitialized = initializedConvs.has(cid);
      initializedConvs.add(cid);
      if (!pending || dismissedIds.has(pending.id)) {
        hideCard();
        return;
      }
      const isFresh = wasInitialized ? true : isRecentTimestamp(pending.timestamp, FRESH_WINDOW_MS);
      const notifyKey = `${cid}:${pending.id}`;
      if (isFresh && isNotifyEnabled() && !notifiedLocalKeys.has(notifyKey)) {
        notifiedLocalKeys.add(notifyKey);
        try {
          void Promise.resolve(ipc.invoke("aion-cli-fixes:notify-question", { convId: cid, pending })).catch(() => {});
        } catch {}
      }
      if (!currentPending || currentPending.id !== pending.id) {
        currentPending = pending;
        renderCard(pending);
      } else {
        cardEl?.classList.add("open");
        positionCard();
      }
    } catch {
      // Ignore transient IPC errors cleanly.
    } finally {
      inFlight = false;
    }
  }

  function schedulePoll(delayMs = 350) {
    if (mutationTimer) return;
    mutationTimer = setTimeout(() => {
      mutationTimer = null;
      void pollOnce();
    }, delayMs);
  }

  function boot() {
    wrapBrowserNotification();
    if (ipc && typeof ipc.on === "function") {
      ipc.on("aion-cli-fixes:navigate-conv", (_ev, cid) => {
        const clean = String(cid || "").trim();
        if (!clean) return;
        if (getRouteConvId() !== clean) {
          location.hash = "#/conversation/" + clean;
        }
        schedulePoll(120);
      });
    }
    window.addEventListener("hashchange", () => void pollOnce());
    window.addEventListener("popstate", () => void pollOnce());
    window.addEventListener("resize", () => positionCard());
    document.addEventListener("visibilitychange", () => { if (!document.hidden) void pollOnce(); });
    new MutationObserver(() => {
      if (isCodexRoute || getRouteConvId() !== activeConvId) schedulePoll(500);
    }).observe(document.body, { childList: true, subtree: true });
    pollTimer = setInterval(() => void pollOnce(), 2000);
    if (pollTimer && pollTimer.unref) pollTimer.unref();
    if (host && typeof host.onSettingChange === "function") {
      host.onSettingChange((msg) => {
        if (msg?.id === "core-cli-fixes") void pollOnce();
      });
    }
    void pollOnce();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
}

module.exports = function init(host) {
  initCoreCliFixesPreload(host);
};
