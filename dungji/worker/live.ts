// 둥지마다 하나: 지금 들어와 있는 사람(불 켜진 창), 놀러 온 이웃, 사람들의 움직임(계획·몸짓), 둘 사이 통화의 신호,
// 상대에게 알릴 한 일.
// 소리는 여기를 지나지 않는다. 브라우저 둘이 WebRTC 로 직접 주고받고, 여기서는
// 연결을 맺는 데 필요한 말(SDP·ICE)만 상대에게 건넨다.
//
// 둘 중 한 사람이 우리 둥지에서 무언가 하면(worker/index.ts 의 notify) 들어와 있는 창에 바로 알리고
// (changed - 상대의 창은 한 줄로 띄운다), 상대의 기기나 jarvis 로 갈 것은 장부(worker/tell.ts)에 모았다가
// 한 통으로 보낸다. 보낼 때 상대가 둥지를 보고 있으면 보내지 않는다: 이미 눈앞에서 봤다.
// 상대가 이 기기로 알림 받기를 켰으면 웹 푸시로(worker/push.ts), 아니면 jarvis 에서 들어온 사람만 jarvis 알림으로 받는다.
// 둘 다 아니면 보낼 곳이 없다.

import { DurableObject } from "cloudflare:workers";
import type { Emote, Guest, LiveMessage, Plan } from "../shared/api";
import { readLook, type Look } from "../shared/look";
import { notice, UNNAMED, type Act } from "../shared/news";
import { dayKey } from "../shared/rules";
import { tellOne } from "./push";
import { add, again, GRACE, nextWake, take, type Book, type Pending } from "./tell";
import { channelOf } from "./webpush";

interface Attachment {
  userId: string;
  name: string;
  sid: string;
  /** 이 창이 보이나: 화면이 켜져 있고, 콘솔 안이면 둥지 칸이 열려 있다(src/lib/live.tsx 의 seen). */
  seen?: boolean;
  /** 연결했거나 seen 을 마지막으로 들은 때 */
  at?: number;
  /** 이 둥지의 둘(member)인가, 놀러 온 이웃(guest)인가. 없으면 member(예전 창). */
  role?: "member" | "guest";
  look?: Look;
  /** 손님: 그 사람의 둥지 */
  couple?: string;
  home?: string;
  slug?: string;
  /** 이 창이 마지막으로 보낸 계획(다음에 들어온 창에 알려 준다)과 마지막 말의 때(너무 잦은 말은 버린다) */
  plan?: Plan;
  said?: number;
}

const EMOTES = new Set<Emote>(["wave", "hug", "five", "poke", "heart", "dance", "hands", "piggyback", "lap", "feed", "wash", "play"]);
/** 사야 쓰는 몸짓과 그 키(shared/goods.ts 의 MOTIONS) */
const PAID_EMOTES: Partial<Record<Emote, string>> = { hands: "motion_hands", piggyback: "motion_piggyback", lap: "motion_lap" };
/** 계획이 저절로 끝나는 때의 한도: 손으로 시킨 것은 길어야 10분 */
const PLAN_MAX = 10 * 60_000;
/** 한 창이 움직임·몸짓을 보내는 가장 짧은 간격 */
const SAY_EVERY = 120;

const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

type Relay = Extract<LiveMessage, { type: "call" | "answer" | "ice" | "hangup" | "decline" }>;
const RELAYED = new Set(["call", "answer", "ice", "hangup", "decline"]);

/** 창은 25초마다 ping 한다(src/lib/live.tsx). 이만큼 아무 소식이 없으면 잠든 창이다. */
const FRESH = 75_000;

