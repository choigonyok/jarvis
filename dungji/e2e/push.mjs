// 이 기기로 알림 받기(웹 푸시)의 서버 쪽을 실제 Worker 런타임에서 본다(worker/push.ts): 구독 맡기기·확인·끄기, 기기 다섯 대,
// 다른 사람에게 옮기기, 나가면 그 로그인의 구독 지우기, 서비스 워커 파일. 그리고 상대가 한 일·기념일·찜이 웹 푸시를 켠 사람에게는
// 웹 푸시로만, 켜지 않은 jarvis 사람에게는 jarvis 로 가는지.
//
// jarvis 게이트웨이 자리에는 tell 을 받아 찍기만 하는 가짜를 함께 띄운다(e2e/tell.mjs 와 같은 꼴, 한 포트). 웹 푸시는 .invalid 주소
// (어디에도 닿지 않는 이름)로 보내므로 실제로 나가는 알림은 없고, Worker 로그의 '웹 푸시를 보내지 못했습니다'에 찍힌 주소로
// 보내려 한 곳을 센다. 암호화·서명이 맞는지는 tests/push.test.ts 가 본다.
//
//   npm run build && node e2e/push.mjs [포트, 기본 8793]

import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = Number(process.argv[2] ?? 8793);
const BASE = `http://127.0.0.1:${PORT}`;
const PERSIST = ".wrangler-push";
const GRACE = 1500;
const SSO_SECRET = "local-test-secret-for-dungji";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64url = (bytes) => Buffer.from(bytes).toString("base64url");

let failed = 0;
let passed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${JSON.stringify(detail)}` : ""}`);
}

// ── 서버 열쇠(scripts/vapid-keys.mjs 와 같은 꼴), 가짜 게이트웨이, Worker ──
const vapid = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const VAPID_PUBLIC = b64url(new Uint8Array(await crypto.subtle.exportKey("raw", vapid.publicKey)));
const VAPID_PRIVATE = (await crypto.subtle.exportKey("jwk", vapid.privateKey)).d;

const fake = mkdtempSync(join(tmpdir(), "dungji-push-"));
writeFileSync(join(fake, "wrangler.jsonc"), JSON.stringify({ name: "jarvis-be", main: "fake.mjs", compatibility_date: "2025-09-01" }));
writeFileSync(
  join(fake, "fake.mjs"),
  `import { WorkerEntrypoint } from "cloudflare:workers";
export class Nest extends WorkerEntrypoint {
  async tell(n) {
    console.log("TOLD " + JSON.stringify(n));
    return { ok: true, status: 201 };
  }
}
export default { fetch: () => new Response("가짜 게이트웨이", { status: 404 }) };
`,
);
rmSync(PERSIST, { recursive: true, force: true });
mkdirSync(PERSIST);
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "dungji", "--local", "--persist-to", PERSIST], { stdio: "ignore" });

