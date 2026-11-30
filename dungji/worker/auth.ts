// 로그인과 로그인 기간(쿠키 dj, 90일). 사람은 네이버·Google(worker/oauth.ts)과 jarvis 입장권으로만 들어온다.
// 아이디·비밀번호 로그인은 로컬 시험이 시험 계정을 만들고 들어가는 데만 열린다(index.ts 의 passwordAuth):
// 비밀번호는 PBKDF2(60만 번)로 먼저 다진 값만 받고, 서버는 그 값에 사람마다 다른 소금을 쳐 SHA-256 으로 한 번 더 다져 둔다.

import type { Context } from "hono";
import { fail, newId, sameText, sha256hex } from "./util";
import type { AppEnv } from "./index";

export interface UserRow {
  id: string;
  login: string;
  name: string;
  /** 이름을 정했나(jarvis 로 처음 들어온 사람은 0: 화면이 먼저 묻는다) */
  named: number;
  couple_id: string;
  created_at: number;
  /** 입은 모습(JSON, shared/look.ts) */
  look: string | null;
  /** 마지막으로 둥지에 들어온 때 */
  seen_at: number;
}

const COOKIE = "dj";
const SESSION_DAYS = 90;
const FAIL_LIMIT = 10;
const FAIL_WINDOW = 15 * 60_000;

export const LOGIN_RE = /^[a-z0-9_]{3,20}$/;
/** jarvis 로 처음 들어올 때 붙는 아이디(j_owner_xxxxxx) */
export const AUTO_LOGIN_RE = /^j_(owner|guest)_[a-z0-9]{6}$/;
/** 네이버(n_)나 Google(g_)로 처음 들어와 가입한 사람의 아이디(worker/oauth.ts) */
export const OAUTH_LOGIN_RE = /^[ng]_[a-z0-9]{10}$/;
/** 둥지가 붙이는 아이디 꼴인가: 시험 계정이 이 꼴의 아이디를 고르지 못하게 한다. */
export const autoLogin = (login: string) => AUTO_LOGIN_RE.test(login) || OAUTH_LOGIN_RE.test(login);
/** jarvis 입장권으로 생긴 로그인의 표시. 쿠키 값의 앞머리이고, 다른 로그인의 값(newId)에는 점이 없어 꾸며 낼 수 없다. */
const JARVIS_DOOR = "j.";
const CLIENT_HASH_RE = /^[0-9a-f]{64}$/;

export function checkClientHash(v: unknown): string {
  if (typeof v !== "string" || !CLIENT_HASH_RE.test(v)) fail(400, "bad_input", "비밀번호를 다시 적어 주세요.");
  return v;
}

export async function hashForStore(clientHash: string, salt: string) {
  return sha256hex(`${salt}:${clientHash}`);
}

export async function startSession(c: Context<AppEnv>, userId: string, door: "own" | "jarvis" = "own") {
  const token = (door === "jarvis" ? JARVIS_DOOR : "") + newId(32);
  const expires = Date.now() + SESSION_DAYS * 86_400_000;
  await c.env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256hex(token), userId, expires)
    .run();
  setCookie(c, COOKIE, token, "/", SESSION_DAYS * 86_400);
}

/** 막 들어온 로그인으로 볼 시간: 밖에서 들어온 화면이 다른 계정을 이을 때 비밀번호 대신 '방금 들어왔나'로 본인을 확인한다 */
export const FRESH_MS = 10 * 60_000;

/** 이 로그인이 FRESH_MS 안에 생겼나(로그인 기간은 SESSION_DAYS 라 끝나는 때에서 시작한 때를 안다) */
export async function freshSession(c: Context<AppEnv>) {
  const token = readCookie(c.req.header("Cookie"));
  if (!token) return false;
  const row = await c.env.DB.prepare("SELECT expires_at FROM sessions WHERE token_hash = ?").bind(await sha256hex(token)).first<{ expires_at: number }>();
  return Boolean(row && row.expires_at - SESSION_DAYS * 86_400_000 > Date.now() - FRESH_MS);
}

/** 쿠키 하나를 더한다(한 응답에 여러 개: 로그인과 네이버 쿠키 지우기가 같이 나간다). maxAge 0 이면 지운다. */
export function setCookie(c: Context<AppEnv>, name: string, value: string, path: string, maxAge: number) {
  const secure = new URL(c.req.url).protocol === "https:" ? "; Secure" : "";
  c.header("Set-Cookie", `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`, { append: true });
}

/**
 * 이 로그인을 끝낸다. 이 로그인으로 켠 기기 알림(웹 푸시 구독, worker/push.ts)도 지운다: 나간 기기로는 알림이 가지 않는다.
 * keepCookie: 곧 새 로그인을 줄 때(쿠키는 새 값이 덮는다)
 */
export async function endSession(c: Context<AppEnv>, keepCookie = false) {
  const token = readCookie(c.req.header("Cookie"));
  if (token) {
    const hash = await sha256hex(token);
    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM push_subs WHERE session_hash = ?").bind(hash),
      c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(hash),
    ]);
  }
  if (!keepCookie) setCookie(c, COOKIE, "", "/", 0);
}

export async function sessionUser(c: Context<AppEnv>): Promise<UserRow | null> {
  const token = readCookie(c.req.header("Cookie"));
  if (!token) return null;
  return c.env.DB.prepare(
    `SELECT u.id, u.login, u.name, u.named, u.couple_id, u.created_at, u.look, u.seen_at FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(await sha256hex(token), Date.now())
    .first<UserRow>();
}

/** 이 로그인이 jarvis 입장권으로 생겼나(jarvis 안에서 열린 둥지). */
export function insideJarvis(c: Context<AppEnv>) {
  return Boolean(readCookie(c.req.header("Cookie"))?.startsWith(JARVIS_DOOR));
}

export function readCookie(header: string | undefined, name = COOKIE) {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=") || null;
  }
  return null;
}

/** 같은 아이디로 15분에 열 번 틀리면 잠시 막는다. */
export async function guardLogin(db: D1Database, login: string) {
  const row = await db.prepare("SELECT n, since FROM login_fails WHERE login = ?").bind(login).first<{ n: number; since: number }>();
  if (row && Date.now() - row.since < FAIL_WINDOW && row.n >= FAIL_LIMIT)
    fail(429, "too_many", "비밀번호를 여러 번 틀렸어요. 15분 뒤에 다시 해 주세요.");
}

export async function noteFail(db: D1Database, login: string) {
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO login_fails (login, n, since) VALUES (?, 1, ?)
       ON CONFLICT (login) DO UPDATE SET
         n = CASE WHEN ? - since > ? THEN 1 ELSE n + 1 END,
         since = CASE WHEN ? - since > ? THEN ? ELSE since END`,
    )
    .bind(login, now, now, FAIL_WINDOW, now, FAIL_WINDOW, now)
    .run();
}

export async function checkPassword(db: D1Database, login: string, clientHash: string) {
  const row = await db
    .prepare("SELECT id, pass_hash, pass_salt FROM users WHERE login = ?")
    .bind(login)
    .first<{ id: string; pass_hash: string; pass_salt: string }>();
  // 없는 아이디도 같은 만큼 계산해 걸린 시간으로 있는지 알 수 없게 한다.
  const stored = await hashForStore(clientHash, row?.pass_salt ?? "none");
  if (!row || !sameText(stored, row.pass_hash)) return null;
  return row.id;
}
