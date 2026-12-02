// 오른쪽 판 시험: 패드부터 일기·이웃·이벤트 탭은 방 위 오른쪽에 뜬 판으로 열린다(상점 서랍 자리, 바탕을 덮지 않아 방이 보이고
// 눌린다). 탭으로 바로 바꾸기, 닫기·Esc(판 위 시트의 Esc 는 시트만), 초점, 안내 단추가 비키기, 꾸미는 동안 숨고 마치면 우리 방,
// 기기 테마의 판 색, 패드는 탭 바 위까지, 폰은 그대로 흐르는 칸, 주소로 바로 열기.
//
//   node --experimental-sqlite e2e/panels.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]

import { chromium, webkit } from "playwright-core";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const PERSIST = process.argv[3] ?? ".wrangler-test";
const ENGINE = process.argv[4] ?? "chromium";
const SHOTS = process.argv[5];
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const d1dir = join(PERSIST, "v3/d1/miniflare-D1DatabaseObject");
const db = new DatabaseSync(join(d1dir, readdirSync(d1dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")));
db.exec("PRAGMA busy_timeout = 5000");
db.prepare("DELETE FROM claims WHERE kind = 'signup'").run();

/** 시험 커플은 막 짝지은 둘이라 뜨는 축하를 이미 본 것으로 해 둔다(src/pages/invite.tsx) */
const SEEN_JOINED = () => {
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    return typeof key === "string" && key.startsWith("dungji:joined:") ? "1" : get.call(this, key);
  };
};

let failed = 0;
let passed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}

async function pbkdf2(login, pw) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(`dungji:v1:${login}`), iterations: 600_000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function call(cookie, method, path, body) {
  const res = await fetch(BASE + "/api" + path, { method, headers: { "content-type": "application/json", "x-dungji": "1", cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = res.headers.get("set-cookie");
  return { status: res.status, json: await res.json().catch(() => null), cookie: set ? set.split(";")[0] : cookie };
}
const tag = Date.now().toString(36).slice(-4);
async function signup(login, name, extra) {
  const r = await call("", "POST", "/auth/signup", { login: `${login}_${tag}`, name, pw: await pbkdf2(`${login}_${tag}`, "password1"), ...extra });
  return { cookie: r.cookie, me: r.json.me };
}

const sky = await signup("psky", "하늘", { mode: "create", homeName: `판을 띄운 방 ${tag}` });
const slug = sky.me.home;
const invite = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.invite;
await signup("psea", "바다", { mode: "join", invite });

const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const errors = [];
async function open(size, path = "", scheme = "light") {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, timezoneId: "Asia/Seoul", locale: "ko-KR", colorScheme: scheme });
  await ctx.addInitScript(SEEN_JOINED);
  await ctx.addCookies([{ name: "dj", value: sky.cookie.split("=")[1], url: BASE }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}/h/${slug}${path}`);
  await page.locator("h1").first().waitFor();
  await page.waitForTimeout(700);
  return page;
}
const visible = (loc, ms = 3000) => loc.waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
const btn = (page, name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
const tabBtn = (page, name) => page.getByRole("navigation", { name: "블라썸 메뉴" }).getByRole("button", { name, exact: true }).filter({ visible: true }).first();
const panel = (page, name) => page.getByRole("region", { name, exact: true });
const shot = async (page, name) => SHOTS && page.screenshot({ path: join(SHOTS, `${name}.png`) });
const query = (page) => new URL(page.url()).search;
/** 판 안이 옆으로 넘치는 만큼(0 이어야) */
const overflow = (page) => page.evaluate(() => {
  const b = document.querySelector(".home-panel-body");
  return b ? b.scrollWidth - b.clientWidth : -1;
});

// ── 넓은 화면 ──
{
  const page = await open({ width: 1440, height: 900 });
  await tabBtn(page, "일기").click();
  const diary = panel(page, "일기");
  check("넓은 화면: 일기 탭이 방 위 오른쪽 판으로 열린다", await visible(diary));
  await page.waitForTimeout(350); // 판이 제자리에서 커지며 뜨는 동안(0.22초)은 작게 잰다
  check("방은 그대로 있다", await page.locator(".room-view .room-svg").isVisible());
  check("주소는 ?tab=diary, 탭은 일기가 지금 칸", query(page) === "?tab=diary" && (await tabBtn(page, "일기").getAttribute("aria-current")) === "page");
  const box = await diary.boundingBox();
  const head = await page.locator(".home-head").boundingBox();
  check("판은 오른쪽 끝(32px 안쪽)에 머리 줄 아래부터, 너비 34rem", box && Math.abs(box.x + box.width - (1440 - 32)) <= 1 && box.y >= head.y + head.height && Math.abs(box.width - 544) <= 1, { box, head });
  check("상점 서랍처럼 네 귀가 둥글다(28px)", (await diary.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)) === "28px");
  const left = await page.evaluate(() => {
    const el = document.elementFromPoint(300, 500);
    return { room: Boolean(el?.closest(".room-view")), backdrop: Boolean(el?.closest(".sheet-backdrop")) };
  });
  check("판 왼쪽은 방 그대로(덮는 바탕이 없다)", left.room && !left.backdrop, left);
  const guide = await btn(page, "블라썸 안내").boundingBox();
  check("안내 단추는 판 왼쪽으로 비킨다", guide && guide.x + guide.width <= box.x, { guide, box });
  const mine = await page.getByRole("region", { name: "내 일기" }).boundingBox();
  const theirs = await page.getByRole("region", { name: "바다의 일기" }).boundingBox();
  check("판 안의 두 사람 일기는 한 줄로 쌓인다(판 너비를 본다)", mine && theirs && Math.abs(mine.x - theirs.x) < 2 && mine.y !== theirs.y, { mine, theirs });
  check("판 안이 옆으로 넘치지 않는다(일기)", (await overflow(page)) === 0, await overflow(page));
  const focusIn = await page.evaluate(() => Boolean(document.activeElement?.closest(".home-panel")));
  check("판이 열리면 초점이 판으로 간다", focusIn);
  const bg = await diary.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color }));
  check("밝은 기기: 판 색은 시트와 같은 밝은 판(우리 방의 시각 판이 아니다)", bg.bg === "rgb(251, 243, 238)" && bg.color === "rgb(59, 44, 37)", bg);
  await shot(page, "wide-diary");

  // 방 바닥을 눌러도 판은 그대로(방이 눌린다)
  await page.mouse.click(260, 640);
  await page.waitForTimeout(400);
  check("방을 눌러도 판은 그대로", await diary.isVisible());

  await tabBtn(page, "이웃").click();
  const nb = panel(page, "이웃");
  check("탭으로 바로 이웃 판으로 바뀐다", (await visible(nb)) && !(await diary.isVisible()) && query(page) === "?tab=neighbors");
  check("이웃 판에 피드·놀러 가기·방명록", await visible(nb.getByRole("tab", { name: "놀러 가기" }).or(nb.getByRole("button", { name: "놀러 가기" })).first()));
  await nb.getByRole("tab", { name: "놀러 가기" }).or(nb.getByRole("button", { name: "놀러 가기" })).first().click();
  check("판 안의 작은 칸도 바뀐다(놀러 가기)", (await visible(nb.getByText("이웃 블라썸에 놀러 가기"))) && query(page).includes("view=find"));
  check("판 안이 옆으로 넘치지 않는다(놀러 가기)", (await overflow(page)) === 0, await overflow(page));
  await shot(page, "wide-neighbors-find");

  await tabBtn(page, "이벤트").click();
  const ev = panel(page, "이벤트");
  check("이벤트 판", (await visible(ev)) && (await visible(ev.getByText(/시즌 패스/).first())));
  check("판 안이 옆으로 넘치지 않는다(이벤트)", (await overflow(page)) === 0, await overflow(page));
  await shot(page, "wide-events");
  // 판 위의 시트: Esc 는 시트만 닫는다
  await ev.getByRole("button", { name: /패스 보기|받기/ }).first().click();
  const pass = page.getByRole("dialog").first();
  check("판에서 연 시트가 위에 뜬다", await visible(pass));
  await page.keyboard.press("Escape"); // 시트가 초점을 가져가기 전이어도 시트만 닫힌다
  await page.waitForTimeout(300);
  check("시트의 Esc 는 시트만 닫는다(판은 그대로)", !(await pass.isVisible()) && (await ev.isVisible()));
  await ev.focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  check("판 안에서 Esc 면 판을 닫고 우리 방", !(await ev.isVisible()) && query(page) === "" && (await tabBtn(page, "우리 방").getAttribute("aria-current")) === "page");

  await tabBtn(page, "이벤트").click();
  await visible(ev);
  await btn(page, "이벤트 닫기").focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  check("닫기 단추로 닫는다", !(await ev.isVisible()) && query(page) === "");
  check("닫으면 초점이 판을 연 탭으로", await page.evaluate(() => document.activeElement?.textContent?.includes("이벤트") ?? false));

  // 꾸미는 동안 숨고, 마치면 우리 방
  await tabBtn(page, "일기").click();
  await visible(diary);
  await btn(page, "블라썸 안내").click();
  await btn(page, "지금 꾸미기").click();
  check("꾸미는 동안 판은 숨는다", (await visible(btn(page, "다 꾸몄어요"))) && (await page.locator(".home-panel").count()) === 0);
  check("꾸미는 동안 탭은 우리 방으로 보인다", (await tabBtn(page, "우리 방").getAttribute("aria-current")) === "page");
  await btn(page, "다 꾸몄어요").click();
  await page.waitForTimeout(400);
  check("꾸미기를 마치면 판을 닫고 우리 방", query(page) === "" && (await page.locator(".home-panel").count()) === 0);

  // 상점은 판을 닫고 방 위에 연다
  await tabBtn(page, "이웃").click();
  await visible(nb);
  await tabBtn(page, "상점").click();
  check("상점은 판을 닫고 방 위 서랍으로", (await visible(page.getByRole("dialog", { name: "상점" }))) && (await page.locator(".home-panel").count()) === 0 && query(page) === "");
  await page.keyboard.press("Escape");
  await page.context().close();
}

// ── 어두운 기기: 판은 밤 판(에스프레소) ──
{
  const page = await open({ width: 1440, height: 900 }, "?tab=events", "dark");
  const ev = panel(page, "이벤트");
  check("주소로 바로 열어도 판", await visible(ev));
  const bg = await ev.evaluate((el) => getComputedStyle(el).backgroundColor);
  check("어두운 기기: 판 색은 시트와 같은 밤 판", bg === "rgb(42, 33, 28)", bg);
  await shot(page, "wide-events-dark");
  await page.context().close();
}

// ── 주소로 이웃 방명록 ──
{
  const page = await open({ width: 1280, height: 800 }, "?tab=neighbors&view=guestbook");
  const nb = panel(page, "이웃");
  check("?tab=neighbors&view=guestbook 이면 판에 방명록", (await visible(nb)) && (await nb.getByRole("tab", { name: "방명록" }).or(nb.getByRole("button", { name: /방명록/ })).first().getAttribute("aria-selected").catch(() => "true")) !== "false");
  await page.context().close();
}

// ── 패드(세로) ──
{
  const page = await open({ width: 820, height: 1180 });
  await tabBtn(page, "일기").click();
  const diary = panel(page, "일기");
  check("패드: 일기도 판", await visible(diary));
  await page.waitForTimeout(350);
  const box = await diary.boundingBox();
  const bar = await page.locator(".tabs-bottom").boundingBox();
  check("패드: 판은 아래 탭 바 위에서 끝난다", box && bar && box.y + box.height <= bar.y, { box, bar });
  check("패드: 판 왼쪽에 방이 보인다", box && box.x >= 250, box);
  await tabBtn(page, "이벤트").click();
  check("패드: 아래 탭 바로 바로 바꾼다", await visible(panel(page, "이벤트")));
  check("패드: 판 안이 옆으로 넘치지 않는다", (await overflow(page)) === 0, await overflow(page));
  await shot(page, "pad-events");
  await page.context().close();
}

// ── 폰: 머리 줄 아래로 흐르는 칸 그대로 ──
{
  const page = await open({ width: 390, height: 844 });
  await tabBtn(page, "일기").click();
  await page.waitForTimeout(500);
  check("폰: 일기는 판이 아니라 칸", (await page.locator(".home-panel").count()) === 0 && (await page.locator(".home-page").count()) === 1 && (await page.locator(".room-view").count()) === 0);
  const mine = await page.getByRole("region", { name: "내 일기" }).boundingBox();
  const theirs = await page.getByRole("region", { name: "바다의 일기" }).boundingBox();
  check("폰: 두 사람 일기는 한 줄로 쌓인다", mine && theirs && Math.abs(mine.x - theirs.x) < 2, { mine, theirs });
  await shot(page, "phone-diary");
  // 화면을 넓히면 판으로
  await page.setViewportSize({ width: 1280, height: 800 });
  check("폰에서 넓히면 판으로 바뀐다", await visible(panel(page, "일기")));
  await page.context().close();
}

check("화면 오류 없음", errors.length === 0, errors);
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
