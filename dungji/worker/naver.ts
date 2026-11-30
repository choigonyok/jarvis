// 네이버로 들어오기(네이버 로그인, OAuth 2.0 인가 코드 방식).
//
//   현관의 '네이버로 로그인' → GET /api/auth/naver/start → 네이버의 로그인·동의 화면 → GET /api/auth/naver/callback
//
// 돌아온 네이버 계정(앱마다 다른 일련번호 id)이 sso_links 에 ('naver', id) 로 이어져 있으면 그 사람으로 들어간다.
// 처음 보는 계정이면 '확인한 네이버' 쿠키를 남기고 현관의 가입 칸으로 보낸다. 거기서 새 둥지를 만들거나, 초대 코드로
// 들어가거나(POST /api/auth/naver/signup), 이미 있는 아이디·비밀번호로 들어가 그 계정에 잇는다(POST /api/auth/login 의 naver).
//
// 이미 들어와 있는 사람은 둥지 설정에서 잇는다(POST /api/me/naver): 한 번만 쓰는 5분짜리 표가 담긴 주소를 받아 그 주소로
// 네이버를 다녀오면 그 계정에 잇는다. jarvis 안의 둥지는 프레임이라 네이버 화면을 띄우지 못해 새 창으로 다녀온다.
// jarvis 밖에서 아이디·비밀번호로 들어온 화면은 비밀번호를 한 번 더 받는다(남의 화면에서 몰래 잇지 못하게).
//
// 네이버가 돌려보내는 주소는 앱에 적은 하나(NAVER_CALLBACK)라, 다른 주소에서 시작하면 그 주소로 옮겨서 시작한다.
// 쿠키와 표는 NAVER_CLIENT_SECRET 에서 갈라 낸 열쇠로 서명해 꾸며 낼 수 없다. 네이버의 토큰은 계정 번호만 읽고 버린다.

import type { Context, Hono } from "hono";
import { checkPassword, guardLogin, hashForStore, noteFail, readCookie, setCookie, startSession, checkClientHash, type UserRow } from "./auth";
import type { AppEnv, Env, Helpers } from "./index";
import { fail, hmacHex, newId, sameText } from "./util";

type C = Context<AppEnv>;

/** 네이버에 다녀오는 동안(state, 돌아갈 둥지, 초대 코드, 이을 사람) */
const FLOW = "djn";
const FLOW_PATH = "/api/auth/naver";
const FLOW_MS = 10 * 60_000;
/** 처음 보는 네이버 계정이 둥지를 고르는 동안 */
const PENDING = "djp";
const PENDING_PATH = "/api";
const PENDING_MS = 15 * 60_000;
/** 둥지 설정의 '네이버 잇기' 표 */
const LINK_MS = 5 * 60_000;

interface Flow {
  /** 네이버에 넘긴 state */
  s: string;
  /** 들어간 뒤 볼 주소(이웃 둥지 /h/…) */
  n?: string;
  /** 초대 링크로 왔다 */
  i?: string;
  /** 이 사람에게 잇는다 */
  l?: string;
  /** 이은 뒤: 창을 닫으라고 알린다(window), 둥지로 돌아간다(page) */
  w?: "window" | "page";
  e: number;
}
export interface Pending {
  /** 네이버 계정 번호 */
  s: string;
  /** 네이버 별명(가입 칸의 이름에 먼저 채운다) */
  k: string;
  e: number;
}
interface LinkTicket {
  u: string;
  /** 한 번만 쓰게(sso_used) */
  n: string;
  w: "window" | "page";
  e: number;
}

function config(env: Env) {
  const id = env.NAVER_CLIENT_ID;
  const secret = env.NAVER_CLIENT_SECRET;
  if (!id || !secret) return null;
  return {
    id,
    secret,
    nid: env.NAVER_TEST_ORIGIN ?? "https://nid.naver.com",
    api: env.NAVER_TEST_ORIGIN ?? "https://openapi.naver.com",
  };
}

/** 네이버로 들어오기가 켜져 있나 */
export const naverOn = (env: Env) => config(env) !== null;

