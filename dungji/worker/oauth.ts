// 다른 계정으로 들어오기: 네이버 로그인과 Google 로그인(둘 다 OAuth 2.0 인가 코드 방식). 길은 공급자마다 같다.
//
//   현관의 '네이버로 로그인' → GET /api/auth/<공급자>/start → 그쪽의 로그인·동의 화면 → GET /api/auth/<공급자>/callback
//
// 돌아온 계정 번호(네이버는 앱마다 다른 일련번호, Google 은 sub)가 sso_links 에 (공급자, 번호)로 이어져 있으면 그 사람으로
// 들어간다. 처음 보는 계정이면 '확인한 계정' 쿠키를 남기고 현관의 가입 칸으로 보낸다. 거기서 새 둥지를 만들거나, 초대 코드로
// 들어가거나(POST /api/auth/pending/signup), 이미 있는 아이디·비밀번호로 들어가 그 계정에 잇는다(POST /api/auth/login 의 link).
//
// 처음 보는 계정 칸에서 이미 이어 둔 다른 공급자로 들어가면(start?keep=1) 그 사람에게 방금 확인한 계정을 잇는다: 그쪽으로
// 다시 들어오는 것이 본인 확인이라, 비밀번호가 없는 계정(네이버·Google 로만 가입)도 다른 공급자를 더한다.
//
// 이미 들어와 있는 사람은 둥지 설정에서 잇는다(POST /api/me/<공급자>): 한 번만 쓰는 5분짜리 표가 담긴 주소를 받아 그 주소로
// 다녀오면 그 계정에 잇는다. jarvis 안의 둥지는 프레임이라 로그인 화면을 띄우지 못해 새 창으로 다녀온다.
// jarvis 밖에서 아이디·비밀번호로 들어온 화면은 비밀번호를 한 번 더 받는다(남의 화면에서 몰래 잇지 못하게).
//
// 공급자가 돌려보내는 주소는 앱에 적은 하나(<공급자>_CALLBACK)라, 다른 주소에서 시작하면 그 주소로 옮겨서 시작한다.
// 쿠키와 표는 그 공급자의 Client Secret 에서 갈라 낸 열쇠로 서명해 꾸며 낼 수 없다. 받은 토큰은 계정 번호와 이름만 읽고 버린다.

import type { Context, Hono } from "hono";
import { isProvider, PROVIDERS, PROVIDER_TEXT, type Provider } from "../shared/oauth";
import { checkClientHash, checkPassword, guardLogin, hashForStore, noteFail, readCookie, setCookie, startSession, type UserRow } from "./auth";
import type { AppEnv, Env, Helpers } from "./index";
import { fail, hmacHex, newId, sameText } from "./util";

type C = Context<AppEnv>;

const FLOW_MS = 10 * 60_000;
/** 처음 보는 계정이 둥지를 고르는 동안(공급자 하나에 하나, 값 앞머리가 공급자) */
const PENDING = "djp";
const PENDING_PATH = "/api";
const PENDING_MS = 15 * 60_000;
/** 둥지 설정의 '잇기' 표 */
const LINK_MS = 5 * 60_000;

