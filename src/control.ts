// Local-only HTTP: /health, /send (bin/tg-send), /bind (bin/tg-bind), /sim (tests, opt-in).
import { randomBytes, timingSafeEqual } from "crypto";
import { join, resolve } from "path";
import type { Config } from "./config";
import { log } from "./log";
import { esc } from "./render";
import type { Lifecycle } from "./lifecycle";
import type { Router } from "./router";
import type { Status } from "./status";
import { type Store, writePrivate } from "./store";
import type { Telegram } from "./telegram";
import { findTranscript } from "./transcript";

export function createControl(cfg: Config, tg: Telegram, store: Store, status: Status, router: Router, life: Lifecycle) {
  // a Codex caller's own session id wins over its pane, which can be wrong under Codex's shared app-server.
  // Only an id with a Codex rollout counts: a CODEX_THREAD_ID inherited by a Claude pane (Herdr started from a Codex
  // terminal) must not turn its tg-send / tg-bind into lookups of a session that is not there.
  const codexSession = (body: any) => typeof body.session === "string" && findTranscript("", body.session, "codex") ? body.session as string : undefined;
  const topicOf = (body: any) => { const s = codexSession(body); return s ? store.topicOfSession(s) : store.topicOfPane(String(body.pane ?? "")); };
  const token = randomBytes(32).toString("hex");
  const expected = Buffer.from(`Bearer ${token}`);
  return {
    publish(port: number) {
      writePrivate(join(cfg.stateDir, `control-${port}.token`), token);
    },
    async fetch(req: Request) {
      const url = new URL(req.url);
      if (url.pathname === "/health" && req.method === "GET") return Response.json(status.health());
      const auth = Buffer.from(req.headers.get("authorization") ?? "");
      if (auth.length !== expected.length || !timingSafeEqual(auth, expected))
        return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
      if (req.method !== "POST") return new Response("POST required", { status: 405 });
      // JSON only: a web page can send a text/plain POST to localhost without a CORS preflight
      if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
        return Response.json({ ok: false, error: "content-type must be application/json" }, { status: 415 });
      const body: any = await req.json().catch(() => ({}));
      if (url.pathname === "/send") {
        const thread = body.thread ?? topicOf(body);
        if (!thread) return Response.json({ ok: false, error: "this session is not bound to a Telegram topic" }, { status: 404 });
        const sent: string[] = [];
        if (body.text) { await tg.send(thread, esc(String(body.text))); sent.push("text"); }
        for (const p of body.paths ?? []) {
          const abs = resolve(body.cwd ?? "/", p);
          if (await tg.sendFile(thread, abs, `📎 <code>${esc(abs)}</code>`)) sent.push(abs);
          log("tg-send", thread, sent.includes(abs) ? "sent" : "FAILED", abs);
        }
        return Response.json({ ok: true, sent });
      }
      if (url.pathname === "/bind") {
        // bin/tg-bind from inside a desktop session
        if (!body.pane) return Response.json({ ok: false, error: "missing pane" }, { status: 400 });
        if (body.off) {
          const thread = topicOf(body);
          if (!thread) return Response.json({ ok: false, error: "this session is not bound to a Telegram topic" }, { status: 404 });
          await life.close(thread, false);
          return Response.json({ ok: true, thread, closed: true });
        }
        // base_url: the caller's ANTHROPIC_BASE_URL, which tells a custom Claude backend from plain Claude
        const r = await life.attach(String(body.pane), codexSession(body), typeof body.base_url === "string" ? body.base_url : undefined);
        return Response.json(r, { status: r.ok ? 200 : 409 });
      }
      if (url.pathname === "/sim" && cfg.sim && body.callback) {
        // a button press: {"callback":"lc:close:15","message_id":123}
        const q = { id: "sim", from: { id: [...cfg.allowedUsers][0] }, data: body.callback, message: body.message_id ? { message_id: body.message_id } : undefined };
        router.onCallback(q).catch(e => log("sim", e));
        return Response.json({ ok: true });
      }
      if (url.pathname === "/sim" && cfg.sim) {
        const fake = {
          chat: { id: cfg.chatId }, from: { id: [...cfg.allowedUsers][0] }, text: body.text,
          is_topic_message: !!body.thread, message_thread_id: body.thread,
          ...(body.topic_created ? { forum_topic_created: { name: body.topic_created } } : {}),
          ...(body.message ?? {}), // e.g. photo / document objects with real file_ids
        };
        router.onMessage(fake).catch(e => log("sim", e));
        return Response.json({ ok: true });
      }
      return new Response("not found", { status: 404 });
    },
  };
}

export function startControl(...args: Parameters<typeof createControl>) {
  const control = createControl(...args);
  const server = Bun.serve({ hostname: "127.0.0.1", port: args[0].port, fetch: control.fetch });
  try {
    // Publish only after binding, so a failed second start cannot invalidate the running instance.
    control.publish(server.port!);
    return server;
  } catch (error) {
    server.stop(true);
    throw error;
  }
}
