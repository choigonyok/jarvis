// 다른 계정으로 들어오기(네이버, Google) 시험. 이 스크립트가 가짜 네이버·Google(동의 화면·토큰·내 정보)을 한 포트에 띄우고,
// 로컬 Worker 는 그쪽을 부른다. 먼저 요청만으로 서버의 길을 하나하나 보고(돌려보내기·state·서명·한 번 쓰는 표·잇기·끊기),
// 다음에 브라우저로 현관과 설정을 눌러 본다.
//
//   .dev.vars 에 NAVER_CLIENT_ID=local-naver-id, NAVER_CLIENT_SECRET=local-naver-secret,
//   NAVER_CALLBACK=http://localhost:8795/api/auth/naver/callback, NAVER_TEST_ORIGIN=http://localhost:8796,
//   GOOGLE_CLIENT_ID=local-google-id, GOOGLE_CLIENT_SECRET=local-google-secret,
//   GOOGLE_CALLBACK=http://localhost:8795/api/auth/google/callback, GOOGLE_TEST_ORIGIN=http://localhost:8796 을 두고
//   npx wrangler dev --port 8795 --persist-to .wrangler-test 뒤에
//   node --experimental-sqlite e2e/oauth.mjs [http://localhost:8795] [.wrangler-test] [chromium|webkit] [8796]
//
// 쿠키가 주소마다 따로라 BASE 는 *_CALLBACK 과 같은 주인(localhost)이어야 한다.

import { chromium, webkit } from "playwright-core";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readdirSync } from "node:fs";
import { join } from "node:path";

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
check("네이버로 새 둥지를 짓는다(아이디·비밀번호 없이, 밖에서 들어온 것)", r.status === 200 && skyMe?.naver === true && skyMe.hasLogin === false && skyMe.inside === false && skyMe.via === null && /^n_[a-z0-9]{10}$/.test(skyMe.login), r);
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

// 아이디·비밀번호 사람이 현관에서 네이버를 잇는다
const pwUser = new Jar();
const login = `nv_${tag}`;
r = await pwUser.api("POST", "/auth/signup", { login, name: "달님", pw: await pbkdf2(login, PW), mode: "create", homeName: `달 둥지 ${tag}` });
const moonId = r.me?.id;
check("비밀번호 사람의 me 에 네이버 없음", r.me?.naver === false && r.me?.hasLogin === true, r);
check("둥지가 붙이는 아이디 꼴로는 가입하지 못한다", (await new Jar().api("POST", "/auth/signup", { login: "n_abcdefghij", name: "x", pw: await pbkdf2("n_abcdefghij", PW), mode: "create", homeName: "x" })).error === "bad_login");
const moon = new Jar();
r = await moon.naver({ id: `moon-${tag}`, nickname: "달" });
check("처음 보는 네이버(달님)", where(r)?.searchParams.get("oauth") === "new");
r = await moon.api("POST", "/auth/login", { login, pw: await pbkdf2(login, "wrong-pw-1"), link: true });
check("비밀번호가 틀리면 잇지 않는다", r.status === 401 && moon.cookies.has("djp"));
r = await moon.api("POST", "/auth/login", { login, pw: await pbkdf2(login, PW), link: true });
check("아이디로 들어가면서 네이버를 잇는다", r.me?.id === moonId && r.me?.naver === true && !moon.cookies.has("djp"), r);
const moon2 = new Jar();
await moon2.naver({ id: `moon-${tag}` });
check("이은 네이버로 그 계정에 들어간다", (await moon2.api("GET", "/me")).me?.id === moonId);
check("다른 길이 있으면 끊는다", (await moon2.api("DELETE", "/me/naver")).me?.naver === false);
const moon3 = new Jar();
r = await moon3.naver({ id: `moon-${tag}` });
check("끊은 뒤에는 처음 보는 네이버", where(r)?.searchParams.get("oauth") === "new");
r = await moon3.api("POST", "/auth/login", { login, pw: await pbkdf2(login, PW) });
check("naver 표시 없이 들어가면 잇지 않는다", r.me?.naver === false && moon3.cookies.has("djp"));

