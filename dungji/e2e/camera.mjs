// 방 보기 시험: 카메라 고정·자유(고정이면 내 캐릭터가 틀 가운데, 걸어도 따라가고 손으로는 넘어가지 않는다 - 넘김 칸은 overflow auto
// 그대로 두고 손가락·휠·키를 막는다, 다시 열어도 이어진다, 꾸미는 동안은 따라가지 않는다, 가장 작게 보다가 고정을 켜면 처음 배율로),
// 상대 이름표의 폭(글자 폭 + 양옆 6px),
// 꾸미기에서 고른 물건의 ⓘ 설명.
//
//   node --experimental-sqlite e2e/camera.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]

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

const sky = await signup("csky", "하늘", { mode: "create", homeName: `카메라 방 ${tag}` });
const slug = sky.me.home;
const invite = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.invite;
await signup("csea", "Minji", { mode: "join", invite });
const ME = sky.me.id;

const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const errors = [];
async function newCtx(size, touch = false) {
  const ctx = await browser.newContext({ viewport: size, hasTouch: touch, isMobile: touch && ENGINE !== "webkit", deviceScaleFactor: 2, timezoneId: "Asia/Seoul", locale: "ko-KR" });
  await ctx.addInitScript(SEEN_JOINED);
  // 낮(밤이면 둘이 자러 간다)
  await ctx.addCookies([{ name: "dj", value: sky.cookie.split("=")[1], url: BASE }]);
  return ctx;
}
async function open(ctx) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.text().startsWith("[off]") && console.log("     " + m.text()));
  await page.clock.install({ time: new Date("2026-12-02T14:10:00+09:00") });
  await page.goto(`${BASE}/h/${slug}`);
  await page.locator(".room-view .room-svg").waitFor();
  await page.locator(`.room-view [data-actor="${ME}"]`).waitFor({ timeout: 10_000 });
  await page.waitForTimeout(900);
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
const pressed = async (page) => (await btn(page, "카메라 고정").getAttribute("aria-pressed")) === "true";
const follows = (page) => page.evaluate(() => document.querySelector(".room-view")?.getAttribute("data-follow") === "1");

/**
 * 내 캐릭터가 틀 가운데(방 둘레 여백 안쪽의 가운데)에서 얼마나 떨어졌나(px). 캐릭터의 누르는 곳(타원)의 가운데를 잰다.
 * 그 축으로 더 넘길 수 없으면(방 끝) 그 축은 0 으로 본다.
 */
const offCenter = (page) =>
  page.evaluate((me) => {
    const port = document.querySelector(".room-view");
    const el = document.querySelector(`.room-view [data-actor="${me}"] ellipse`);
    if (!port || !el) return null;
    const svg = el.ownerSVGElement;
    const p = svg.createSVGPoint();
    p.x = Number(el.getAttribute("cx"));
    p.y = Number(el.getAttribute("cy"));
    const q = p.matrixTransform(el.getScreenCTM());
    const r = port.getBoundingClientRect();
    const cs = getComputedStyle(port.parentElement);
    const pl = parseFloat(cs.paddingLeft) || 0;
    const pr = parseFloat(cs.paddingRight) || 0;
    const pt = parseFloat(cs.paddingTop) || 0;
    const pb = parseFloat(cs.paddingBottom) || 0;
    const mx = r.left + pl + (port.clientWidth - pl - pr) / 2;
    const my = r.top + pt + (port.clientHeight - pt - pb) / 2;
    const edgeX = port.scrollLeft <= 0.5 || port.scrollLeft >= port.scrollWidth - port.clientWidth - 0.5;
    const edgeY = port.scrollTop <= 0.5 || port.scrollTop >= port.scrollHeight - port.clientHeight - 0.5;
    const dx = q.x - mx;
    const dy = q.y - my;
    // 방 끝이라 더 넘길 수 없는 쪽(캐릭터가 그 끝 쪽에 있을 때)만 봐준다
    const okX = edgeX && ((port.scrollLeft <= 0.5 && dx < 0) || (port.scrollLeft > 0.5 && dx > 0));
    const okY = edgeY && ((port.scrollTop <= 0.5 && dy < 0) || (port.scrollTop > 0.5 && dy > 0));
    return Math.hypot(okX ? 0 : dx, okY ? 0 : dy);
  }, ME);
