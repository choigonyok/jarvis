// 머리 줄 얼굴의 작은 판(src/pages/home-parts.tsx 의 Faces): 넓은 화면은 손을 올리면, 폰은 누르면 이름과 '지금 접속 중' 또는
// '마지막 접속 …'이 뜬다. 상대가 나가는 것을 보면 다시 읽지 않아도 '방금 전'이 되고, 키보드로 와도 열리고 Esc 로 닫힌다.
// 이웃이 놀러 온 블라썸에서는 판이 없다(마지막 접속은 둘에게만). 넓은 화면의 두 사람 카드에도 마지막 접속 한 줄.
//
//   node --experimental-sqlite e2e/faces.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]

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
const stamp = Date.now().toString(36).slice(-5);
async function signup(login, name, extra) {
  const res = await fetch(BASE + "/api/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json", "x-dungji": "1" },
    body: JSON.stringify({ login: `${login}_${stamp}`, name, pw: await pbkdf2(`${login}_${stamp}`, "pw-12345"), ...extra }),
  });
  return { cookie: res.headers.get("set-cookie").split(";")[0], me: (await res.json()).me };
}
const sky = await signup("sky", "하늘", { mode: "create", homeName: `숲속 둥지 ${stamp}` });
const slug = sky.me.home;
const invite = (await (await fetch(`${BASE}/api/homes/${slug}`, { headers: { cookie: sky.cookie } })).json()).home.invite;
const sea = await signup("sea", "바다", { mode: "join", invite });
const moon = await signup("moon", "달님", { mode: "create", homeName: `달빛 다락방 ${stamp}` });