// 밖에서 아이디·비밀번호로 들어온 화면: 설정에서 비밀번호를 한 번 더 받고 이 화면째로
check("밖의 화면은 비밀번호 없이 잇지 못한다", (await pwUser.api("POST", "/me/naver")).error === "bad_input");
check("틀린 비밀번호로는 잇지 못한다", (await pwUser.api("POST", "/me/naver", { pw: await pbkdf2(login, "wrong-pw-1") })).error === "bad_password");
let link = await pwUser.api("POST", "/me/naver", { pw: await pbkdf2(login, PW) });
check("맞으면 한 번 쓰는 주소를 준다", link.status === 200 && link.url?.startsWith(`${BASE}/api/auth/naver/start?link=`) && link.expiresAt > Date.now(), link);
r = await pwUser.naver({ id: `sky-${tag}`, start: link.url });
check("남에게 이어진 네이버는 잇지 않는다(이 화면으로 돌아와 알린다)", where(r)?.pathname === "/" && where(r)?.searchParams.get("oauth") === "taken", where(r)?.href);
link = await pwUser.api("POST", "/me/naver", { pw: await pbkdf2(login, PW) });
r = await pwUser.naver({ id: `moon-${tag}`, start: link.url });
check("이으면 둥지로 돌아와 이었다고 알린다", where(r)?.searchParams.get("oauth") === "linked" && (await pwUser.api("GET", "/me")).me?.naver === true, where(r)?.href);
r = await new Jar().start(link.url);
check("쓴 주소는 다시 못 쓴다", r.status === 401 && (await r.text()).includes("이미 쓴 주소예요"));
r = await new Jar().start(link.url.replace(/link=([^.]+)\.([0-9a-f])/, (_, b, h) => `link=${b}.${h === "0" ? "1" : "0"}`));
check("꾸민 주소는 못 쓴다", r.status === 401 && (await r.text()).includes("시간이 지났어요"));

// jarvis 안: 새 창으로 다녀온다
const jar = new Jar();
r = await jar.go(`/api/sso/jarvis?ticket=${encodeURIComponent(await ticket("owner"))}`);
const jarMe = (await jar.api("GET", "/me")).me;
check("jarvis 사람은 안이고 네이버 없음", jarMe?.inside === true && jarMe?.naver === false && jarMe?.hasLogin === false, jarMe);
link = await jar.api("POST", "/me/naver");
check("jarvis 안에서는 비밀번호 없이 주소를 준다", link.status === 200 && Boolean(link.url), link);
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
check("밖에서 네이버로 들어온 화면은 아이디·비밀번호를 정하지 못한다", (await outsideJar.api("PUT", "/me/login", { login: `zz_${tag}`, pw: await pbkdf2(`zz_${tag}`, PW) })).status === 403);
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
check("Google 로 새 둥지(아이디 g_…, 비밀번호 없음)", r.status === 200 && gMe?.google === true && gMe.naver === false && gMe.hasLogin === false && /^g_[a-z0-9]{10}$/.test(gMe.login), r);
const gAgain = new Jar();
await gAgain.naver({ start: "/api/auth/google/start", id: skyId });
check("Google 로 다시 들어오면 그 계정(같은 번호의 네이버 하늘이 아니다)", (await gAgain.api("GET", "/me")).me?.id === gMe.id && gMe.id !== skyMe.id);
r = await gAgain.go(`/api/auth/google/callback?code=x&state=${"z".repeat(24)}`);
check("Google 도 state 가 다르면 현관으로", where(r)?.searchParams.get("oauth") === "expired" && where(r)?.searchParams.get("via") === "google", where(r)?.href);

