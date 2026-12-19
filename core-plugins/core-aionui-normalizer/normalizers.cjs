"use strict";

function normalizeWorkspacePath(value) {
  if (typeof value !== "string" || !value || value.includes("\0")) return value;
  if (/^[\\/]{2}[?.][\\/]/.test(value)) return value;
  let prefix, parts;
  if (/^[a-z]:[\\/]+/i.test(value)) {
    prefix = value[0].toUpperCase() + ":\\";
    parts = value.slice(2).split(/[\\/]+/).filter(Boolean);
  } else if (/^(?:\\\\|\/\/)[^\\/]+[\\/]+[^\\/]+/.test(value)) {
    prefix = "\\\\";
    parts = value.slice(2).split(/[\\/]+/).filter(Boolean);
  } else return value;
  if (parts.some(p => p === "." || p === ".." || p.includes(":"))) return value;
  const result = prefix + parts.join("\\");
  return prefix === "\\\\" && parts.length === 2 ? result + "\\" : result;
}

function conversationIdFromUrl(value) {
  try {
    const url = new URL(value);
    const route = url.hash.startsWith("#/") ? url.hash.slice(1) : url.pathname;
    return route.match(/^\/conversation\/([a-z0-9_-]{1,128})(?:[/?#]|$)/i)?.[1] || null;
  } catch { return null; }
}

function selectModel(options) {
  if (!Array.isArray(options)) return null;
  const option = options.find(o => o?.category === "model") || options.find(o => o?.id === "model");
  const value = option?.current_value ?? option?.currentValue ?? option?.selected_value;
  return typeof value === "string" && /^[a-z0-9][a-z0-9._:/+ -]{0,159}$/i.test(value) ? value : null;
}

function normalizeThoughtOptions(options, _savedLevel, reportedLevel) {
  const list = Array.isArray(options) ? options.slice() : [];
  const valid = value => typeof value === "string" && /^[a-z0-9_-]{1,32}$/i.test(value) ? value : null;
  const aliases = new Set(["thought_level", "reasoning_effort", "model_reasoning_effort", "thinking_level"]);
  const index = list.findIndex(o => aliases.has(o?.category) || aliases.has(o?.id));
  const original = index >= 0 ? list[index] : null;
  const current = valid(original?.current_value ?? original?.currentValue ?? original?.selected_value);
  const reported = valid(reportedLevel);
  // Historical conversation metadata is not proof of the current runtime setting.
  const value = current || reported;
  if (!value) return { options: list, level: null, source: "unavailable" };
  const source = "runtime-config";
  const option = {
    ...(original || {}),
    id: original?.id || "thought_level",
    category: "thought_level",
    type: "select",
    option_type: "select",
    current_value: value,
    // A reported scalar is display-only: never invent editable runtime choices.
    options: current && Array.isArray(original?.options) ? original.options : [],
  };
  if (index >= 0) list[index] = option;
  else list.push(option);
  return { options: list, level: value, source };
}

function applyConversationSettings(current, settings) {
  const options = Array.isArray(current) ? current.slice() : [];
  const effortIds = new Set(["thought_level", "reasoning_effort", "model_reasoning_effort", "thinking_level"]);
  function replace(category, id, value) {
    const index = options.findIndex(o => o?.category === category || (category === "model" ? o?.id === "model" : effortIds.has(o?.id) || effortIds.has(o?.category)));
    const old = index >= 0 ? options[index] : {};
    const choices = Array.isArray(old.options) ? old.options.slice() : [];
    const selected = choices.find(o => o.value === value || o.id === value);
    const display = selected?.name || selected?.label || value;
    // A saved scalar is not a runtime-advertised editable choice.
    const next = { ...old, id: old.id || id, category, type: "select", option_type: "select", current_value: value, options: choices };
    if (index >= 0) options[index] = next;
    else options.push(next);
    return display;
  }
  const modelLabel = replace("model", "model", settings.model);
  let effortLabel = null;
  if (settings.thoughtLevel) effortLabel = replace("thought_level", "thought_level", settings.thoughtLevel);
  else {
    for (let i = options.length - 1; i >= 0; i--) {
      if (effortIds.has(options[i]?.id) || effortIds.has(options[i]?.category)) options.splice(i, 1);
    }
  }
  return { options, modelLabel, effortLabel };
}

function projectWorkspaceHistory(payload, normalizePath) {
  if (!Array.isArray(payload?.items)) return payload;
  let changed = false;
  const items = payload.items.map(item => {
    const extra = item?.extra;
    if (!extra?.custom_workspace || extra.team_id || extra.teamId || typeof extra.workspace !== "string") return item;
    const workspace = normalizePath(extra.workspace);
    if (workspace === extra.workspace) return item;
    changed = true;
    return { ...item, extra: { ...extra, workspace } };
  });
  return changed ? { ...payload, items } : payload;
}

module.exports = { normalizeWorkspacePath, conversationIdFromUrl, selectModel, normalizeThoughtOptions, applyConversationSettings, projectWorkspaceHistory };
