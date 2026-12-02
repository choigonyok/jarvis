// 다른 계정으로 들어오기(네이버, Google) 시험. 이 스크립트가 가짜 네이버·Google(동의 화면·토큰·내 정보)을 한 포트에 띄우고,
// 로컬 Worker 는 그쪽을 부른다. 먼저 요청만으로 서버의 길을 하나하나 보고(돌려보내기·state·서명·한 번 쓰는 표·잇기·끊기),
// 다음에 브라우저로 현관과 설정을 눌러 본다.
//
//   .dev.vars 에 NAVER_CLIENT_ID=local-naver-id, NAVER_CLIENT_SECRET=local-naver-secret,
//   NAVER_CALLBACK=http://localhost:8795/api/auth/naver/callback, NAVER_TEST_ORIGIN=http://localhost:8796,
//   GOOGLE_CLIENT_ID=local-google-id, GOOGLE_CLIENT_SECRET=local-google-secret,
//   GOOGLE_CALLBACK=http://localhost:8795/api/auth/google/callback, GOOGLE_TEST_ORIGIN=http://localhost:8796,
//   TEST_PASSWORD_AUTH=1(시험 계정을 아이디·비밀번호로 만든다. 운영에는 없는 길) 을 두고
//   npx wrangler dev --port 8795 --persist-to .wrangler-test 뒤에
//   node --experimental-sqlite e2e/oauth.mjs [http://localhost:8795] [.wrangler-test] [chromium|webkit] [8796]
//
// 쿠키가 주소마다 따로라 BASE 는 *_CALLBACK 과 같은 주인(localhost)이어야 한다.

import { chromium, webkit } from "playwright-core";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readdirSync } from "node:fs";
import { join } from "node:path";

/** 시험 커플은 늘 막 짝지은 둘이라 '함께 살기 시작했어요' 축하가 뜬다: 이미 본 것으로 해 둔다(src/pages/invite.tsx) */
const SEEN_JOINED = () => {
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    return typeof key === "string" && key.startsWith("dungji:joined:") ? "1" : get.call(this, key);
  };
};

const BASE = process.argv[2] ?? "http://localhost:8795";
const PERSIST = process.argv[3] ?? ".wrangler-test";
const ENGINE = process.argv[4] ?? "chromium";
const NAVER_PORT = Number(process.argv[5] ?? 8796);
const CLIENT_ID = "local-naver-id";
const CLIENT_SECRET = "local-naver-secret";
const GOOGLE_ID = "local-google-id";
const GOOGLE_SECRET = "local-google-secret";
const SSO_SECRET = process.env.JARVIS_SSO_SECRET ?? "local-test-secret-for-dungji";

