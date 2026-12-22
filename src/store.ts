// Persistent bridge state: Telegram update offset and topic <-> pane bindings.
import { randomUUID } from "crypto";
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import { join } from "path";
import type { AgentKind } from "./providers";

export type Binding = {
  kind?: AgentKind;     // absent in pre-Codex state files: Claude, for backwards compatibility
  backend?: string;     // absent before v4: see backendName
  pane: string; tab?: string; session?: string; cwd: string; title?: string; autoName?: boolean;
  name?: string;        // label given when the topic was bound; shown until the session has a title
  terminal?: string;    // Herdr terminal id of the pane, so a reused pane id is never mistaken for ours
  closedAt?: number;    // topic closed (by /close or in the client): no pane, no watcher, reopening resumes the session
  notified?: boolean;   // the topic was already told its pane is down; cleared once it is live again
  lastActive?: number;
  attached?: boolean;   // a desktop session bound with tg-bind: closing or deleting the topic only disconnects it
  ctxWarned?: boolean;  // the topic was told the context is nearly full; cleared once it drops again
};
export type State = { offset: number; topics: Record<string, Binding>; statusMessage?: number; defaultBackend?: string };

// Never expose a partially written file or reuse a stale, permissive temporary file.
export function writePrivate(file: string, data: string) {
  const tmp = `${file}.${randomUUID()}.tmp`;
  writeFileSync(tmp, data, { flag: "wx", mode: 0o600 });
  renameSync(tmp, file);
}

export class Store {
  state: State;
  private file: string;
  constructor(dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!lstatSync(dir).isDirectory()) throw new Error("Use a dedicated state directory, not a symlink");
    chmodSync(dir, 0o700);
    this.file = join(dir, "state.json");
    this.state = { offset: 0, topics: {} };
    if (existsSync(this.file)) {
      if (!lstatSync(this.file).isFile()) throw new Error("state.json must be a regular file");
      chmodSync(this.file, 0o600);
      this.state = JSON.parse(readFileSync(this.file, "utf8"));
    }
  }
  save() {
    writePrivate(this.file, JSON.stringify(this.state, null, 2));
  }
  remove(thread: number) {
    delete this.state.topics[thread];
    this.save();
  }
  topicOfPane(pane: string): number | undefined {
    const hit = Object.entries(this.state.topics).find(([, b]) => b.pane === pane && !b.closedAt);
    return hit ? Number(hit[0]) : undefined;
  }
  // Codex sessions name themselves (CODEX_THREAD_ID): their HERDR_PANE_ID can be another pane's, see Watcher.tick
  topicOfSession(session: string): number | undefined {
    const hit = Object.entries(this.state.topics).find(([, b]) => b.session === session && !b.closedAt);
    return hit ? Number(hit[0]) : undefined;
  }
}
