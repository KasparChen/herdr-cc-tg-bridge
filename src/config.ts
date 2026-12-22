// All personal values come from the environment; see .env.example.
import { homedir } from "os";
import { join, resolve } from "path";
import { agentKind, type AgentKind } from "./providers";
import { loadBackends, type Backend } from "./backends";

export type Config = {
  token: string;
  chatId: number;
  allowedUsers: Set<number>;
  workdir: string;
  workspace?: string; // Herdr workspace id or label for new sessions
  stateDir: string;
  port: number;
  sim: boolean;
  autoSendFiles: boolean;
  claudeConfigDir?: string;
  autosendExt: Set<string>;
  claudeArgs: string[];
  agentKind: AgentKind;
  backends: Backend[];     // claude, codex and the custom ones from TG_BACKENDS
  defaultBackend: string;  // from .env; /config can override it in state.json
  codexArgs: string[];
  statusIntervalSec: number;
  onlineWindowSec: number;
  statusPauseAfter: number; // abnormal and unchanged this many beats in a row -> stop editing the pinned status
  usageFile?: string;     // JSON with five_hour / seven_day used_percentage + resets_at (Claude Code status line data)
  modelUsageLabel?: string;
  modelUsageFile?: string; // JSON with percent + resets_at for a per-model weekly limit
};

const DEFAULT_EXT = "png,jpg,jpeg,gif,webp,svg,pdf,docx,doc,xlsx,xls,pptx,ppt,csv,zip,tar,gz,html,mp4,mov,mp3,wav,m4a";

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const missing: string[] = [];
  const need = (k: string) => {
    const v = env[k]?.trim();
    if (!v) missing.push(k);
    return v ?? "";
  };
  const token = need("TELEGRAM_BOT_TOKEN");
  const chat = need("TG_CHAT_ID");
  const users = need("TG_ALLOWED_USERS");
  const workdir = need("TG_BRIDGE_WORKDIR");
  if (missing.length) throw new Error(`missing required config: ${missing.join(", ")} (see .env.example)`);
  const expand = (p: string) => resolve(p.replace(/^~(?=\/|$)/, homedir()));
  const kind = agentKind(env.TG_AGENT_KIND?.trim() || "claude");
  if (!kind) throw new Error("TG_AGENT_KIND must be claude or codex");
  const backends = loadBackends(env);
  const defaultBackend = env.TG_DEFAULT_BACKEND?.trim().toLowerCase() || kind;
  if (!backends.some(b => b.name === defaultBackend)) throw new Error(`TG_DEFAULT_BACKEND: no backend named "${defaultBackend}" (have ${backends.map(b => b.name).join(", ")})`);
  return {
    token,
    chatId: Number(chat),
    allowedUsers: new Set(users.split(",").map(s => Number(s.trim())).filter(Boolean)),
    workdir: expand(workdir),
    workspace: env.HERDR_WORKSPACE?.trim() || undefined,
    stateDir: expand(env.TG_BRIDGE_STATE_DIR?.trim() || join(homedir(), ".tg-bridge")),
    port: Number(env.TG_BRIDGE_PORT ?? 18820),
    sim: env.TG_BRIDGE_SIM === "1",
    autoSendFiles: /^(1|true)$/i.test(env.TG_AUTO_SEND_FILES?.trim() ?? ""),
    claudeConfigDir: env.CLAUDE_CONFIG_DIR?.trim() ? expand(env.CLAUDE_CONFIG_DIR.trim()) : undefined,
    autosendExt: new Set((env.TG_AUTOSEND_EXT ?? DEFAULT_EXT).split(",").map(s => s.trim().toLowerCase().replace(/^\./, "")).filter(Boolean)),
    claudeArgs: (env.TG_CLAUDE_ARGS ?? "").split(/\s+/).filter(Boolean),
    agentKind: kind,
    backends,
    defaultBackend,
    codexArgs: (env.TG_CODEX_ARGS ?? "").split(/\s+/).filter(Boolean),
    statusIntervalSec: Number(env.TG_STATUS_INTERVAL ?? 30),
    onlineWindowSec: Number(env.TG_ONLINE_WINDOW ?? 90),
    statusPauseAfter: Number(env.TG_STATUS_PAUSE_AFTER ?? 3),
    usageFile: env.TG_USAGE_FILE?.trim() ? expand(env.TG_USAGE_FILE.trim()) : undefined,
    modelUsageLabel: env.TG_MODEL_USAGE_LABEL?.trim() || "Model",
    modelUsageFile: env.TG_MODEL_USAGE_FILE?.trim() ? expand(env.TG_MODEL_USAGE_FILE.trim()) : undefined,
  };
}
