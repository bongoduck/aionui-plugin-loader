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

function normalizeThoughtOptions(options, savedLevel, reportedLevel) {
  const list = Array.isArray(options) ? options.slice() : [];
  const valid = value => typeof value === "string" && /^[a-z0-9_-]{1,32}$/i.test(value) ? value : null;
  const aliases = new Set(["thought_level", "reasoning_effort", "model_reasoning_effort", "thinking_level"]);
  const index = list.findIndex(o => aliases.has(o?.category) || aliases.has(o?.id));
  const original = index >= 0 ? list[index] : null;
  const current = valid(original?.current_value ?? original?.currentValue ?? original?.selected_value);
  const reported = valid(reportedLevel);
  const saved = valid(savedLevel);
  const value = current || reported || saved;
  if (!value) return { options: list, level: null, source: "unavailable" };
  const source = current || reported ? "runtime-config" : "conversation-settings";
  const option = {
    ...(original || {}),
    id: original?.id || "thought_level",
    category: "thought_level",
    type: "select",
    option_type: "select",
    current_value: value,
    // Saved metadata is display-only: never invent editable runtime choices.
    options: current && Array.isArray(original?.options) ? original.options : [],
  };
  if (index >= 0) list[index] = option;
  else list.push(option);
  return { options: list, level: value, source };
}

module.exports = { normalizeWorkspacePath, conversationIdFromUrl, selectModel, normalizeThoughtOptions };