/** 내 캐릭터의 방 안 자리(그림 좌표): 바뀌고 있으면 걷는 중 */
const myPlace = (page) =>
  page.evaluate((me) => {
    const el = document.querySelector(`.room-view [data-actor="${me}"] ellipse`);
    return el ? [Number(el.getAttribute("cx")), Number(el.getAttribute("cy"))] : null;
  }, ME);
/** 내 캐릭터가 멈춘 뒤(스스로 걸어 다니기도 한다) 가운데에서 떨어진 거리. 5초 안에 안 멈추면 그때 값 */
async function stillOff(page) {
  let last = await myPlace(page);
  for (let i = 0; i < 25; i++) {
    await page.waitForTimeout(200);
    const now = await myPlace(page);
    const still = last && now && Math.hypot(now[0] - last[0], now[1] - last[1]) < 0.01;
    last = now;
    if (still) {
      await page.waitForTimeout(250); // 멈춘 자리로 따라붙을 틈
      return offCenter(page);
    }
  }
  return offCenter(page);
}

/** fn(손짓) 동안 넘김 칸이 처음 자리에서 가장 멀리 간 거리(px). 손으로 넘겨지면 손짓만큼 튄다. */
async function jolt(page, fn) {
  await page.evaluate(() => {
    const port = document.querySelector(".room-view");
    const j = { x: port.scrollLeft, y: port.scrollTop, max: 0 };
    window.__jolt = j;
    window.__joltOn = () => (j.max = Math.max(j.max, Math.hypot(port.scrollLeft - j.x, port.scrollTop - j.y)));
    port.addEventListener("scroll", window.__joltOn);
  });
  await fn();
  await page.waitForTimeout(150);
  return page.evaluate(() => {
    document.querySelector(".room-view").removeEventListener("scroll", window.__joltOn);
    return Math.round(window.__jolt.max);
  });
}

/** 넘김 칸의 overflow·touch-action(카메라 고정이어도 overflow 는 auto 여야 iOS 사파리가 넘김을 합성해 걸을 때 끊기지 않는다) */
const portStyle = (page) =>
  page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector(".room-view"));
    return { overflow: `${cs.overflowX}/${cs.overflowY}`, touch: cs.touchAction };
  });

/** 방 위에서 휠·키를 보냈을 때 브라우저의 넘기기를 막았나(window 에서 이벤트의 defaultPrevented 를 읽는다) */
async function blocked(page, type, send) {
  await page.evaluate((type) => {
    window.__blocked = null;
    window.addEventListener(type, (e) => (window.__blocked = e.defaultPrevented), { once: true });
  }, type);
  await send();
  return page.evaluate(() => window.__blocked);
}

/** 방에서 다른 것에 가리지 않은 빈 바닥 한 점(화면 좌표): 내 캐릭터에서 먼 쪽부터 */
const floorPoint = (page, far = true) =>
  page.evaluate(
    ({ me, far }) => {
      const svg = document.querySelector(".room-view .room-svg");
      const meEl = document.querySelector(`.room-view [data-actor="${me}"] ellipse`);
      const mr = meEl?.getBoundingClientRect();
      const cells = [];
      for (let gx = 0; gx < 9; gx++) for (let gy = 0; gy < 9; gy++) cells.push([gx + 0.5, gy + 0.5]);
      const pts = [];
      for (const [gx, gy] of cells) {
        const p = svg.createSVGPoint();
        p.x = (gx - gy) * 28;
        p.y = (gx + gy) * 14;
        const q = p.matrixTransform(svg.getScreenCTM());
        if (q.x < 20 || q.y < 80 || q.x > innerWidth - 20 || q.y > innerHeight - 80) continue;
        const el = document.elementFromPoint(q.x, q.y);
        if (el?.closest("[data-floor]") && !el.closest("[data-item],[data-dirt],[data-actor],[data-present]")) pts.push({ x: q.x, y: q.y, d: mr ? Math.hypot(q.x - mr.x, q.y - mr.y) : 0 });
      }
      pts.sort((a, b) => (far ? b.d - a.d : a.d - b.d));
      return pts[0] ?? null;
    },
    { me: ME, far },
  );