const { chromium, webkit } = await import("playwright-core");
const browser = await (ENGINE === "webkit" ? webkit : chromium).launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const SEEN_JOINED = () => {
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    return typeof key === "string" && key.startsWith("dungji:joined:") ? "1" : get.call(this, key);
  };
};
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
async function open(who, opts) {
  const ctx = await browser.newContext({ deviceScaleFactor: 2, ...opts });
  const [name, value] = who.cookie.split("=");
  await ctx.addCookies([{ name, value, url: BASE }]);
  await ctx.addInitScript(SEEN_JOINED);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/h/${encodeURIComponent(slug)}`);
  await page.locator(".room-svg").first().waitFor({ timeout: 20_000 });
  return { ctx, page, errors };
}
const face = (page, name) => page.locator(`.home-tools .face-btn[aria-label^="${name}"]`);
const pop = (page) => page.locator(".home-tools .face-pop");
const settle = (loc) => loc.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished))).catch(() => undefined);

// ── 넓은 화면: 손을 올리면 ──
{
  const seaWin = await open(sea, { viewport: { width: 1280, height: 860 } });
  const { ctx, page, errors } = await open(sky, { viewport: { width: 1400, height: 900 } });
  await face(page, "바다").waitFor({ timeout: 10_000 });
  await page.waitForFunction(() => [...document.querySelectorAll(".home-tools .face-btn")].some((b) => b.getAttribute("aria-label") === "바다, 지금 접속 중"), null, { timeout: 15_000 });
  await face(page, "바다").hover();
  await pop(page).waitFor({ timeout: 3_000 });
  await settle(pop(page));
  check("넓은 화면: 상대 얼굴에 손을 올리면 이름과 '지금 접속 중'", (await pop(page).innerText()).replace(/\s+/g, " ") === "바다 지금 접속 중", await pop(page).innerText());
  const box = await pop(page).boundingBox();
  check("넓은 화면: 판이 화면 안에 들어온다", box && box.x >= 0 && box.x + box.width <= 1400 && box.y >= 0, box);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `faces-wide-online-${ENGINE}.png`), clip: { x: 900, y: 0, width: 500, height: 220 } });
  await face(page, "하늘").hover();
  check("넓은 화면: 내 얼굴은 '하늘(나)'와 '지금 접속 중'", (await pop(page).innerText()).replace(/\s+/g, " ") === "하늘(나) 지금 접속 중");
  await page.mouse.move(200, 600);
  await pop(page).waitFor({ state: "detached", timeout: 3_000 });
  check("넓은 화면: 손을 치우면 판이 닫힌다", (await pop(page).count()) === 0);

  // 상대가 나간다: 다시 읽지 않아도 '마지막 접속 방금 전'
  await seaWin.ctx.close();
  await page.waitForFunction(() => [...document.querySelectorAll(".home-tools .face-btn")].some((b) => b.getAttribute("aria-label") === "바다, 마지막 접속 방금 전"), null, { timeout: 15_000 });
  await face(page, "바다").hover();
  await pop(page).waitFor({ timeout: 3_000 });
  check("넓은 화면: 상대가 나가면 바로 '마지막 접속 방금 전'", (await pop(page).innerText()).includes("마지막 접속 방금 전"));
  let seen = 0;
  for (let i = 0; i < 30 && Date.now() - (seen = one("SELECT seen_at FROM users WHERE id = ?", sea.me.id).seen_at) > 20_000; i++) await new Promise((r) => setTimeout(r, 200));
  check("서버: 상대의 마지막 창이 닫히면 그때를 마지막 접속으로 남긴다(worker/live.ts)", Date.now() - seen < 20_000, { ago: Date.now() - seen });
  if (SHOTS) {
    await settle(pop(page));
    await page.screenshot({ path: join(SHOTS, `faces-wide-left-${ENGINE}.png`), clip: { x: 900, y: 0, width: 500, height: 220 } });
  }
  const card = page.locator(".person").first();
  check("넓은 화면: 두 사람 카드에도 마지막 접속 한 줄", (await card.innerText()).includes("마지막 접속 방금 전"), await card.innerText());
  await page.mouse.move(200, 600);

  // 키보드로 오면 열리고 Esc 로 닫힌다
  await face(page, "바다").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
  check("넓은 화면: 키보드로 얼굴에 오면 판이 열린다", focused.startsWith("바다") && (await pop(page).count()) === 1, focused);
  await page.keyboard.press("Escape");
  await pop(page).waitFor({ state: "detached", timeout: 3_000 });
  check("넓은 화면: Esc 로 닫힌다", (await pop(page).count()) === 0);
  check("넓은 화면: 화면 오류 없음", errors.length === 0, errors);
  await ctx.close();
}

// ── 폰: 누르면 ──
{
  // 바다는 세 시간 전에 마지막으로 있었다
  sql("UPDATE users SET seen_at = ? WHERE id = ?", Date.now() - 3 * 3_600_000 - 60_000, sea.me.id);
  const phone = ENGINE === "webkit" ? { viewport: { width: 393, height: 852 }, hasTouch: true } : { viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true };
  const { ctx, page, errors } = await open(sky, phone);
  await face(page, "바다").waitFor({ timeout: 10_000 });
  const size = await face(page, "바다").boundingBox();
  check("폰: 얼굴을 누르는 자리는 44px", size && size.width >= 44 && size.height >= 44, size);
  await face(page, "바다").tap();
  await pop(page).waitFor({ timeout: 3_000 });
  await settle(pop(page));
  check("폰: 상대 얼굴을 누르면 '마지막 접속 3시간 전'", (await pop(page).innerText()).replace(/\s+/g, " ") === "바다 마지막 접속 3시간 전", await pop(page).innerText());
  const box = await pop(page).boundingBox();
  check("폰: 판이 화면 안에 들어온다", box && box.x >= 0 && box.x + box.width <= 393, box);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `faces-phone-${ENGINE}.png`), clip: { x: 0, y: 0, width: 393, height: 260 } });
  await page.touchscreen.tap(60, 640); // 방 바닥 쪽 빈자리(머리 줄의 이름은 '우리 블라썸' 시트를 연다)
  await pop(page).waitFor({ state: "detached", timeout: 3_000 });
  check("폰: 판 밖을 누르면 닫힌다", (await pop(page).count()) === 0);
  await face(page, "하늘").tap();
  await pop(page).waitFor({ timeout: 3_000 });
  check("폰: 내 얼굴을 누르면 '하늘(나)'와 '지금 접속 중'", (await pop(page).innerText()).replace(/\s+/g, " ") === "하늘(나) 지금 접속 중");
  if (ENGINE !== "webkit") {
    await face(page, "하늘").tap();
    await pop(page).waitFor({ state: "detached", timeout: 3_000 });
    check("폰: 같은 얼굴을 다시 누르면 닫힌다", (await pop(page).count()) === 0);
  }
  check("폰: 화면 오류 없음", errors.length === 0, errors);
  await ctx.close();
}

// ── 이웃이 놀러 온 블라썸: 판이 없다 ──
{
  const { ctx, page, errors } = await open(moon, { viewport: { width: 1400, height: 900 } });
  await page.locator(".home-tools .faces").waitFor({ timeout: 10_000 });
  check("이웃: 놀러 온 블라썸의 얼굴은 누르는 단추가 아니다(마지막 접속을 보이지 않는다)", (await page.locator(".home-tools .face-btn").count()) === 0 && (await page.locator(".home-tools .faces[role=img]").count()) === 1);
  await page.locator(".home-tools .face").first().hover();
  check("이웃: 손을 올려도 판이 없다", (await pop(page).count()) === 0);
  check("이웃: 화면 오류 없음", errors.length === 0, errors);
  await ctx.close();
}

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