let log = "";
const vars = { TELL_AFTER_MS: GRACE, JARVIS_SSO_SECRET: SSO_SECRET, TEST_PASSWORD_AUTH: "1", VAPID_PUBLIC, VAPID_PRIVATE };
const dev = spawn(
  "npx",
  [
    "wrangler",
    "dev",
    "-c",
    "wrangler.jsonc",
    "-c",
    join(fake, "wrangler.jsonc"),
    "--port",
    String(PORT),
    "--ip",
    "127.0.0.1",
    "--persist-to",
    PERSIST,
    ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`]),
  ],
  { detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NO_COLOR: "1" } },
);
dev.stdout.on("data", (b) => (log += b));
dev.stderr.on("data", (b) => (log += b));
function finish(code) {
  try {
    process.kill(-dev.pid, "SIGTERM");
  } catch {
    // 이미 끝났다.
  }
  rmSync(fake, { recursive: true, force: true });
  process.exit(code);
}
process.on("unhandledRejection", (e) => {
  console.log(`FAIL ${e?.stack ?? e}`);
  finish(1);
});
for (let i = 0; ; i++) {
  try {
    if ((await fetch(`${BASE}/api/me`)).ok) break;
  } catch {
    // 아직 뜨는 중
  }
  if (i > 120) {
    console.log(log);
    console.log("Worker 가 뜨지 않았습니다");
    finish(1);
  }
  await sleep(500);
}

class Client {
  constructor(cookie = "") {
    this.cookie = cookie;
  }
  async req(method, path, body, headers = { "x-dungji": "1" }) {
    const res = await fetch(BASE + "/api" + path, {
      method,
      headers: { "content-type": "application/json", cookie: this.cookie, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0];
    const json = await res.json().catch(() => null);
    return { status: res.status, ...json };
  }
  get = (p) => this.req("GET", p);
  post = (p, b = {}) => this.req("POST", p, b);
  put = (p, b = {}) => this.req("PUT", p, b);
  patch = (p, b = {}) => this.req("PATCH", p, b);
  del = (p, b) => this.req("DELETE", p, b);
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
/** 콘솔이 만드는 것과 같은 1분짜리 입장권(web/src/app/api/nest/ticket) */
async function ticket(who) {
  const exp = Math.floor(Date.now() / 1000) + 60;
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SSO_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`dungji:${who}:${exp}:${nonce}`)));
  return `v1.${who}.${exp}.${nonce}.${sig}`;
}
async function enter(who) {
  const res = await fetch(`${BASE}/api/sso/jarvis?ticket=${encodeURIComponent(await ticket(who))}`, { redirect: "manual" });
  return new Client((res.headers.get("set-cookie") ?? "").split(";")[0]);
}
const stamp = Date.now().toString(36).slice(-5);
let made = 0;
/** 아이디·비밀번호 시험 계정(TEST_PASSWORD_AUTH): 새 둥지를 짓거나 초대 코드로 들어간다. */
async function signup(name, invite) {
  const c = new Client();
  const pw = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${name}-${made}`)));
  const r = await c.post("/auth/signup", { login: `push_${stamp}_${made++}`, name, pw, ...(invite ? { mode: "join", invite } : { mode: "create", homeName: `${name}네` }) });
  if (r.status !== 200) throw new Error(`가입하지 못했다: ${JSON.stringify(r)}`);
  return c;
}

/** 기기 하나의 구독(열쇠는 진짜 P-256, 알림 주소는 닿지 않는 .invalid) */
let devices = 0;
async function device(host) {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const p256dh = b64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
  return { endpoint: `https://${host}/push/${stamp}-${devices++}`, keys: { p256dh, auth: b64url(crypto.getRandomValues(new Uint8Array(16))) } };
}

const toldAll = () => [...log.matchAll(/TOLD (\{.*\})/g)].map((m) => JSON.parse(m[1]));
/** 로그에서 그 주소로 웹 푸시를 보내려 한 수 */
const tried = (host) => log.split(host).length - 1;
/** 지금부터 새로 간 jarvis 알림과, 주소마다 새로 보내려 한 웹 푸시를 세는 눈금 */
function mark(hosts) {
  const told0 = toldAll().length;
  const before = Object.fromEntries(hosts.map((h) => [h, tried(h)]));
  return () => ({ told: toldAll().slice(told0), pushed: Object.fromEntries(hosts.map((h) => [h, tried(h) - before[h]])) });
}
/**
 * 기다릴 것이 다 오거나 ms 가 지날 때까지 기다리고, 조금 더 기다려 더 오는 것이 없나 본다. 닿지 않는 주소로 보내는 웹 푸시는
 * 실패하기까지 시간이 걸리고, 아침 알림은 사람마다 차례로 보내서 넉넉히 기다린다.
 */
async function settle(now, done, ms = 30_000) {
  const end = Date.now() + ms;
  while (Date.now() < end && !done(now())) await sleep(200);
  await sleep(1500);
  return now();
}
const never = () => false;
const dayOf = (ms) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const today = dayOf(Date.now());
// wrangler dev 의 로컬 예약 길로 cron 을 한 번 부른다(e2e/tell.mjs 와 같다).
const cron = () => fetch(`${BASE}/cdn-cgi/local/scheduled?cron=${encodeURIComponent("0 0 * * *")}`);
const onOf = async (c, d) => (await c.post("/push/check", { endpoint: d.endpoint })).on;