// ── 넓은 화면, 마우스 ──
{
  const ctx = await newCtx({ width: 1280, height: 800 });
  const page = await open(ctx);

  // 상대 이름표: 알약 폭 = 글자 폭 + 양옆 6px, 높이 17
  const pill = await page.evaluate(() => {
    const g = document.querySelector(".room-view .actor-tag");
    if (!g) return null;
    const r = g.querySelector("rect");
    const t = g.querySelector("text");
    return { text: t.textContent, w: Number(r.getAttribute("width")), h: Number(r.getAttribute("height")), tw: t.getComputedTextLength() };
  });
  check("상대 머리 위에 이름표가 있다", Boolean(pill), pill);
  if (pill) {
    // 이름표는 글자·알약·여백을 한 비율(0.8)로 줄였다(src/life/Actor.tsx 의 TAG_SCALE): 여백 6px → 4.8px, 높이 17 → 13.6
    check("이름표 폭은 글자 폭 + 양옆 4.8px(여백 비례는 그대로)", Math.abs(pill.w - (pill.tw + 9.6)) < 0.6, pill);
    check("이름표 높이 13.6(17의 0.8배)", Math.abs(pill.h - 13.6) < 0.01, pill);
  }

  // 카메라: 처음은 자유
  const cam = btn(page, "카메라 고정");
  check("배율 단추 옆에 카메라 단추가 있다", await cam.isVisible());
  const cb = await cam.boundingBox();
  check("카메라 단추가 44px 이상", cb && cb.width >= 44 && cb.height >= 44, cb);
  check("처음은 자유(눌리지 않음)", !(await pressed(page)));
  check("자유면 따라가지 않는다", !(await follows(page)));
  check("넓은 화면: 단추에 '자유' 글자", (await cam.innerText()).includes("자유"));
  await shot(page, "wide-free");

  await cam.click();
  check("누르면 고정(눌림)", await pressed(page));
  check("고정이면 따라간다", await follows(page));
  check("고정했다고 알린다", await visible(page.getByText("카메라를 고정했어요")));
  check("넓은 화면: 단추에 '고정' 글자", (await cam.innerText()).includes("고정"));
  check("이 기기에 남긴다", (await page.evaluate(() => localStorage.getItem("dungji:camera"))) === "fixed");
  await page.waitForTimeout(1200);
  const c0 = await stillOff(page);
  check("고정: 내 캐릭터가 틀 가운데에(8px 안)", c0 !== null && c0 < 8, c0);
  await shot(page, "wide-fixed");

  // 마우스로 끌어도 넘어가지 않는다
  const fp = await floorPoint(page, false);
  await page.mouse.move(fp.x, fp.y);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(fp.x - k * 18, fp.y - k * 9);
  await page.mouse.up();
  await page.waitForTimeout(800);
  const c1 = await stillOff(page);
  check("고정: 끌어도 방이 넘어가지 않는다(캐릭터가 그대로 가운데)", c1 !== null && c1 < 8, c1);
  check("고정: 끌어 넘기기 표시가 없다", (await page.evaluate(() => document.querySelector(".room-view")?.getAttribute("data-panning"))) === null);

  // 넘김 칸은 고정이어도 overflow: auto(합성 스크롤 - overflow: hidden 이면 아이폰에서 따라가는 프레임마다 방 전체를 다시 그려 걷기가 끊긴다).
  // 손 넘기기는 touch-action·휠·키로 막는다.
  const ps = await portStyle(page);
  check("고정: 넘김 칸은 overflow auto 그대로, 손가락 넘기기는 touch-action none", ps.overflow === "auto/auto" && ps.touch === "none", ps);
  const mid = await floorPoint(page, false);
  await page.mouse.move(mid.x, mid.y);
  check("고정: 휠로 넘기지 않는다(휠을 막는다)", (await blocked(page, "wheel", () => page.mouse.wheel(0, 240))) === true);
  await page.locator(`.room-view [data-actor="${ME}"]`).first().focus();
  check("고정: 화살표 키로 넘기지 않는다(키를 막는다)", (await blocked(page, "keydown", () => page.keyboard.press("ArrowDown"))) === true);
  await page.evaluate(() => document.activeElement?.blur());

  // 걸어가도 따라간다
  const far = await floorPoint(page, true);
  await page.mouse.click(far.x, far.y);
  let worst = 0;
  for (let k = 0; k < 8; k++) {
    await page.waitForTimeout(150);
    worst = Math.max(worst, (await offCenter(page)) ?? 999);
  }
  check("고정: 걷는 동안에도 가운데에 붙어 있다(16px 안)", worst < 16, worst);
  await page.waitForTimeout(3500);
  const c2 = await stillOff(page);
  check("고정: 걸어가 멈추면 다시 가운데(8px 안)", c2 !== null && c2 < 8, c2);

  // 다시 열어도 고정
  await page.reload();
  await page.locator(`.room-view [data-actor="${ME}"]`).waitFor({ timeout: 10_000 });
  await page.waitForTimeout(1200);
  check("다시 열어도 고정", await pressed(page));
  const c3 = await stillOff(page);
  check("다시 열면 처음부터 내 캐릭터가 가운데(8px 안)", c3 !== null && c3 < 8, c3);

  // 꾸미는 동안은 따라가지 않는다
  await btn(page, "블라썸 안내").click();
  await btn(page, "지금 꾸미기").click();
  check("꾸미기가 열린다", await visible(btn(page, "다 꾸몄어요")));
  check("꾸미는 동안은 따라가지 않는다", !(await follows(page)));
  check("꾸미는 동안도 단추는 고정 그대로", await pressed(page));

  // 꾸미기 ⓘ: 물건을 고르면 이름 옆 ⓘ, 누르면 설명이 펴진다
  const itemPoint = () =>
    page.evaluate(() => {
      const seen = new Set();
      const out = [];
      for (const el of document.querySelectorAll(".room-view [data-item]")) {
        const id = el.getAttribute("data-item");
        if (seen.has(id) || id === "trial") continue;
        const r = el.getBoundingClientRect();
        for (const [fx, fy] of [[0.5, 0.5], [0.5, 0.35], [0.35, 0.5], [0.65, 0.5]]) {
          const x = r.left + r.width * fx;
          const y = r.top + r.height * fy;
          if (x < 0 || y < 0 || x > innerWidth || y > innerHeight - 200) continue;
          if (document.elementFromPoint(x, y)?.closest("[data-item]")?.getAttribute("data-item") === id) {
            seen.add(id);
            out.push({ id, x, y });
            break;
          }
        }
      }
      return out;
    });
  const items = await itemPoint();
  check("고를 물건이 둘 이상 보인다", items.length >= 2, items.length);
  check("고르기 전에는 ⓘ 가 없다", (await page.locator(".edit-bar .edit-info").count()) === 0);
  await page.mouse.click(items[0].x, items[0].y);
  await page.waitForTimeout(300);
  const info = page.locator(".edit-bar .edit-info");
  check("물건을 고르면 이름 옆에 ⓘ", await visible(info));
  const label = await info.getAttribute("aria-label");
  check("ⓘ 의 이름은 '<물건> 설명'", /\S 설명$/.test(label ?? ""), label);
  const ib = await info.boundingBox();
  check("ⓘ 가 44px", ib && ib.width >= 44 && ib.height >= 44, ib);
  check("처음은 접혀 있다", (await info.getAttribute("aria-expanded")) === "false");
  await info.click();
  const box = page.locator("#edit-info");
  check("ⓘ 를 누르면 설명이 펴진다", await visible(box));
  const text = await box.innerText();
  check("설명에 물건 이름과 설명 글이 있다", text.includes(label.replace(/ 설명$/, "")) && text.length > label.length + 4, text);
  check("펼친 것을 알린다", (await info.getAttribute("aria-expanded")) === "true");
  await shot(page, "wide-edit-info");
  // 다른 물건: 펼친 설명에 가리지 않은 것을 다시 찾는다(꾸미기 줄이 커졌다)
  const selected = await page.evaluate(() => document.querySelector(".room-view .room-selected")?.getAttribute("data-item") ?? null);
  const other = (await itemPoint()).find((p) => p.id !== selected && p.id !== items[0].id);
  check("다른 물건이 보인다", Boolean(other), { selected, items });
  await page.mouse.click(other.x, other.y);
  await page.waitForTimeout(300);
  check("다른 물건을 고르면 설명이 접힌다", (await box.count()) === 0);
  await info.click();
  check("다시 누르면 그 물건의 설명", await visible(box));
  await info.click();
  check("한 번 더 누르면 접힌다", (await box.count()) === 0);
  await leave(page);
  check("꾸미기를 마치면 다시 따라간다", await follows(page));

  // 가장 작게 보다가 고정을 켜면 처음 배율(200%)로
  await btn(page, "카메라 고정").click(); // 자유로
  check("다시 누르면 자유", !(await pressed(page)));
  check("풀었다고 알린다", await visible(page.getByText("카메라를 풀었어요")));
  check("자유면 따라가지 않는다(넘길 수 있다)", !(await follows(page)));
  check("자유면 손가락 넘기기를 막지 않는다", (await portStyle(page)).touch !== "none");
  await page.mouse.move(mid.x, mid.y);
  check("자유면 휠을 막지 않는다", (await blocked(page, "wheel", () => page.mouse.wheel(0, 120))) === false);
  const out = btn(page, "방 작게 보기");
  for (let k = 0; k < 4 && (await out.isEnabled()); k++) {
    await out.click();
    await page.waitForTimeout(350);
  }
  check("가장 작게(100%)", (await page.getByRole("group", { name: "방 보기 배율 100%" }).count()) === 1);
  await btn(page, "카메라 고정").click();
  await page.waitForTimeout(700);
  check("가장 작게 보다가 고정을 켜면 200% 로", (await page.getByRole("group", { name: "방 보기 배율 200%" }).count()) === 1);
  const c4 = await stillOff(page);
  check("그리고 내 캐릭터가 가운데", c4 !== null && c4 < 8, c4);

  // 자유로 두고 다시 열면 자유
  await btn(page, "카메라 고정").click();
  await page.reload();
  await page.locator(`.room-view [data-actor="${ME}"]`).waitFor({ timeout: 10_000 });
  await page.waitForTimeout(600);
  check("자유로 두고 다시 열면 자유", !(await pressed(page)));
  await ctx.close();
}

