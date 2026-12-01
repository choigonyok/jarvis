// 시험 결제(worker/pay.ts)의 API 시험: 주문 → 결제하기 → 별, 두 번(동시에) 눌러도 별은 한 번, 실패·그만두기, 남의 주문,
// 끝난 주문, 금액이 바뀐 주문, 받은 별로 사기. 그리고 화면: 별 판의 충전 → 시험 결제창 → 결제하기·실패해 보기·Esc.
// 시험 결제를 모든 둥지에 켠 Worker 가 떠 있어야 한다(PAY_TEST_COUPLES=* 는 TEST_PASSWORD_AUTH=1 일 때만 켜진다):
//
//   npx wrangler dev --port 8788 --persist-to .wrangler-test --var 'PAY_TEST_COUPLES:*'
//   node --experimental-sqlite e2e/pay.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]
//
// 결제가 꺼진 Worker(기본)에서는 e2e/more.mjs 가 '준비 중'(503)을 본다.

import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const PERSIST = process.argv[3] ?? ".wrangler-test";
const ENGINE = process.argv[4] ?? "chromium";
const SHOTS = process.argv[5] ?? null;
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

async function pbkdf2(login, pw) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(`dungji:v1:${login}`), iterations: 600_000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

class Client {
  constructor() {
    this.cookie = "";
  }
  async req(method, path, body) {
    const res = await fetch(BASE + "/api" + path, {
      method,
      headers: { "content-type": "application/json", "x-dungji": "1", cookie: this.cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0];
    return { status: res.status, ...(await res.json().catch(() => null)) };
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
const meSky = await signup(sky, "sky", "하늘", { mode: "create", homeName: `숲속 둥지 ${stamp}` });
const slug = meSky.home;
const first = await sky.get(`/homes/${slug}`);
const meSea = await signup(sea, "sea", "바다", { mode: "join", invite: first.home.invite });
const starsOf = async (c) => (await c.get("/stars")).stars;
const ledger = (id) => db.prepare("SELECT delta, reason FROM star_ledger WHERE user_id = ? ORDER BY id").all(id);

// ── 켜져 있나 ──
let v = await starsOf(sky);
check("시험 결제가 켜진 둥지: 충전할 수 있고 시험이라고 알린다", v.payments === true && v.test === true && v.stars === 0, v);
check("둥지 응답도 충전할 수 있다고 한다(별 것이 보인다)", (await sky.get(`/homes/${slug}`)).home.payments === true);

// ── 주문 → 결제하기 ──
let r = await sky.post("/stars/charge", { pack: "pack_nope" });
check("없는 꾸러미는 주문하지 않는다", r.status === 404 && r.error === "no_pack", r);
r = await sky.post("/stars/charge", { pack: "pack_110" });
const c1 = r.charge;
check("주문: 무엇·얼마와 시험 결제", r.status === 200 && c1.stars === 110 && c1.won === 11_000 && c1.test === true && c1.via === "mock" && c1.clientKey === null, r);
check("주문은 ready 로 남고 별은 아직", one("SELECT status FROM charges WHERE id = ?", c1.id).status === "ready" && (await starsOf(sky)).stars === 0);
r = await sea.post(`/stars/charge/${c1.id}/pay`);
check("남의 주문은 결제하지 못한다", r.status === 404 && r.error === "no_charge", r);
r = await sky.post(`/stars/charge/${c1.id}/pay`);
check("결제하기: 별 110개가 들어온다", r.status === 200 && r.added === 110 && r.stars === 110 && r.already === false, r);
const row1 = one("SELECT status, ref, paid_at FROM charges WHERE id = ?", c1.id);
check("주문은 paid, 거래 번호와 결제 시각이 남는다", row1.status === "paid" && row1.ref?.startsWith("test_") && row1.paid_at > 0, row1);
r = await sky.post(`/stars/charge/${c1.id}/pay`);
check("두 번 눌러도 별은 한 번만", r.status === 200 && r.already === true && r.stars === 110, r);
v = await starsOf(sky);
check("별 내역에 '시험 충전' 한 줄", v.stars === 110 && v.history.filter((h) => h.reason === "시험 충전").length === 1 && v.history[0].delta === 110, v.history);
check("상대의 별은 그대로(별은 사람마다)", (await starsOf(sea)).stars === 0);
check("둥지의 별 칩도 110", (await sky.get(`/homes/${slug}`)).home.stars === 110);

// ── 동시에 두 번 ──
r = await sky.post("/stars/charge", { pack: "pack_30" });
const c2 = r.charge;
const both = await Promise.all([sky.post(`/stars/charge/${c2.id}/pay`), sky.post(`/stars/charge/${c2.id}/pay`)]);
v = await starsOf(sky);
check(
  "동시에 두 번 눌러도 별은 30 만 더해진다",
  both.every((x) => x.status === 200) && both.filter((x) => x.already === false).length === 1 && v.stars === 140,
  { both, stars: v.stars },
);
check("내역에도 한 번", ledger(meSky.id).filter((x) => x.reason === "시험 충전").length === 2);

// ── 실패·그만두기·끝난 주문 ──
r = await sky.post("/stars/charge", { pack: "pack_30" });
const c3 = r.charge;
r = await sky.post(`/stars/charge/${c3.id}/cancel`);
check("그만두기·실패: 주문은 failed, 별은 그대로", r.status === 200 && one("SELECT status FROM charges WHERE id = ?", c3.id).status === "failed" && (await starsOf(sky)).stars === 140, r);
r = await sky.post(`/stars/charge/${c3.id}/pay`);
check("끝난 주문은 결제하지 않는다", r.status === 409 && r.error === "charge_closed", r);
r = await sky.post(`/stars/charge/${c1.id}/cancel`);
check("결제를 마친 주문은 그만두기로 바뀌지 않는다", r.status === 200 && one("SELECT status FROM charges WHERE id = ?", c1.id).status === "paid", r);
r = await sea.post(`/stars/charge/${c3.id}/cancel`);
check("남의 주문은 그만두지 못한다", r.status === 404, r);

// ── 금액이 바뀐 주문·시험이 아닌 주문 ──
r = await sky.post("/stars/charge", { pack: "pack_30" });
sql("UPDATE charges SET stars = 3000 WHERE id = ?", r.charge.id);
r = await sky.post(`/stars/charge/${r.charge.id}/pay`);
check("주문의 별·금액이 꾸러미와 다르면 결제하지 않는다", r.status === 409 && r.error === "bad_amount" && (await starsOf(sky)).stars === 140, r);
r = await sky.post("/stars/charge", { pack: "pack_30" });
sql("UPDATE charges SET provider = 'toss' WHERE id = ?", r.charge.id);
r = await sky.post(`/stars/charge/${r.charge.id}/pay`);
check("시험 결제로 만든 주문만 시험 결제창으로 결제한다", r.status === 409 && r.error === "not_test", r);

// ── 받은 별로 사기 ──
r = await sky.post("/shop/unlock", { key: "motion_hands" });
check("받은 별로 커플 몸짓을 산다(별 50)", r.status === 200 && (await starsOf(sky)).stars === 90, r);

// ── 화면 ──
const { chromium, webkit } = await import("playwright-core");
const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
/** 시험 커플은 늘 막 짝지은 둘이라 '함께 살기 시작했어요' 축하가 뜬다: 이미 본 것으로 해 둔다(src/pages/invite.tsx) */
const SEEN_JOINED = () => {
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    return typeof key === "string" && key.startsWith("dungji:joined:") ? "1" : get.call(this, key);
  };
};
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

for (const [label, size, dark] of [
  ["phone", { width: 393, height: 852 }, false],
  ["phone-night", { width: 393, height: 852 }, true],
  ["pad", { width: 820, height: 1180 }, false],
  ["wide", { width: 1400, height: 900 }, true],
]) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light", hasTouch: label.startsWith("phone"), isMobile: ENGINE !== "webkit" && label.startsWith("phone") });
  const [name, value] = sky.cookie.split("=");
  await ctx.addCookies([{ name, value, url: BASE }]);
  await ctx.addInitScript(SEEN_JOINED);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/h/${slug}`);
  await page.waitForSelector(".room-svg", { timeout: 20_000 });
  const before = (await starsOf(sky)).stars;
  await openStars(page);
  await page.getByRole("button", { name: /별 30개 3,300원에 충전/ }).click();
  const dialog = page.getByRole("dialog", { name: "시험 결제" });
  await dialog.waitFor({ timeout: 5_000 });
  // 창이 제자리에서 살짝 커지며 나타난다: 다 나타난 뒤에 잰다
  await dialog.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  check(`${label}: 시험 결제창 - 무엇·얼마·돈이 나가지 않는다`, (await dialog.innerText()).includes("3,300원") && (await dialog.innerText()).includes("돈이 나가지 않아요"));
  const box = await dialog.boundingBox();
  check(`${label}: 결제창이 화면 안에 들어온다`, box && box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height, box);
  const small = await dialog.evaluate((el) => [...el.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent));
  check(`${label}: 결제창 단추는 44px 이상`, small.length === 0, small);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `pay-${label}-${ENGINE}.png`) });
  await dialog.getByRole("button", { name: "3,300원 결제하기" }).click();
  await dialog.waitFor({ state: "detached", timeout: 5_000 });
  await page.getByText("별 30개를 받았어요.").waitFor({ timeout: 5_000 });
  check(`${label}: 결제하기 → 별 30 이 들어오고 알린다`, (await starsOf(sky)).stars === before + 30);
  await page.waitForFunction((n) => document.body.innerText.includes(String(n)), before + 30, { timeout: 5_000 }).catch(() => undefined);
  check(`${label}: 별 판의 내 별이 바로 바뀐다`, await page.getByText(String(before + 30), { exact: true }).first().isVisible());

  // 실패해 보기
  await page.getByRole("button", { name: /별 30개 3,300원에 충전/ }).click();
  await dialog.waitFor({ timeout: 5_000 });
  await dialog.getByRole("button", { name: "실패해 보기" }).click();
  await page.getByText("결제하지 못했어요. 별은 그대로예요.").waitFor({ timeout: 5_000 });
  check(`${label}: 실패해 보기 → 별은 그대로`, (await starsOf(sky)).stars === before + 30);

  // Esc 는 그만두기
  await page.getByRole("button", { name: /별 30개 3,300원에 충전/ }).click();
  await dialog.waitFor({ timeout: 5_000 });
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached", timeout: 5_000 });
  let last;
  for (let i = 0; i < 30; i++) {
    last = one("SELECT status FROM charges WHERE user_id = ? ORDER BY at DESC LIMIT 1", meSky.id);
    if (last.status !== "ready") break;
    await new Promise((res) => setTimeout(res, 100));
  }
  check(`${label}: Esc 는 그만두기(주문은 failed, 별은 그대로)`, last.status === "failed" && (await starsOf(sky)).stars === before + 30, last);
  check(`${label}: Esc 는 결제창만 닫는다(별 칸은 그대로)`, await page.getByText("내 별", { exact: true }).isVisible());
  check(`${label}: 화면 오류 없음`, errors.length === 0, errors);
  await ctx.close();
}
await browser.close();

/** 별 칸을 연다: 방 위 별 칩('별 N개, 별 보기'), 없으면 탭의 '별' 칸, 그것도 없으면 '더 보기' → 별 */
async function openStars(page) {
  const chip = page.getByRole("button", { name: /^별 \d+개, 별 보기/ }).filter({ visible: true });
  if (await chip.first().isVisible().catch(() => false)) return chip.first().click();
  const tab = page.getByRole("tab", { name: "별", exact: true }).or(page.getByRole("link", { name: "별", exact: true })).filter({ visible: true });
  if (await tab.first().isVisible().catch(() => false)) return tab.first().click();
  await page.getByRole("button", { name: "더 보기", exact: true }).filter({ visible: true }).first().click();
  await page.getByRole("dialog", { name: "더 보기" }).getByRole("button", { name: /^별/ }).click();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
