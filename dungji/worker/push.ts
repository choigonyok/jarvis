// 이 기기로 알림 받기(웹 푸시). 화면(src/lib/push.ts)이 브라우저의 구독을 맡기면 사람마다 기기 MAX_DEVICES 대까지 두고
// (push_subs), 알릴 일이 생기면 그 사람의 기기마다 한 통씩 보낸다(암호화와 서명은 worker/webpush.ts).
//
// 알림이 가는 길은 tellOne 하나가 정한다: 구독이 있는 사람은 웹 푸시로만 받고, 없는 사람은 jarvis 에서 들어온 사람(운영자·손님)만
// jarvis 알림으로 받는다. 기기의 구독이 모두 끝났으면(푸시 서비스가 404·410) 그 자리에서 jarvis 로 간다.
// 구독은 켠 로그인에 묶인다(session_hash): 그 기기에서 나가면 지운다(worker/auth.ts 의 endSession).
// 서버 열쇠는 Worker 비밀 VAPID_PUBLIC·VAPID_PRIVATE(scripts/vapid-keys.mjs 가 만든다)이고, 없으면 이 기능이 꺼져 있다.

import type { Context, Hono } from "hono";
import { readCookie } from "./auth";
import type { AppEnv, Env, Helpers } from "./index";
import type { JarvisDoor } from "./tell";
import { fail, sha256hex } from "./util";
import {
  channelOf,
  jarvisSeat,
  outcome,
  pushRequest,
  readTarget,
  vapidOf,
  verdict,
  type PushMessage,
  type PushOutcome,
  type PushTarget,
  type Recipient,
  type Vapid,
  type Verdict,
} from "./webpush";

type C = Context<AppEnv>;

/** 웹 푸시에 쓰는 것만: Durable Object(worker/live.ts)의 env 도 넘길 수 있다. */
export type PushEnv = Pick<Env, "DB" | "VAPID_PUBLIC" | "VAPID_PRIVATE" | "VAPID_SUBJECT">;

/** 한 사람이 알림을 받는 기기 수. 넘으면 가장 오래전에 켠 기기를 뺀다. */
const MAX_DEVICES = 5;
/** 푸시 서비스의 답을 기다리는 시간 */
const WAIT_MS = 10_000;

interface SubRow extends PushTarget {
  id: number;
  /** 구독할 때의 서버 공개 열쇠: 열쇠를 바꾸면 옛 구독으로는 보낼 수 없다. */
  vapid: string;
}

/** 이 로그인(쿠키를 다진 값, sessions 의 token_hash) */
async function sessionOf(c: C) {
  const token = readCookie(c.req.header("Cookie"));
  return token ? sha256hex(token) : null;
}

/** 기기 하나에 한 통 */
async function deliver(s: PushTarget, msg: PushMessage, vapid: Vapid): Promise<Verdict> {
  let host = "";
  try {
    host = new URL(s.endpoint).host;
    const req = await pushRequest(s, msg, vapid);
    const res = await fetch(req.endpoint, { method: "POST", headers: req.headers, body: req.body, signal: AbortSignal.timeout(WAIT_MS) });
    const why = await res.text().catch(() => "");
    const v = verdict(res.status);
    if (v === "fail") console.warn("웹 푸시를 보내지 못했습니다", { host, status: res.status, why: why.slice(0, 200) });
    return v;
  } catch (err) {
    console.warn("웹 푸시를 보내지 못했습니다", { host, err: String(err) });
    return "fail";
  }
}

/**
 * 그 사람의 기기마다 한 통. 끝난 구독(404·410, 지금 서버 열쇠로 구독하지 않은 것)은 지운다.
 * sent: 한 곳이라도 받았다, none: 보낼 구독이 없다(없거나 모두 끝났다), failed: 받은 곳 없이 막혔다.
 */
export async function sendPush(env: PushEnv, userId: string, msg: PushMessage): Promise<PushOutcome> {
  const vapid = vapidOf(env);
  if (!vapid) return "none";
  const db = env.DB;
  const rows = (await db.prepare("SELECT id, endpoint, p256dh, auth, vapid FROM push_subs WHERE user_id = ?").bind(userId).all<SubRow>()).results;
  const verdicts = await Promise.all(rows.map((r): Promise<Verdict> | Verdict => (r.vapid === vapid.publicKey ? deliver(r, msg, vapid) : "gone")));
  const t = Date.now();
  const stmts = rows.flatMap((r, i) =>
    verdicts[i] === "gone"
      ? [db.prepare("DELETE FROM push_subs WHERE id = ? AND endpoint = ?").bind(r.id, r.endpoint)]
      : verdicts[i] === "ok"
        ? [db.prepare("UPDATE push_subs SET ok_at = ? WHERE id = ?").bind(t, r.id)]
        : [],
  );
  if (stmts.length) await db.batch(stmts);
  return outcome(verdicts);
}