// ── 폰: 손가락 ──
{
  const ctx = await newCtx({ width: 390, height: 844 }, true);
  const page = await open(ctx);
  const cam = btn(page, "카메라 고정");
  check("폰: 카메라 단추가 보인다", await cam.isVisible());
  const cb = await cam.boundingBox();
  check("폰: 카메라 단추가 44px 이상, 화면 안", cb && cb.width >= 44 && cb.height >= 44 && cb.x >= 0 && cb.x + cb.width <= 390, cb);
  const cdp = ENGINE !== "webkit" ? await ctx.newCDPSession(page) : null;
  const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  /** 한 손가락으로 왼쪽 위로 쓸기(120px, 60px) */
  const swipe = async (fp) => {
    await touch("touchStart", [[fp.x, fp.y]]);
    for (let k = 1; k <= 10; k++) {
      await page.waitForTimeout(20);
      await touch("touchMove", [[fp.x - k * 12, fp.y - k * 6]]);
    }
    await touch("touchEnd", []);
  };
  if (cdp) {
    const moved = await jolt(page, async () => swipe(await floorPoint(page, false)));
    check("폰: 자유면 쓸면 넘어간다", moved > 40, moved);
  }
  await cam.click();
  await page.waitForTimeout(1200);
  const c0 = await stillOff(page);
  check("폰: 고정이면 내 캐릭터가 가운데", c0 !== null && c0 < 8, c0);
  const pps = await portStyle(page);
  check("폰: 고정이어도 넘김 칸은 overflow auto(합성 스크롤), 손가락은 touch-action none", pps.overflow === "auto/auto" && pps.touch === "none", pps);
  await shot(page, "phone-fixed");
  if (cdp) {
    const fp = await floorPoint(page, false);
    const moved = await jolt(page, () => swipe(fp));
    check("폰: 고정이면 쓸어도 넘김 칸이 손가락을 따라가지 않는다", moved < 20, moved);
    await page.waitForTimeout(900);
    const c1 = await stillOff(page);
    check("폰: 고정이면 쓸어도 넘어가지 않는다", c1 !== null && c1 < 8, c1);
    // touch-action: none 이어도 꾹 누르기는 그대로(손가락이 움직였는지는 화면이 pointermove 로 본다)
    const hp = await floorPoint(page, false);
    await touch("touchStart", [[hp.x, hp.y]]);
    await page.waitForTimeout(800);
    await touch("touchEnd", []);
    check("폰: 고정이어도 꾹 누르면 꾸미기가 열린다", await visible(btn(page, "다 꾸몄어요")));
    await leave(page);
  }
  await ctx.close();
}

await browser.close();
check("화면 오류가 없다", errors.length === 0, errors.slice(0, 3));
console.log(`\n${passed} 통과, ${failed} 실패`);
process.exit(failed ? 1 : 0);