// 네이버로만 가입한 하늘이 Google 을 더한다: Google 로 처음 들어와 '이미 계정이 있어요' → 네이버로 들어가서 잇기
const addG = new Jar();
r = await addG.naver({ start: "/api/auth/google/start", id: `sky-g-${tag}`, nickname: "하늘" });
check("하늘의 Google 은 처음 보는 계정", where(r)?.searchParams.get("oauth") === "new");
r = await addG.naver({ start: "/api/auth/naver/start?keep=1", id: skyId });
check("이미 이어 둔 네이버로 들어가면 그 사람에게 Google 을 잇는다", where(r)?.pathname === "/" && where(r)?.searchParams.get("oauth") === "linked" && where(r)?.searchParams.get("via") === "google" && !addG.cookies.has("djp"), where(r)?.href);
const skyNow = (await addG.api("GET", "/me")).me;
check("하늘은 이제 네이버·Google 둘 다(비밀번호는 여전히 없음)", skyNow?.id === skyMe.id && skyNow.naver && skyNow.google && !skyNow.hasLogin, skyNow);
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
  const ctx = await browser.newContext({ viewport: size, timezoneId: "Asia/Seoul", locale: "ko-KR", colorScheme });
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
const nbtn = b.getByRole("link", { name: "네이버로 로그인" });
check("현관 들어가기 칸에 네이버로 로그인", await visible(nbtn));
const box = await nbtn.boundingBox();
const go = await b.getByRole("button", { name: "둥지로 들어가기" }).boundingBox();
check("네이버 단추는 들어가기 단추 아래, 같은 너비, 44px 넘게", box && go && box.y > go.y + go.height && Math.abs(box.width - go.width) < 1 && box.height >= 44, { box, go });
await b.getByRole("tab", { name: "처음이에요" }).click();
check("처음이에요 칸에는 네이버로 시작하기", await visible(b.getByRole("link", { name: "네이버로 시작하기" })));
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
await b.getByRole("button", { name: "둥지 만들기" }).click();
check("빈 둥지 이름은 브라우저가 먼저 막는다", (await b.getByLabel("둥지 이름").evaluate((el) => !el.validity.valid)));
await b.getByLabel("둥지 이름").fill(`냇물 둥지 ${tag}`);
await b.getByRole("button", { name: "둥지 만들기" }).click();
await b.waitForURL(/\/h\//, { timeout: 15000 });
check("네이버로 지은 둥지로 들어간다", await visible(b.getByRole("heading", { name: `냇물 둥지 ${tag}` })));
await b.getByRole("button", { name: "둥지 설정" }).click();
const set = b.getByRole("dialog", { name: "둥지 설정" });
check("설정 아래: 네이버로 들어왔어요, 네이버 이어짐, 끊기는 없다", (await visible(set.getByText("네이버로 들어왔어요"))) && (await visible(set.getByText("네이버 이어짐"))) && (await set.getByRole("button", { name: "끊기" }).count()) === 0);
await set.getByRole("button", { name: "나가기" }).click();
await b.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
await b.waitForTimeout(900);
await b.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
await b.getByRole("link", { name: "네이버로 로그인" }).click();
await consent(b, `river-${tag}`, "냇물");
await b.waitForURL(/\/h\//, { timeout: 15000 });
check("나갔다가 네이버로 바로 다시 들어온다", await visible(b.getByRole("heading", { name: `냇물 둥지 ${tag}` })));

// 이미 있는 아이디에 잇기
const c = await fresh();
await entry(c);
await c.getByRole("link", { name: "네이버로 로그인" }).click();
await consent(c, `stone-${tag}`, "돌");
await c.getByRole("region", { name: "네이버로 확인했어요" }).waitFor();
await c.getByRole("button", { name: "이미 계정이 있어요" }).click();
check("이미 계정이 있어요: 아이디·비밀번호 칸과 잇기 단추", (await visible(c.getByLabel("아이디"))) && (await visible(c.getByRole("button", { name: "들어가서 네이버 잇기" }))));
await c.getByLabel("아이디").fill(login);
await c.getByLabel("비밀번호", { exact: true }).fill("wrong-pass-1");
await c.getByRole("button", { name: "들어가서 네이버 잇기" }).click();
check("틀리면 그 자리에 말한다", await visible(c.getByRole("alert").filter({ hasText: "아이디나 비밀번호가 맞지 않아요." })));
await c.getByLabel("비밀번호", { exact: true }).fill(PW);
await c.getByRole("button", { name: "들어가서 네이버 잇기" }).click();
await c.waitForURL(/\/h\//, { timeout: 15000 });
check("들어가면 그 계정 둥지", await visible(c.getByRole("heading", { name: `달 둥지 ${tag}` })));
// 다른 네이버(stone)로 바꿔 이었다(달님은 moon 을 이었었다)
check("이은 네이버가 그 계정에 붙었다", db.prepare("SELECT subject FROM sso_links WHERE provider = 'naver' AND user_id = ?").get(moonId)?.subject === `stone-${tag}`);
await c.getByRole("button", { name: "둥지 설정" }).click();
const cset = c.getByRole("dialog", { name: "둥지 설정" });
check("비밀번호도 있는 사람은 끊기가 있다", (await visible(cset.getByText("네이버 이어짐"))) && (await visible(cset.getByRole("button", { name: "끊기" }))));
await cset.getByRole("button", { name: "끊기" }).click();
const naverRow = cset.locator("div.rounded-xl", { hasText: "네이버로 들어오기" });
check("끊으면 잇기가 다시 보인다", await visible(naverRow.getByRole("button", { name: "잇기" })));
await naverRow.getByRole("button", { name: "잇기" }).click();
await cset.getByLabel("지금 비밀번호").fill(PW);
await cset.getByRole("button", { name: "네이버에 가서 잇기" }).click();
await consent(c, `stone-${tag}`, "돌");
await c.waitForURL(/\/h\//, { timeout: 15000 });
check("설정에서 이으면 둥지로 돌아와 알린다", await visible(c.getByText("네이버를 이었어요. 다음부터 네이버로 들어와요")));

// 다른 방법으로
const e = await fresh();
await entry(e);
await e.getByRole("link", { name: "네이버로 로그인" }).click();
await consent(e, `leaf-${tag}`, "잎");
await e.getByRole("region", { name: "네이버로 확인했어요" }).waitFor();
await e.getByRole("button", { name: "네이버 말고 다른 방법으로" }).click();
check("다른 방법으로: 원래 현관 칸으로", await visible(e.getByRole("tab", { name: "들어가기" })));
check("확인한 네이버는 잊는다", (await e.evaluate(() => fetch("/api/auth/pending").then((r) => r.status))) === 401);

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
await j.getByRole("button", { name: "둥지 설정" }).click();
const jset = j.getByRole("dialog", { name: "둥지 설정" });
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
const gbtn = g.getByRole("link", { name: "Google 계정으로 로그인" });
const nbox = await g.getByRole("link", { name: "네이버로 로그인" }).boundingBox();
const gbox = await gbtn.boundingBox();
check("Google 단추는 네이버 단추 아래, 같은 너비", gbox && nbox && gbox.y > nbox.y + nbox.height && Math.abs(gbox.width - nbox.width) < 1 && gbox.height >= 44, { gbox, nbox });
await g.getByRole("tab", { name: "처음이에요" }).click();
check("처음이에요 칸에는 Google 계정으로 계속하기", await visible(g.getByRole("link", { name: "Google 계정으로 계속하기" })));
await g.getByRole("link", { name: "Google 계정으로 계속하기" }).click();
await consent(g, `cloud-${tag}`, "구름");
const gpanel = g.getByRole("region", { name: "Google 계정으로 확인했어요" });
check("처음 보는 Google 은 둥지 고르기 칸, 이름은 Google 이름", (await visible(gpanel)) && (await g.getByLabel("내 이름").inputValue()) === "구름");
await gpanel.getByRole("button", { name: "이미 계정이 있어요" }).click();
check("이미 계정이 있어요: 아이디로 잇기와 네이버로 들어가서 잇기", (await visible(g.getByRole("button", { name: "들어가서 Google 잇기" }))) && (await visible(g.getByRole("link", { name: "네이버로 들어가서 잇기" }))));
await g.getByRole("link", { name: "네이버로 들어가서 잇기" }).click();
await consent(g, `river-${tag}`, "냇물");
await g.waitForURL(/\/h\//, { timeout: 15000 });
check("이어 둔 네이버로 들어가 Google 을 이었다고 알린다", (await visible(g.getByRole("heading", { name: `냇물 둥지 ${tag}` }))) && (await visible(g.getByText("Google 계정을 이었어요. 다음부터 Google 계정으로 들어와요"))));
await g.getByRole("button", { name: "둥지 설정" }).click();
const gset = g.getByRole("dialog", { name: "둥지 설정" });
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
      `${name}${dark ? "(밤)" : ""}: 가로로 넘치지 않고 네이버·Google 단추가 서고, Google 은 ${dark ? "짙은" : "흰"} 바탕`,
      !m.over && m.naver >= 44 && m.google >= 44 && m.googleBg === (dark ? "rgb(19, 19, 20)" : "rgb(255, 255, 255)"),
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
