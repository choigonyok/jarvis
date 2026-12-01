// 꾹 눌러 꾸미기 시험: 방 위 오른쪽 ⓘ 단추의 안내 판(열기·Esc·지금 꾸미기), 방 어디서나 꾹 누르면 꾸미기(마우스·손가락, 빈 바닥·사람 위),
// 짧게 누르거나 누른 채 움직이면 꾸미기가 아니다. 손가락은 크롬의 터치 입력(CDP)으로 누른다(webkit 은 마우스만).
//
//   node --experimental-sqlite e2e/hold.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]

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
  return { json: await res.json(), cookie: set ? set.split(";")[0] : cookie };
}
const tag = Date.now().toString(36).slice(-4);
async function signup(login, name, extra) {
  const r = await call("", "POST", "/auth/signup", { login: `${login}_${tag}`, name, pw: await pbkdf2(`${login}_${tag}`, "password1"), ...extra });
  return { cookie: r.cookie, me: r.json.me };
}

const sky = await signup("hsky", "하늘", { mode: "create", homeName: `꾹 누르는 방 ${tag}` });
const slug = sky.me.home;
const invite = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.invite;
await signup("hsea", "바다", { mode: "join", invite });

const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const errors = [];
async function open(size, touch = false) {
  const ctx = await browser.newContext({ viewport: size, hasTouch: touch, isMobile: touch && ENGINE !== "webkit", deviceScaleFactor: 2, timezoneId: "Asia/Seoul", locale: "ko-KR" });
  await ctx.addInitScript(SEEN_JOINED);
  await ctx.addCookies([{ name: "dj", value: sky.cookie.split("=")[1], url: BASE }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}/h/${slug}`);
  await page.locator(".room-view .room-svg").waitFor();
  await page.waitForTimeout(700);
  return page;
}
const visible = (loc, ms = 3000) => loc.waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
const btn = (page, name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
const editing = (page) => btn(page, "다 꾸몄어요").isVisible();
async function leave(page) {
  if (await editing(page)) await btn(page, "다 꾸몄어요").click();
  await page.waitForTimeout(400);
}
const shot = async (page, name) => SHOTS && page.screenshot({ path: join(SHOTS, `${name}.png`) });

/** 방에서 다른 것에 가리지 않은 빈 바닥 한 점(화면 좌표): 바닥 칸 가운데 가운데 쪽부터 */
const floorPoint = (page) =>
  page.evaluate(() => {
    const svg = document.querySelector(".room-view .room-svg");
    const cells = [];
    for (let gx = 0; gx < 9; gx++) for (let gy = 0; gy < 9; gy++) cells.push([gx + 0.5, gy + 0.5]);
    cells.sort((p, q) => Math.hypot(p[0] - 3.5, p[1] - 3.5) - Math.hypot(q[0] - 3.5, q[1] - 3.5));
    for (const [gx, gy] of cells) {
      const p = svg.createSVGPoint();
      p.x = (gx - gy) * 28;
      p.y = (gx + gy) * 14;
      const q = p.matrixTransform(svg.getScreenCTM());
      if (q.x < 0 || q.y < 0 || q.x > innerWidth || q.y > innerHeight) continue;
      const el = document.elementFromPoint(q.x, q.y);
      if (el?.closest("[data-floor]") && !el.closest("[data-item],[data-dirt],[data-actor],[data-present]")) return { x: q.x, y: q.y };
    }
    return null;
  });
/** 사람(캐릭터)의 누르는 곳 한 점 */
const actorPoint = (page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll(".room-view [data-actor]")) {
      const r = el.getBoundingClientRect();
      for (const [fx, fy] of [[0.5, 0.4], [0.5, 0.6], [0.5, 0.25]]) {
        const x = r.left + r.width * fx;
        const y = r.top + r.height * fy;
        if (document.elementFromPoint(x, y)?.closest("[data-actor]") === el) return { x, y };
      }
    }
    return null;
  });

// ── 넓은 화면, 마우스 ──
{
  const page = await open({ width: 1280, height: 800 });
  check("'꾸미기' 단추가 없다", (await page.getByRole("button", { name: "꾸미기", exact: true }).count()) === 0);
  const info = btn(page, "꾸미기 안내");
  check("방 위에 ⓘ 안내가 있다", await info.isVisible());
  await info.click();
  const guide = page.getByRole("dialog", { name: "꾹 눌러 꾸미기" });
  check("ⓘ 를 누르면 안내 판이 뜬다", await visible(guide));
  check("ⓘ 가 열린 것을 알린다", (await info.getAttribute("aria-expanded")) === "true");
  check("안내 판이 꾹 누르기를 말한다", (await guide.innerText()).includes("꾹 누르고 있으면"));
  const gb = await guide.boundingBox();
  const ib = await info.boundingBox();
  check("넓은 화면: 안내 판은 ⓘ 아래, 오른쪽 끝을 맞춰", gb && ib && gb.y >= ib.y + ib.height && Math.abs(gb.x + gb.width - (ib.x + ib.width)) <= 2, { gb, ib });
  await shot(page, "wide-guide");
  await page.keyboard.press("Escape");
  check("Esc 로 닫힌다", !(await guide.isVisible()));
  check("닫으면 초점이 ⓘ 로 돌아온다", await page.evaluate(() => document.activeElement?.getAttribute("aria-label") === "꾸미기 안내"));
  await info.click();
  await btn(page, "지금 꾸미기").click();
  check("'지금 꾸미기'로 꾸미기가 열린다", await visible(btn(page, "다 꾸몄어요")));
  check("꾸미는 동안 ⓘ 는 비킨다", (await btn(page, "꾸미기 안내").count()) === 0);
  await leave(page);

  // 바깥을 누르면 닫힌다
  await info.click();
  await visible(guide);
  const fp0 = await floorPoint(page);
  await page.mouse.click(fp0.x, fp0.y);
  check("바깥을 누르면 안내 판이 닫힌다", !(await guide.isVisible()));
  await page.waitForTimeout(300);

  // 빈 바닥을 꾹: 고리가 차오르고 0.6초에 꾸미기
  const fp = await floorPoint(page);
  check("빈 바닥 자리를 찾았다", Boolean(fp));
  await page.mouse.move(fp.x, fp.y);
  await page.mouse.down();
  await page.waitForTimeout(100);
  check("누르자마자는 고리가 없다(짧은 누르기에는 아무것도 비치지 않는다)", (await page.locator(".hold-ring").count()) === 0);
  await page.waitForTimeout(250);
  check("누르고 있으면 고리가 보인다", (await page.locator(".hold-ring").count()) === 1);
  check("고리가 다 차기 전에는 꾸미기가 아니다", !(await editing(page)));
  await shot(page, "wide-ring");
  await page.waitForTimeout(400);
  check("0.6초 넘게 누르면 꾸미기가 열린다", await editing(page));
  await page.mouse.up();
  await page.waitForTimeout(300);
  check("뗄 때 사람 판이 뜨지 않는다", (await page.getByRole("dialog").count()) === 0);
  check("꾸미기가 그대로다(뗀 클릭은 버린다)", await editing(page));
  await page.waitForTimeout(400);
  check("고리는 번지고 사라진다", (await page.locator(".hold-ring").count()) === 0);
  await leave(page);

  // 짧게 누르기는 걷기 그대로
  const fp2 = await floorPoint(page);
  await page.mouse.move(fp2.x, fp2.y);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.waitForTimeout(900);
  check("짧게 누르면 꾸미기가 아니다", !(await editing(page)));

  // 누른 채 움직이면(끌어 넘기기) 꾸미기가 아니다
  const fp3 = await floorPoint(page);
  await page.mouse.move(fp3.x, fp3.y);
  await page.mouse.down();
  await page.waitForTimeout(200);
  for (let k = 1; k <= 6; k++) await page.mouse.move(fp3.x + k * 6, fp3.y + k * 3);
  await page.waitForTimeout(700);
  check("누른 채 움직이면 고리가 없어진다", (await page.locator(".hold-ring").count()) === 0);
  await page.mouse.up();
  await page.waitForTimeout(300);
  check("누른 채 움직이면 꾸미기가 아니다", !(await editing(page)));

  // 사람 위에서도 꾹
  const ap = await actorPoint(page);
  if (ap) {
    await page.mouse.move(ap.x, ap.y);
    await page.mouse.down();
    await page.waitForTimeout(750);
    await page.mouse.up();
    await page.waitForTimeout(300);
    check("사람을 꾹 누르면 꾸미기(사람 판은 뜨지 않는다)", (await editing(page)) && (await page.getByRole("dialog").count()) === 0);
    await leave(page);
  } else check("사람의 누르는 곳을 찾았다", false);
  await page.context().close();
}

// ── 패드: 안내 판 자리 ──
{
  const page = await open({ width: 820, height: 1180 }, true);
  await btn(page, "꾸미기 안내").click();
  const guide = page.getByRole("dialog", { name: "꾹 눌러 꾸미기" });
  await visible(guide);
  const gb = await guide.boundingBox();
  check("패드: 안내 판이 화면 안에", gb && gb.x >= 0 && gb.y >= 0 && gb.x + gb.width <= 820 && gb.y + gb.height <= 1180, gb);
  await shot(page, "pad-guide");
  await page.context().close();
}

// ── 폰: 손가락 ──
{
  const page = await open({ width: 390, height: 844 }, true);
  const info = btn(page, "꾸미기 안내");
  await info.click();
  const guide = page.getByRole("dialog", { name: "꾹 눌러 꾸미기" });
  await visible(guide);
  await page.waitForTimeout(300); // 커지며 뜨는 움직임(0.22초)이 끝난 크기로 잰다
  const gb = await guide.boundingBox();
  const ib = await info.boundingBox();
  check("폰: 안내 판은 ⓘ 아래, 화면 안에", gb && ib && gb.x >= 0 && gb.x + gb.width <= 390 && gb.y >= ib.y + ib.height && gb.y + gb.height <= 844, { gb, ib });
  const close = page.getByRole("button", { name: "안내 닫기" });
  const cb = await close.boundingBox();
  check("폰: 닫기 단추가 44px 이상", cb && cb.width >= 44 && cb.height >= 44, cb);
  await shot(page, "phone-guide");
  await close.click();
  check("닫기 단추로 닫힌다", !(await guide.isVisible()));

  if (ENGINE !== "webkit") {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
    const fp = await floorPoint(page);
    check("폰: 빈 바닥 자리를 찾았다", Boolean(fp));
    // 손가락으로 꾹
    await touch("touchStart", [[fp.x, fp.y]]);
    await page.waitForTimeout(380);
    const ring = await page.locator(".hold-ring").boundingBox();
    check("손가락: 고리가 손가락보다 크다(76px)", ring && Math.round(ring.width) === 76, ring);
    await shot(page, "phone-ring");
    await page.waitForTimeout(370);
    check("손가락: 0.6초 넘게 누르면 꾸미기", await editing(page));
    await touch("touchEnd", []);
    await page.waitForTimeout(400);
    check("손가락: 뗀 뒤에도 꾸미기 그대로", await editing(page));
    await shot(page, "phone-editing");
    await leave(page);
    // 톡 누르기
    const fp2 = await floorPoint(page);
    await touch("touchStart", [[fp2.x, fp2.y]]);
    await page.waitForTimeout(100);
    await touch("touchEnd", []);
    await page.waitForTimeout(900);
    check("손가락: 톡 누르면 꾸미기가 아니다", !(await editing(page)));
    // 쓸어 넘기기
    const fp3 = await floorPoint(page);
    await touch("touchStart", [[fp3.x, fp3.y]]);
    for (let k = 1; k <= 8; k++) {
      await page.waitForTimeout(25);
      await touch("touchMove", [[fp3.x - k * 8, fp3.y - k * 4]]);
    }
    await page.waitForTimeout(700);
    await touch("touchEnd", []);
    await page.waitForTimeout(300);
    check("손가락: 쓸어 넘기면 꾸미기가 아니다", !(await editing(page)));
    // 두 손가락(키우기)
    const fp4 = await floorPoint(page);
    await touch("touchStart", [[fp4.x, fp4.y]]);
    await page.waitForTimeout(150);
    await touch("touchStart", [[fp4.x, fp4.y], [fp4.x + 60, fp4.y + 40]]);
    await page.waitForTimeout(700);
    await touch("touchEnd", []);
    await page.waitForTimeout(300);
    check("손가락: 두 손가락이 닿으면 꾸미기가 아니다", !(await editing(page)));
  }
  await page.context().close();
}

check("화면 오류 없음", errors.length === 0, errors);
await browser.close();
console.log(`\n${ENGINE}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
