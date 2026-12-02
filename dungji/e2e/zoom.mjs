// 방을 크게·작게 보기(src/room/zoom.tsx): 처음 200%, 단추로 100%(방 전체가 보이는 크기)~400%, ctrl+휠은 커서 아래를 지키고,
// 두 손가락 벌리기(크롬 터치), 마우스로 끌어 넘기기와 그 뒤의 클릭 버리기, 100% 에서 방 위를 쓸면 페이지가 내려가는지.
// 폰·SE·패드·넓은 화면·넓은 화면 최소 높이에서. 세 번째 인자를 주면 화면을 그 폴더에 찍는다.
//
//   node --experimental-sqlite e2e/zoom.mjs [http://127.0.0.1:8788] [.wrangler-test] [찍을 폴더] [chromium|webkit]
import { chromium, webkit } from "playwright-core";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, mkdirSync } from "node:fs";
import { join } from "node:path";

/** 시험 커플은 늘 막 짝지은 둘이라 '함께 살기 시작했어요' 축하가 뜬다: 이미 본 것으로 해 둔다(src/pages/invite.tsx) */
const SEEN_JOINED = () => {
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    return typeof key === "string" && key.startsWith("dungji:joined:") ? "1" : get.call(this, key);
  };
};

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const PERSIST = process.argv[3] ?? ".wrangler-test";
const OUT = process.argv[4] && process.argv[4] !== "-" ? process.argv[4] : null;
const ENGINE = process.argv[5] ?? "chromium";
if (OUT) mkdirSync(OUT, { recursive: true });
const shot = (page, name) => (OUT ? page.screenshot({ path: join(OUT, `${name}.png`) }) : null);
const d1dir = join(PERSIST, "v3/d1/miniflare-D1DatabaseObject");
const db = new DatabaseSync(join(d1dir, readdirSync(d1dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")));
db.prepare("DELETE FROM claims WHERE kind = 'signup'").run();

let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail !== undefined ? `  ${JSON.stringify(detail)}` : ""}`);
};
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
const sky = await signup("zsky", "하늘", { mode: "create", homeName: `확대 둥지 ${tag}` });
const slug = sky.me.home;
const invite = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.invite;
await signup("zsea", "바다", { mode: "join", invite });

const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(ENGINE === "webkit" ? {} : { channel: "chrome" });

async function open(size, touch) {
  const ctx = await browser.newContext({ viewport: size, hasTouch: touch, isMobile: touch && ENGINE !== "webkit" ? true : undefined, deviceScaleFactor: 2, timezoneId: "Asia/Seoul", locale: "ko-KR" });
  await ctx.addInitScript(SEEN_JOINED);
  await ctx.addCookies([{ name: "dj", value: sky.cookie.split("=")[1], url: BASE }]);
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto(`${BASE}/h/${slug}`);
  await page.locator(".room-view .room-svg").waitFor();
  // 이름 묻는 첫 시트가 뜨면 닫는다
  await page.waitForTimeout(600);
  return { ctx, page, errs };
}
const state = (page) =>
  page.evaluate(() => {
    const port = document.querySelector(".room-view");
    const svg = port.querySelector(".room-svg").getBoundingClientRect();
    const pr = port.getBoundingClientRect();
    const label = document.querySelector('[aria-label^="방 보기 배율"]')?.getAttribute("aria-label");
    return { sl: Math.round(port.scrollLeft), st: Math.round(port.scrollTop), sw: port.scrollWidth, sh: port.scrollHeight, cw: port.clientWidth, ch: port.clientHeight, svgW: Math.round(svg.width), svgH: Math.round(svg.height), svgX: Math.round(svg.x - pr.x), svgY: Math.round(svg.y - pr.y), label };
  });
/** 단추의 부드러운 움직임이 끝날 때까지(헤드리스 웹킷은 rAF 가 느리다) */
async function settled(page) {
  let last = null;
  let same = 0;
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(120);
    const s = await state(page);
    same = last && s.svgW === last.svgW && s.sl === last.sl && s.st === last.st ? same + 1 : 0;
    if (same >= 3) return s;
    last = s;
  }
  return last;
}
/** 방 가운데(바닥 가운데에서 조금 위)가 여백 안쪽 가운데에서 얼마나 떨어져 있나(px) */
const offCenter = (page) =>
  page.evaluate(() => {
    const port = document.querySelector(".room-view");
    const svg = port.querySelector(".room-svg");
    const size = (svg.viewBox.baseVal.width / 2 - 14) / 28;
    const p = svg.createSVGPoint();
    p.x = 0;
    p.y = size * 14 - 0.8 * 28;
    const q = p.matrixTransform(svg.getScreenCTM());
    const cs = getComputedStyle(port.parentElement);
    const r = port.getBoundingClientRect();
    const mx = r.left + parseFloat(cs.paddingLeft) + (r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) / 2;
    const my = r.top + parseFloat(cs.paddingTop) + (r.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / 2;
    // 방이 틀보다 낮아 위아래로 넘길 수 없거나(폰은 200% 에서도 방 전체 높이가 보인다) 넘길 수 있는 끝에 닿았으면
    // 그 방향은 더 옮길 수 없다: 그 방향은 재지 않는다
    const stuck = (pos, max) => max <= 1 || pos <= 0 || pos >= max - 1;
    const dx = stuck(port.scrollLeft, port.scrollWidth - port.clientWidth) ? 0 : q.x - mx;
    const dy = stuck(port.scrollTop, port.scrollHeight - port.clientHeight) ? 0 : q.y - my;
    return Math.round(Math.hypot(dx, dy));
  });
const visBtn = (page, name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
/** 방 틀 안에서 물건·사람·먼지·단추가 아닌 자리(바닥, 벽, 방 둘레) 하나: 가운데(fx0, fy0)에서 가까운 것부터.
 *  돌아다니는 사람이나 잠깐 뜬 판·알림 위에서 누르면 그것이 누르기를 받아 방이 넘어가지 않는다. */
const plainPoint = (page, fx0 = 0.5, fy0 = 0.55) =>
  page.evaluate(([fx0, fy0]) => {
    const r = document.querySelector(".room-view").getBoundingClientRect();
    const spots = [];
    for (let fy = 0.3; fy <= 0.8; fy += 0.05) for (let fx = 0.3; fx <= 0.7; fx += 0.05) spots.push([fx, fy]);
    spots.sort((p, q) => Math.hypot(p[0] - fx0, p[1] - fy0) - Math.hypot(q[0] - fx0, q[1] - fy0));
    for (const [fx, fy] of spots) {
      const x = r.left + r.width * fx;
      const y = r.top + r.height * fy;
      const el = document.elementFromPoint(x, y);
      if (el?.closest(".room-view") && !el.closest("[data-item], [data-actor], [data-dirt], .actor-tag, button, a, [role='button']")) return { x, y };
    }
    return null;
  }, [fx0, fy0]);

for (const [name, size, touch] of [
  ["phone", { width: 390, height: 844 }, true],
  ["se", { width: 320, height: 568 }, true],
  ["pad", { width: 820, height: 1180 }, true],
  ["landscape", { width: 852, height: 393 }, true],
  ["wide", { width: 1440, height: 900 }, false],
  ["lg-min", { width: 1024, height: 720 }, false],
]) {
  const { ctx, page, errs } = await open(size, touch);
  // 이름 시트
  const nameSheet = page.getByRole("dialog");
  if (await nameSheet.isVisible().catch(() => false)) await page.keyboard.press("Escape").catch(() => {});
  const s2 = await settled(page);
  await shot(page, `${name}-200`);
  check(`${name}: 처음 200%`, s2.label === "방 보기 배율 200%", s2);
  const off = await offCenter(page);
  check(`${name}: 처음엔 방 가운데를 본다`, off <= 3, off);
  // 100% 로: 작게 보기 두 번(200→150→100)
  await visBtn(page, "방 작게 보기").click();
  await settled(page);
  const s15 = await state(page);
  check(`${name}: 한 번 줄이면 150%`, s15.label === "방 보기 배율 150%", s15.label);
  await visBtn(page, "방 작게 보기").click();
  await settled(page);
  const s1 = await state(page);
  await shot(page, `${name}-100`);
  check(`${name}: 100% 는 스크롤 없이 방 전체`, s1.label === "방 보기 배율 100%" && s1.sw <= s1.cw + 1 && s1.sh <= s1.ch + 1 && s1.svgX >= 0 && s1.svgY >= 0 && s1.svgX + s1.svgW <= s1.cw + 1 && s1.svgY + s1.svgH <= s1.ch + 1, s1);
  const fits = await page.evaluate(() => {
    // 방 그림 층은 투명한 머리 줄 뒤까지 늘어나 있다: 머리 줄 아래 몫만 잰다
    const sky = document.querySelector(".room-view").parentElement.getBoundingClientRect();
    const head = document.querySelector(".home-head").getBoundingClientRect();
    const nav = document.querySelector('nav[aria-label="블라썸 메뉴"]').getBoundingClientRect();
    return { sky: Math.round(sky.bottom - head.bottom), room: Math.round(innerHeight - nav.height) };
  });
  // 넓은 화면은 세로 줄 때문에 무대가 최소 720px 이라 폰·패드만
  if (size.width < 1024) check(`${name}: 방 카드가 머리 줄 아래 한 화면에 들어간다`, fits.sky <= fits.room, fits);
  check(`${name}: 100% 에서 더 작게 못 함`, await visBtn(page, "방 작게 보기").isDisabled());
  check(`${name}: 200% 의 그림은 100% 의 두 배`, Math.abs(s2.svgW - 2 * s1.svgW) <= 2, { w200: s2.svgW, w100: s1.svgW });
  // 움직이는 중에 또 누르면 가던 배율에서 다음 단계로(100 → 150 → 200)
  await visBtn(page, "방 크게 보기").click();
  await visBtn(page, "방 크게 보기").click();
  const quick = await settled(page);
  check(`${name}: 빠르게 두 번 누르면 두 단계`, quick.label === "방 보기 배율 200%" && Math.abs(quick.svgW - 2 * s1.svgW) <= 2, quick);
  await visBtn(page, "방 작게 보기").click();
  await visBtn(page, "방 작게 보기").click();
  await settled(page);
  // 끝까지 키우기
  for (let i = 0; i < 4; i++) {
    if (await visBtn(page, "방 크게 보기").isDisabled()) break;
    await visBtn(page, "방 크게 보기").click();
    await settled(page);
  }
  const s4 = await state(page);
  check(`${name}: 최대 400%`, s4.label === "방 보기 배율 400%" && Math.abs(s4.svgW - 4 * s1.svgW) <= 3, s4);
  await shot(page, `${name}-400`);
  // 다시 200% 로
  await visBtn(page, "방 작게 보기").click();
  await settled(page);
  await visBtn(page, "방 작게 보기").click();
  await settled(page);
  check(`${name}: 다시 200%`, (await state(page)).label === "방 보기 배율 200%");

  if (!touch) {
    // ctrl+휠: 커서 아래 점이 그 자리에 남는다
    const port = await page.locator(".room-view").boundingBox();
    const cx = port.x + port.width * 0.6;
    const cy = port.y + port.height * 0.55;
    await page.mouse.move(cx, cy);
    const under = () => page.evaluate(([x, y]) => {
      const svg = document.querySelector(".room-view .room-svg");
      const pt = svg.createSVGPoint();
      pt.x = x; pt.y = y;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
    }, [cx, cy]);
    const before = await under();
    const z0 = (await state(page)).svgW;
    await page.keyboard.down("Control");
    for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -40);
    await page.keyboard.up("Control");
    await page.waitForTimeout(300);
    const after = await under();
    const z1 = (await state(page)).svgW;
    check(`${name}: ctrl+휠로 커진다`, z1 > z0 * 1.2, { z0, z1 });
    check(`${name}: 커서 아래 점이 그대로`, Math.hypot(before[0] - after[0], before[1] - after[1]) < 2, { before, after });
    check(`${name}: 페이지는 확대되지 않음`, (await page.evaluate(() => window.visualViewport?.scale ?? 1)) === 1);
    // 마우스로 끌어 넘기기. 끌고 난 클릭은 방(바닥을 누르면 걸어가기 등)에 닿지 않는다.
    await page.evaluate(() => {
      window.__clicks = 0;
      document.addEventListener("click", () => window.__clicks++);
    });
    const sA = await state(page);
    const from = await plainPoint(page, 0.5, 0.6);
    const fx = from.x;
    const fy = from.y;
    // 넘길 자리가 더 남은 쪽으로 끈다(키운 자리에 따라 이미 한쪽 끝일 수 있다). 마우스를 오른쪽으로 끌면 방이 따라와 왼쪽이 보인다.
    const dirX = sA.sl > (sA.sw - sA.cw) / 2 ? 1 : -1;
    const dirY = sA.st > (sA.sh - sA.ch) / 2 ? 1 : -1;
    await page.mouse.move(fx, fy);
    await page.mouse.down();
    await page.mouse.move(fx + 60 * dirX, fy + 40 * dirY, { steps: 6 });
    await page.mouse.move(fx + 120 * dirX, fy + 80 * dirY, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const sB = await state(page);
    check(`${name}: 마우스로 끌면 넘어간다`, Math.abs(sB.sl - sA.sl) > 100 && Math.abs(sB.st - sA.st) > 60, { from: [sA.sl, sA.st], to: [sB.sl, sB.st] });
    check(`${name}: 끌고 난 클릭은 버린다`, (await page.evaluate(() => window.__clicks)) === 0);
    // 끌지 않은 클릭: 방 틀 안에서 물건·사람·먼지·단추가 아닌 자리(바닥, 벽, 방 둘레)를 찾아 누른다
    const plain = await plainPoint(page);
    if (plain) await page.mouse.click(plain.x, plain.y);
    check(`${name}: 끌지 않은 클릭은 그대로`, plain && (await page.evaluate(() => window.__clicks)) === 1, plain);
    await shot(page, `${name}-panned`);
    // 꾸미기에서 물건을 끌어 틀 가장자리에 대고 있으면 방이 그쪽으로 넘어가고, 놓으면 틀 밖이던 칸으로 옮겨진다
    // 앞 크기에서 옮긴 화분을 처음 자리(오른쪽 5,0)로
    const items0 = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.items;
    const t0 = items0.find((i) => i.key === "plant_tulip");
    await call(sky.cookie, "POST", `/items/${t0.id}/move`, { x: 5, y: 0, turn: 0, wall: null });
    // 처음 방의 작은 냉장고(6,0)는 화분 바로 앞에 서서 화분을 덮는다: 비켜 둔다
    const fridge = items0.find((i) => i.key === "fridge_mini");
    if (fridge && fridge.x === 6 && fridge.y === 0) await call(sky.cookie, "POST", `/items/${fridge.id}/move`, { x: 6, y: 4, turn: 0, wall: null });
    await page.reload();
    await page.locator(".room-view .room-svg").waitFor();
    await page.waitForTimeout(600);
    await visBtn(page, "블라썸 안내").click();
    await visBtn(page, "지금 꾸미기").click();
    await page.waitForTimeout(400);
    const items = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.items;
    const tulip = items.find((i) => i.key === "plant_tulip");
    const el = page.locator(`[data-item="${tulip.id}"]`);
    await el.evaluate((e) => e.scrollIntoView({ block: "center", inline: "center" }));
    await page.waitForTimeout(200);
    const tb = await el.boundingBox();
    const pad = await page.evaluate(() => {
      const port = document.querySelector(".room-view");
      const r = port.getBoundingClientRect();
      return r.left + parseFloat(getComputedStyle(port.parentElement).paddingLeft);
    });
    const sx0 = (await state(page)).sl;
    // 화분이 맨 위인 점을 잡는다(옆의 냉장고 그림이 화분 아래쪽 일부를 덮는다)
    const grab = await el.evaluate((e, id) => {
      const r = e.getBoundingClientRect();
      for (let fy = 0.75; fy > 0.2; fy -= 0.05)
        for (let fx = 0.5; fx > 0.1; fx -= 0.05) {
          const x = r.left + r.width * fx;
          const y = r.top + r.height * fy;
          if (document.elementFromPoint(x, y)?.closest("[data-item]")?.getAttribute("data-item") === id) return { x, y };
        }
      return { x: r.left + r.width / 2, y: r.top + r.height * 0.75 };
    }, tulip.id);
    const gx = grab.x;
    const gy = grab.y;
    await page.mouse.move(gx, gy);
    await page.mouse.down();
    for (let k = 1; k <= 10; k++) await page.mouse.move(gx + (pad + 4 - gx) * (k / 10), gy);
    await page.waitForTimeout(1200);
    const sx1 = (await state(page)).sl;
    await page.mouse.up();
    await page.waitForTimeout(700);
    // 꾸미는 동안은 화면에만 둔다: 다 꾸몄어요로 저장한 뒤에 본다
    await visBtn(page, "다 꾸몄어요").click();
    await page.waitForTimeout(500);
    const moved = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.items.find((i) => i.id === tulip.id);
    check(`${name}: 물건을 끌어 가장자리에 대면 방이 넘어간다`, sx1 < sx0 - 100, { sx0, sx1 });
    const roomAfter = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.items;
    check(`${name}: 놓으면 틀 밖이던 왼쪽 칸으로 옮겨진다`, moved.x - moved.y < tulip.x - tulip.y - 4, {
      from: [tulip.x, tulip.y],
      to: [moved.x, moved.y],
      grab: [Math.round(gx), Math.round(gy), Math.round(pad)],
      changed: roomAfter.filter((i) => { const b = items.find((x) => x.id === i.id); return b && (b.x !== i.x || b.y !== i.y); }).map((i) => [i.key, i.x, i.y]),
      room: roomAfter.filter((i) => i.place === "room" && !i.wall).map((i) => [i.key, i.x, i.y, i.turn]),
    });
  } else {
    // 두 손가락 벌리기(크롬 CDP 터치)
    if (ENGINE === "chromium") {
      const cdp = await ctx.newCDPSession(page);
      // 손가락은 방 위에만: 뜬 것(도구 줄 - 폰은 오른쪽, 패드부터 왼쪽 - 과 패드부터 오른쪽에 뜬 칸)에 닿으면 그 손가락은 방이 받지 못한다
      const port = await page.locator(".room-view").boundingBox();
      const over = await page.evaluate(() =>
        [".rail", ".home-side"].map((sel) => document.querySelector(sel)?.getBoundingClientRect()).filter(Boolean).map((r) => ({ x: r.x, right: r.right })),
      );
      const mid = port.x + port.width / 2;
      let left = port.x;
      let right = port.x + port.width;
      for (const r of over) {
        if (r.x + (r.right - r.x) / 2 < mid) left = Math.max(left, r.right + 8);
        else right = Math.min(right, r.x - 8);
      }
      const cx = (left + right) / 2;
      const cy = port.y + port.height / 2;
      const reach = Math.min(90, (right - left) / 2 - 6);
      const z0 = (await state(page)).svgW;
      const touches = (d) => [ { x: cx - Math.min(d, reach), y: cy, id: 1 }, { x: cx + Math.min(d, reach), y: cy, id: 2 } ];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: touches(30) });
      for (let d = 34; d <= 90; d += 4) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touches(d) });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(300);
      const s = await state(page);
      check(`${name}: 두 손가락 벌리면 커진다(약 3배 → 최대 400%)`, s.svgW > z0 * 1.5, { z0, z1: s.svgW, label: s.label });
      check(`${name}: 페이지는 확대되지 않음`, (await page.evaluate(() => window.visualViewport?.scale ?? 1)) === 1);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: touches(90) });
      for (let d = 86; d >= 10; d -= 4) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touches(d) });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(300);
      const s1b = await state(page);
      check(`${name}: 오므리면 100% 에서 멈춘다`, s1b.label === "방 보기 배율 100%" && s1b.sw <= s1b.cw + 1, s1b);
      // 우리 방은 넘어가지 않는다: 한 손가락으로 쓸어도(100%) 페이지는 그대로
      await page.evaluate(() => window.scrollTo(0, 0));
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: cx, y: cy + 40, id: 1 }] });
      for (let y = cy + 30; y >= cy - 120; y -= 10) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: cx, y, id: 1 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(400);
      const sy = await page.evaluate(() => window.scrollY);
      check(`${name}: 100% 에서 방 위를 쓸어도 페이지는 그대로(우리 방은 넘어가지 않는다)`, sy === 0, { scrollY: sy });
    }
  }
  check(`${name}: 페이지 오류 없음`, errs.length === 0, errs);
  const hscroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`${name}: 가로 넘침 없음`, hscroll <= 0, hscroll);
  await ctx.close();
}
await browser.close();
db.close();
console.log(failed ? `${failed} FAILED` : "all ok");
process.exit(failed ? 1 : 0);