/**
 * 한 사람에게 한 통(상대가 한 일, 기념일, 찜). 이 기기로 알림 받기를 켠 사람은 웹 푸시로, 아니면(구독이 모두 끝났어도)
 * jarvis 에서 들어온 사람만 jarvis 알림으로 받는다. key 는 jarvis 가 같은 알림을 한 번만 알리는 표다.
 * sent: 어디로든 받았다, retry: 잠깐 막혀 다시 보낼 만하다. jarvis 게이트웨이가 던지면 그대로 던진다.
 */
export async function tellOne(env: PushEnv, to: Recipient, msg: PushMessage & { key: string }): Promise<{ sent: boolean; retry: boolean }> {
  if (channelOf(to) === "push") {
    const r = await sendPush(env, to.id, msg);
    if (r !== "none") return { sent: r === "sent", retry: r === "failed" };
  }
  // 생성된 Env 는 서비스 바인딩을 fetch 로만 안다: Nest 문은 RPC 메서드 tell 이다.
  const door = (env as unknown as { JARVIS?: JarvisDoor }).JARVIS;
  const seat = jarvisSeat(to.subject);
  if (!door || !seat) return { sent: false, retry: false };
  const r = await door.tell({ to: seat, title: msg.title, body: msg.body, key: msg.key });
  // 거절(4xx)은 다시 보내도 같다.
  return { sent: r.ok, retry: !r.ok && !(r.status >= 400 && r.status < 500) };
}

export function mountPush(app: Hono<AppEnv>, h: Helpers) {
  /** 화면이 구독할 때 쓰는 서버 공개 열쇠. 없으면 null: 화면이 이 기능을 숨긴다. */
  app.get("/push/key", (c) => c.json({ key: vapidOf(c.env)?.publicKey ?? null }));

  /**
   * 이 기기의 구독을 맡긴다(같은 알림 주소면 고쳐 쓴다: 다른 사람이 켜 둔 기기면 이 사람에게로 옮긴다).
   * old: 브라우저가 구독을 바꾸면 public/sw.js 가 함께 보내는 옛 알림 주소(지운다). hello: 켠 기기에 확인 알림 한 통.
   */
  app.post("/push", async (c) => {
    const user = h.requireUser(c);
    const vapid = vapidOf(c.env);
    if (!vapid) fail(503, "push_off", "알림은 아직 준비 중이에요.");
    const b = await h.body<{ endpoint: string; keys: { p256dh: string; auth: string }; old: string; hello: boolean }>(c);
    const sub = await readTarget(b);
    if (!sub) fail(400, "bad_push", "이 브라우저의 알림 정보를 읽지 못했어요.");
    const db = c.env.DB;
    const stmts: D1PreparedStatement[] = [];
    if (typeof b.old === "string" && b.old && b.old !== sub.endpoint)
      stmts.push(db.prepare("DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?").bind(b.old, user.id));
    stmts.push(
      db
        .prepare(
          `INSERT INTO push_subs (user_id, session_hash, endpoint, p256dh, auth, vapid, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, session_hash = excluded.session_hash, p256dh = excluded.p256dh,
             auth = excluded.auth, vapid = excluded.vapid, created_at = excluded.created_at, ok_at = NULL`,
        )
        .bind(user.id, await sessionOf(c), sub.endpoint, sub.p256dh, sub.auth, vapid.publicKey, h.now()),
      db
        .prepare(
          `DELETE FROM push_subs WHERE user_id = ? AND id NOT IN
             (SELECT id FROM push_subs WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?)`,
        )
        .bind(user.id, user.id, MAX_DEVICES),
    );
    await db.batch(stmts);
    if (b.hello === true)
      c.executionCtx.waitUntil(
        deliver(sub, { title: "블라썸 알림을 켰어요", body: "상대가 한 일과 다가오는 기념일을 이 기기로 알려 드려요", tag: "hello" }, vapid),
      );
    return c.json({ ok: true });
  });

  /**
   * 이 기기(알림 주소)가 이 사람의 것으로 켜져 있나. 켜져 있으면 지금 로그인에 다시 묶는다:
   * 로그인 기간이 끝나 다시 들어온 기기도 나갈 때 알림이 함께 꺼진다.
   */
  app.post("/push/check", async (c) => {
    const user = h.requireUser(c);
    const b = await h.body<{ endpoint: string }>(c);
    const endpoint = typeof b.endpoint === "string" ? b.endpoint : "";
    const r = await c.env.DB.prepare("UPDATE push_subs SET session_hash = ? WHERE endpoint = ? AND user_id = ?")
      .bind(await sessionOf(c), endpoint, user.id)
      .run();
    return c.json({ on: r.meta.changes > 0 });
  });

  /** 이 기기로는 알림을 받지 않는다. */
  app.delete("/push", async (c) => {
    const user = h.requireUser(c);
    const b = await h.body<{ endpoint: string }>(c);
    const endpoint = typeof b.endpoint === "string" ? b.endpoint : "";
    await c.env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?").bind(endpoint, user.id).run();
    return c.json({ ok: true });
  });
}
