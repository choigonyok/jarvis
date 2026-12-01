// 토스페이먼츠 결제창(worker/pay.ts 의 /pay/*, src/pages/checkout.tsx)의 시험. 진짜 토스 대신 이 시험이 가짜 토스 API 를 띄우고
// (승인·결제 조회, 카드 거절·이미 승인됨·잠시 실패를 paymentKey 의 앞머리로 고른다), 브라우저에서는 js.tosspayments.com 의 SDK 를
// 가짜로 바꿔 결제창 대신 successUrl·failUrl 로 바로 돌려보낸다. 그래서 주문 → 돌아오기 → 서버 승인 → 별, 그리고 jarvis 안(프레임)에서
// 새 창으로 결제하고 돌아오는 길까지 본다.
//
// Worker 는 모든 시험 둥지에 토스 테스트 키를 켜고 가짜 토스로 보내게 띄운다(.dev.vars 의 TEST_PASSWORD_AUTH=1 과 함께).
// 결제창 키(ck)와 결제위젯 키(gck) 두 갈래를 따로 띄워 두 번 돌린다(어느 갈래인지는 주문의 kind 로 안다):
//   npx wrangler dev --port 8815 --ip 127.0.0.1 --persist-to .wrangler-test --var 'PAY_TEST_COUPLES:*' \
//     --var TOSS_CLIENT_KEY:test_ck_e2e_client --var TOSS_SECRET_KEY:test_sk_e2e_secret --var TOSS_TEST_ORIGIN:http://127.0.0.1:8819
//   (결제위젯: --var TOSS_CLIENT_KEY:test_gck_e2e_client --var TOSS_SECRET_KEY:test_gsk_e2e_secret)
//   node --experimental-sqlite e2e/toss.mjs [http://localhost:8815] [.wrangler-test] [chromium|webkit] [촬영 폴더]
// 주소는 localhost 로 준다: 프레임 시험의 바깥 페이지(localhost:8820)와 같은 사이트여야 프레임 안에 로그인 쿠키가 간다.

import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://localhost:8815";
const PERSIST = process.argv[3] ?? ".wrangler-test";
const ENGINE = process.argv[4] ?? "chromium";
const SHOTS = process.argv[5] ?? null;
const FAKE_PORT = 8819;
const HOST_PORT = 8820;
const SECRETS = ["test_sk_e2e_secret", "test_gsk_e2e_secret"];
const CLIENTS = ["test_ck_e2e_client", "test_gck_e2e_client"];