// ── 서비스 워커와 서버 열쇠 ──
const sw = await fetch(`${BASE}/sw.js`);
const swText = await sw.text();
check("서비스 워커가 /sw.js 에 있다", sw.ok && /javascript/.test(sw.headers.get("content-type") ?? "") && swText.includes("showNotification"), [sw.status, sw.headers.get("content-type")]);
check("서버 열쇠는 로그인 없이 받는다", (await new Client().get("/push/key")).key === VAPID_PUBLIC);

// ── 구독 맡기기·확인·끄기(혼자 사는 시험 계정: 알림이 갈 일이 없다) ──
const SOLO = "solo.push.invalid";
const HELLO = "hello.push.invalid";
const FIVE = "five.push.invalid";
const solo = await signup("하늘");
const other = await signup("바다");
const d1 = await device(SOLO);
let m = mark([SOLO]);
check("로그인하지 않으면 맡기지 못한다", (await new Client().post("/push", d1)).status === 401);
check("우리 화면의 머리글이 없으면 맡기지 못한다", (await solo.req("POST", "/push", d1, {})).status === 403);
check("http 알림 주소는 받지 않는다", (await solo.post("/push", { ...d1, endpoint: d1.endpoint.replace("https:", "http:") })).error === "bad_push");
check("곡선 위의 점이 아닌 열쇠는 받지 않는다", (await solo.post("/push", { ...d1, keys: { ...d1.keys, p256dh: b64url(new Uint8Array(65).fill(4)) } })).error === "bad_push");
check("인증 비밀이 16바이트가 아니면 받지 않는다", (await solo.post("/push", { ...d1, keys: { ...d1.keys, auth: "AAAA" } })).error === "bad_push");
check("구독을 맡긴다", (await solo.post("/push", d1)).ok === true);
check("이 기기는 켜져 있다", (await onOf(solo, d1)) === true);
check("다른 사람에게는 이 기기가 꺼져 있다", (await onOf(other, d1)) === false);
check("같은 구독을 다시 맡겨도 하나", (await solo.post("/push", d1)).ok === true && (await onOf(solo, d1)) === true);
let w = await settle(m, never, 2500);
check("확인 알림(hello)을 바라지 않으면 맡길 때 아무것도 보내지 않는다", w.pushed[SOLO] === 0, w);
const hello = await device(HELLO);
m = mark([HELLO]);
await solo.post("/push", { ...hello, hello: true });
w = await settle(m, (x) => x.pushed[HELLO] >= 1, 15_000);
check("켜면 그 기기로 확인 알림 한 통", w.pushed[HELLO] === 1, w);
check("다른 사람은 내 기기를 끄지 못한다", (await other.del("/push", { endpoint: d1.endpoint })).ok === true && (await onOf(solo, d1)) === true);
check("끄면 지운다", (await solo.del("/push", { endpoint: d1.endpoint })).ok === true && (await onOf(solo, d1)) === false);
await solo.del("/push", { endpoint: hello.endpoint });

// 기기 다섯 대: 여섯째를 켜면 가장 오래전에 켠 기기가 빠진다.
const six = [];
for (let i = 0; i < 6; i++) {
  six.push(await device(FIVE));
  await solo.post("/push", six[i]);
  await sleep(5);
}
const states = [];
for (const d of six) states.push(await onOf(solo, d));
check("한 사람의 기기는 다섯 대까지(가장 오래된 것이 빠진다)", JSON.stringify(states) === JSON.stringify([false, true, true, true, true, true]), states);
// 같은 기기(알림 주소)를 다른 사람이 켜면 그 사람에게로 옮긴다.
await other.post("/push", six[5]);
check("같은 기기를 다른 사람이 켜면 그 사람의 것", (await onOf(other, six[5])) === true && (await onOf(solo, six[5])) === false);
// 브라우저가 구독을 바꾸면(서비스 워커) 옛 주소를 지운다.
const renewed = await device(FIVE);
await solo.post("/push", { ...renewed, old: six[4].endpoint });
check("바뀐 구독을 맡기면 옛 알림 주소는 지운다", (await onOf(solo, renewed)) === true && (await onOf(solo, six[4])) === false);