/** 네이버가 돌려보내는 주소. 앱에 적은 Callback URL 과 글자까지 같아야 한다. */
const callbackOf = (c: C) => new URL(c.env.NAVER_CALLBACK ?? new URL("/api/auth/naver/callback", c.req.url).href);

// ── 서명한 값 ───────────────────────────────────────────────────

function b64u(text: string) {
  let bin = "";
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64u(v: string) {
  const bin = atob(v.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}

/** kind 는 쓰임새: 같은 열쇠로 서명해도 쓰임새가 다른 값으로 쓰이지 못한다. */
async function seal<T extends { e: number }>(env: Env, kind: string, data: T) {
  const body = b64u(JSON.stringify(data));
  return `${body}.${await hmacHex(`dungji:naver:${env.NAVER_CLIENT_SECRET}`, `${kind}:${body}`)}`;
}

async function unseal<T extends { e: number }>(env: Env, kind: string, value: string | null | undefined): Promise<T | null> {
  if (!value || !env.NAVER_CLIENT_SECRET) return null;
  const [body, sig, extra] = value.split(".");
  if (!body || !sig || extra !== undefined) return null;
  if (!sameText(await hmacHex(`dungji:naver:${env.NAVER_CLIENT_SECRET}`, `${kind}:${body}`), sig)) return null;
  try {
    const data = JSON.parse(unb64u(body)) as T;
    return typeof data.e === "number" && data.e > Date.now() ? data : null;
  } catch {
    return null;
  }
}

const safeNext = (v: string | undefined) => (v && /^\/h\/[A-Za-z0-9_-]{1,40}$/.test(v) ? v : undefined);
const safeInvite = (v: string | undefined) => {
  const code = v?.trim().toUpperCase();
  return code && /^[A-Z0-9]{6}$/.test(code) ? code : undefined;
};

// ── 네이버와 말하기 ─────────────────────────────────────────────

/** 받은 코드로 토큰을 받아 계정 번호와 별명을 읽는다. 안 되면 null(까닭은 로그에). */
async function naverProfile(cfg: NonNullable<ReturnType<typeof config>>, code: string, state: string) {
  const tokenRes = await fetch(new URL("/oauth2.0/token", cfg.nid), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", client_id: cfg.id, client_secret: cfg.secret, code, state }),
  });
  const token = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
  if (!tokenRes.ok || !token.access_token) {
    console.warn("네이버 토큰을 받지 못했습니다", { status: tokenRes.status, error: token.error, detail: token.error_description });
    return null;
  }
  const meRes = await fetch(new URL("/v1/nid/me", cfg.api), { headers: { authorization: `Bearer ${token.access_token}` } });
  const me = (await meRes.json().catch(() => ({}))) as { resultcode?: string; message?: string; response?: { id?: unknown; nickname?: unknown } };
  if (!meRes.ok || me.resultcode !== "00" || typeof me.response?.id !== "string" || !me.response.id) {
    console.warn("네이버 계정을 읽지 못했습니다", { status: meRes.status, code: me.resultcode, message: me.message });
    return null;
  }
  const nickname = typeof me.response.nickname === "string" ? me.response.nickname.trim() : "";
  return { id: me.response.id, nickname };
}

// ── 이어진 계정 ─────────────────────────────────────────────────

const naverOwner = (db: D1Database, subject: string) =>
  db.prepare("SELECT user_id FROM sso_links WHERE provider = 'naver' AND subject = ?").bind(subject).first<{ user_id: string }>();

/** 이 사람에게 네이버를 잇는다(전에 이은 다른 네이버가 있으면 바꾼다). 다른 사람에게 이어진 네이버면 막는다. */
async function attach(db: D1Database, userId: string, subject: string) {
  const owner = await naverOwner(db, subject);
  if (owner?.user_id === userId) return;
  if (owner) fail(409, "naver_taken", "이 네이버 계정은 이미 다른 블라썸 계정에 이어져 있어요.");
  await db.batch([
    db.prepare("DELETE FROM sso_links WHERE provider = 'naver' AND user_id = ?").bind(userId),
    db.prepare("INSERT INTO sso_links (provider, subject, user_id) VALUES ('naver', ?, ?)").bind(subject, userId),
  ]);
}

/** 현관에서 방금 확인한 처음 보는 네이버 계정. 지났으면 막는다. */
export async function naverPending(c: C) {
  const p = await unseal<Pending>(c.env, "pending", readCookie(c.req.header("Cookie"), PENDING));
  if (!p) fail(401, "naver_expired", "네이버 확인 시간이 지났어요. '네이버로 로그인'을 다시 눌러 주세요.");
  return p;
}

/** 아이디·비밀번호로 들어온 사람에게 확인한 네이버를 잇는다(POST /api/auth/login 의 naver). */
export async function linkNaver(c: C, userId: string, p: Pending) {
  await attach(c.env.DB, userId, p.s);
  setCookie(c, PENDING, "", PENDING_PATH, 0);
}

// ── 창으로 다녀올 때의 한 장짜리 화면 ───────────────────────────

const esc = (v: string) => v.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

function notePage(c: C, title: string, detail: string, status: 200 | 400 | 401 | 404 | 409 = 200) {
  return c.html(
    `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><title>블라썸</title>
<style>
body{margin:0;display:grid;place-items:center;min-height:100dvh;padding:24px;box-sizing:border-box;font-family:system-ui,-apple-system,sans-serif;text-align:center;background:#E6E3EE;color:#2B2838}
@media (prefers-color-scheme:dark){body{background:#302E40;color:#ECEAF4}p.d{color:#B9B5CB}}
p.t{font-size:19px;font-weight:700;margin:0 0 8px}p.d{margin:0 0 20px;color:#5D5872;line-height:1.5;max-width:22em}
button{font:inherit;font-weight:600;min-height:44px;padding:0 22px;border-radius:999px;border:0;background:#2B2838;color:#fff;cursor:pointer}
@media (prefers-color-scheme:dark){button{background:#ECEAF4;color:#2B2838}}
</style>
<main><p class="t">${esc(title)}</p><p class="d">${esc(detail)}</p><button type="button" onclick="window.close()">창 닫기</button></main></html>`,
    status,
  );
}

// ── 경로 ────────────────────────────────────────────────────────

export function mountNaver(app: Hono<AppEnv>, H: Helpers) {
  app.get("/auth/naver/start", async (c) => {
    const cfg = config(c.env);
    const linkValue = c.req.query("link");
    if (!cfg) return linkValue ? notePage(c, "네이버로 들어오기가 아직 꺼져 있어요", "블라썸이 네이버 앱 정보를 아직 받지 못했어요.", 404) : c.redirect("/?naver=off", 302);
    // 네이버가 돌려보낼 주소에서 시작해야 돌아왔을 때 이 쿠키를 읽는다. 옮기는 것은 한 번만(hop): 로컬 wrangler dev 는
    // 요청 주소를 운영 도메인으로 바꿔 보여 줘서, 주소를 견주기만 하면 같은 곳으로 끝없이 옮긴다.
    const cb = callbackOf(c);
    const here = new URL(c.req.url);
    if (cb.origin !== here.origin && !c.req.query("hop")) {
      here.searchParams.set("hop", "1");
      return c.redirect(cb.origin + here.pathname + here.search, 302);
    }

    const flow: Flow = { s: newId(24), e: H.now() + FLOW_MS };
    if (linkValue) {
      const t = await unseal<LinkTicket>(c.env, "link", linkValue);
      if (!t) return notePage(c, "이 주소는 시간이 지났어요", "둥지 설정에서 '네이버 잇기'를 다시 눌러 주세요.", 401);
      // 한 번만: 새어 나간 주소로 남의 네이버를 잇지 못하게
      const used = await c.env.DB.prepare("INSERT OR IGNORE INTO sso_used (nonce, expires_at) VALUES (?, ?)").bind(`naver:${t.n}`, t.e).run();
      if (!used.meta.changes) return notePage(c, "이미 쓴 주소예요", "둥지 설정에서 '네이버 잇기'를 다시 눌러 주세요.", 401);
      flow.l = t.u;
      flow.w = t.w;
    } else {
      flow.n = safeNext(c.req.query("next"));
      flow.i = safeInvite(c.req.query("invite"));
    }
    setCookie(c, FLOW, await seal(c.env, "flow", flow), FLOW_PATH, FLOW_MS / 1000);
    const to = new URL("/oauth2.0/authorize", cfg.nid);
    to.search = new URLSearchParams({ response_type: "code", client_id: cfg.id, redirect_uri: cb.href, state: flow.s }).toString();
    return c.redirect(to.href, 302);
  });

  app.get("/auth/naver/callback", async (c) => {
    const cfg = config(c.env);
    const flow = await unseal<Flow>(c.env, "flow", readCookie(c.req.header("Cookie"), FLOW));
    setCookie(c, FLOW, "", FLOW_PATH, 0);
    const q = c.req.query();
    /** 현관(또는 보려던 이웃 둥지)으로: why 는 현관이 보일 말(src/pages/Auth.tsx 의 NAVER_NOTES) */
    const back = (why: string) => c.redirect(`${flow?.n ?? "/"}?naver=${why}`, 302);
    if (!cfg) return back("off");
    if (!flow || !q.state || !sameText(q.state, flow.s)) return flow?.l ? notePage(c, "다시 해 주세요", "네이버에 다녀오는 사이 시간이 지났어요. 둥지 설정에서 '네이버 잇기'를 다시 눌러 주세요.", 401) : back("expired");
    const linking = flow.l ? { user: flow.l, window: flow.w !== "page" } : null;
    if (q.error || !q.code) {
      // 네이버 화면에서 그만뒀다(동의 안 함, 취소)
      if (linking?.window) return notePage(c, "네이버를 잇지 않았어요", "이 창을 닫고 블라썸으로 돌아가세요.");
      return linking ? c.redirect("/?naver=cancel", 302) : back("cancel");
    }

    let profile: Awaited<ReturnType<typeof naverProfile>> = null;
    try {
      profile = await naverProfile(cfg, q.code, q.state);
    } catch (err) {
      console.warn("네이버에 닿지 못했습니다", { err: String(err) });
    }
    if (!profile) return linking?.window ? notePage(c, "네이버에서 확인하지 못했어요", "잠시 뒤에 둥지 설정에서 다시 해 주세요.", 400) : linking ? c.redirect("/?naver=fail", 302) : back("fail");

    const db = c.env.DB;
    if (linking) {
      try {
        await attach(db, linking.user, profile.id);
      } catch (err) {
        const taken = (err as { code?: string }).code === "naver_taken";
        if (!taken) throw err;
        return linking.window
          ? notePage(c, "이미 다른 블라썸 계정에 이어진 네이버예요", "그 계정에서 네이버를 끊거나, 다른 네이버 계정으로 이어 주세요.", 409)
          : c.redirect("/?naver=taken", 302);
      }
      return linking.window
        ? notePage(c, "네이버를 이었어요", "이제 jarvis 없이도 '네이버로 로그인'으로 이 둥지에 들어와요. 이 창은 닫아도 돼요.")
        : c.redirect("/?naver=linked", 302);
    }

    const owner = await naverOwner(db, profile.id);
    if (owner) {
      setCookie(c, PENDING, "", PENDING_PATH, 0);
      await startSession(c, owner.user_id);
      return c.redirect(flow.n ?? "/", 302);
    }
    // 처음 보는 네이버 계정: 현관의 가입 칸에서 둥지를 고른다.
    const pending: Pending = { s: profile.id, k: [...profile.nickname].slice(0, 10).join(""), e: H.now() + PENDING_MS };
    setCookie(c, PENDING, await seal(c.env, "pending", pending), PENDING_PATH, PENDING_MS / 1000);
    return c.redirect(`/signup?naver=new${flow.i ? `&invite=${flow.i}` : ""}`, 302);
  });

  /** 현관의 가입 칸: 방금 확인한 네이버 계정이 있나(별명을 이름 칸에 먼저 채운다) */
  app.get("/auth/naver/pending", async (c) => {
    const p = await naverPending(c);
    return c.json({ nickname: p.k });
  });

  app.delete("/auth/naver/pending", async (c) => {
    setCookie(c, PENDING, "", PENDING_PATH, 0);
    return c.json({ ok: true });
  });

  /** 확인한 네이버 계정으로 가입: 새 둥지를 짓거나 초대 코드로 들어간다. 아이디·비밀번호는 없다. */
  app.post("/auth/naver/signup", async (c) => {
    const p = await naverPending(c);
    const db = c.env.DB;
    if (await naverOwner(db, p.s)) fail(409, "naver_taken", "이 네이버 계정은 이미 블라썸 계정에 이어져 있어요. '네이버로 로그인'으로 들어와 주세요.");
    await H.guardSignup(c);
    const b = await H.body<{ name: string; mode: "create" | "join"; homeName: string; invite: string }>(c);
    const t = H.now();
    const userId = newId();
    const salt = newId(16);
    // 비밀번호로는 들어올 수 없다: 아무도 모르는 값을 다져 둔다.
    const who = { userId, login: `n_${newId(10)}`, passHash: await hashForStore(newId(32), salt), salt };
    const { coupleId, joined, stmts } = await H.memberStmts(db, who, b, t);
    stmts.push(db.prepare("INSERT INTO sso_links (provider, subject, user_id) VALUES ('naver', ?, ?)").bind(p.s, userId));
    await H.write(db, stmts);
    setCookie(c, PENDING, "", PENDING_PATH, 0);
    await startSession(c, userId);
    if (joined) H.notify(c, coupleId, "home");
    return c.json({ me: await H.meOf(db, userId) });
  });

  /**
   * 둥지 설정의 '네이버 잇기': 네이버를 다녀올 주소(한 번만, 5분)를 준다. jarvis 안의 화면은 새 창으로 다녀오고(window),
   * 밖에서 아이디·비밀번호로 들어온 화면은 비밀번호를 한 번 더 받아 이 화면에서 다녀온다(page).
   */
  app.post("/me/naver", async (c) => {
    const user = H.requireUser(c);
    if (!config(c.env)) fail(503, "naver_off", "네이버로 들어오기는 아직 준비 중이에요.");
    const inside = await H.ticketed(c, user);
    if (!inside) await recheck(c, user, (await H.body<{ pw: string }>(c)).pw);
    const ticket = await seal<LinkTicket>(c.env, "link", { u: user.id, n: newId(16), w: inside ? "window" : "page", e: H.now() + LINK_MS });
    return c.json({ url: `${callbackOf(c).origin}/api/auth/naver/start?link=${encodeURIComponent(ticket)}`, expiresAt: H.now() + LINK_MS });
  });

  /** 네이버 끊기: 다른 들어올 길(아이디·비밀번호, jarvis)이 있을 때만 */
  app.delete("/me/naver", async (c) => {
    const user = H.requireUser(c);
    const db = c.env.DB;
    const me = await H.meOf(db, user.id);
    if (me && !me.hasLogin && !me.via) fail(409, "only_way", "네이버로만 들어오는 계정이라 끊을 수 없어요.");
    await db.prepare("DELETE FROM sso_links WHERE provider = 'naver' AND user_id = ?").bind(user.id).run();
    return c.json({ me: await H.meOf(db, user.id, await H.ticketed(c, user)) });
  });
}

/** 밖에서 들어온 화면이 네이버를 이을 때 지금 비밀번호를 한 번 더 확인한다(틀리는 횟수는 로그인과 같이 센다). */
async function recheck(c: C, user: UserRow, pw: unknown) {
  const db = c.env.DB;
  const hash = checkClientHash(pw);
  await guardLogin(db, user.login);
  if ((await checkPassword(db, user.login, hash)) !== user.id) {
    await noteFail(db, user.login);
    fail(401, "bad_password", "비밀번호가 맞지 않아요.");
  }
}
