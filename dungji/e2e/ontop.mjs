// 가구 위에 소품 올리기(shared/rules.ts 의 perchAt·carried, src/room/Room.tsx 의 윗면 끌기).
// 서버: 소품을 책상 칸에 올리고(한 칸에 하나, 소품이 아닌 것은 안 됨), 책상을 옮기거나 돌리면 소품이 같은 칸에 붙어 같이 가고,
// 위에 소품이 있으면 책상을 넣어 두지 못한다. 화면: 꾸미는 중에 소품을 책상 윗면으로 끌면 그 위에 올라가 윗면 높이에 그려지고,
// 책상을 끌면 위의 소품이 따라간다.
//
//   node --experimental-sqlite e2e/ontop.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]

import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const PERSIST = process.argv[3] ?? ".wrangler-test";
const ENGINE = process.argv[4] ?? "chromium";
const SHOTS = process.argv[5] ?? null;
const d1dir = join(PERSIST, "v3/d1/miniflare-D1DatabaseObject");
const db = new DatabaseSync(join(d1dir, readdirSync(d1dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")));
db.exec("PRAGMA busy_timeout = 5000");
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
async function api(cookie, method, path, body) {
  const res = await fetch(BASE + "/api" + path, { method, headers: { "content-type": "application/json", "x-dungji": "1", cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, cookie: res.headers.get("set-cookie")?.split(";")[0], ...(await res.json().catch(() => null)) };
}
async function signup(login, name, extra) {
  const r = await api("", "POST", "/auth/signup", { login: `${login}_${stamp}`, name, pw: await pbkdf2(`${login}_${stamp}`, "pw-12345"), ...extra });
  return { cookie: r.cookie, me: r.me };
}
const sky = await signup("sky", "하늘", { mode: "create", homeName: `책상 둥지 ${stamp}` });
const slug = sky.me.home;
const invite = (await api(sky.cookie, "GET", `/homes/${slug}`)).home.invite;
await signup("sea", "바다", { mode: "join", invite });
const homeId = one("SELECT id FROM couples WHERE slug = ?", slug).id;
sql("UPDATE couples SET coins = 50000 WHERE id = ?", homeId);

const pos = (id) => one("SELECT x, y, flip AS turn, place FROM items WHERE id = ?", id);
async function buy(key) {
  const r = await api(sky.cookie, "POST", "/shop/item", { key });
  return r.added?.id ?? r.home?.items.filter((i) => i.key === key).at(-1)?.id;
}
const move = (id, x, y, turn = 0) => api(sky.cookie, "POST", `/items/${id}/move`, { x, y, turn });

// 처음 방(7칸): 침대 (0,1)·스탠드 (0,4)·옷걸이 (0,3)·서랍장 (2,0)·튤립 (5,0)·냉장고 (6,0)·식탁 (5,2)·러그 (3,3)
const desk = await buy("desk");
const candles = await buy("candles");
const globe = await buy("globe");
const chair = await buy("chair_wood");

let r = await move(desk, 3, 5);
check("책상을 (3,5) 에 놓는다", r.status === 200, r);
r = await move(candles, 3, 5);
check("초를 책상 왼쪽 칸(3,5)에 올린다", r.status === 200 && pos(candles).x === 3 && pos(candles).y === 5, r);
r = await move(globe, 3, 5);
check("같은 칸에 지구본은 못 올린다(한 칸에 하나)", r.status === 409, r.status);
r = await move(globe, 4, 5);
check("지구본은 오른쪽 칸(4,5)에 올린다", r.status === 200, r);
r = await move(chair, 4, 5);
check("의자는 책상 위에 못 놓는다(소품만)", r.status === 409, r.status);

r = await move(desk, 3, 6);
check("책상을 한 칸 앞으로 옮기면 위의 소품도 같이 간다", r.status === 200 && pos(candles).y === 6 && pos(globe).y === 6 && pos(candles).x === 3 && pos(globe).x === 4, { desk: pos(desk), candles: pos(candles), globe: pos(globe) });
r = await move(desk, 3, 5, 1);
check(
  "책상을 돌리면(1×2) 소품이 같은 칸에 붙어 같이 돈다",
  r.status === 200 && pos(candles).x === 3 && pos(candles).y === 6 && pos(candles).turn === 1 && pos(globe).x === 3 && pos(globe).y === 5 && pos(globe).turn === 1,
  { desk: pos(desk), candles: pos(candles), globe: pos(globe) },
);
r = await api(sky.cookie, "POST", `/items/${desk}/store`, {});
check("위에 소품이 있으면 책상을 넣어 두지 못한다", r.status === 409 && /소품을 먼저 내려/.test(r.message ?? r.error?.message ?? JSON.stringify(r)), r);

// 화면 시험을 위해 처음 자리로: 책상 (3,5) 앞모습, 지구본은 책상 오른쪽 칸, 초는 바닥 (1,5)
await move(desk, 3, 5, 0);
await move(candles, 1, 5);
check("초를 바닥(1,5)으로 내린다", pos(candles).x === 1 && pos(candles).y === 5 && pos(globe).x === 4 && pos(globe).y === 5, { candles: pos(candles), globe: pos(globe) });

// 보여 줄 장면: 협탁 위 버섯 무드등(그려 둔 컵은 치운다), TV 장 위 랜턴(TV 앞), 낮은 책장 위 테라리움.
// 산 물건은 빈자리로 가니 가구 하나씩 사서 바로 옮긴다.
for (const [key, x, y] of [
  ["table_side", 5, 4],
  ["tv_stand", 5, 6],
  ["bookshelf_low", 2, 1],
]) {
  const id = await buy(key);
  r = await move(id, x, y);
  check(`${key} 를 (${x},${y}) 에`, r.status === 200, r);
}
for (const [key, x, y, name] of [
  ["lamp_mushroom", 5, 4, "협탁 위 버섯 무드등"],
  ["lantern", 6, 6, "TV 장 위 랜턴"],
  ["terrarium", 2, 1, "낮은 책장 위 테라리움"],
]) {
  const id = await buy(key);
  r = await move(id, x, y);
  check(name, r.status === 200, r);
}

const { chromium, webkit } = await import("playwright-core");
const browser = await (ENGINE === "webkit" ? webkit : chromium).launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const SEEN_JOINED = () => {
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    return typeof key === "string" && key.startsWith("dungji:joined:") ? "1" : get.call(this, key);
  };
};
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/** 방 좌표 (gx, gy, z) 의 화면 점(src/room/iso.tsx 의 proj 를 방 svg 의 화면 변환으로) */
const screenOf = (page, gx, gy, z = 0) =>
  page.evaluate(
    ([gx, gy, z]) => {
      const svg = document.querySelector("svg.room-svg");
      const pt = svg.createSVGPoint();
      pt.x = (gx - gy) * 28;
      pt.y = (gx + gy) * 14 - z * 28;
      const q = pt.matrixTransform(svg.getScreenCTM());
      return { x: q.x, y: q.y };
    },
    [gx, gy, z],
  );
/**
 * 그 물건만 눌리는 자리(앞의 물건에 가리지 않고, 아래에 겹친 물건도 없는 곳). 겹친 자리를 누르면 고른 물건이 잡히니
 * (src/room/Room.tsx 의 cycle) 책상 위 소품을 고른 채 책상을 끌 때는 소품과 겹치지 않는 곳을 누른다.
 */
const topPoint = (page, id) =>
  page.evaluate((id) => {
    const box = document.querySelector(`.room-svg [data-item="${id}"]`).getBoundingClientRect();
    for (let fy = 0.3; fy < 0.95; fy += 0.05)
      for (let fx = 0.25; fx < 0.8; fx += 0.05) {
        const x = box.left + box.width * fx;
        const y = box.top + box.height * fy;
        const ids = [...new Set(document.elementsFromPoint(x, y).map((el) => el.closest("[data-item]")?.getAttribute("data-item")).filter(Boolean))];
        if (ids.length === 1 && ids[0] === id) return { x, y };
      }
    return null;
  }, id);
/** 물건 그림의 화면 상자 아래 끝(그림의 바닥이 어느 높이에 그려졌나) */
const bottomOf = (page, id) => page.evaluate((id) => document.querySelector(`.room-svg [data-item="${id}"] [id$="-art-${id}"]`)?.getBoundingClientRect().bottom ?? null, id);
async function waitPos(id, want) {
  for (let i = 0; i < 40; i++) {
    const p = pos(id);
    if (p.x === want.x && p.y === want.y) return p;
    await new Promise((res) => setTimeout(res, 150));
  }
  return pos(id);
}
const btn = (page, name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
/** ⓘ 안내 시트의 '지금 꾸미기'로 꾸미기에 들어간다(꾸미는 동안은 사람이 비켜 있어 끄는 손을 가로막지 않는다) */
async function decorate(page) {
  await btn(page, "블라썸 안내").click();
  await btn(page, "지금 꾸미기").click();
  await btn(page, "다 꾸몄어요").waitFor({ timeout: 5_000 });
  await page.waitForTimeout(300);
}
/** 꾸미는 동안 화면에 둔 자리(data-at, 저장은 '다 꾸몄어요'에서): want 가 될 때까지 기다린다 */
async function waitDrawn(page, id, want) {
  const read = async () => {
    const [x, y, turn] = ((await page.locator(`.room-view [data-item="${id}"]`).first().getAttribute("data-at")) ?? "").split(",").map(Number);
    return { x, y, turn };
  };
  for (let i = 0; i < 40; i++) {
    const p = await read();
    if (p.x === want.x && p.y === want.y) return p;
    await page.waitForTimeout(150);
  }
  return read();
}
/** 꾸미는 중: 물건을 눌러 화면에서 (dx, dy) 만큼 끌어 놓는다 */
async function drag(page, from, dx, dy) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(from.x + (dx * k) / 12, from.y + (dy * k) / 12);
  await page.waitForTimeout(120);
  await page.mouse.up();
}

for (const [label, opts] of [
  ["desktop", { viewport: { width: 1280, height: 860 } }],
  ["phone", { viewport: { width: 393, height: 852 } }],
]) {
  // 매 크기마다 같은 자리에서 시작한다
  await move(desk, 3, 5, 0);
  await move(candles, 1, 5);
  const ctx = await browser.newContext({ deviceScaleFactor: 2, ...opts });
  const [name, value] = sky.cookie.split("=");
  await ctx.addCookies([{ name, value, url: BASE }]);
  await ctx.addInitScript(SEEN_JOINED);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/h/${encodeURIComponent(slug)}`);
  await page.locator(".room-svg").first().waitFor({ timeout: 20_000 });
  await page.waitForTimeout(1200);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `ontop-${label}-start-${ENGINE}.png`) });

  // 책상 위의 지구본은 윗면 높이(0.96)에 그려진다: 그림 묶음의 아래 끝(받침 앞 모서리)이 그 칸 앞 꼭짓점의 윗면 높이 쪽에 있다
  // (바닥에 그렸다면 바닥 꼭짓점 쪽에). 받침이 칸보다 작아 아래 끝은 꼭짓점보다 조금 위다.
  const lifted = (bottom, top, floor) => bottom !== null && bottom <= top + 3 && floor - bottom > 0.8 * (floor - top);
  const deskTop = await screenOf(page, 5, 6, 0.96);
  const floorAt = await screenOf(page, 5, 6, 0);
  const gb = await bottomOf(page, globe);
  check(`${label}: 책상 위 지구본이 윗면 높이에 그려진다`, lifted(gb, deskTop.y, floorAt.y), { gb, deskTop: deskTop.y, floor: floorAt.y });

  // 꾸미기에 들어가 바닥의 초를 책상 왼쪽 칸 윗면으로 끈다
  await decorate(page);
  const from = await topPoint(page, candles);
  check(`${label}: 바닥의 초가 눌리는 자리가 있다`, Boolean(from), from);
  if (from) {
    const a = await screenOf(page, 1.5, 5.5, 0);
    const b = await screenOf(page, 3.5, 5.5, 0.96);
    await drag(page, from, b.x - a.x, b.y - a.y);
    const p = await waitDrawn(page, candles, { x: 3, y: 5 });
    check(`${label}: 초를 책상 윗면으로 끌면 그 칸(3,5)에 올라간다`, p.x === 3 && p.y === 5, p);
    await page.waitForTimeout(400);
    const cb = await bottomOf(page, candles);
    const top = await screenOf(page, 4, 6, 0.96);
    const floor = await screenOf(page, 4, 6, 0);
    check(`${label}: 올린 초는 윗면 높이에 그려진다`, lifted(cb, top.y, floor.y), { cb, top: top.y, floor: floor.y });
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `ontop-${label}-candles-${ENGINE}.png`) });
  }

  // 책상을 끌어 한 칸 뒤(3,4)로 - 위의 초와 지구본이 따라간다
  const deskAt = await topPoint(page, desk);
  check(`${label}: 책상이 눌리는 자리가 있다`, Boolean(deskAt), deskAt);
  if (deskAt) {
    const a = await screenOf(page, 3, 5, 0);
    const b = await screenOf(page, 3, 4, 0);
    await drag(page, deskAt, b.x - a.x, b.y - a.y);
    const d = await waitDrawn(page, desk, { x: 3, y: 4 });
    const c = await waitDrawn(page, candles, { x: 3, y: 4 });
    const g = await waitDrawn(page, globe, { x: 4, y: 4 });
    check(`${label}: 책상을 끌면 위의 초·지구본이 따라간다`, d.y === 4 && c.x === 3 && c.y === 4 && g.x === 4 && g.y === 4, { d, c, g });
    await page.waitForTimeout(500);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `ontop-${label}-desk-moved-${ENGINE}.png`) });
  }
  const done = page.getByRole("button", { name: "다 꾸몄어요" });
  if (await done.isVisible().catch(() => false)) await done.click();
  await page.waitForTimeout(500);
  if (deskAt) {
    const [d, c, g] = [await waitPos(desk, { x: 3, y: 4 }), await waitPos(candles, { x: 3, y: 4 }), await waitPos(globe, { x: 4, y: 4 })];
    check(`${label}: 다 꾸몄어요로 책상과 위의 초·지구본이 함께 저장된다`, d.y === 4 && c.x === 3 && c.y === 4 && g.x === 4 && g.y === 4, { d, c, g });
  }
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `ontop-${label}-end-${ENGINE}.png`) });
  check(`${label}: 화면 오류 없음`, errors.length === 0, errors);
  await ctx.close();
}

await browser.close();
db.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