const d1dir = join(PERSIST, "v3/d1/miniflare-D1DatabaseObject");
const db = new DatabaseSync(join(d1dir, readdirSync(d1dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")));
const sql = (q, ...args) => db.prepare(q).run(...args);
const one = (q, ...args) => db.prepare(q).get(...args);
sql("DELETE FROM claims WHERE kind = 'signup'");

let failed = 0;
let passed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${JSON.stringify(detail).slice(0, 400)}` : ""}`);
}

// ── 가짜 토스 API ──
const fake = { calls: [], done: new Map(), authed: new Map(), busy: new Set() };
const tossPayment = (paymentKey, orderId, amount, status = "DONE") => ({ paymentKey, orderId, totalAmount: amount, status, method: "카드", type: "NORMAL", approvedAt: new Date().toISOString() });
const tossServer = createServer(async (req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  let raw = "";
  for await (const ch of req) raw += ch;
  const body = raw ? JSON.parse(raw) : null;
  const url = new URL(req.url, "http://fake");
  fake.calls.push({ method: req.method, path: url.pathname, body, auth: req.headers.authorization });
  if (!SECRETS.some((k) => req.headers.authorization === `Basic ${Buffer.from(`${k}:`).toString("base64")}`))
    return send(401, { code: "UNAUTHORIZED_KEY", message: "인증되지 않은 시크릿 키 혹은 클라이언트 키 입니다." });
  let m;
  if (req.method === "POST" && url.pathname === "/v1/payments/confirm") {
    const { paymentKey, orderId, amount } = body;
    if (fake.done.has(paymentKey)) return send(400, { code: "ALREADY_PROCESSED_PAYMENT", message: "이미 처리된 결제 입니다." });
    if (paymentKey.startsWith("pk_reject_")) return send(403, { code: "REJECT_CARD_PAYMENT", message: "한도초과 혹은 잔액부족으로 결제에 실패했습니다." });
    if (paymentKey.startsWith("pk_busy_") && !fake.busy.has(paymentKey)) {
      fake.busy.add(paymentKey);
      fake.authed.set(orderId, { paymentKey, amount });
      return send(500, { code: "FAILED_INTERNAL_SYSTEM_PROCESSING", message: "내부 시스템 처리 작업이 실패했습니다. 잠시 후 다시 시도해주세요." });
    }
    const p = tossPayment(paymentKey, orderId, amount);
    fake.done.set(paymentKey, p);
    fake.authed.delete(orderId);
    return send(200, p);
  }
  if (req.method === "GET" && (m = url.pathname.match(/^\/v1\/payments\/orders\/(.+)$/))) {
    const orderId = decodeURIComponent(m[1]);
    const done = [...fake.done.values()].find((p) => p.orderId === orderId);
    if (done) return send(200, done);
    const a = fake.authed.get(orderId);
    if (a) return send(200, tossPayment(a.paymentKey, orderId, a.amount, "IN_PROGRESS"));
    return send(404, { code: "NOT_FOUND_PAYMENT", message: "존재하지 않는 결제 정보 입니다." });
  }
  if (req.method === "GET" && (m = url.pathname.match(/^\/v1\/payments\/(.+)$/))) {
    const key = decodeURIComponent(m[1]);
    const p = fake.done.get(key);
    if (p) return send(200, p);
    const authed = [...fake.authed.entries()].find(([, a]) => a.paymentKey === key);
    if (authed) return send(200, tossPayment(key, authed[0], authed[1].amount, "IN_PROGRESS"));
    return send(404, { code: "NOT_FOUND_PAYMENT", message: "존재하지 않는 결제 정보 입니다." });
  }
  send(404, { code: "NOT_FOUND", message: "없는 경로" });
});
await new Promise((resolve) => tossServer.listen(FAKE_PORT, "127.0.0.1", resolve));
const confirms = () => fake.calls.filter((c) => c.path === "/v1/payments/confirm").length;

// ── 블라썸 손님 ──
async function pbkdf2(login, pw) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(`dungji:v1:${login}`), iterations: 600_000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
class Client {
  constructor() {
    this.cookie = "";
  }
  async req(method, path, body, headers = { "x-dungji": "1" }) {
    const res = await fetch(BASE + "/api" + path, {
      method,
      redirect: "manual",
      headers: { "content-type": "application/json", cookie: this.cookie, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0];
    return { status: res.status, location: res.headers.get("location"), ...(await res.json().catch(() => null)) };
  }
  get = (p) => this.req("GET", p);
  post = (p, b = {}) => this.req("POST", p, b);
}
const stamp = Date.now().toString(36).slice(-5);
async function signup(c, login, name, extra) {
  const r = await c.post("/auth/signup", { login: `${login}_${stamp}`, name, pw: await pbkdf2(`${login}_${stamp}`, "pw-12345"), ...extra });
  return r.me;
}
const sky = new Client();
const sea = new Client();
const anon = new Client();
const meSky = await signup(sky, "sky", "하늘", { mode: "create", homeName: `숲속 둥지 ${stamp}` });
const slug = meSky.home;
const first = await sky.get(`/homes/${slug}`);
await signup(sea, "sea", "바다", { mode: "join", invite: first.home.invite });
const starsOf = async () => (await sky.get("/stars")).stars.stars;
const status = (id) => one("SELECT status FROM charges WHERE id = ?", id)?.status;
const charge = async (pack = "pack_30") => (await sky.post("/stars/charge", { pack })).charge;
const back = (q) => anon.get(`/pay/toss/success?${new URLSearchParams(q)}`);

// ── 켜져 있나·주문 ──
let v = (await sky.get("/stars")).stars;
check("시험 둥지에 토스 테스트 키: 충전할 수 있고 토스 결제창, 돈은 나가지 않는다", v.payments === true && v.test === true && v.via === "toss", v);
const c1 = await charge();
const KIND = c1.kind;
const CLIENT = KIND === "widget" ? CLIENTS[1] : CLIENTS[0];
console.log(`(토스 키: ${KIND === "widget" ? "결제위젯 gck" : "결제창 ck"})`);
check("주문: 토스를 여는 클라이언트 키·갈래와 주문 이름", c1.via === "toss" && c1.test === true && (KIND === "window" || KIND === "widget") && c1.clientKey === CLIENT && c1.orderName === "블라썸 별 30개" && c1.won === 3300, c1);
let r = await anon.get(`/pay/${c1.id}`);
check("결제 페이지는 로그인 없이 주문 번호로 읽는다(돌아갈 곳은 주인에게만)", r.status === 200 && r.pay.status === "ready" && r.pay.clientKey === CLIENT && r.pay.kind === KIND && r.pay.back === null, r);
r = await sky.get(`/pay/${c1.id}`);
check("주문한 사람이 보면 돌아갈 곳은 그 블라썸의 별 칸", r.pay.back === `/h/${encodeURIComponent(slug)}?tab=stars`, r.pay);
check("시크릿 키는 어디에도 나가지 않는다", !/test_g?sk_/.test(JSON.stringify([c1, r])));

// ── 돌아오기: 금액 대조 → 승인 → 별 ──
r = await back({ paymentKey: `pk_ok_${c1.id}`, orderId: c1.id, amount: "3300" });
const conf = fake.calls.at(-1);
check("돌아오면 결제 페이지로", r.status === 302 && r.location === `/pay/${c1.id}`, r);
check(
  "서버가 시크릿 키로 승인 API 를 부른다(주문 번호·금액은 주문의 것)",
  conf?.path === "/v1/payments/confirm" && conf.body.orderId === c1.id && conf.body.amount === 3300 && conf.body.paymentKey === `pk_ok_${c1.id}`,
  conf,
);
check("승인되면 별 30, 주문은 paid 이고 거래 번호가 남는다", (await starsOf()) === 30 && status(c1.id) === "paid" && one("SELECT ref FROM charges WHERE id = ?", c1.id).ref === `pk_ok_${c1.id}`);
check("별 내역에 '토스 테스트 충전'", (await sky.get("/stars")).stars.history[0]?.reason === "토스 테스트 충전");
let n = confirms();
r = await back({ paymentKey: `pk_ok_${c1.id}`, orderId: c1.id, amount: "3300" });
check("같은 주소로 다시 와도 별은 한 번(토스에 다시 묻지도 않는다)", r.location === `/pay/${c1.id}` && confirms() === n && (await starsOf()) === 30, r);
r = await back({ paymentKey: `pk_ok_${c1.id}`, orderId: c1.id, amount: "3300", w: "1" });
check("새 창 표시(w)는 돌아가는 주소에 남는다", r.location === `/pay/${c1.id}?w=1`, r);

const c2 = await charge();
n = confirms();
r = await back({ paymentKey: `pk_ok_${c2.id}`, orderId: c2.id, amount: "1" });
check("돌아온 금액이 주문과 다르면 승인하지 않고 주문을 거둔다", r.location?.includes("code=bad_amount") && confirms() === n && status(c2.id) === "failed" && (await starsOf()) === 30, r);

const c3 = await charge();
r = await back({ paymentKey: `pk_reject_${c3.id}`, orderId: c3.id, amount: "3300" });
check(
  "카드가 거절되면 토스의 까닭을 들고 결제 페이지로, 주문은 failed",
  r.location?.includes("code=REJECT_CARD_PAYMENT") && decodeURIComponent(r.location).includes("한도초과") && status(c3.id) === "failed" && (await starsOf()) === 30,
  r,
);

const c4 = await charge();
fake.done.set(`pk_pre_${c4.id}`, tossPayment(`pk_pre_${c4.id}`, c4.id, 3300));
r = await back({ paymentKey: `pk_pre_${c4.id}`, orderId: c4.id, amount: "3300" });
check("이미 승인된 결제(우리 쪽 기록만 못 했다)는 조회해서 마저 끝낸다", r.location === `/pay/${c4.id}` && status(c4.id) === "paid" && (await starsOf()) === 60, r);

const c5 = await charge();
r = await back({ paymentKey: `pk_busy_${c5.id}`, orderId: c5.id, amount: "3300" });
check(
  "토스가 잠시 답하지 못하면 주문을 ready 로 두고 거래 번호를 적어 둔다",
  r.location?.includes("code=FAILED_INTERNAL_SYSTEM_PROCESSING") && status(c5.id) === "ready" && one("SELECT ref FROM charges WHERE id = ?", c5.id).ref === `pk_busy_${c5.id}` && (await starsOf()) === 60,
  r,
);
r = await anon.post(`/pay/${c5.id}/check`);
check("다시 확인하면 적어 둔 거래 번호로 토스에 물어 인증된 결제를 마저 승인한다(로그인 없이)", r.status === 200 && r.pay.status === "paid" && (await starsOf()) === 90, r);
if (KIND === "window") {
  // 거래 번호를 모르는(돌아오는 길이 아예 끊긴) 주문: 결제창 키는 주문 번호로 물을 수 있다
  const c7 = await charge();
  fake.authed.set(c7.id, { paymentKey: `pk_lost_${c7.id}`, amount: 3300 });
  r = await anon.post(`/pay/${c7.id}/check`);
  check("돌아오는 길이 끊긴 결제도 주문 번호로 물어 마저 승인한다(결제창 키)", r.pay.status === "paid" && (await starsOf()) === 120, r.pay);
}
r = await anon.req("POST", `/pay/${c5.id}/check`, {}, {});
check("확인하기도 화면의 머리글이 있어야", r.status === 403, r);

const c6 = await charge();
r = await anon.get(`/pay/toss/fail?${new URLSearchParams({ charge: c6.id, code: "PAY_PROCESS_CANCELED", message: "사용자가 결제를 취소하였습니다" })}`);
check("결제창을 닫으면(failUrl) 주문을 거두고 결제 페이지로", r.location?.startsWith(`/pay/${c6.id}?code=PAY_PROCESS_CANCELED`) && status(c6.id) === "failed", r);
r = await anon.post(`/pay/${c6.id}/check`);
check("거둔 주문은 확인해도 그대로", r.pay.status === "failed" && r.pay.clientKey === null, r.pay);

r = await back({ paymentKey: "pk_ok_x", orderId: "nope_order", amount: "3300" });
check("없는 주문으로 돌아오면 그렇다고", r.location === "/pay/nope_order?code=no_charge", r);
check("없는 주문은 읽지 못한다", (await anon.get("/pay/nope_order")).status === 404);
r = await sky.post(`/stars/charge/${c1.id}/pay`);
check("블라썸 안의 시험 결제창 길은 토스 주문을 받지 않는다", r.status === 409 && r.error === "not_test", r);
check("상대의 별은 그대로(별은 사람마다)", (await sea.get("/stars")).stars.stars === 0);

// ── 화면 ──
const { chromium, webkit } = await import("playwright-core");
const browser = await (ENGINE === "webkit" ? webkit : chromium).launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const SEEN_JOINED = () => {
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    return typeof key === "string" && key.startsWith("dungji:joined:") ? "1" : get.call(this, key);
  };
};
/**
 * 가짜 SDK: 결제창 대신 바로 돌려보낸다. 무엇을 할지는 localStorage 의 e2e:toss(ok·cancel). 결제창(payment)과
 * 결제위젯(widgets: 금액을 먼저 정해야 결제 수단을 그린다)을 함께 흉내 내고, 부른 값은 e2e:tossReq 에 남긴다.
 */
const FAKE_SDK = `(function () {
  function back(req, value) {
    var mode = localStorage.getItem("e2e:toss") || "ok";
    var u = new URL(mode === "cancel" ? req.failUrl : req.successUrl);
    if (mode === "cancel") { u.searchParams.set("code", "PAY_PROCESS_CANCELED"); u.searchParams.set("message", "사용자가 결제를 취소하였습니다"); }
    else { u.searchParams.set("paymentKey", "pk_ok_" + req.orderId); u.searchParams.set("orderId", req.orderId); u.searchParams.set("amount", String(value)); u.searchParams.set("paymentType", "NORMAL"); }
    setTimeout(function () { location.href = u.toString(); }, 30);
    return new Promise(function () {});
  }
  function TossPayments(clientKey) {
    return {
      payment: function (o) { return { requestPayment: function (req) {
        localStorage.setItem("e2e:tossReq", JSON.stringify({ via: "payment", clientKey: clientKey, customerKey: o.customerKey, req: req }));
        return back(req, req.amount.value);
      } }; },
      widgets: function (o) {
        var amount = null;
        return {
          setAmount: function (a) { amount = a; return Promise.resolve(); },
          renderPaymentMethods: function (r) {
            if (!amount) return Promise.reject(new Error("금액을 먼저 정해야 해요"));
            document.querySelector(r.selector).innerHTML = '<p style="margin:0;padding:16px;color:#333">가짜 토스 · 카드</p>';
            return Promise.resolve({ on: function () {} });
          },
          renderAgreement: function (r) {
            document.querySelector(r.selector).innerHTML = '<p style="margin:0;padding:0 16px 16px;color:#333">가짜 토스 · 약관 동의</p>';
            return Promise.resolve({ on: function () {} });
          },
          requestPayment: function (req) {
            localStorage.setItem("e2e:tossReq", JSON.stringify({ via: "widgets", clientKey: clientKey, customerKey: o.customerKey, amount: amount, req: req }));
            return back(req, amount.value);
          },
        };
      },
    };
  }
  TossPayments.ANONYMOUS = "@@ANONYMOUS";
  window.TossPayments = TossPayments;
})();`;
const host = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>jarvis</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style><iframe src="${BASE}/h/${encodeURIComponent(slug)}?tab=stars" allow="microphone"></iframe>`);
});
await new Promise((resolve) => host.listen(HOST_PORT, "localhost", resolve));
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

async function newContext(size, dark, phone) {
  // 서비스 워커(public/sw.js)를 막는다: 웹킷은 서비스 워커가 맡은 페이지의 요청을 가로채지 못해 진짜 SDK 를 받는다.
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light", hasTouch: phone, isMobile: ENGINE !== "webkit" && phone, serviceWorkers: "block" });
  const [name, value] = sky.cookie.split("=");
  await ctx.addCookies([{ name, value, url: BASE }]);
  await ctx.addInitScript(SEEN_JOINED);
  await ctx.route("https://js.tosspayments.com/**", (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: FAKE_SDK }));
  return ctx;
}
const settled = (loc) => loc.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
const small = (loc) => loc.evaluate((el) => [...el.querySelectorAll("button, a")].filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent));

/**
 * 별 칸의 충전에서 결제를 요청하기까지: 결제창 키는 확인 창의 결제하기가 그 자리에서 결제창을, 결제위젯 키는 결제 페이지로 가서
 * 결제 수단을 그린 뒤 결제하기. look 이면 그 화면을 살피고 찍는다.
 */
async function payFrom(page, label, look) {
  await page.getByRole("button", { name: /별 30개 3,300원에 충전/ }).click();
  if (KIND === "window") {
    const dialog = page.getByRole("dialog", { name: "별 충전" });
    await dialog.waitFor({ timeout: 5_000 });
    await settled(dialog);
    if (look) {
      const text = await dialog.innerText();
      check(`${label}: 결제 전 확인 - 무엇·얼마·테스트라는 것`, text.includes("3,300원") && text.includes("테스트 · 돈이 나가지 않아요") && text.includes("토스페이먼츠"), text);
      check(`${label}: 확인 창 단추는 44px 이상`, (await small(dialog)).length === 0, await small(dialog));
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `toss-confirm-${label}-${ENGINE}.png`) });
    }
    await dialog.getByRole("button", { name: "3,300원 결제하기" }).click();
  } else {
    await page.waitForURL(/\/pay\/[a-z0-9]+$/, { timeout: 10_000 });
    const pay = page.getByRole("button", { name: "3,300원 결제하기" });
    await pay.waitFor({ timeout: 10_000 }); // 결제 수단을 다 그린 뒤에 이 이름이 된다
    if (look) {
      const text = await page.locator("main").innerText();
      check(`${label}: 결제위젯 - 결제 페이지에 무엇·얼마·테스트, 토스가 그린 결제 수단·약관`, text.includes("3,300원") && text.includes("테스트 · 돈이 나가지 않아요") && text.includes("가짜 토스 · 카드") && text.includes("가짜 토스 · 약관 동의"), text);
      check(`${label}: 결제 페이지 단추는 44px 이상(결제 전)`, (await small(page.locator("main"))).length === 0, await small(page.locator("main")));
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `toss-widget-${label}-${ENGINE}.png`) });
    }
    await pay.click();
  }
}

for (const [label, size, dark, phone] of [
  ["phone", { width: 393, height: 852 }, false, true],
  ["wide", { width: 1400, height: 900 }, true, false],
]) {
  const ctx = await newContext(size, dark, phone);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/h/${encodeURIComponent(slug)}?tab=stars`);
  await page.getByText("내 별", { exact: true }).waitFor({ timeout: 20_000 });
  const before = await starsOf();
  check(`${label}: 별 칸에 토스 테스트 결제 안내`, await page.getByText("토스페이먼츠 결제창이 뜨고", { exact: false }).isVisible());

  // 결제하기 → 토스 → 돌아오기 → 별
  await payFrom(page, label, true);
  await page.getByRole("heading", { name: "별 30개를 받았어요" }).waitFor({ timeout: 10_000 });
  const paidId = page.url().split("/pay/")[1]?.split("?")[0];
  const req = await page.evaluate(() => JSON.parse(localStorage.getItem("e2e:tossReq") ?? "null"));
  check(`${label}: 토스가 돌려보내면 서버가 승인하고 결제 페이지가 받은 별을 말한다`, (await starsOf()) === before + 30);
  check(`${label}: 결제 페이지 단추는 44px 이상`, (await small(page.locator("main"))).length === 0, await small(page.locator("main")));
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `toss-paid-${label}-${ENGINE}.png`) });
  const same =
    req?.clientKey === CLIENT &&
    req.customerKey === "@@ANONYMOUS" &&
    req.req.orderId === paidId &&
    req.req.orderName === "블라썸 별 30개" &&
    req.req.successUrl === `${BASE}/api/pay/toss/success` &&
    req.req.failUrl === `${BASE}/api/pay/toss/fail?charge=${paidId}`;
  check(
    `${label}: SDK 를 부른 값(클라이언트 키·익명 손님·주문 번호·돌아올 곳, ${KIND === "window" ? "결제창: 카드·원화 3,300" : "결제위젯: 금액 원화 3,300"})`,
    same &&
      (KIND === "window"
        ? req.via === "payment" && req.req.method === "CARD" && req.req.amount.currency === "KRW" && req.req.amount.value === 3300
        : req.via === "widgets" && req.amount.currency === "KRW" && req.amount.value === 3300),
    req,
  );
  await page.getByRole("button", { name: "블라썸으로 돌아가기" }).click();
  await page.waitForURL(/\/h\/.+\?tab=stars/, { timeout: 10_000 });
  await page.getByText("내 별", { exact: true }).waitFor({ timeout: 10_000 });
  check(`${label}: 블라썸의 별 칸으로 돌아가면 내 별이 늘어 있다`, await page.getByText(String(before + 30), { exact: true }).first().isVisible());

  // 결제창을 닫았다
  await page.evaluate(() => localStorage.setItem("e2e:toss", "cancel"));
  await payFrom(page, label, false);
  await page.getByRole("heading", { name: "결제하지 못했어요" }).waitFor({ timeout: 10_000 });
  check(`${label}: 결제창을 닫으면 그만뒀다고 하고 별은 그대로`, (await page.locator("main").innerText()).includes("결제를 그만뒀어요.") && (await starsOf()) === before + 30);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `toss-cancel-${label}-${ENGINE}.png`) });
  await page.evaluate(() => localStorage.removeItem("e2e:toss"));
  await page.getByRole("button", { name: "블라썸으로 돌아가기" }).click();
  await page.waitForURL(/\/h\/.+\?tab=stars/, { timeout: 10_000 });

  if (KIND === "window") {
    // 그만두기는 주문을 거둔다
    const dialog = page.getByRole("dialog", { name: "별 충전" });
    await page.getByRole("button", { name: /별 30개 3,300원에 충전/ }).click();
    await dialog.waitFor({ timeout: 5_000 });
    await dialog.getByRole("button", { name: "그만두기" }).click();
    await dialog.waitFor({ state: "detached", timeout: 5_000 });
    let last;
    for (let i = 0; i < 30 && (last = one("SELECT status FROM charges WHERE user_id = ? ORDER BY at DESC LIMIT 1", meSky.id)).status === "ready"; i++) await new Promise((res) => setTimeout(res, 100));
    check(`${label}: 그만두기는 주문을 거둔다`, last.status === "failed", last);
  } else {
    // 결제 페이지에서 결제하지 않고 돌아가도 별은 그대로
    await page.getByRole("button", { name: /별 30개 3,300원에 충전/ }).click();
    await page.waitForURL(/\/pay\/[a-z0-9]+$/, { timeout: 10_000 });
    await page.getByRole("button", { name: "3,300원 결제하기" }).waitFor({ timeout: 10_000 });
    await page.getByRole("button", { name: "블라썸으로 돌아가기" }).click();
    await page.waitForURL(/\/h\/.+\?tab=stars/, { timeout: 10_000 });
    check(`${label}: 결제위젯 - 결제하지 않고 블라썸으로 돌아가면 별은 그대로`, (await starsOf()) === before + 30);
  }
  check(`${label}: 화면 오류 없음`, errors.length === 0, errors);
  await ctx.close();
}

