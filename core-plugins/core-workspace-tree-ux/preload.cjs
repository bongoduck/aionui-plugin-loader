"use strict";
// Core Plugin: Workspace Tree UX (preload)

function initWorkspaceTreeUx(host) {
  if (typeof window === "undefined" || window.top !== window) return;
  if (window.__aionWorkspaceTreeUxMounted) return;
  window.__aionWorkspaceTreeUxMounted = true;

  const isEnabled = (key, fallback = true) =>
    host?.getSetting ? host.getSetting("core-workspace-tree-ux", key, fallback) !== false : fallback;

  // 1. Dead-zone full-row click
  let downPos = null;
  document.addEventListener("pointerdown", e => {
    if (e.button !== 0) { downPos = null; return; }
    downPos = { x: e.clientX, y: e.clientY };
  }, true);

  document.addEventListener("click", e => {
    if (!isEnabled("fullRowClick", true)) return;
    if (e.button !== 0) return;
    if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    const tree = target.closest(".workspace-tree");
    if (!tree) return;
    if (target.closest(".arco-tree-node-switcher, .arco-tree-node-switcher-icon, .arco-tree-node-title, button, input, .arco-dropdown-menu, .explorer-context-menu")) {
      return;
    }
    const node = target.closest(".arco-tree-node");
    if (!node || node.classList.contains("arco-tree-node-is-leaf")) return;
    const switcher = node.querySelector(".arco-tree-node-switcher-icon");
    if (switcher) switcher.click();
  }, false);

  // 2. Esc clears workspace search box
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    const el = document.activeElement;
    if (!(el instanceof HTMLInputElement)) return;
    if (!el.closest("[class*='workspace'], .arco-layout-sider")) return;
    if (!el.value) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (setter) setter.call(el, "");
    else el.value = "";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

  // 3. Compact Expand All / Collapse All buttons right above .workspace-tree
  const ICON_EXPAND = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 13 12 18 17 13"/><polyline points="7 6 12 11 17 6"/></svg>';
  const ICON_COLLAPSE = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 11 12 6 7 11"/><polyline points="17 18 12 13 7 18"/></svg>';

  function injectStyle() {
    if (document.getElementById("awt-ux-style")) return;
    const st = document.createElement("style");
    st.id = "awt-ux-style";
    st.textContent = `
      .awt-ux-bar{display:flex;align-items:center;justify-content:flex-end;gap:4px;padding:2px 6px 4px;opacity:.75;transition:opacity .15s}
      .awt-ux-bar:hover{opacity:1}
      .awt-ux-btn{width:22px;height:22px;border:0;border-radius:5px;background:transparent;color:var(--color-text-2,#4e5969);display:grid;place-items:center;cursor:pointer;padding:0}
      .awt-ux-btn:hover{background:var(--color-fill-2,#f2f3f5);color:var(--color-text-1,#1d2129)}
    `;
    document.head.appendChild(st);
  }

  function mountTreeBar() {
    injectStyle();
    const trees = document.querySelectorAll(".workspace-tree");
    for (const tree of trees) {
      const parent = tree.parentElement;
      if (!parent) continue;
      let bar = parent.querySelector(":scope > .awt-ux-bar");
      if (!isEnabled("showExpandButtons", true)) {
        if (bar) bar.remove();
        continue;
      }
      if (bar) continue;
      bar = document.createElement("div");
      bar.className = "awt-ux-bar";
      bar.innerHTML = `<button class="awt-ux-btn" type="button" data-act="expand" title="Expand visible folders">${ICON_EXPAND}</button><button class="awt-ux-btn" type="button" data-act="collapse" title="Collapse all folders">${ICON_COLLAPSE}</button>`;
      bar.querySelector('[data-act="expand"]').addEventListener("click", () => {
        tree.querySelectorAll('.arco-tree-node[aria-expanded="false"]:not(.arco-tree-node-is-leaf)').forEach(n => {
          n.querySelector(".arco-tree-node-switcher-icon")?.click();
        });
      });
      bar.querySelector('[data-act="collapse"]').addEventListener("click", () => {
        const nodes = [...tree.querySelectorAll('.arco-tree-node[aria-expanded="true"]:not(.arco-tree-node-is-leaf)')].reverse();
        nodes.forEach((n, idx) => {
          if (idx === nodes.length - 1 && nodes.length > 1) return; // keep root folder open
          n.querySelector(".arco-tree-node-switcher-icon")?.click();
        });
      });
      parent.insertBefore(bar, tree);
    }
  }

  let raf = 0;
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; mountTreeBar(); });
  };
  const mo = new MutationObserver(schedule);
  if (document.body) {
    mo.observe(document.body, { childList: true, subtree: true });
    mountTreeBar();
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      mo.observe(document.body, { childList: true, subtree: true });
      mountTreeBar();
    }, { once: true });
  }
  host?.onSettingChange?.(msg => {
    if (msg.id === "core-workspace-tree-ux") schedule();
  });
}

module.exports = function init(host) {
  initWorkspaceTreeUx(host);
};