const d1dir = join(PERSIST, "v3/d1/miniflare-D1DatabaseObject");
const db = new DatabaseSync(join(d1dir, readdirSync(d1dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")));
db.prepare("DELETE FROM claims WHERE kind = 'signup'").run();
db.prepare("DELETE FROM sso_links").run();

let failed = 0;
let passed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}

// ── 가짜 네이버·Google ───────────────────────────────────────────
// 동의 화면은 계정 번호와 별명을 고르는 작은 양식이다(두 공급자 같은 모양, 버튼 글자로 Playwright 가 누른다).
// 코드는 한 번만, 그 공급자의 것만. 토큰은 Client ID·Secret 이 맞아야 주고, Google 은 받은 redirect_uri 까지 같아야 준다.
const codes = new Map();
const tokens = new Map();
const seen = { token: [], authorize: [] };
const naver = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${NAVER_PORT}`);
  const send = (status, body, type = "application/json") => {
    res.writeHead(status, { "content-type": `${type}; charset=utf-8` });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  };
  const authorize = { "/oauth2.0/authorize": ["naver", CLIENT_ID], "/o/oauth2/v2/auth": ["google", GOOGLE_ID] }[url.pathname];
  if (authorize) {
    const [provider, clientId] = authorize;
    const q = url.searchParams;
    seen.authorize.push({ provider, query: Object.fromEntries(q) });
    if (q.get("client_id") !== clientId || q.get("response_type") !== "code") return send(400, "bad client", "text/plain");
    const hidden = Object.entries({ redirect_uri: q.get("redirect_uri"), state: q.get("state"), provider })
      .map(([k, v]) => `<input type="hidden" name="${k}" value="${v?.replace(/"/g, "&quot;")}">`)
      .join("");
    return send(
      200,
      `<!doctype html><meta charset="utf-8"><title>가짜 ${provider}</title><form action="/fake/consent">${hidden}
<label>계정 <input name="id" value="${provider}-sky"></label><label>별명 <input name="nickname" value="하늘"></label>
<button name="go" value="yes">동의하기</button><button name="go" value="no">취소</button></form>`,
      "text/html",
    );
  }
  if (url.pathname === "/fake/consent") {
    const q = url.searchParams;
    const back = new URL(q.get("redirect_uri"));
    back.searchParams.set("state", q.get("state"));
    if (q.get("go") === "no") {
      back.searchParams.set("error", "access_denied");
      back.searchParams.set("error_description", "Canceled By User");
    } else {
      const code = crypto.randomUUID();
      codes.set(code, { provider: q.get("provider") ?? "naver", id: q.get("id"), nickname: q.get("nickname"), state: q.get("state"), redirect: q.get("redirect_uri") });
      back.searchParams.set("code", code);
    }
    res.writeHead(302, { location: back.href });
    return res.end();
  }
  const tokenOf = { "/oauth2.0/token": "naver", "/token": "google" }[url.pathname];
  if (tokenOf && req.method === "POST") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const f = new URLSearchParams(raw);
    seen.token.push({ provider: tokenOf, type: req.headers["content-type"], query: url.search, keys: [...f.keys()].sort() });
    const got = codes.get(f.get("code"));
    codes.delete(f.get("code"));
    const [id, secret] = tokenOf === "naver" ? [CLIENT_ID, CLIENT_SECRET] : [GOOGLE_ID, GOOGLE_SECRET];
    const fits = got && got.provider === tokenOf && (tokenOf === "naver" ? got.state === f.get("state") : got.redirect === f.get("redirect_uri"));
    if (f.get("client_id") !== id || f.get("client_secret") !== secret || f.get("grant_type") !== "authorization_code" || !fits)
      return send(tokenOf === "naver" ? 200 : 400, { error: tokenOf === "naver" ? "invalid_request" : "invalid_grant", error_description: "bad code" });
    const token = crypto.randomUUID();
    tokens.set(token, got);
    return send(200, { access_token: token, refresh_token: "r", token_type: "bearer", expires_in: tokenOf === "naver" ? "3600" : 3599 });
  }
  if (url.pathname === "/v1/userinfo") {
    const who = tokens.get((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (!who || who.provider !== "google") return send(401, { error: "invalid_token" });
    return send(200, { sub: who.id, name: `${who.nickname} 전체이름`, given_name: who.nickname, picture: "https://example.invalid/p.png" });
  }
  if (url.pathname === "/v1/nid/me") {
    const who = tokens.get((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (who && who.provider !== "naver") return send(401, { resultcode: "024", message: "Authentication failed" });
    if (!who) return send(401, { resultcode: "024", message: "Authentication failed" });
    return send(200, { resultcode: "00", message: "success", response: { id: who.id, nickname: who.nickname } });
  }
  send(404, "no", "text/plain");
});
await new Promise((done) => naver.listen(NAVER_PORT, "localhost", done));

// ── 요청 도우미 ──────────────────────────────────────────────────

/** 쿠키를 들고 다니는 손님 하나(브라우저처럼 Path 를 따진다) */
class Jar {
  cookies = new Map();
  header(path) {
    return [...this.cookies.values()]
      .filter((c) => path.startsWith(c.path))
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");
  }
  take(res) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(";").map((s) => s.trim());
      const [name, ...v] = pair.split("=");
      const path = attrs.find((a) => a.toLowerCase().startsWith("path="))?.slice(5) ?? "/";
      const gone = attrs.some((a) => /^max-age=0$/i.test(a));
      if (gone || !v.join("=")) this.cookies.delete(name);
      else this.cookies.set(name, { name, value: v.join("="), path });
    }
  }
  async go(url, init = {}) {
    const u = new URL(url, BASE);
    const res = await fetch(u, {
      ...init,
      redirect: "manual",
      headers: { ...(init.headers ?? {}), ...(u.origin === new URL(BASE).origin ? { cookie: this.header(u.pathname) } : {}) },
    });
    if (u.origin === new URL(BASE).origin) this.take(res);
    return res;
  }
  /** 둥지 안에서 한 번 옮기는 것(hop)까지 따라간다: 로컬 wrangler dev 는 요청 주소를 운영 도메인으로 보여 줘서 늘 한 번 옮긴다. */
  async start(url) {
    const res = await this.go(url);
    const loc = res.headers.get("location") ? new URL(res.headers.get("location"), BASE) : null;
    return loc && loc.origin === new URL(BASE).origin && loc.searchParams.get("hop") === "1" ? this.go(loc.href) : res;
  }
  async api(method, path, body) {
    const res = await this.go(`/api${path}`, {
      method,
      headers: { "content-type": "application/json", "x-dungji": "1" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, ...(await res.json().catch(() => ({}))) };
  }
  /** 네이버(또는 start 가 가리키는 공급자) 단추를 누르고 동의 화면에서 이 계정으로 동의(또는 취소)한 뒤 둥지가 돌려준 응답 */
  async naver({ start = "/api/auth/naver/start", id = "naver-sky", nickname = "하늘", go = "yes" } = {}) {
    let res = await this.go(start);
    if (res.status !== 302) return res;
    let loc = new URL(res.headers.get("location"), BASE);
    if (loc.origin === new URL(BASE).origin) {
      res = await this.go(loc.href);
      if (res.status !== 302) return res;
      loc = new URL(res.headers.get("location"));
    }
    const state = loc.searchParams.get("state");
    const consent = new URL(`http://localhost:${NAVER_PORT}/fake/consent`);
    const provider = loc.pathname === "/o/oauth2/v2/auth" ? "google" : "naver";
    for (const [k, v] of Object.entries({ redirect_uri: loc.searchParams.get("redirect_uri"), state, id, nickname, go, provider })) consent.searchParams.set(k, v);
    const back = await fetch(consent, { redirect: "manual" });
    return this.go(back.headers.get("location"));
  }
}

const where = (res) => (res.headers.get("location") ? new URL(res.headers.get("location"), BASE) : null);
async function pbkdf2(login, pw) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(`dungji:v1:${login}`), iterations: 600_000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function ticket(who) {
  const exp = Math.floor(Date.now() / 1000) + 60;
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SSO_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`dungji:${who}:${exp}:${nonce}`)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `v1.${who}.${exp}.${nonce}.${sig}`;
}
const tag = Date.now().toString(36).slice(-5);
const PW = "password-1";

// ── 요청으로 ─────────────────────────────────────────────────────

const a = new Jar();
check("현관은 네이버·Google 이 켜져 있는 줄 안다(단추 차례대로)", (await a.api("GET", "/me")).oauth?.join() === "naver,google");

let r = await a.start("/api/auth/naver/start?next=/h/abc123&invite=xyz789");
let to = where(r);
check(
  "시작하면 네이버의 동의 화면으로(앱 번호·돌려받을 주소·state)",
  r.status === 302 && to.origin === `http://localhost:${NAVER_PORT}` && to.pathname === "/oauth2.0/authorize" && to.searchParams.get("client_id") === CLIENT_ID && to.searchParams.get("redirect_uri") === `${BASE}/api/auth/naver/callback` && (to.searchParams.get("state") ?? "").length >= 20,
  to?.href,
);
check("다녀오는 동안의 쿠키는 네이버 길에만", a.cookies.get("djn")?.path === "/api/auth/naver");

const other = BASE.replace("localhost", "127.0.0.1");
r = await fetch(`${other}/api/auth/naver/start?next=/h/abc`, { redirect: "manual" });
check("다른 주소에서 시작하면 돌려받을 주소로 한 번 옮겨 시작한다", r.status === 302 && r.headers.get("location") === `${BASE}/api/auth/naver/start?next=%2Fh%2Fabc&hop=1`, r.headers.get("location"));

r = await a.go(`/api/auth/naver/callback?code=x&state=${"z".repeat(24)}`);
check("state 가 다르면 현관으로(시간이 지났다고)", where(r)?.pathname === "/h/abc123" && where(r)?.searchParams.get("oauth") === "expired", where(r)?.href);

const noCookie = new Jar();
r = await noCookie.go(`/api/auth/naver/callback?code=x&state=whatever`);
check("다녀오는 쿠키가 없으면 첫 현관으로", where(r)?.pathname === "/" && where(r)?.searchParams.get("oauth") === "expired");

r = await new Jar().naver({ go: "no" });
check("네이버에서 그만두면 조용히 현관으로", where(r)?.pathname === "/" && where(r)?.searchParams.get("oauth") === "cancel", where(r)?.href);

// 처음 보는 네이버 계정 → 새 둥지
const sky = new Jar();
const skyId = `sky-${tag}`;
r = await sky.naver({ id: skyId, nickname: "하늘이라는아주긴별명이에요" });
check("처음 보는 네이버 계정은 가입 칸으로", where(r)?.pathname === "/signup" && where(r)?.searchParams.get("oauth") === "new", where(r)?.href);
check("토큰은 본문(form)으로 받고 주소에 비밀을 싣지 않는다", seen.token.at(-1)?.type === "application/x-www-form-urlencoded" && seen.token.at(-1)?.query === "" && seen.token.at(-1)?.keys.includes("client_secret"), seen.token.at(-1));
check("아직 로그인은 아니다", (await sky.api("GET", "/me")).me === null);
let p = await sky.api("GET", "/auth/pending");
check("가입 칸은 네이버 별명(열 글자까지)을 안다", p.nickname === "하늘이라는아주긴별명", p);

const forged = new Jar();
forged.cookies.set("djp", { name: "djp", value: sky.cookies.get("djp").value.replace(/.$/, (ch) => (ch === "0" ? "1" : "0")), path: "/api" });
check("꾸민 쿠키로는 가입하지 못한다", (await forged.api("POST", "/auth/pending/signup", { name: "가짜", mode: "create", homeName: "가짜 둥지" })).status === 401);
check("확인 없이 가입하지 못한다", (await new Jar().api("POST", "/auth/pending/signup", { name: "가짜", mode: "create", homeName: "가짜 둥지" })).error === "oauth_expired");

r = await sky.api("POST", "/auth/pending/signup", { name: "하늘", mode: "create", homeName: `네이버 둥지 ${tag}` });
const skyMe = r.me;
check("네이버로 새 둥지를 짓는다(밖에서 들어온 것, 아이디는 둥지가 붙인다)", r.status === 200 && skyMe?.naver === true && skyMe.inside === false && skyMe.via === null && /^n_[a-z0-9]{10}$/.test(skyMe.login), r);
check("가입하면 확인 쿠키는 지운다", !sky.cookies.has("djp") && (await sky.api("GET", "/auth/pending")).status === 401);
check("가입한 로그인이 남는다", (await sky.api("GET", "/me")).me?.id === skyMe.id);
check("같은 네이버로 또 가입하지 못한다", (await sky.api("POST", "/auth/pending/signup", { name: "하늘", mode: "create", homeName: "또" })).status === 401);
check("네이버로만 들어오는 계정은 끊지 못한다", (await sky.api("DELETE", "/me/naver")).error === "only_way");

const again = new Jar();
r = await again.naver({ id: skyId, start: "/api/auth/naver/start?next=/h/elsewhere1" });
check("이어진 네이버로 다시 오면 바로 들어가고, 보려던 둥지로", where(r)?.pathname === "/h/elsewhere1" && !where(r)?.searchParams.has("oauth") && (await again.api("GET", "/me")).me?.id === skyMe.id, where(r)?.href);
r = await again.start("/api/auth/naver/start?next=//evil.example/h/x");
r = await again.go(`/api/auth/naver/callback?error=access_denied&state=${where(r).searchParams.get("state")}`);
check("돌아갈 곳은 둥지 주소만(다른 사이트로 못 보낸다)", r.headers.get("location") === "/?oauth=cancel&via=naver", r.headers.get("location"));

// 초대 코드로 같은 둥지에
const invite = db.prepare("SELECT invite_code FROM couples WHERE slug = ?").get(skyMe.home)?.invite_code;
const sea = new Jar();
r = await sea.naver({ id: `sea-${tag}`, nickname: "바다", start: `/api/auth/naver/start?invite=${invite}` });
check("초대 링크로 온 네이버는 초대 코드를 들고 가입 칸으로", where(r)?.searchParams.get("invite") === invite, where(r)?.href);
check("틀린 초대 코드는 막는다", (await sea.api("POST", "/auth/pending/signup", { name: "바다", mode: "join", invite: "ZZZZZZ" })).error === "bad_invite");
r = await sea.api("POST", "/auth/pending/signup", { name: "바다", mode: "join", invite });
check("초대 코드로 같은 둥지에 들어간다", r.me?.home === skyMe.home && r.me?.partner?.id === skyMe.id, r);

// 밖에서 들어온 화면이 설정에서 네이버를 잇는다: 들어온 지 10분 안에만 주소를 준다(남의 화면에서 몰래 잇지 못하게).
// 시험 계정은 아이디·비밀번호로 만든다(TEST_PASSWORD_AUTH=1, 운영에는 없는 길).
const pwUser = new Jar();
const login = `nv_${tag}`;
r = await pwUser.api("POST", "/auth/signup", { login, name: "달님", pw: await pbkdf2(login, PW), mode: "create", homeName: `달 둥지 ${tag}` });
const moonId = r.me?.id;
check("시험 계정은 밖에서 들어왔고 네이버 없음", r.me?.naver === false && r.me?.inside === false && !("hasLogin" in r.me), r);
check("둥지가 붙이는 아이디 꼴로는 가입하지 못한다", (await new Jar().api("POST", "/auth/signup", { login: "n_abcdefghij", name: "x", pw: await pbkdf2("n_abcdefghij", PW), mode: "create", homeName: "x" })).error === "bad_login");
const age = (ms) => db.prepare("UPDATE sessions SET expires_at = expires_at + ? WHERE user_id = ?").run(ms, moonId);
age(-11 * 60_000);
r = await pwUser.api("POST", "/me/naver");
check("들어온 지 10분이 지난 화면은 다시 들어와야 잇는다", r.status === 401 && r.error === "stale_login", r);
age(11 * 60_000);
let link = await pwUser.api("POST", "/me/naver");
check("막 들어온 화면은 한 번 쓰는 주소를 받는다", link.status === 200 && link.url?.startsWith(`${BASE}/api/auth/naver/start?link=`) && link.expiresAt > Date.now(), link);
r = await pwUser.naver({ id: `sky-${tag}`, start: link.url });
check("남에게 이어진 네이버는 잇지 않는다(이 화면으로 돌아와 알린다)", where(r)?.pathname === "/" && where(r)?.searchParams.get("oauth") === "taken", where(r)?.href);
link = await pwUser.api("POST", "/me/naver");
r = await pwUser.naver({ id: `moon-${tag}`, start: link.url });
check("이으면 둥지로 돌아와 이었다고 알린다", where(r)?.searchParams.get("oauth") === "linked" && (await pwUser.api("GET", "/me")).me?.naver === true, where(r)?.href);
r = await new Jar().start(link.url);
check("쓴 주소는 다시 못 쓴다", r.status === 401 && (await r.text()).includes("이미 쓴 주소예요"));
r = await new Jar().start(link.url.replace(/link=([^.]+)\.([0-9a-f])/, (_, b, h) => `link=${b}.${h === "0" ? "1" : "0"}`));
check("꾸민 주소는 못 쓴다", r.status === 401 && (await r.text()).includes("시간이 지났어요"));
const moon2 = new Jar();
await moon2.naver({ id: `moon-${tag}` });
check("이은 네이버로 그 계정에 들어간다", (await moon2.api("GET", "/me")).me?.id === moonId);
check("네이버가 유일한 길이면 끊지 못한다", (await moon2.api("DELETE", "/me/naver")).error === "only_way");

// jarvis 안: 새 창으로 다녀온다
const jar = new Jar();
r = await jar.go(`/api/sso/jarvis?ticket=${encodeURIComponent(await ticket("owner"))}`);
const jarMe = (await jar.api("GET", "/me")).me;
check("jarvis 사람은 안이고 네이버 없음", jarMe?.inside === true && jarMe?.naver === false, jarMe);
link = await jar.api("POST", "/me/naver");
check("jarvis 안에서는 언제 들어왔든 주소를 준다(새 창으로 다녀온다)", link.status === 200 && Boolean(link.url), link);
const popup = new Jar();
r = await popup.naver({ id: `jar-${tag}`, start: link.url });
const body = await r.text();
check("새 창은 이었다는 한 장으로 끝난다(창 닫기)", r.status === 200 && body.includes("네이버를 이었어요") && body.includes("window.close()"), body.slice(0, 200));
const after = (await jar.api("GET", "/me")).me;
check("jarvis 쪽 화면이 다시 읽으면 이어져 있다", after?.naver === true && after.inside === true && after.via === "jarvis", after);
const outsideJar = new Jar();
await outsideJar.naver({ id: `jar-${tag}` });
const outMe = (await outsideJar.api("GET", "/me")).me;
check("네이버로 밖에서 같은 jarvis 계정에 들어오고, 그 화면은 밖이다", outMe?.id === jarMe.id && outMe.inside === false && outMe.via === "jarvis", outMe);
check("jarvis 사람이 바깥에서 네이버만 있어도 끊을 수 있다(jarvis 로 들어오니)", (await jar.api("DELETE", "/me/naver")).me?.naver === false);

// ── Google ──
r = await new Jar().start("/api/auth/google/start");
to = where(r);
check(
  "Google: 동의 화면으로(이름만 받고, 계정을 고르게, 돌려받을 주소는 Google 콜백)",
  to?.pathname === "/o/oauth2/v2/auth" && to.searchParams.get("client_id") === GOOGLE_ID && to.searchParams.get("scope") === "openid profile" && to.searchParams.get("prompt") === "select_account" && to.searchParams.get("redirect_uri") === `${BASE}/api/auth/google/callback`,
  to?.href,
);
const gsky = new Jar();
r = await gsky.naver({ start: "/api/auth/google/start", id: skyId, nickname: "구름" });
check("Google: 네이버와 같은 번호여도 다른 계정(처음 보는 계정)", where(r)?.pathname === "/signup" && where(r)?.searchParams.get("oauth") === "new" && where(r)?.searchParams.get("via") === "google", where(r)?.href);
check("Google: 토큰은 본문으로, 돌려받을 주소를 함께", seen.token.at(-1)?.provider === "google" && seen.token.at(-1)?.query === "" && seen.token.at(-1)?.keys.join() === "client_id,client_secret,code,grant_type,redirect_uri", seen.token.at(-1));
p = await gsky.api("GET", "/auth/pending");
check("Google: 가입 칸은 공급자와 이름(given_name)을 안다", p.provider === "google" && p.nickname === "구름", p);
const swap = new Jar();
swap.cookies.set("djp", { name: "djp", value: gsky.cookies.get("djp").value.replace(/^google\./, "naver."), path: "/api" });
check("공급자 앞머리를 바꾼 확인 쿠키는 못 쓴다", (await swap.api("GET", "/auth/pending")).status === 401);
r = await gsky.api("POST", "/auth/pending/signup", { name: "구름", mode: "create", homeName: `구글 둥지 ${tag}` });
const gMe = r.me;
check("Google 로 새 둥지(아이디 g_…)", r.status === 200 && gMe?.google === true && gMe.naver === false && /^g_[a-z0-9]{10}$/.test(gMe.login), r);
const gAgain = new Jar();
await gAgain.naver({ start: "/api/auth/google/start", id: skyId });
check("Google 로 다시 들어오면 그 계정(같은 번호의 네이버 하늘이 아니다)", (await gAgain.api("GET", "/me")).me?.id === gMe.id && gMe.id !== skyMe.id);
r = await gAgain.go(`/api/auth/google/callback?code=x&state=${"z".repeat(24)}`);
check("Google 도 state 가 다르면 현관으로", where(r)?.searchParams.get("oauth") === "expired" && where(r)?.searchParams.get("via") === "google", where(r)?.href);

// 네이버로만 가입한 하늘이 Google 을 더한다: Google 로 처음 들어와 '네이버로 가입한 적이 있어요' → 네이버로 들어가서 잇기
const addG = new Jar();
r = await addG.naver({ start: "/api/auth/google/start", id: `sky-g-${tag}`, nickname: "하늘" });
check("하늘의 Google 은 처음 보는 계정", where(r)?.searchParams.get("oauth") === "new");
r = await addG.naver({ start: "/api/auth/naver/start?keep=1", id: skyId });
check("이미 이어 둔 네이버로 들어가면 그 사람에게 Google 을 잇는다", where(r)?.pathname === "/" && where(r)?.searchParams.get("oauth") === "linked" && where(r)?.searchParams.get("via") === "google" && !addG.cookies.has("djp"), where(r)?.href);
const skyNow = (await addG.api("GET", "/me")).me;
check("하늘은 이제 네이버·Google 둘 다", skyNow?.id === skyMe.id && skyNow.naver && skyNow.google, skyNow);
check("다른 공급자가 있으면 네이버로만 가입한 사람도 네이버를 끊는다", (await addG.api("DELETE", "/me/naver")).me?.naver === false);
check("마지막 하나는 끊지 못한다", (await addG.api("DELETE", "/me/google")).error === "only_way");
const nobody = new Jar();
await nobody.naver({ start: "/api/auth/google/start", id: `lone-${tag}` });
r = await nobody.naver({ start: "/api/auth/naver/start?keep=1", id: `nobody-${tag}` });
check("잇기로 들어간 네이버가 아무 계정도 아니면 현관에서 말한다(새로 만들지 않는다)", where(r)?.pathname === "/signup" && where(r)?.searchParams.get("oauth") === "nobody" && (await nobody.api("GET", "/me")).me === null, where(r)?.href);

// ── 브라우저로 ───────────────────────────────────────────────────

db.prepare("DELETE FROM claims WHERE kind = 'signup'").run();
const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const errors = [];
async function fresh(size = { width: 390, height: 844 }, colorScheme = "light") {
  // 웹 푸시의 서비스 워커를 쓰지 않는다. 서비스 워커가 페이지를 맡으면 웹킷의 page.route 가 요청을 잡지 못한다.
  const ctx = await browser.newContext({ viewport: size, timezoneId: "Asia/Seoul", locale: "ko-KR", colorScheme, serviceWorkers: "block" });
  await ctx.addInitScript(SEEN_JOINED);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return page;
}
const visible = (loc, ms = 8000) => loc.waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
async function entry(page, path = "/") {
  await page.goto(BASE + path);
  await page.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
  await page.waitForTimeout(600);
}
async function consent(page, id, nickname, go = "동의하기") {
  await page.waitForURL(/oauth2\.0\/authorize|\/o\/oauth2\/v2\/auth/, { timeout: 10000 });
  await page.getByLabel("계정").fill(id);
  await page.getByLabel("별명").fill(nickname);
  await page.getByRole("button", { name: go }).click();
}

const b = await fresh();
await entry(b);
const nbtn = b.getByRole("link", { name: "네이버로 시작하기" });
check("현관: 큰 제목 아래 네이버로 시작하기", (await visible(b.getByRole("heading", { name: "해 질 무렵, 같이 돌아오는 방" }))) && (await visible(nbtn)));
check(
  "아이디·비밀번호 칸도 칸 바꾸기도 없다",
  (await b.getByLabel("아이디").count()) === 0 && (await b.locator("input[type=password]").count()) === 0 && (await b.getByRole("tab").count()) === 0 && (await b.locator(".entry-panel input").count()) === 0,
);
const box = await nbtn.boundingBox();
const card = await b.locator(".entry-actions").boundingBox();
check("네이버 단추는 판의 너비 그대로, 44px 넘게", box && card && box.width > card.width - 2 && box.height >= 44, { box, card });
await entry(b, "/signup");
check("가입 주소에서는 네이버로 시작하기", await visible(b.getByRole("link", { name: "네이버로 시작하기" })));
await b.getByRole("link", { name: "네이버로 시작하기" }).click();
await consent(b, `river-${tag}`, "냇물", "취소");
await b.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
check("네이버에서 취소하면 말없이 현관으로, 주소의 표시는 지운다", (await b.locator(".entry-note").count()) === 0 && !new URL(b.url()).searchParams.has("oauth"), b.url());

await b.getByRole("link", { name: /네이버로/ }).click();
await consent(b, `river-${tag}`, "냇물");
await b.waitForURL(/\/signup/, { timeout: 10000 });
const panel = b.getByRole("region", { name: "네이버로 확인했어요" });
check("처음 보는 네이버는 둥지 고르기 칸", await visible(panel));
check("이름 칸에 네이버 별명", (await b.getByLabel("내 이름").inputValue()) === "냇물");
check("아이디·비밀번호 칸은 없다", (await b.getByLabel("아이디").count()) === 0 && (await b.getByLabel("비밀번호", { exact: true }).count()) === 0);
check("주소의 naver 표시는 지운다", !new URL(b.url()).searchParams.has("oauth"));
check("코드 없이 온 처음 계정은 길을 미리 고르지 않는다(블라썸이 둘 생기지 않게)", (await panel.getByRole("radio", { checked: true }).count()) === 0);
/** 가입 카드의 보내기 단추가 등불색인가(길을 고르기 전에는 켜지 않는다) */
const lamp = (page) => page.locator(".entry-go").evaluate((el) => !el.classList.contains("is-idle") && getComputedStyle(el).backgroundColor === "rgb(242, 213, 140)");
check("고르기 전 보내기 단추는 등불을 켜지 않는다(지금 할 일은 고르기)", !(await lamp(b)));
await b.getByRole("button", { name: "시작하기", exact: true }).click();
check("고르지 않고 누르면 고르라고 한다", await visible(b.getByRole("alert").filter({ hasText: "새 블라썸을 만들지, 상대가 만든 블라썸에 들어갈지 골라 주세요." })));
await panel.getByText("새 블라썸 만들기").click();
await b.waitForTimeout(300);
check("고르면 단추가 등불색으로 켜진다", await lamp(b));
check(
  "고른 칸에 키보드 손이 있어도 포커스 링이 보인다(고른 칸의 안쪽 줄과 함께)",
  await panel.getByRole("radio", { name: /새 블라썸 만들기/ }).evaluate((el) => {
    el.focus({ focusVisible: true });
    const shadow = getComputedStyle(el.closest("label")).boxShadow;
    return !el.matches(":focus-visible") || (shadow.includes("inset") && (shadow.match(/0px 0px 0px/g) ?? []).length >= 3);
  }),
);
const homeBox = b.getByLabel("블라썸 이름");
check("블라썸 이름의 자리표시는 값이 아니라 예로 읽힌다", ((await homeBox.getAttribute("placeholder")) ?? "").startsWith("예: "), await homeBox.getAttribute("placeholder"));
await b.getByRole("button", { name: "블라썸 만들기" }).click();
check(
  "빈 블라썸 이름은 브라우저 말풍선 대신 칸 아래에서 말하고 그 칸으로",
  (await visible(b.getByRole("alert").filter({ hasText: "블라썸 이름을 적어 주세요." }))) &&
    (await homeBox.getAttribute("aria-invalid")) === "true" &&
    (await homeBox.evaluate((el) => el === document.activeElement && el.form?.noValidate === true)),
);
await homeBox.fill(`냇물 둥지 ${tag}`);
check("적기 시작하면 그 칸의 말은 지운다", (await b.getByText("블라썸 이름을 적어 주세요.").count()) === 0 && (await homeBox.getAttribute("aria-invalid")) === null);
const nameBox = b.getByLabel("내 이름");
await nameBox.fill("  ");
await b.getByRole("button", { name: "블라썸 만들기" }).click();
check(
  "빈칸만 적은 이름도 칸 아래에서 말하고 그 칸으로",
  (await visible(b.getByRole("alert").filter({ hasText: "내 이름을 적어 주세요." }))) && (await nameBox.evaluate((el) => el === document.activeElement)),
);
await nameBox.fill("냇물");
// 끼니 시각(shared/meals.ts): 아침·점심·저녁을 고르고, 점심은 아침 4~7시간 뒤에서만, 저녁→아침은 남은 시간으로 알린다
const meals = b.getByRole("group", { name: "끼니 시각" });
check("새 블라썸을 만들 때 끼니 시각을 고른다(처음은 오전 8시·오후 12시 30분·오후 6시 30분)", (await visible(meals)) && (await meals.getByLabel("아침").inputValue()) === "480" && (await meals.getByLabel("점심").inputValue()) === "750" && (await meals.getByLabel("저녁").inputValue()) === "1110");
await meals.getByLabel("아침").selectOption("420");
const lunchOpts = await meals.getByLabel("점심").locator("option").evaluateAll((os) => os.map((o) => Number(o.value)));
check("점심은 아침 4~7시간 뒤에서만 고른다", lunchOpts[0] === 660 && lunchOpts[lunchOpts.length - 1] === 840 && lunchOpts.length === 7, lunchOpts);
await meals.getByLabel("점심").selectOption("720");
await meals.getByLabel("저녁").selectOption("1140");
check("저녁부터 다음 아침까지를 알린다(12시간)", (await meals.innerText()).includes("저녁부터 다음 아침까지는 12시간이에요"));
await b.getByRole("button", { name: "블라썸 만들기" }).click();
await b.waitForURL(/\/h\//, { timeout: 15000 });
check("네이버로 지은 둥지로 들어간다", await visible(b.getByRole("heading", { name: `냇물 둥지 ${tag}` })));
check("고른 끼니 시각으로 지었다", db.prepare("SELECT meal_times FROM couples WHERE name = ?").get(`냇물 둥지 ${tag}`)?.meal_times === "[420,720,1140]");
await b.getByRole("button", { name: "블라썸 설정" }).click();
const set = b.getByRole("dialog", { name: "블라썸 설정" });
check("설정 아래: 네이버로 들어왔어요, 네이버 이어짐, 끊기는 없다", (await visible(set.getByText("네이버로 들어왔어요"))) && (await visible(set.getByText("네이버 이어짐"))) && (await set.getByRole("button", { name: "끊기" }).count()) === 0);
await set.getByRole("button", { name: "로그아웃" }).click();
await b.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
await b.waitForTimeout(900);
await b.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
await b.getByRole("link", { name: "네이버로 시작하기" }).click();
await consent(b, `river-${tag}`, "냇물");
await b.waitForURL(/\/h\//, { timeout: 15000 });
check("나갔다가 네이버로 바로 다시 들어온다", await visible(b.getByRole("heading", { name: `냇물 둥지 ${tag}` })));

// 밖에서 들어온 화면의 설정에서 Google 을 잇고 끊는다. 들어온 지 오래되면 다시 들어와 달라고 한다.
const riverId = db.prepare("SELECT user_id FROM sso_links WHERE provider = 'naver' AND subject = ?").get(`river-${tag}`)?.user_id;
await b.getByRole("button", { name: "블라썸 설정" }).click();
const gRow = set.locator("div.rounded-xl", { hasText: "Google 계정으로 들어오기" });
check("네이버로 들어온 화면의 설정: Google 잇기 단추가 이 화면에서", await visible(gRow.getByRole("button", { name: "잇기" })));
await gRow.getByRole("button", { name: "잇기" }).click();
await consent(b, `stone-${tag}`, "돌");
await b.waitForURL(/\/h\//, { timeout: 15000 });
check("설정에서 이으면 둥지로 돌아와 알린다", await visible(b.getByText("Google 계정을 이었어요. 다음부터 Google 계정으로 들어와요")));
check("이은 Google 이 그 계정에 붙었다", db.prepare("SELECT user_id FROM sso_links WHERE provider = 'google' AND subject = ?").get(`stone-${tag}`)?.user_id === riverId);
await b.getByRole("button", { name: "블라썸 설정" }).click();
check("둘 다 이으면 두 줄 다 끊기가 있다", (await visible(set.getByText("Google 이어짐"))) && (await set.getByRole("button", { name: "끊기" }).count()) === 2);
await set.locator("div.rounded-xl", { hasText: "Google 이어짐" }).getByRole("button", { name: "끊기" }).click();
check("끊으면 잇기가 다시 보인다", await visible(gRow.getByRole("button", { name: "잇기" })));
db.prepare("UPDATE sessions SET expires_at = expires_at - ? WHERE user_id = ?").run(11 * 60_000, riverId);
await gRow.getByRole("button", { name: "잇기" }).click();
check("들어온 지 오래된 화면은 그 줄에서 다시 들어와 달라고 한다", await visible(gRow.getByRole("alert").filter({ hasText: "나갔다가 다시 들어와서" })));
await b.context().close();

// 처음 화면으로 돌아가기
const e = await fresh();
await entry(e);
await e.getByRole("link", { name: "네이버로 시작하기" }).click();
await consent(e, `leaf-${tag}`, "잎");
await e.getByRole("region", { name: "네이버로 확인했어요" }).waitFor();
const forgot = e.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/pending" && r.request().method() === "DELETE");
await e.getByRole("button", { name: "처음 화면으로 돌아가기" }).click();
await forgot;
check("처음 화면으로 돌아가기: 큰 제목과 시작하기 단추", (await visible(e.getByRole("heading", { name: "해 질 무렵, 같이 돌아오는 방" }))) && (await visible(e.getByRole("link", { name: "네이버로 시작하기" }))));
check("확인한 네이버는 잊는다", (await e.evaluate(() => fetch("/api/auth/pending").then((r) => r.status))) === 401);

// 가입 카드에 오래 머물러 확인한 계정의 시간이 지났다: 카드에는 고칠 길이 없으니 처음 화면의 단추 위에서 말한다
{
  const x = await fresh();
  await entry(x);
  await x.getByRole("link", { name: "네이버로 시작하기" }).click();
  await consent(x, `dew-${tag}`, "이슬");
  const card = x.getByRole("region", { name: "네이버로 확인했어요" });
  await card.waitFor();
  await card.getByText("새 블라썸 만들기").click();
  await x.getByLabel("블라썸 이름").fill(`이슬 둥지 ${tag}`);
  await x.route("**/api/auth/pending/signup", (r) =>
    r.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "oauth_expired", message: "확인한 계정의 시간이 지났어요. 로그인 단추를 다시 눌러 주세요." }) }),
  );
  await x.getByRole("button", { name: "블라썸 만들기" }).click();
  check(
    "확인한 지 오래되면 처음 화면으로 돌아가 단추 위에서 다시 누르라고 한다",
    (await visible(x.getByRole("alert").filter({ hasText: "네이버로 확인한 지 시간이 지났어요. 아래 '네이버로 시작하기'를 한 번 더 눌러 주세요." }))) &&
      (await visible(x.getByRole("link", { name: "네이버로 시작하기" }))),
  );
  await x.context().close();
}