// jarvis 안(프레임): 결제 페이지를 새 창으로 열고, 돌아오면 별이 들어왔다고 알린다
{
  const ctx = await newContext({ width: 393, height: 852 }, false, true);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${HOST_PORT}/`);
  const frame = page.frameLocator("iframe");
  await frame.getByText("내 별", { exact: true }).waitFor({ timeout: 20_000 });
  const before = await starsOf();
  await frame.getByRole("button", { name: /별 30개 3,300원에 충전/ }).click();
  const dialog = frame.getByRole("dialog", { name: "별 충전" });
  await dialog.waitFor({ timeout: 5_000 });
  await settled(dialog);
  check("jarvis 안: 결제는 새 창에서 한다고 말하고 '결제 창 열기'", (await dialog.innerText()).includes("새 창의 토스페이먼츠 결제창") && (await dialog.getByRole("link", { name: "결제 창 열기" }).isVisible()));
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `toss-frame-confirm-${ENGINE}.png`) });
  const [win] = await Promise.all([ctx.waitForEvent("page"), dialog.getByRole("link", { name: "결제 창 열기" }).click()]);
  await win.waitForLoadState();
  check("jarvis 안: 새 창은 결제 페이지(w=1)", /\/pay\/[a-z0-9]+\?w=1$/.test(win.url()), win.url());
  await win.getByRole("button", { name: "3,300원 결제하기" }).waitFor({ timeout: 10_000 });
  if (SHOTS) await win.screenshot({ path: join(SHOTS, `toss-window-ready-${ENGINE}.png`) });
  await win.getByRole("button", { name: "3,300원 결제하기" }).click();
  await win.getByRole("heading", { name: "별 30개를 받았어요" }).waitFor({ timeout: 10_000 });
  check("jarvis 안: 새 창은 '닫아도 돼요'라고 하고 돌아가기 단추는 없다", (await win.locator("main").innerText()).includes("이 창은 닫아도 돼요") && (await win.getByRole("button", { name: "블라썸으로 돌아가기" }).count()) === 0);
  if (SHOTS) await win.screenshot({ path: join(SHOTS, `toss-window-paid-${ENGINE}.png`) });
  check("jarvis 안: 별은 한 번 들어왔다", (await starsOf()) === before + 30);
  await win.close();
  await page.bringToFront();
  await page.frames()[1].evaluate(() => window.dispatchEvent(new Event("focus")));
  await frame.getByText("별 30개를 받았어요.").waitFor({ timeout: 10_000 });
  await dialog.waitFor({ state: "detached", timeout: 5_000 });
  check("jarvis 안: 돌아오면 서버에 다시 물어 알리고 확인 창을 닫는다", true);
  check("jarvis 안: 별 칸의 내 별도 바로 바뀐다", await frame.getByText(String(before + 30), { exact: true }).first().isVisible());
  check("jarvis 안: 화면 오류 없음", errors.length === 0, errors);
  await ctx.close();
}
await browser.close();
host.close();
tossServer.close();

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