// ── 두 둥지: jarvis 없는 둘(A 만 켠다), jarvis 둘(운영자만 켠다) ──
const plainA = await signup("하늘");
const plainHome = (await plainA.get("/me")).me.home;
const invite = (await plainA.get(`/homes/${plainHome}`)).home.invite;
const plainB = await signup("바다", invite);
check("jarvis 없는 둘이 한 둥지에", (await plainB.get("/me")).me.home === plainHome);
const PLAIN = "plain.push.invalid";
await plainA.post("/push", await device(PLAIN));

const owner = await enter("owner");
const guest = await enter("guest");
await owner.patch("/me", { name: "하늘" });
await guest.patch("/me", { name: "바다" });
const ownerMe = (await owner.get("/me")).me;
const guestMe = (await guest.get("/me")).me;
check("jarvis 둘이 한 둥지에", ownerMe?.home && ownerMe.home === guestMe?.home, { ownerMe, guestMe });
const OWNER = "owner.push.invalid";
const ownerDevice = await device(OWNER);

m = mark([OWNER]);
await owner.put(`/diary/${today}`, { mood: "sun", body: "시험 일기" });
w = await settle(m, (x) => x.told.length >= 1, 15_000);
check(
  "켜지 않은 jarvis 사람(손님)에게는 jarvis 로 그대로(제목·본문·키)",
  w.told.length === 1 && w.told[0].to === "guest" && w.told[0].title === "하늘이 오늘 일기를 썼어요" && w.told[0].body === "블라썸" && /^\S+:\d+$/.test(w.told[0].key) && w.told[0].key.startsWith(`${ownerMe.id}:`),
  w.told,
);
check("운영자가 이 기기로 알림 받기를 켠다", (await owner.post("/push", ownerDevice)).ok === true);

// 기념일(아침 9시 cron): 두 둥지 모두 오늘이 100일. 처음 만난 날을 고친 것은 상대에게 따로 가니 먼저 보내고 센다.
await owner.patch("/home", { since: dayOf(Date.now() - 99 * 86_400_000) });
await plainA.patch("/home", { since: dayOf(Date.now() - 99 * 86_400_000) });
await settle(mark([]), never, GRACE + 2500);
m = mark([OWNER, PLAIN, FIVE]);
await cron();
const annivOf = (x) => x.told.filter((n) => n.title.includes("100일"));
w = await settle(m, (x) => annivOf(x).length >= 1 && x.pushed[OWNER] >= 1 && x.pushed[PLAIN] >= 1);
check("기념일: 켜지 않은 손님은 jarvis 로 한 통(제목·키는 그대로)", annivOf(w).length === 1 && annivOf(w)[0].to === "guest" && annivOf(w)[0].title === "오늘은 둘의 100일이에요" && annivOf(w)[0].key.endsWith(`:${today}:day:guest`), w.told);
check("기념일: 켠 운영자는 jarvis 대신 기기로", w.pushed[OWNER] === 1 && !w.told.some((n) => n.to === "owner"), w);
check("기념일: jarvis 없이 켠 사람도 기기로(혼자 사는 둥지에는 없다)", w.pushed[PLAIN] === 1 && w.pushed[FIVE] === 0, w.pushed);