// jarvis 안: 새 창으로 잇는다
const j = await fresh();
await j.goto(`${BASE}/api/sso/jarvis?ticket=${encodeURIComponent(await ticket("guest"))}`);
await j.waitForURL(/\/h\//, { timeout: 15000 });
const nameSheet = j.getByRole("dialog", { name: "블라썸에 처음 왔어요" });
if (await visible(nameSheet, 3000)) {
  await nameSheet.locator("input").first().fill("바다");
  await nameSheet.getByRole("button").last().click();
  await nameSheet.waitFor({ state: "hidden" });
}
await j.getByRole("button", { name: "블라썸 설정" }).click();
const jset = j.getByRole("dialog", { name: "블라썸 설정" });
const jlink = jset.locator("div.rounded-xl", { hasText: "네이버로 들어오기" }).getByRole("link", { name: "잇기" });
check("jarvis 안의 설정: 네이버 잇기는 새 창 주소", (await visible(jlink)) && (await jlink.getAttribute("target")) === "_blank");
const [win] = await Promise.all([j.context().waitForEvent("page"), jlink.click()]);
await consent(win, `wave-${tag}`, "물결");
await win.getByText("네이버를 이었어요").waitFor({ timeout: 10000 });
check("새 창은 이었다고 말한다", await visible(win.getByRole("button", { name: "창 닫기" })));
await win.close();
await j.bringToFront();
await j.evaluate(() => window.dispatchEvent(new Event("focus")));
check("돌아오면 설정이 네이버 이어짐으로", await visible(jset.getByText("네이버 이어짐")));

// Google 단추로 새 둥지, 그리고 이미 이어 둔 네이버로 들어가서 잇기
const g = await fresh();
await entry(g);
const gbtn = g.getByRole("link", { name: "Google 계정으로 계속하기" });
const nbox = await g.getByRole("link", { name: "네이버로 시작하기" }).boundingBox();
const gbox = await gbtn.boundingBox();
check("Google 단추는 네이버 단추 아래, 같은 너비", gbox && nbox && gbox.y > nbox.y + nbox.height && Math.abs(gbox.width - nbox.width) < 1 && gbox.height >= 44, { gbox, nbox });
await entry(g, "/signup");
check("가입 주소에는 Google 계정으로 계속하기", await visible(g.getByRole("link", { name: "Google 계정으로 계속하기" })));
await g.getByRole("link", { name: "Google 계정으로 계속하기" }).click();
await consent(g, `cloud-${tag}`, "구름");
const gpanel = g.getByRole("region", { name: "Google 계정으로 확인했어요" });
check("처음 보는 Google 은 둥지 고르기 칸, 이름은 Google 이름", (await visible(gpanel)) && (await g.getByLabel("내 이름").inputValue()) === "구름");
await gpanel.getByRole("button", { name: "네이버로 가입한 적이 있어요" }).click();
await gpanel.getByRole("button", { name: "쓰던 계정이 없어요" }).click();
check("쓰던 계정이 없어요: 길을 미리 고르지 않은 처음 카드로", (await gpanel.getByRole("radio", { checked: true }).count()) === 0 && (await visible(gpanel.getByRole("button", { name: "시작하기", exact: true }))));
await gpanel.getByRole("button", { name: "네이버로 가입한 적이 있어요" }).click();
check("네이버로 가입한 적이 있어요: 네이버로 들어가서 잇기(아이디 칸은 없다)", (await visible(g.getByRole("link", { name: "네이버로 들어가서 잇기" }))) && (await g.getByLabel("아이디").count()) === 0);
await g.getByRole("link", { name: "네이버로 들어가서 잇기" }).click();
await consent(g, `river-${tag}`, "냇물");
await g.waitForURL(/\/h\//, { timeout: 15000 });
check("이어 둔 네이버로 들어가 Google 을 이었다고 알린다", (await visible(g.getByRole("heading", { name: `냇물 둥지 ${tag}` }))) && (await visible(g.getByText("Google 계정을 이었어요. 다음부터 Google 계정으로 들어와요"))));
await g.getByRole("button", { name: "블라썸 설정" }).click();
const gset = g.getByRole("dialog", { name: "블라썸 설정" });
check(
  "둘 다 이은 사람의 설정: 네이버나 Google 계정으로 들어왔어요, 두 줄 다 끊기가 있다",
  (await visible(gset.getByText("네이버나 Google 계정으로 들어왔어요"))) && (await visible(gset.getByText("Google 이어짐"))) && (await gset.getByRole("button", { name: "끊기" }).count()) === 2,
);

// 크기마다 넘치지 않는지(네이버 칸 포함)
for (const [name, size] of [
  ["작은 폰", { width: 320, height: 568 }],
  ["폰", { width: 390, height: 844 }],
  ["패드", { width: 820, height: 1180 }],
]) {
  for (const dark of [false, true]) {
    const pg = await fresh(size, dark ? "dark" : "light");
    await entry(pg);
    const m = await pg.evaluate(() => ({
      over: document.documentElement.scrollWidth > window.innerWidth,
      naver: document.querySelector(".entry-oauth.is-naver")?.getBoundingClientRect().height ?? 0,
      google: document.querySelector(".entry-oauth.is-google")?.getBoundingClientRect().height ?? 0,
      googleBg: getComputedStyle(document.querySelector(".entry-oauth.is-google")).backgroundColor,
    }));
    check(
      `${name}${dark ? "(밤)" : ""}: 가로로 넘치지 않고 네이버·Google 단추가 서고, Google 은 ${dark ? "옅은 회색(중립)" : "흰"} 바탕`,
      !m.over && m.naver >= 44 && m.google >= 44 && m.googleBg === (dark ? "rgb(242, 242, 242)" : "rgb(255, 255, 255)"),
      m,
    );
    await pg.context().close();
  }
}

check("화면 오류 없음", errors.length === 0, errors);
await browser.close();
naver.close();
db.close();
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