interface Flow {
  /** 공급자에게 넘긴 state */
  s: string;
  /** 들어간 뒤 볼 주소(이웃 둥지 /h/…) */
  n?: string;
  /** 초대 링크로 왔다 */
  i?: string;
  /** 이 사람에게 잇는다 */
  l?: string;
  /** 이은 뒤: 창을 닫으라고 알린다(window), 둥지로 돌아간다(page) */
  w?: "window" | "page";
  /** 이 공급자로 들어가면서, 방금 다른 공급자에서 확인한 처음 보는 계정을 그 사람에게 잇는다(현관의 '이미 계정이 있어요') */
  k?: boolean;
  e: number;
}
export interface Pending {
  p: Provider;
  /** 계정 번호 */
  s: string;
  /** 별명·이름(가입 칸의 이름에 먼저 채운다) */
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
interface Profile {
  id: string;
  nickname: string;
}

// ── 공급자 ──────────────────────────────────────────────────────

interface Creds {
  id: string;
  secret: string;
  /** 시험용 가짜 공급자의 주소(없으면 진짜) */
  test?: string;
}

interface Spec {
  /** 다녀오는 동안의 쿠키(Path=/api/auth/<공급자>) */
  flow: string;
  /** 처음 보는 계정으로 가입할 때의 임시 아이디 앞머리 */
  prefix: string;
  creds(env: Env): Creds | null;
  callback(env: Env): string | undefined;
  authorize(cr: Creds, redirect: string, state: string): URL;
  profile(cr: Creds, code: string, state: string, redirect: string): Promise<Profile | null>;
}

const both = (id?: string, secret?: string, test?: string): Creds | null => (id && secret ? { id, secret, test } : null);

/** 토큰 받기: 본문(form)으로 보내 비밀이 주소에 실리지 않게 한다. */
async function token(url: URL, form: Record<string, string>, who: string) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form) });
  const t = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
  if (!res.ok || !t.access_token) {
    console.warn(`${who} 토큰을 받지 못했습니다`, { status: res.status, error: t.error, detail: t.error_description });
    return null;
  }
  return t.access_token;
}

const SPECS: Record<Provider, Spec> = {
  naver: {
    flow: "djn",
    prefix: "n_",
    creds: (env) => both(env.NAVER_CLIENT_ID, env.NAVER_CLIENT_SECRET, env.NAVER_TEST_ORIGIN),
    callback: (env) => env.NAVER_CALLBACK,
    authorize(cr, redirect, state) {
      const to = new URL("/oauth2.0/authorize", cr.test ?? "https://nid.naver.com");
      to.search = new URLSearchParams({ response_type: "code", client_id: cr.id, redirect_uri: redirect, state }).toString();
      return to;
    },
    async profile(cr, code, state) {
      const access = await token(new URL("/oauth2.0/token", cr.test ?? "https://nid.naver.com"), { grant_type: "authorization_code", client_id: cr.id, client_secret: cr.secret, code, state }, "네이버");
      if (!access) return null;
      const res = await fetch(new URL("/v1/nid/me", cr.test ?? "https://openapi.naver.com"), { headers: { authorization: `Bearer ${access}` } });
      const me = (await res.json().catch(() => ({}))) as { resultcode?: string; message?: string; response?: { id?: unknown; nickname?: unknown } };
      if (!res.ok || me.resultcode !== "00" || typeof me.response?.id !== "string" || !me.response.id) {
        console.warn("네이버 계정을 읽지 못했습니다", { status: res.status, code: me.resultcode, message: me.message });
        return null;
      }
      return { id: me.response.id, nickname: typeof me.response.nickname === "string" ? me.response.nickname.trim() : "" };
    },
  },
  google: {
    flow: "djg",
    prefix: "g_",
    creds: (env) => both(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_TEST_ORIGIN),
    callback: (env) => env.GOOGLE_CALLBACK,
    authorize(cr, redirect, state) {
      const to = new URL("/o/oauth2/v2/auth", cr.test ?? "https://accounts.google.com");
      // 이름만 받는다(openid profile). 계정이 여럿인 폰에서 고를 수 있게 select_account.
      to.search = new URLSearchParams({ response_type: "code", client_id: cr.id, redirect_uri: redirect, state, scope: "openid profile", prompt: "select_account" }).toString();
      return to;
    },
    async profile(cr, code, _state, redirect) {
      const access = await token(new URL("/token", cr.test ?? "https://oauth2.googleapis.com"), { grant_type: "authorization_code", client_id: cr.id, client_secret: cr.secret, code, redirect_uri: redirect }, "Google");
      if (!access) return null;
      const res = await fetch(new URL("/v1/userinfo", cr.test ?? "https://openidconnect.googleapis.com"), { headers: { authorization: `Bearer ${access}` } });
      const me = (await res.json().catch(() => ({}))) as { sub?: unknown; name?: unknown; given_name?: unknown; error?: string };
      if (!res.ok || typeof me.sub !== "string" || !me.sub) {
        console.warn("Google 계정을 읽지 못했습니다", { status: res.status, error: me.error });
        return null;
      }
      const name = [me.given_name, me.name].find((v): v is string => typeof v === "string" && v.trim() !== "");
      return { id: me.sub, nickname: name?.trim() ?? "" };
    },
  },
};

