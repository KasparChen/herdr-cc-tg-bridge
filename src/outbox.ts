// Automatic delivery is opt-in. Check both the supplied path and its actual target.
import { realpathSync, statSync } from "fs";
import { homedir } from "os";
import { extname, join, resolve, sep } from "path";
import type { Config } from "./config";

type OutboxConfig = Pick<Config, "autoSendFiles" | "autosendExt" | "stateDir" | "claudeConfigDir">;

export function pickOutbox(paths: string[], cfg: OutboxConfig): string[] {
  if (!cfg.autoSendFiles || !paths.length) return [];
  const blocked = new Set<string>();
  for (const root of [cfg.stateDir, join(homedir(), ".claude"), cfg.claudeConfigDir]) {
    if (!root) continue;
    blocked.add(resolve(root));
    try { blocked.add(realpathSync(root)); }
    catch (e: any) { if (e.code !== "ENOENT") return []; }
  }
  const allowed = (p: string) => {
    if (!cfg.autosendExt.has(extname(p).slice(1).toLowerCase())) return false;
    if (p.split(sep).some(part => part === ".git" || part === "node_modules")) return false;
    for (const root of blocked) if (p === root || p.startsWith(root.endsWith(sep) ? root : root + sep)) return false;
    return true;
  };
  const files = new Set<string>();
  for (const path of paths) {
    try {
      if (!allowed(resolve(path))) continue;
      const real = realpathSync(path);
      if (allowed(real) && statSync(real).isFile()) files.add(real);
    } catch { /* Missing, unreadable or broken link. */ }
  }
  return [...files];
}