// 찜(사흘 전): 운영자의 생일이 사흘 뒤면 손님에게, 손님의 생일이 사흘 뒤면 운영자에게, B 의 생일이 사흘 뒤면 A 에게
await owner.patch("/home", { since: dayOf(Date.now() - 40 * 86_400_000) });
await plainA.patch("/home", { since: dayOf(Date.now() - 40 * 86_400_000) });
const in3 = dayOf(Date.now() + 3 * 86_400_000).slice(5);
await owner.put("/me/birthday", { birthday: in3 });
await guest.put("/me/birthday", { birthday: in3 });
await plainB.put("/me/birthday", { birthday: in3 });
await settle(mark([]), never, GRACE + 2500);
m = mark([OWNER, PLAIN]);
await cron();
const wishOf = (x) => x.told.filter((n) => n.title.includes("사흘"));
w = await settle(m, (x) => wishOf(x).length >= 1 && x.pushed[OWNER] >= 1 && x.pushed[PLAIN] >= 1);
check("찜: 켜지 않은 손님은 jarvis 로", wishOf(w).length === 1 && wishOf(w)[0].to === "guest" && wishOf(w)[0].title === "하늘님의 생일이 사흘 남았어요" && w.told.every((n) => !/100일/.test(n.title)), w.told);
check("찜: 켠 운영자와 A 는 기기로", w.pushed[OWNER] === 1 && w.pushed[PLAIN] === 1 && !w.told.some((n) => n.to === "owner"), w);
for (const c of [owner, guest, plainB]) await c.put("/me/birthday", { birthday: null });

// ── 상대가 한 일(Durable Object 의 장부) ──
m = mark([OWNER]);
await guest.put(`/diary/${today}`, { mood: "sun", body: "손님 일기" });
w = await settle(m, (x) => x.pushed[OWNER] >= 1, 20_000);
// 닿지 않는 주소라 이 한 통은 1분 뒤 다시 보낸다: 맨 끝에서 본다.
const failedAt = Date.now();
check("상대가 한 일: 켠 jarvis 사람(운영자)에게는 jarvis 로 보내지 않고 기기로", w.pushed[OWNER] === 1 && !w.told.some((n) => n.to === "owner"), w);
m = mark([PLAIN]);
await plainB.put(`/diary/${today}`, { mood: "sun", body: "바다 일기" });
w = await settle(m, (x) => x.pushed[PLAIN] >= 1, 20_000);
check("상대가 한 일: jarvis 없이 켠 사람의 기기로", w.pushed[PLAIN] === 1 && w.told.length === 0, w);
m = mark([PLAIN]);
await plainA.put(`/diary/${today}`, { mood: "sun", body: "하늘 일기" });
w = await settle(m, never, GRACE + 4000);
check("상대가 한 일: 켜지 않고 jarvis 도 없는 사람에게는 아무 데도 보내지 않는다", w.pushed[PLAIN] === 0 && w.told.length === 0, w);

// ── 나가면 그 로그인으로 켠 기기만 꺼진다(같은 사람의 다른 기기는 그대로) ──
const ownerPhone = await enter("owner");
const phone = await device(OWNER);
await ownerPhone.post("/push", phone);
await owner.post("/auth/logout");
const back = await enter("owner");
check("나간 로그인으로 켠 기기는 꺼진다", (await onOf(back, ownerDevice)) === false);
check("다른 로그인으로 켠 기기는 그대로", (await onOf(back, phone)) === true);
await back.post("/auth/logout");
check("확인한 로그인에 다시 묶여, 그 로그인에서 나가도 꺼진다", (await onOf(await enter("owner"), phone)) === false);

// 기기에 닿지 못한 한 통은 1분 뒤 다시 보낸다(worker/tell.ts 의 RETRY). 그사이 운영자의 기기가 모두 꺼졌으니 jarvis 로 간다.
m = mark([]);
w = await settle(m, (x) => x.told.some((n) => n.to === "owner"), Math.max(5000, failedAt + 80_000 - Date.now()));
const retried = w.told.filter((n) => n.to === "owner");
check("기기가 모두 꺼진 뒤 다시 보내는 한 통은 jarvis 로", retried.length === 1 && retried[0].title === "바다가 오늘 일기를 썼어요" && retried[0].key.startsWith(`${guestMe.id}:`), retried);

console.log(`\n${passed} 통과, ${failed} 실패`);
if (failed) console.log(log.split("\n").filter((l) => /error|TOLD|웹 푸시|host|상대에게/i.test(l)).slice(-60).join("\n"));
finish(failed ? 1 : 0);
