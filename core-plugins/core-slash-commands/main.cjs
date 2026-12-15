"use strict";
// Core Plugin: In-Chat Native CLI Slash Commands (main process)

function initCoreSlashCommandsMain({ app, appPath, ipcMain, userDataDir, isTrustedSender } = {}) {
  const fs = require("node:fs");
  const path = require("node:path");
  const os = require("node:os");
  const { execFile } = require("node:child_process");

  const CHANNEL = "aion-slash:v1";
  const resolvedUserData =
    userDataDir ||
    (app && typeof app.getPath === "function" ? app.getPath("userData") : path.join(os.homedir(), ".aionui-slash"));
  const resolvedAppPath =
    appPath || (app && typeof app.getAppPath === "function" ? app.getAppPath() : process.cwd());
  const portableRoot = resolvedAppPath ? path.dirname(path.dirname(path.dirname(resolvedAppPath))) : "";
  const dbPath = path.join(resolvedUserData, "aionui", "aionui-backend.db");

  let lastCompactedId = null;

  function buildChildEnv() {
    const env = { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: "true" };
    if (portableRoot) {
      const codexHome = path.join(portableRoot, "Codex", "Home");
      if (!env.CODEX_HOME && fs.existsSync(codexHome)) env.CODEX_HOME = codexHome;
      const agyProfile = path.join(portableRoot, "Antigravity", "Data", "Profile");
      if (fs.existsSync(agyProfile)) {
        env.USERPROFILE = agyProfile;
        if (process.platform === "win32") {
          const parsed = path.parse(agyProfile);
          if (parsed.root) {
            env.HOMEDRIVE = parsed.root.replace(/\\$/, "");
            env.HOMEPATH = agyProfile.slice(env.HOMEDRIVE.length);
          }
        }
      }
      const pAppData = path.join(portableRoot, "Data", "Roaming");
      const pLocal = path.join(portableRoot, "Data", "Local");
      if (fs.existsSync(pAppData)) env.APPDATA = pAppData;
      if (fs.existsSync(pLocal)) env.LOCALAPPDATA = pLocal;
    }
    return env;
  }

  function findExecutable(names) {
    const extra = [];
    if (portableRoot) {
      extra.push(
        path.join(portableRoot, "Antigravity", "Bin"),
        path.join(portableRoot, "Codex", "Adapter", "node_modules", "@openai", "codex-win32-x64", "vendor", "x86_64-pc-windows-msvc", "bin")
      );
    }
    const dirs = [...extra, ...(process.env.PATH || "").split(path.delimiter).filter(Boolean)];
    const exts = process.platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
    for (const d of dirs) {
      for (const n of names) {
        for (const ext of exts) {
          const full = path.join(d, n + ext);
          if (fs.existsSync(full)) return full;
        }
      }
    }
    return null;
  }

  function execCmdSafe(bin, args, timeout = 25000) {
    return new Promise(resolve => {
      const useCmd = process.platform === "win32" && /\.(cmd|bat)$/i.test(bin);
      const file = useCmd ? "cmd.exe" : bin;
      let finalArgs = args;
      if (useCmd) {
        const q = s => {
          const str = String(s ?? "");
          return /[\s"&|<>^()%]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
        };
        const cmdLine = [q(bin), ...(args || []).map(q)].join(" ");
        finalArgs = ["/d", "/s", "/c", `"chcp 65001>nul 2>nul & ${cmdLine}"`];
      }
      execFile(
        file,
        finalArgs,
        { env: buildChildEnv(), windowsHide: true, windowsVerbatimArguments: useCmd, timeout, maxBuffer: 2 * 1024 * 1024 },
        (err, stdout, stderr) => {
          resolve({
            ok: !err,
            code: err ? err.code : 0,
            stdout: String(stdout || "").trim(),
            stderr: String(stderr || "").trim(),
            error: err?.message || null,
          });
        }
      );
    });
  }

  function getConversationInfo(convId) {
    if (!convId || !fs.existsSync(dbPath)) return null;
    try {
      const { DatabaseSync } = require("node:sqlite");
      const db = new DatabaseSync(dbPath, { open: true, readOnly: true });
      try {
        const row = db.prepare("SELECT id, name, type, model, extra FROM conversations WHERE id = ? LIMIT 1").get(String(convId));
        if (!row) return null;
        let ex = {};
        try { ex = typeof row.extra === "string" ? JSON.parse(row.extra) : (row.extra || {}); } catch {}
        const backend = String(ex.backend || row.type || "chat");
        return {
          id: String(row.id),
          name: String(row.name || row.id),
          backend,
          workspace: String(ex.workspace || ""),
          isAgy: /antigravity|agy/i.test(backend),
          isCodex: /codex|copilot/i.test(backend),
        };
      } finally {
        db.close();
      }
    } catch {
      return null;
    }
  }

  function parseAgyList(raw) {
    const lines = String(raw || "").split(/\r?\n/);
    let summary = "";
    const items = [];
    for (const line of lines) {
      if (line.startsWith("Saved conversations:")) { summary = line.trim(); continue; }
      const m = line.match(/^([0-9a-f-]{16,40})\s+([\d.]+\s*[KMG]?B)\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s+(\S+)\s*(.*)$/i);
      if (m) {
        items.push({ id: m[1], size: m[2], modified: m[3], status: m[4].toLowerCase(), title: (m[5] || "").trim() });
      }
    }
    return { summary, items };
  }

  async function runCommand({ convId, command, args = "" } = {}) {
    const cmd = String(command || "").trim().toLowerCase();
    const argStr = String(args || "").trim();
    const info = getConversationInfo(convId);
    const agyBin = findExecutable(["agy", "antigravity"]);

    if (cmd === "/status") {
      const lines = [];
      if (info) {
        lines.push(`對話：${info.name} (${info.id})`);
        lines.push(`代理：${info.backend}${info.workspace ? ` · ${info.workspace}` : ""}`);
      } else {
        lines.push("目前未位於特定對話頁面。");
      }
      if (agyBin) {
        const [ver, list] = await Promise.all([
          execCmdSafe(agyBin, ["--version"], 4000),
          execCmdSafe(agyBin, ["conversations", "list", "--sort", "age", "--limit", "0"], 8000),
        ]);
        const vMatch = (ver.stdout || ver.stderr).match(/\d+\.\d+\.\d+/);
        const parsed = parseAgyList(list.stdout);
        lines.push(`Antigravity CLI：${vMatch ? "v" + vMatch[0] : "已安裝"}${parsed.summary ? ` · ${parsed.summary}` : ""}`);
      }
      return { ok: true, title: "/status", body: lines.join("\n") };
    }

    if (cmd === "/sessions") {
      if (!agyBin) return { ok: false, title: "/sessions", body: "找不到 agy CLI（請確認 Antigravity 已安裝）。" };
      const r = await execCmdSafe(agyBin, ["conversations", "list", "--sort", "age", "--limit", "0"], 10000);
      if (!r.ok) return { ok: false, title: "/sessions", body: r.stderr || r.error || "讀取失敗" };
      const parsed = parseAgyList(r.stdout);
      const recent = parsed.items.slice(-6).reverse();
      const body = [
        parsed.summary || `共 ${parsed.items.length} 個對話`,
        ...recent.map(x => `${x.id.slice(0, 8)}  ${x.size.padEnd(9)} ${x.status.padEnd(6)} ${x.modified}`),
      ].join("\n");
      return { ok: true, title: "/sessions", body };
    }

    if (cmd === "/compact") {
      if (!agyBin) return { ok: false, title: "/compact", body: "找不到 agy CLI。" };
      const listRes = await execCmdSafe(agyBin, ["conversations", "list", "--sort", "age", "--limit", "0"], 10000);
      const parsed = parseAgyList(listRes.stdout);

      if (/^--(idle|all)$/i.test(argStr)) {
        const idleIds = parsed.items.filter(x => x.status === "idle").map(x => x.id);
        if (!idleIds.length) return { ok: true, title: "/compact --idle", body: "目前沒有可壓縮的閒置對話。" };
        const cr = await execCmdSafe(agyBin, ["conversations", "compact", "--yes", ...idleIds], 40000);
        return {
          ok: cr.ok,
          title: `/compact --idle (${idleIds.length})`,
          body: cr.stdout || cr.stderr || (cr.ok ? "已完成閒置對話壓縮（已保留還原備份）。" : "壓縮失敗"),
        };
      }

      const explicitId = /^[0-9a-f-]{8,40}$/i.test(argStr) ? argStr : null;
      const latest = parsed.items[parsed.items.length - 1] || null;
      const targetId = explicitId || latest?.id;
      if (!targetId) return { ok: false, title: "/compact", body: "找不到可壓縮的 Antigravity 對話紀錄。" };

      const cr = await execCmdSafe(agyBin, ["conversations", "compact", "--yes", targetId], 30000);
      const out = (cr.stdout || cr.stderr || "").trim();
      if (cr.ok) {
        lastCompactedId = targetId;
        const note = /active|skip|0 conversation/i.test(out)
          ? `${out}\n提示：目前正在連線中的對話無法直接壓縮；可輸入 /compact --idle 壓縮其餘閒置對話。`
          : out || `已壓縮對話 ${targetId.slice(0, 8)}（已保留備份，可輸入 /undo-compact 還原）。`;
        return { ok: true, title: `/compact ${targetId.slice(0, 8)}`, body: note };
      }
      return {
        ok: false,
        title: "/compact",
        body: out || cr.error || "壓縮失敗（活躍中的對話須先結束連線，或改用 /compact --idle）。",
      };
    }

    if (cmd === "/undo-compact") {
      if (!agyBin) return { ok: false, title: "/undo-compact", body: "找不到 agy CLI。" };
      const targetId = /^[0-9a-f-]{8,40}$/i.test(argStr) ? argStr : lastCompactedId;
      if (!targetId) return { ok: false, title: "/undo-compact", body: "尚未有本工作階段壓縮紀錄；請指定 ID（例如 /undo-compact <id>）。" };
      const r = await execCmdSafe(agyBin, ["conversations", "compact", "--undo", targetId], 20000);
      return {
        ok: r.ok,
        title: `/undo-compact ${targetId.slice(0, 8)}`,
        body: r.stdout || r.stderr || (r.ok ? "已從備份還原對話。" : "還原失敗"),
      };
    }

    if (cmd === "/usage") {
      if (!agyBin) return { ok: false, title: "/usage", body: "找不到 agy CLI，請直接使用左下角額度面板查看。" };
      const r = await execCmdSafe(agyBin, ["-p", "/usage", "--output-format", "json"], 20000);
      if (!r.ok) return { ok: false, title: "/usage", body: r.stderr || r.error || "查詢額度失敗" };
      try {
        const s = r.stdout.slice(r.stdout.indexOf("{"));
        const parsed = JSON.parse(s);
        const groups = parsed?.command?.data?.groups || parsed?.groups || [];
        const lines = [];
        for (const g of groups) {
          for (const b of g.buckets || []) {
            if (b.disabled === true || typeof b.remaining_fraction !== "number") continue;
            const pct = (b.remaining_fraction * 100).toFixed(1) + "%";
            const w = b.window === "5h" ? "5h" : b.window === "weekly" ? "每週" : b.window;
            const rt = b.reset_time ? new Date(b.reset_time).toLocaleString([], { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "尚未消耗";
            lines.push(`${g.name} · ${w}：剩餘 ${pct}（重設 ${rt}）`);
          }
        }
        return { ok: true, title: "/usage (Antigravity)", body: lines.join("\n") || "已查詢但無可用窗口資料" };
      } catch (e) {
        return { ok: false, title: "/usage", body: "解析額度回傳失敗：" + e.message };
      }
    }

    return { ok: false, title: cmd, body: "不支援的指令。" };
  }

  if (ipcMain) {
    try { ipcMain.removeHandler(CHANNEL); } catch {}
    ipcMain.handle(CHANNEL, async (event, action, arg) => {
      if (typeof isTrustedSender === "function" && !isTrustedSender(event)) return { ok: false, error: "UNTRUSTED_ORIGIN" };
      if (action === "context") {
        const info = getConversationInfo(arg);
        return { ok: true, info, hasAgyCli: Boolean(findExecutable(["agy", "antigravity"])) };
      }
      if (action === "run") return runCommand(arg || {});
      return { ok: false, error: "Unsupported action" };
    });
  }

  return { parseAgyList, getConversationInfo, runCommand };
}

module.exports = function init(ctx) {
  return initCoreSlashCommandsMain(ctx);
};
module.exports.initCoreSlashCommandsMain = initCoreSlashCommandsMain;