/** 켜져 있는 공급자(Client ID·Secret 이 둘 다 있는 것), 현관의 단추 차례대로 */
export const oauthOn = (env: Env) => PROVIDERS.filter((p) => SPECS[p].creds(env) !== null);

/** 공급자가 돌려보내는 주소. 앱에 적은 주소와 글자까지 같아야 한다. */
const callbackOf = (c: C, p: Provider) => new URL(SPECS[p].callback(c.env) ?? new URL(`/api/auth/${p}/callback`, c.req.url).href);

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

/** 그 공급자의 Secret 으로 서명한다. kind 는 쓰임새: 같은 열쇠로 서명해도 쓰임새가 다른 값으로 쓰이지 못한다. */
async function seal<T extends { e: number }>(env: Env, p: Provider, kind: string, data: T) {
  const body = b64u(JSON.stringify(data));
  return `${body}.${await hmacHex(`dungji:${p}:${SPECS[p].creds(env)?.secret}`, `${kind}:${body}`)}`;
}

async function unseal<T extends { e: number }>(env: Env, p: Provider, kind: string, value: string | null | undefined): Promise<T | null> {
  const secret = SPECS[p].creds(env)?.secret;
  if (!value || !secret) return null;
  const [body, sig, extra] = value.split(".");
  if (!body || !sig || extra !== undefined) return null;
  if (!sameText(await hmacHex(`dungji:${p}:${secret}`, `${kind}:${body}`), sig)) return null;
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

// ── 이어진 계정 ─────────────────────────────────────────────────

const ownerOf = (db: D1Database, p: Provider, subject: string) =>
  db.prepare("SELECT user_id FROM sso_links WHERE provider = ? AND subject = ?").bind(p, subject).first<{ user_id: string }>();

/** 이 사람에게 잇는다(같은 공급자의 다른 계정을 이어 두었으면 바꾼다). 다른 사람에게 이어진 계정이면 막는다. */
async function attach(db: D1Database, userId: string, p: Provider, subject: string) {
  const owner = await ownerOf(db, p, subject);
  if (owner?.user_id === userId) return;
  if (owner) fail(409, "oauth_taken", `이 ${PROVIDER_TEXT[p].name} 계정은 이미 다른 블라썸 계정에 이어져 있어요.`);
  await db.batch([
    db.prepare("DELETE FROM sso_links WHERE provider = ? AND user_id = ?").bind(p, userId),
    db.prepare("INSERT INTO sso_links (provider, subject, user_id) VALUES (?, ?, ?)").bind(p, subject, userId),
  ]);
}

/** 현관에서 방금 확인한 처음 보는 계정. 값 앞머리가 공급자다(그 공급자의 열쇠로 확인한다). 없거나 지났으면 null. */
async function readPending(c: C): Promise<Pending | null> {
  const raw = readCookie(c.req.header("Cookie"), PENDING) ?? "";
  const dot = raw.indexOf(".");
  const p = raw.slice(0, dot);
  const pending = isProvider(p) ? await unseal<Pending>(c.env, p, "pending", raw.slice(dot + 1)) : null;
  return pending && pending.p === p ? pending : null;
}

/** readPending 과 같고, 없거나 지났으면 막는다. */
export async function oauthPending(c: C): Promise<Pending> {
  const pending = await readPending(c);
  if (!pending) fail(401, "oauth_expired", "확인한 계정의 시간이 지났어요. 로그인 단추를 다시 눌러 주세요.");
  return pending;
}

/** 아이디·비밀번호로 들어온 사람에게 확인한 계정을 잇는다(POST /api/auth/login 의 link). */
export async function linkPending(c: C, userId: string, p: Pending) {
  await attach(c.env.DB, userId, p.p, p.s);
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

export function mountOauth(app: Hono<AppEnv>, H: Helpers) {
  for (const p of PROVIDERS) mountProvider(app, H, p);

  /** 현관의 가입 칸: 방금 확인한 계정이 있나(별명을 이름 칸에 먼저 채운다) */
  app.get("/auth/pending", async (c) => {
    const p = await oauthPending(c);
    return c.json({ provider: p.p, nickname: p.k });
  });

  app.delete("/auth/pending", async (c) => {
    setCookie(c, PENDING, "", PENDING_PATH, 0);
    return c.json({ ok: true });
  });

  /** 확인한 계정으로 가입: 새 둥지를 짓거나 초대 코드로 들어간다. 아이디·비밀번호는 없다. */
  app.post("/auth/pending/signup", async (c) => {
    const p = await oauthPending(c);
    const db = c.env.DB;
    const t = PROVIDER_TEXT[p.p];
    if (await ownerOf(db, p.p, p.s)) fail(409, "oauth_taken", `이 ${t.name} 계정은 이미 블라썸 계정에 이어져 있어요. '${t.login}'으로 들어와 주세요.`);
    await H.guardSignup(c);
    const b = await H.body<{ name: string; mode: "create" | "join"; homeName: string; invite: string }>(c);
    const now = H.now();
    const userId = newId();
    const salt = newId(16);
    // 비밀번호로는 들어올 수 없다: 아무도 모르는 값을 다져 둔다.
    const who = { userId, login: `${SPECS[p.p].prefix}${newId(10)}`, passHash: await hashForStore(newId(32), salt), salt };
    const { coupleId, joined, stmts } = await H.memberStmts(db, who, b, now);
    stmts.push(db.prepare("INSERT INTO sso_links (provider, subject, user_id) VALUES (?, ?, ?)").bind(p.p, p.s, userId));
    await H.write(db, stmts);
    setCookie(c, PENDING, "", PENDING_PATH, 0);
    await startSession(c, userId);
    if (joined) H.notify(c, coupleId, "home");
    return c.json({ me: await H.meOf(db, userId) });
  });
}

function mountProvider(app: Hono<AppEnv>, H: Helpers, p: Provider) {
  const spec = SPECS[p];
  const t = PROVIDER_TEXT[p];
  const flowPath = `/api/auth/${p}`;

  app.get(`/auth/${p}/start`, async (c) => {
    const cr = spec.creds(c.env);
    const linkValue = c.req.query("link");
    if (!cr) return linkValue ? notePage(c, `${t.by} 들어오기가 아직 꺼져 있어요`, `블라썸이 ${t.name} 앱 정보를 아직 받지 못했어요.`, 404) : c.redirect(`/?oauth=off&via=${p}`, 302);
    // 돌려보낼 주소에서 시작해야 돌아왔을 때 이 쿠키를 읽는다. 옮기는 것은 한 번만(hop): 로컬 wrangler dev 는
    // 요청 주소를 운영 도메인으로 바꿔 보여 줘서, 주소를 견주기만 하면 같은 곳으로 끝없이 옮긴다.
    const cb = callbackOf(c, p);
    const here = new URL(c.req.url);
    if (cb.origin !== here.origin && !c.req.query("hop")) {
      here.searchParams.set("hop", "1");
      return c.redirect(cb.origin + here.pathname + here.search, 302);
    }

    const flow: Flow = { s: newId(24), e: H.now() + FLOW_MS };
    if (linkValue) {
      const ticket = await unseal<LinkTicket>(c.env, p, "link", linkValue);
      if (!ticket) return notePage(c, "이 주소는 시간이 지났어요", `둥지 설정에서 '${t.name} 잇기'를 다시 눌러 주세요.`, 401);
      // 한 번만: 새어 나간 주소로 남의 계정을 잇지 못하게
      const used = await c.env.DB.prepare("INSERT OR IGNORE INTO sso_used (nonce, expires_at) VALUES (?, ?)").bind(`${p}:${ticket.n}`, ticket.e).run();
      if (!used.meta.changes) return notePage(c, "이미 쓴 주소예요", `둥지 설정에서 '${t.name} 잇기'를 다시 눌러 주세요.`, 401);
      flow.l = ticket.u;
      flow.w = ticket.w;
    } else {
      flow.n = safeNext(c.req.query("next"));
      flow.i = safeInvite(c.req.query("invite"));
      if (c.req.query("keep") === "1") flow.k = true;
    }
    setCookie(c, spec.flow, await seal(c.env, p, "flow", flow), flowPath, FLOW_MS / 1000);
    return c.redirect(spec.authorize(cr, cb.href, flow.s).href, 302);
  });

  app.get(`/auth/${p}/callback`, async (c) => {
    const cr = spec.creds(c.env);
    const flow = await unseal<Flow>(c.env, p, "flow", readCookie(c.req.header("Cookie"), spec.flow));
    setCookie(c, spec.flow, "", flowPath, 0);
    const q = c.req.query();
    /** 현관(또는 보려던 이웃 둥지)으로: why 는 현관이 보일 말(src/pages/Auth.tsx 의 NOTES) */
    const back = (why: string, to = flow?.n ?? "/") => c.redirect(`${to}?oauth=${why}&via=${p}`, 302);
    if (!cr) return back("off");
    if (!flow || !q.state || !sameText(q.state, flow.s))
      return flow?.l ? notePage(c, "다시 해 주세요", `${t.name}에 다녀오는 사이 시간이 지났어요. 둥지 설정에서 '${t.name} 잇기'를 다시 눌러 주세요.`, 401) : back("expired");
    const linking = flow.l ? { user: flow.l, window: flow.w !== "page" } : null;
    if (q.error || !q.code) {
      // 로그인 화면에서 그만뒀다(동의 안 함, 취소)
      if (linking?.window) return notePage(c, `${t.obj} 잇지 않았어요`, "이 창을 닫고 블라썸으로 돌아가세요.");
      return back("cancel", linking ? "/" : undefined);
    }

    let profile: Profile | null = null;
    try {
      profile = await spec.profile(cr, q.code, q.state, callbackOf(c, p).href);
    } catch (err) {
      console.warn(`${t.name}에 닿지 못했습니다`, { err: String(err) });
    }
    if (!profile) return linking?.window ? notePage(c, `${t.name}에서 확인하지 못했어요`, "잠시 뒤에 둥지 설정에서 다시 해 주세요.", 400) : back("fail", linking ? "/" : undefined);

    const db = c.env.DB;
    if (linking) {
      try {
        await attach(db, linking.user, p, profile.id);
      } catch (err) {
        if ((err as { code?: string }).code !== "oauth_taken") throw err;
        return linking.window ? notePage(c, `이미 다른 블라썸 계정에 이어진 ${t.name} 계정이에요`, `그 계정에서 끊거나, 다른 ${t.name} 계정으로 이어 주세요.`, 409) : back("taken", "/");
      }
      return linking.window ? notePage(c, `${t.obj} 이었어요`, `이제 jarvis 없이도 '${t.login}'으로 이 둥지에 들어와요. 이 창은 닫아도 돼요.`) : back("linked", "/");
    }

    const owner = await ownerOf(db, p, profile.id);
    if (flow.k) {
      // '이미 계정이 있어요'에서 이 공급자로 들어왔다: 그 사람에게 방금 확인한 다른 공급자의 계정을 잇는다.
      if (!owner) return back("nobody", "/signup");
      const pending = await readPending(c);
      setCookie(c, PENDING, "", PENDING_PATH, 0);
      await startSession(c, owner.user_id);
      if (!pending || pending.p === p) return c.redirect("/", 302);
      try {
        await attach(db, owner.user_id, pending.p, pending.s);
      } catch (err) {
        if ((err as { code?: string }).code !== "oauth_taken") throw err;
        return c.redirect(`/?oauth=taken&via=${pending.p}`, 302);
      }
      return c.redirect(`/?oauth=linked&via=${pending.p}`, 302);
    }
    if (owner) {
      setCookie(c, PENDING, "", PENDING_PATH, 0);
      await startSession(c, owner.user_id);
      return c.redirect(flow.n ?? "/", 302);
    }
    // 처음 보는 계정: 현관의 가입 칸에서 둥지를 고른다.
    const pending: Pending = { p, s: profile.id, k: [...profile.nickname].slice(0, 10).join(""), e: H.now() + PENDING_MS };
    setCookie(c, PENDING, `${p}.${await seal(c.env, p, "pending", pending)}`, PENDING_PATH, PENDING_MS / 1000);
    return c.redirect(`/signup?oauth=new&via=${p}${flow.i ? `&invite=${flow.i}` : ""}`, 302);
  });

  /**
   * 둥지 설정의 '잇기': 다녀올 주소(한 번만, 5분)를 준다. jarvis 안의 화면은 새 창으로 다녀오고(window),
   * 밖에서 아이디·비밀번호로 들어온 화면은 비밀번호를 한 번 더 받아 이 화면에서 다녀온다(page).
   */
  app.post(`/me/${p}`, async (c) => {
    const user = H.requireUser(c);
    if (!spec.creds(c.env)) fail(503, "oauth_off", `${t.by} 들어오기는 아직 준비 중이에요.`);
    const inside = await H.ticketed(c, user);
    if (!inside) await recheck(c, user, (await H.body<{ pw: string }>(c)).pw);
    const ticket = await seal<LinkTicket>(c.env, p, "link", { u: user.id, n: newId(16), w: inside ? "window" : "page", e: H.now() + LINK_MS });
    return c.json({ url: `${callbackOf(c, p).origin}/api/auth/${p}/start?link=${encodeURIComponent(ticket)}`, expiresAt: H.now() + LINK_MS });
  });

  /** 끊기: 다른 들어올 길(아이디·비밀번호, jarvis, 다른 공급자)이 있을 때만 */
  app.delete(`/me/${p}`, async (c) => {
    const user = H.requireUser(c);
    const db = c.env.DB;
    const me = await H.meOf(db, user.id);
    const others = PROVIDERS.some((o) => o !== p && me?.[o]);
    if (me && !me.hasLogin && !me.via && !others) fail(409, "only_way", `${t.by}만 들어오는 계정이라 끊을 수 없어요.`);
    await db.prepare("DELETE FROM sso_links WHERE provider = ? AND user_id = ?").bind(p, user.id).run();
    return c.json({ me: await H.meOf(db, user.id, await H.ticketed(c, user)) });
  });
}

/** 밖에서 들어온 화면이 계정을 이을 때 지금 비밀번호를 한 번 더 확인한다(틀리는 횟수는 로그인과 같이 센다). */
async function recheck(c: C, user: UserRow, pw: unknown) {
  const db = c.env.DB;
  const hash = checkClientHash(pw);
  await guardLogin(db, user.login);
  if ((await checkPassword(db, user.login, hash)) !== user.id) {
    await noteFail(db, user.login);
    fail(401, "bad_password", "비밀번호가 맞지 않아요.");
  }
}