export class HomeLive extends DurableObject<Env> {
  /** 떠난 뒤 기다리는 시간. 시험에서는 TELL_AFTER_MS 로 줄인다. */
  private readonly grace: number;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // 30초마다 오는 ping 에는 깨지 않고 답한다.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    const after = Number((env as { TELL_AFTER_MS?: string }).TELL_AFTER_MS);
    this.grace = Number.isFinite(after) && after > 0 ? after : GRACE;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    switch (url.pathname) {
      case "/connect": {
        if (request.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
        const userId = request.headers.get("x-user-id") ?? "";
        const name = decodeURIComponent(request.headers.get("x-user-name") ?? "");
        const role = request.headers.get("x-role") === "guest" ? "guest" : "member";
        const look = readLook(decodeURIComponent(request.headers.get("x-user-look") ?? ""), 0);
        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair);
        const sid = crypto.randomUUID();
        this.ctx.acceptWebSocket(server, [userId]);
        const me: Attachment = { userId, name, sid, seen: true, at: Date.now(), role, look };
        if (role === "guest") {
          me.couple = request.headers.get("x-guest-couple") ?? "";
          me.home = decodeURIComponent(request.headers.get("x-guest-home") ?? "");
          me.slug = request.headers.get("x-guest-slug") ?? "";
        }
        server.serializeAttachment(me);
        server.send(JSON.stringify({ type: "hello", sid, now: Date.now(), plans: this.plans() } satisfies LiveMessage));
        this.presence();
        if (role === "member") await this.moved(userId);
        return new Response(null, { status: 101, webSocket: client });
      }
      case "/presence":
        return Response.json({ online: this.online(undefined, "member") });
      case "/kick": {
        // 막은 둥지의 손님, 둥지를 떠난 사람의 창을 닫는다.
        const body = (await request.json()) as { couple?: string; user?: string };
        for (const ws of this.ctx.getWebSockets()) {
          const a = ws.deserializeAttachment() as Attachment;
          if ((body.couple && a.role === "guest" && a.couple === body.couple) || (body.user && a.userId === body.user)) {
            try {
              ws.close(4003, "closed");
            } catch {
              // 이미 닫혔다.
            }
          }
        }
        this.presence();
        return new Response("ok");
      }
      case "/notify": {
        const body = (await request.json()) as {
          what: "home" | "diary" | "guestbook";
          by: string;
          name?: string;
          couple?: string;
          acts?: Act[];
        };
        const acts = Array.isArray(body.acts) ? body.acts : [];
        this.broadcast({ type: "changed", what: body.what, by: body.by, ...(acts.length ? { acts, name: body.name ?? UNNAMED } : {}) });
        if (acts.length && body.by && body.couple) await this.note(body.couple, body.by, acts);
        return new Response("ok");
      }
      default:
        return new Response("not found", { status: 404 });
    }
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string" || raw.length > 64_000) return;
    let msg: Relay | { type: "seen"; on: boolean } | { type: "plan"; plan: Partial<Plan> } | { type: "emote"; e: Emote; to?: string };
    try {
      msg = JSON.parse(raw) as typeof msg;
    } catch {
      return;
    }
    if (!msg) return;
    const me = ws.deserializeAttachment() as Attachment;
    if (msg.type === "seen") {
      ws.serializeAttachment({ ...me, seen: msg.on !== false, at: Date.now() } satisfies Attachment);
      if (me.role !== "guest") await this.moved(me.userId);
      return;
    }
    if (msg.type === "plan" || msg.type === "emote") {
      const t = Date.now();
      if (me.said && t - me.said < SAY_EVERY) return;
      let out: LiveMessage;
      if (msg.type === "plan") {
        const p = msg.plan ?? {};
        const to = p.to as Plan["to"] | undefined;
        const toOk = to && ("item" in to ? typeof to.item === "string" && to.item.length <= 40 && num(to.spot, 0, 7) : num(to.x, 0, 13) && num(to.y, 0, 13));
        if (!Array.isArray(p.from) || !num(p.from[0], -1, 13) || !num(p.from[1], -1, 13) || !toOk) return;
        const plan: Plan = { who: me.userId, from: [p.from[0], p.from[1]], to: to!, at: t, until: t + Math.min(PLAN_MAX, Math.max(0, Number(p.until ?? 0) - Number(p.at ?? t)) || 60_000) };
        ws.serializeAttachment({ ...me, said: t, plan } satisfies Attachment);
        out = { type: "plan", plan };
      } else {
        if (!EMOTES.has(msg.e)) return;
        // 커플 몸짓은 그 몸짓을 산 둥지의 둘만
        if (PAID_EMOTES[msg.e]) {
          if (me.role === "guest") return;
          const owned = await this.env.DB.prepare("SELECT 1 FROM unlocks u JOIN users x ON x.couple_id = u.couple_id WHERE x.id = ? AND u.key = ?")
            .bind(me.userId, PAID_EMOTES[msg.e])
            .first();
          if (!owned) return;
        }
        ws.serializeAttachment({ ...me, said: t } satisfies Attachment);
        out = { type: "emote", from: me.userId, e: msg.e, at: t, ...(typeof msg.to === "string" && msg.to.length <= 40 ? { to: msg.to } : {}) };
      }
      const data = JSON.stringify(out);
      for (const other of this.ctx.getWebSockets()) if (other !== ws) send(other, data);
      return;
    }
    // 통화는 둘 사이에서만
    if (me.role === "guest" || !RELAYED.has(msg.type)) return;
    const out = JSON.stringify({ ...msg, from: me.userId, fromSid: me.sid, name: me.name });
    const to = "to" in msg ? msg.to : undefined;
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      const a = other.deserializeAttachment() as Attachment;
      if (a.role === "guest") continue;
      // 받는 사람이 정해진 말은 그 창에만, 아니면 상대의 모든 창에(같은 사람의 다른 창은 빼고).
      if (to ? a.sid === to : a.userId !== me.userId) send(other, out);
    }
    // 전화를 받은 창이 정해지면 같은 사람의 다른 창은 울리지 않게 한다.
    if (msg.type === "answer" || msg.type === "decline") {
      const taken = JSON.stringify({ type: "taken", from: me.userId, fromSid: me.sid } satisfies LiveMessage);
      for (const other of this.ctx.getWebSockets(me.userId)) if (other !== ws) send(other, taken);
    }
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "bye");
    } catch {
      // 이미 닫혔다.
    }
    await this.gone(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.gone(ws);
  }

  /**
   * 창 하나가 닫혔다. 둘 중 한 사람의 마지막 창이면 그때를 그 사람이 둥지에 마지막으로 있었던 때(users.seen_at)로 남긴다:
   * 그때부터 방의 그 사람 캐릭터가 혼자 지내고(밤이면 잔다), 상대가 누르면 언제부터 자는지 그때 이후로 센다.
   */
  private async gone(ws: WebSocket) {
    this.presence(ws);
    const a = ws.deserializeAttachment() as Attachment;
    if (a.role === "guest") return;
    await this.moved(a.userId, ws);
    if (this.online(ws, "member").includes(a.userId)) return;
    const t = Date.now();
    try {
      await this.env.DB.prepare("UPDATE users SET seen_at = ? WHERE id = ? AND seen_at < ?").bind(t, a.userId, t).run();
    } catch (err) {
      console.warn("마지막으로 있었던 때를 남기지 못했습니다", { err: String(err) });
    }
  }

  /** 상대에게 알릴 것을 보낼 때가 됐다. */
  async alarm() {
    const now = Date.now();
    const couple = await this.ctx.storage.get<string>("couple");
    const { ready, rest } = take(await this.book(), now, this.grace);
    // 보내는 동안(바깥을 기다리는 사이) 들어온 한 일은 새 장부에 쌓이게 먼저 떼어 둔다.
    await this.ctx.storage.put("book", rest);
    for (const [by, sent] of ready) {
      let ok: boolean;
      try {
        ok = await this.tell(couple, by, sent, now);
      } catch (err) {
        console.warn("상대에게 알리지 못했습니다", { err: String(err) });
        ok = false;
      }
      if (ok) continue;
      const book = await this.book();
      const next = again(sent, book[by], Date.now());
      if (next) book[by] = next;
      else delete book[by];
      await this.ctx.storage.put("book", book);
    }
    await this.wake(await this.book());
  }

  /** 한 사람이 한 일을 장부에 */
  private async note(couple: string, by: string, acts: Act[]) {
    const book = await this.book();
    book[by] = add(book[by], acts, Date.now(), this.looking(by));
    await this.ctx.storage.put({ book, couple });
    await this.wake(book);
  }

  /** 한 사람이 둥지를 보기 시작했거나 그만뒀을 수 있다: 떠난 때를 적거나 지운다. */
  private async moved(userId: string, closing?: WebSocket) {
    const book = await this.book();
    const p = book[userId];
    if (!p || p.retry !== undefined) return;
    const here = this.looking(userId, Date.now(), closing);
    if (here === (p.left === undefined)) return;
    const next: Pending = { ...p };
    if (here) delete next.left;
    else next.left = Date.now();
    book[userId] = next;
    await this.ctx.storage.put("book", book);
    await this.wake(book);
  }

  /**
   * 상대에게 한 통: 이 기기로 알림 받기를 켠 상대는 웹 푸시로, 아니면 jarvis 에서 들어온 상대만 jarvis 알림으로
   * (worker/push.ts 의 tellOne). 기기의 알림은 둥지마다 한 장으로 바뀌며 다시 울리고, 누르면 그 둥지가 열린다.
   * 보낼 곳이 없거나 보낼 필요가 없으면 보낸 것으로 친다(다시 보내지 않는다).
   */
  private async tell(couple: string | undefined, by: string, p: Pending, now: number): Promise<boolean> {
    if (!couple) return true;
    const rows = await this.env.DB.prepare(
      `SELECT u.id, u.name, u.named, l.subject, c.slug,
              EXISTS (SELECT 1 FROM push_subs s WHERE s.user_id = u.id) AS push
       FROM users u
       LEFT JOIN sso_links l ON l.user_id = u.id AND l.provider = 'jarvis'
       LEFT JOIN couples c ON c.id = u.couple_id
       WHERE u.couple_id = ?`,
    )
      .bind(couple)
      .all<{ id: string; name: string; named: number; subject: string | null; slug: string | null; push: number }>();
    const actor = rows.results.find((r) => r.id === by);
    const partner = rows.results.find((r) => r.id !== by);
    if (!actor || !partner || !channelOf(partner)) return true;
    if (this.looking(partner.id, now)) return true;
    const words = notice(actor.named ? actor.name : UNNAMED, p.acts, dayKey(now));
    if (!words) return true;
    const r = await tellOne(this.env, partner, {
      ...words,
      key: `${by}:${p.first}`,
      url: partner.slug ? `/h/${partner.slug}` : "/",
      tag: `news:${couple}`,
      renotify: true,
      urgent: p.acts.some((a) => a.k === "poke"),
    });
    return !r.retry;
  }

  private async book(): Promise<Book> {
    return (await this.ctx.storage.get<Book>("book")) ?? {};
  }

  private async wake(book: Book) {
    const at = nextWake(book, this.grace);
    if (at === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(at);
  }

  /** 그 사람이 지금 둥지를 보고 있나: 보이는 창이 있고, 그 창이 잠들지 않았다. */
  private looking(userId: string, now = Date.now(), except?: WebSocket) {
    for (const ws of this.ctx.getWebSockets(userId)) {
      if (ws === except || ws.readyState !== WebSocket.OPEN) continue;
      const a = ws.deserializeAttachment() as Attachment;
      if (a.seen === false || a.role === "guest") continue;
      const pinged = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      if (now - Math.max(a.at ?? 0, pinged) < FRESH) return true;
    }
    return false;
  }

  private online(except?: WebSocket, role?: "member" | "guest") {
    const ids = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || ws.readyState !== WebSocket.OPEN) continue;
      const a = ws.deserializeAttachment() as Attachment;
      if (role && (a.role ?? "member") !== role) continue;
      ids.add(a.userId);
    }
    return [...ids];
  }

  /** 놀러 와 있는 이웃(사람마다 한 번) */
  private guests(except?: WebSocket): Guest[] {
    const out = new Map<string, Guest>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || ws.readyState !== WebSocket.OPEN) continue;
      const a = ws.deserializeAttachment() as Attachment;
      if (a.role !== "guest" || out.has(a.userId)) continue;
      out.set(a.userId, { id: a.userId, name: a.name, home: a.home ?? "", slug: a.slug ?? "", look: a.look ?? readLook(null, 0) });
    }
    return [...out.values()];
  }

  /** 지금 이어진 창들이 마지막으로 보낸 계획(사람마다 가장 늦은 것) */
  private plans(): Plan[] {
    const out = new Map<string, Plan>();
    const t = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const p = (ws.deserializeAttachment() as Attachment).plan;
      if (!p || p.until < t) continue;
      const had = out.get(p.who);
      if (!had || had.at < p.at) out.set(p.who, p);
    }
    return [...out.values()];
  }

  private presence(except?: WebSocket) {
    this.broadcast({ type: "presence", online: this.online(except, "member"), guests: this.guests(except) }, except);
  }

  private broadcast(msg: LiveMessage, except?: WebSocket) {
    const out = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) if (ws !== except) send(ws, out);
  }
}

function send(ws: WebSocket, data: string) {
  try {
    ws.send(data);
  } catch {
    // 닫히는 중인 소켓
  }
}
