// 둘이 쓰는 가구의 자리별 누르기와 겹치지 않기 시험(src/life/spots.ts 의 spotsNear·Place, stage.ts 의 holder, Room.tsx 의 itemTap):
// 두 사람이 창을 따로 열고, 소파·침대의 왼쪽을 누르면 왼쪽 자리에, 오른쪽을 누르면 오른쪽 자리에 드는지. 상대가 앉거나
// 누운 자리, 서 있는 바닥 칸을 누르면 겹쳐 들지 않고 알리는지(내 사람은 그대로). '더 보기'와 설정에 방 저장이 없는지.
//
//   node --experimental-sqlite e2e/seats.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]

import { chromium, webkit } from "playwright-core";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const PERSIST = process.argv[3] ?? ".wrangler-test";
const ENGINE = process.argv[4] ?? "chromium";
const OUT = process.argv[5] ?? null;
if (OUT) mkdirSync(OUT, { recursive: true });

let failed = 0;
let passed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}
const d1dir = join(PERSIST, "v3/d1/miniflare-D1DatabaseObject");
const db = new DatabaseSync(join(d1dir, readdirSync(d1dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")));
db.prepare("DELETE FROM claims WHERE kind = 'signup'").run();
async function pbkdf2(login, pw) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(`dungji:v1:${login}`), iterations: 600_000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function call(cookie, method, path, body) {
  const res = await fetch(BASE + "/api" + path, { method, headers: { "content-type": "application/json", "x-dungji": "1", cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = res.headers.get("set-cookie");
  return { status: res.status, json: await res.json(), cookie: set ? set.split(";")[0] : cookie };
}
const tag = Date.now().toString(36).slice(-4);
async function signup(login, name, extra) {
  const r = await call("", "POST", "/auth/signup", { login: `${login}_${tag}`, name, pw: await pbkdf2(`${login}_${tag}`, "password1"), ...extra });
  return { cookie: r.cookie, me: r.json.me };
}
const sky = await signup("st", "하늘", { mode: "create", homeName: `자리 방 ${tag}` });
const slug = sky.me.home;
const invite = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.invite;
const sea = await signup("st2", "바다", { mode: "join", invite });
const homeId = db.prepare("SELECT couple_id FROM users WHERE id = ?").get(sky.me.id).couple_id;
db.prepare("UPDATE couples SET coins = coins + 3000 WHERE id = ?").run(homeId);
// 처음 방(7칸): 원목 침대 (0, 1), 빈 가운데. 소파를 아래쪽 가운데 (2, 5)에 앞(+y)을 보게 둔다.
const sofa = (await call(sky.cookie, "POST", "/shop/item", { key: "sofa_two" })).json.added;
const moved = await call(sky.cookie, "POST", `/items/${sofa.id}/move`, { x: 2, y: 5, turn: 0, wall: null });
check("(준비) 소파를 (2, 5)에", moved.status === 200, moved.json);
const items0 = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.items;
const bed = items0.find((i) => i.key === "bed_wood");
const rugs = items0.filter((i) => i.key.startsWith("rug")).map((i) => i.id);
check("(준비) 처음 방의 원목 침대는 (0, 1)", bed?.x === 0 && bed?.y === 1 && bed?.turn === 0, bed);

const SEEN = () => {
  const g = Storage.prototype.getItem;
  Storage.prototype.getItem = function (k) {
    return typeof k === "string" && k.startsWith("dungji:joined:") ? "1" : g.call(this, k);
  };
};
const browser = await (ENGINE === "webkit" ? webkit : chromium).launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const errors = [];
async function open(who) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Seoul", locale: "ko-KR", colorScheme: "light" });
  await ctx.addInitScript(SEEN);
  await ctx.addCookies([{ name: "dj", value: who.cookie.split("=")[1], url: BASE }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("WebSocket") && errors.push(m.text()));
  await page.goto(`${BASE}/h/${slug}`);
  await page.locator("h1").first().waitFor();
  await page.waitForTimeout(1500);
  // 방 전체가 보이게 가장 작게
  for (let k = 0; k < 6; k++) {
    const out = page.getByRole("button", { name: "방 작게 보기" });
    if (!(await out.isEnabled().catch(() => false))) break;
    await out.click();
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(600);
  return page;
}
const p = await open(sky);
const q = await open(sea);

/** 방 좌표(바닥 gx, gy, 높이 z)의 화면 점 */
const ptOn = (page, gx, gy, z = 0) =>
  page.evaluate(([gx, gy, z]) => {
    const svg = document.querySelector(".room-svg");
    const r = svg.createSVGPoint();
    r.x = (gx - gy) * 28;
    r.y = (gx + gy) * 14 - z * 28;
    const s = r.matrixTransform(svg.getScreenCTM());
    return { x: s.x, y: s.y };
  }, [gx, gy, z]);
/** 후보 방 점들 가운데 화면 맨 위에 그 물건이 그려진 첫 점(사람의 누르는 곳이 덮은 점은 건너뛴다) */
async function itemPoint(page, itemId, cands) {
  for (const [gx, gy, z] of cands) {
    const at = await ptOn(page, gx, gy, z);
    const hit = await page.evaluate(
      ({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return el?.closest("[data-actor]") ? null : (el?.closest("[data-item]")?.getAttribute("data-item") ?? null);
      },
      at,
    );
    if (hit === itemId) return at;
  }
  return null;
}
/** 그 물건을 눌러 본다(누를 점을 못 찾으면 실패로 적는다) */
async function tapItem(page, itemId, cands, what) {
  const at = await itemPoint(page, itemId, cands);
  if (!at) {
    check(`${what}: 누를 점을 찾는다`, false, cands);
    return false;
  }
  await page.mouse.click(at.x, at.y);
  return true;
}
/** 그 칸 안에서 바닥(또는 러그)이 맨 위인 점: 서 있는 사람의 누르는 곳(머리·몸통, 발밑까지 조금)은 피한다 - 사람을 누르면 그 사람의 판이 뜬다 */
async function floorPoint(page, cx, cy) {
  for (const [dx, dy] of [[0.5, 0.92], [0.08, 0.92], [0.92, 0.08], [0.15, 0.5], [0.85, 0.5], [0.5, 0.5]]) {
    const at = await ptOn(page, cx + dx, cy + dy);
    const ok = await page.evaluate(
      ({ x, y, rugs }) => {
        const el = document.elementFromPoint(x, y);
        return Boolean(el && !el.closest("[data-actor]") && (el.closest("[data-floor]") || rugs.includes(el.closest("[data-item]")?.getAttribute("data-item"))));
      },
      { ...at, rugs },
    );
    if (ok) return at;
  }
  return ptOn(page, cx + 0.5, cy + 0.5);
}
const cellOf = (page, who) => page.locator(`[data-actor="${who}"]`).first().getAttribute("data-cell").catch(() => null);
/** 그 사람의 몸이 그 물건 그림 사이에 끼워져 그려졌나(앉거나 누웠다) */
const seatedIn = (page, itemId, who) => page.locator(`[data-item="${itemId}"] [id$="-body-${who.replace(/[^\w-]/g, "")}"]`).count();
const toastSays = (page, text) =>
  page
    .locator(".toast", { hasText: text })
    .first()
    .waitFor({ timeout: 4000 })
    .then(() => true)
    .catch(() => false);
const settle = (ms = 7000) => p.waitForTimeout(ms);
const shot = async (page, name) => OUT && page.screenshot({ path: join(OUT, `${name}-${ENGINE}.png`) });

// 소파: 왼쪽 자리(모형 x 0.6) = 방 (2.6, 5.64), 오른쪽 자리(1.4) = (3.4, 5.64). 앉는 판 높이 0.44.
// 왼쪽 반·오른쪽 반의 누를 만한 곳: 앉는 판 앞쪽, 팔걸이 쪽, 앞면, 등받이 꼭대기
const sofaLeft = [[2.15, 5.95, 0.3], [2.1, 5.8, 0.46], [2.3, 5.95, 0.2], [2.25, 5.15, 0.88], [2.45, 5.9, 0.46], [2.6, 5.98, 0.15]];
const sofaRight = [[3.85, 5.95, 0.3], [3.9, 5.8, 0.46], [3.7, 5.95, 0.2], [3.75, 5.15, 0.88], [3.55, 5.9, 0.46], [3.4, 5.98, 0.15]];

// 하늘을 먼저 빈칸 (4, 1)에 세워 둔다(시키지 않으면 스스로 지내다 바다 옆자리에 앉으러 가기도 한다)
let at = await floorPoint(p, 4, 1);
await p.mouse.click(at.x, at.y);
await settle(5000);
check("(준비) 하늘이 (4, 1) 칸에 선다", (await cellOf(p, sky.me.id)) === "4,1", await cellOf(p, sky.me.id));

// ── 바다가 소파 왼쪽을 누르면 왼쪽 자리에 ──
await tapItem(q, sofa.id, sofaLeft, "바다가 소파 왼쪽");
await settle();
check("바다가 소파 왼쪽을 누르면 왼쪽 자리에 앉는다(내 창에서도)", (await seatedIn(p, sofa.id, sea.me.id)) === 1 && (await cellOf(p, sea.me.id)) === "2,5", [await seatedIn(p, sofa.id, sea.me.id), await cellOf(p, sea.me.id)]);
await shot(p, "sofa-sea-left");

// ── 하늘이 같은 왼쪽을 누르면 겹쳐 앉지 않고 알린다 ──
const skyBefore = await cellOf(p, sky.me.id);
await tapItem(p, sofa.id, sofaLeft, "하늘이 소파 왼쪽");
check("바다가 앉은 왼쪽을 누르면 '바다가 앉아 있는 자리예요'", await toastSays(p, "바다가 앉아 있는 자리예요"));
await settle(3000);
check("하늘은 그 자리로 가지 않는다(제자리)", (await cellOf(p, sky.me.id)) === skyBefore && (await seatedIn(p, sofa.id, sky.me.id)) === 0, [skyBefore, await cellOf(p, sky.me.id)]);

// ── 하늘이 오른쪽을 누르면 오른쪽 자리에 나란히 ──
await tapItem(p, sofa.id, sofaRight, "하늘이 소파 오른쪽");
await settle();
check("하늘이 소파 오른쪽을 누르면 오른쪽 자리에 앉는다", (await seatedIn(p, sofa.id, sky.me.id)) === 1 && (await cellOf(p, sky.me.id)) === "3,5", await cellOf(p, sky.me.id));
check("바다는 왼쪽 자리 그대로(둘이 나란히)", (await cellOf(p, sea.me.id)) === "2,5" && (await seatedIn(p, sofa.id, sea.me.id)) === 1, await cellOf(p, sea.me.id));
check("바다의 창에서도 둘이 나란히", (await cellOf(q, sky.me.id)) === "3,5" && (await cellOf(q, sea.me.id)) === "2,5", [await cellOf(q, sky.me.id), await cellOf(q, sea.me.id)]);
await shot(p, "sofa-both");

// ── 바닥: 바다가 선 칸에는 서지 못한다 ──
await q.keyboard.press("Escape");
at = await floorPoint(q, 3, 3);
await q.mouse.click(at.x, at.y);
await settle();
check("(준비) 바다가 일어나 (3, 3) 칸에 선다", (await cellOf(p, sea.me.id)) === "3,3", await cellOf(p, sea.me.id));
at = await floorPoint(p, 3, 3);
await p.mouse.click(at.x, at.y);
check("바다가 선 칸을 누르면 '바다가 서 있는 곳이에요'", await toastSays(p, "바다가 서 있는 곳이에요"));
await settle(3000);
check("하늘은 소파에 그대로(겹쳐 서지 않는다)", (await cellOf(p, sky.me.id)) === "3,5" && (await seatedIn(p, sofa.id, sky.me.id)) === 1, await cellOf(p, sky.me.id));
at = await ptOn(p, 4.5, 3.5);
await p.mouse.click(at.x, at.y);
await settle();
check("옆 빈칸은 누르면 간다", (await cellOf(p, sky.me.id)) === "4,3", await cellOf(p, sky.me.id));

// ── 침대: 바다가 오른쪽을 누르면 오른쪽에 눕고, 하늘은 그 자리에 못 눕고 왼쪽에는 눕는다 ──
// 원목 침대 (0, 1) 돌림 0: 왼쪽 자리(모형 x 0.59)는 방 x 0~1, 오른쪽(1.41)은 x 1~2. 요 높이 0.71, 머리판 높이 1.45.
const bedLeft = [[0.35, 2.75, 0.5], [0.3, 2.4, 0.73], [0.5, 2.9, 0.3], [0.25, 1.1, 1.4], [0.6, 2.6, 0.73], [0.2, 2.95, 0.2]];
const bedRight = [[1.65, 2.75, 0.5], [1.7, 2.4, 0.73], [1.5, 2.9, 0.3], [1.75, 1.1, 1.4], [1.4, 2.6, 0.73], [1.8, 2.95, 0.2]];
await tapItem(q, bed.id, bedRight, "바다가 침대 오른쪽");
await settle(9000);
const seaBed = await cellOf(p, sea.me.id);
check("바다가 침대 오른쪽을 누르면 오른쪽에 눕는다", (await seatedIn(p, bed.id, sea.me.id)) === 1 && seaBed?.startsWith("1,"), seaBed);
await shot(p, "bed-sea-right");
await tapItem(p, bed.id, bedRight, "하늘이 침대 오른쪽");
check("바다가 누운 오른쪽을 누르면 '바다가 누워 있는 자리예요'", await toastSays(p, "바다가 누워 있는 자리예요"));
await settle(3000);
check("하늘은 제자리", (await cellOf(p, sky.me.id)) === "4,3" && (await seatedIn(p, bed.id, sky.me.id)) === 0, await cellOf(p, sky.me.id));
await tapItem(p, bed.id, bedLeft, "하늘이 침대 왼쪽");
await settle(9000);
const skyBed = await cellOf(p, sky.me.id);
check("하늘이 침대 왼쪽을 누르면 왼쪽에 눕는다(둘이 나란히)", (await seatedIn(p, bed.id, sky.me.id)) === 1 && skyBed?.startsWith("0,") && (await seatedIn(p, bed.id, sea.me.id)) === 1, [skyBed, await cellOf(p, sea.me.id)]);
await shot(p, "bed-both");

// ── 방 저장은 없다 ──
await p.keyboard.press("Escape");
await p.getByRole("navigation", { name: "블라썸 메뉴" }).getByRole("button", { name: "더 보기" }).first().click();
const sheet = p.getByRole("dialog", { name: "더 보기" });
const opened = await sheet
  .waitFor({ timeout: 4000 })
  .then(() => true)
  .catch(() => false);
check("'더 보기'에 동물은 있고 방 저장은 없다", opened && (await sheet.getByText("동물", { exact: true }).count()) > 0 && (await sheet.getByText("방 저장").count()) === 0, opened);

check("화면 오류가 없다", errors.length === 0, errors.slice(0, 5));
await browser.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
