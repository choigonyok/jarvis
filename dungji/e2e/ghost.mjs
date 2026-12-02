// 물건 뒤의 실루엣 시험(src/room/ghosts.ts, Room.tsx 의 실루엣 층): 내 사람을 방 가운데에 세우고 상대가 그 앞 칸으로
// 조리대·냉장고를 옮기면, 가린 물건의 그림 모양 안에서만 내 사람의 실루엣이 생기고 물건을 치우면 사라지는지.
// 실루엣은 화면 읽기·누르기에 끼지 않는다. 둘이 같은 냉장고 뒤에서 겹쳐 서면 뒤 사람(나)의 실루엣에서 앞 사람(상대)의
// 몸을 빼는지(앞 사람 실루엣에는 빼지 않는다). 마지막 인자에 폴더를 주면 장면을 찍는다.
//
//   node --experimental-sqlite e2e/ghost.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]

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
const yun = await signup("gh", "하늘", { mode: "create", homeName: `실루엣 방 ${tag}` });
const slug = yun.me.home;
const invite = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home.invite;
const eun = await signup("gh2", "바다", { mode: "join", invite });
const homeId = db.prepare("SELECT couple_id FROM users WHERE id = ?").get(yun.me.id).couple_id;
db.prepare("UPDATE couples SET coins = coins + 3000 WHERE id = ?").run(homeId);
const buy = async (key) => (await call(yun.cookie, "POST", "/shop/item", { key })).json.added;
const fridge = await buy("fridge_big");
const counter = await buy("kitchen_counter");
const move = async (item, x, y) => {
  // 상대가 옮긴다: 내가 옮긴 것은 내 화면이 이미 안다고 보고 다시 읽지 않는다
  const r = await call(eun.cookie, "POST", `/items/${item.id}/move`, { x, y, turn: 0, wall: null });
  if (r.status !== 200) console.log("move", item.key, x, y, r.status, r.json.error);
};
const SEEN = () => {
  const g = Storage.prototype.getItem;
  Storage.prototype.getItem = function (k) {
    return typeof k === "string" && k.startsWith("dungji:joined:") ? "1" : g.call(this, k);
  };
};
const browser = await (ENGINE === "webkit" ? webkit : chromium).launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Seoul", locale: "ko-KR", colorScheme: "dark" });
await ctx.addInitScript(SEEN);
await ctx.addCookies([{ name: "dj", value: yun.cookie.split("=")[1], url: BASE }]);
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await p.goto(`${BASE}/h/${slug}`);
await p.locator("h1").first().waitFor();
await p.waitForTimeout(1500);
// 방 전체가 보이게 가장 작게
for (let k = 0; k < 6; k++) {
  const out = p.getByRole("button", { name: "방 작게 보기" });
  if (!(await out.isEnabled().catch(() => false))) break;
  await out.click();
  await p.waitForTimeout(250);
}
await p.waitForTimeout(600);
const pt = (gx, gy, z = 0) =>
  p.evaluate(([gx, gy, z]) => {
    const svg = document.querySelector(".room-svg");
    const q = svg.createSVGPoint();
    q.x = (gx - gy) * 28;
    q.y = (gx + gy) * 14 - z * 28;
    const s = q.matrixTransform(svg.getScreenCTM());
    return { x: s.x, y: s.y };
  }, [gx, gy, z]);
const shoot = async (name) => {
  if (!OUT) return;
  const c = await pt(4.6, 3.8, 0.9);
  await p.screenshot({ path: join(OUT, `${name}-${ENGINE}.png`), clip: { x: Math.max(0, c.x - 120), y: Math.max(0, c.y - 110), width: 240, height: 190 } });
  await p.screenshot({ path: join(OUT, `${name}-${ENGINE}-full.png`) });
};
/** 내 사람의 실루엣들: 어느 물건 그림이 가렸나(mask 이름에 그 물건 id 가 든다), 화면 범위, 읽기·누르기 */
const ghostsOfMe = () =>
  p.locator(".actor-ghost").evaluateAll(
    (els, me) =>
      els
        .filter((e) => (e.getAttribute("mask") ?? "").includes(me))
        .map((e) => {
          const r = e.getBoundingClientRect();
          return { mask: e.getAttribute("mask"), hidden: e.getAttribute("aria-hidden"), events: e.getAttribute("pointer-events"), w: r.width, h: r.height };
        }),
    yun.me.id,
  );
// 내 사람을 (4.5, 3.5)에 세우고, 상대가 그 앞 칸으로 물건을 옮겨 가린다
await move(fridge, 0, 5);
await move(counter, 5, 6);
await p.waitForTimeout(1200);
let at = await pt(4.5, 3.5);
await p.mouse.click(at.x, at.y);
await p.waitForTimeout(5000);
await shoot("open");
const of = (list, item) => list.filter((g) => g.mask.includes(item.id));
let mine = await ghostsOfMe();
check("앞에 가리는 물건이 없으면 그 물건의 실루엣이 없다", of(mine, counter).length === 0 && of(mine, fridge).length === 0, mine);
await move(counter, 4, 4);
await p.waitForTimeout(2500);
await shoot("counter");
mine = await ghostsOfMe();
check("조리대가 앞을 가리면 그 그림 모양 안에 실루엣", of(mine, counter).length === 1 && mine.every((g) => g.w > 10 && g.h > 10), mine);
check("실루엣은 화면 읽기·누르기에 끼지 않는다", mine.length > 0 && mine.every((g) => g.hidden === "true" && g.events === "none"), mine);
await move(counter, 5, 6);
await move(fridge, 4, 4);
await p.waitForTimeout(2500);
await shoot("fridge");
mine = await ghostsOfMe();
check("조리대를 치우고 냉장고로 가리면 냉장고의 실루엣만", of(mine, fridge).length === 1 && of(mine, counter).length === 0, mine);
await move(fridge, 0, 5);
await p.waitForTimeout(2500);
mine = await ghostsOfMe();
check("가린 물건을 치우면 그 실루엣도 사라진다", of(mine, fridge).length === 0 && of(mine, counter).length === 0, mine);

// 둘이 겹쳐 서기: 상대도 창을 열고 내 사람의 대각선 앞 칸으로 걸어간다(화면에서 바로 아래, 반 몸쯤). 그 앞에 옷장을
// 세우면 둘 다 옷장 뒤에서 몸이 겹친다.
const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Seoul", locale: "ko-KR", colorScheme: "dark" });
await ctx2.addInitScript(SEEN);
await ctx2.addCookies([{ name: "dj", value: eun.cookie.split("=")[1], url: BASE }]);
const q = await ctx2.newPage();
q.on("pageerror", (e) => errors.push(String(e)));
await q.goto(`${BASE}/h/${slug}`);
await q.locator("h1").first().waitFor();
await q.waitForTimeout(1500);
for (let k = 0; k < 6; k++) {
  const out = q.getByRole("button", { name: "방 작게 보기" });
  if (!(await out.isEnabled().catch(() => false))) break;
  await out.click();
  await q.waitForTimeout(250);
}
await q.waitForTimeout(600);
const ptOn = (page, gx, gy, z = 0) =>
  page.evaluate(([gx, gy, z]) => {
    const svg = document.querySelector(".room-svg");
    const r = svg.createSVGPoint();
    r.x = (gx - gy) * 28;
    r.y = (gx + gy) * 14 - z * 28;
    const s = r.matrixTransform(svg.getScreenCTM());
    return { x: s.x, y: s.y };
  }, [gx, gy, z]);
// 나는 (4.5, 3.5) 그대로, 상대는 (5.5, 4.5): 상대를 나중에(앞에) 그리고 화면에서 같은 가로 자리, 반 몸 아래
const cellOf = (who) => p.locator(`[data-actor="${who}"]`).first().getAttribute("data-cell").catch(() => null);
for (let k = 0; k < 3 && (await cellOf(eun.me.id)) !== "5,4"; k++) {
  await q.keyboard.press("Escape");
  const at2 = await ptOn(q, 5.5, 4.5);
  await q.mouse.click(at2.x, at2.y);
  await p.waitForTimeout(5000);
}
check("상대가 내 대각선 앞 칸에 선다", (await cellOf(eun.me.id)) === "5,4" && (await cellOf(yun.me.id)) === "4,3", [await cellOf(yun.me.id), await cellOf(eun.me.id)]);
const wardrobe = await buy("wardrobe");
await move(wardrobe, 6, 4);
await p.waitForTimeout(2500);
await shoot("overlap");
if (OUT) {
  // 견줄 그림: mask 에서 앞 사람을 빼지 않았을 때(뺀 묶음만 잠깐 숨긴다)
  await p.evaluate(() => document.querySelectorAll("[data-ghost-cut]").forEach((g) => g.setAttribute("display", "none")));
  await shoot("overlap-nocut");
  await p.evaluate(() => document.querySelectorAll("[data-ghost-cut]").forEach((g) => g.removeAttribute("display")));
}
/** 실루엣마다: 누구의, 어느 물건의, mask 에서 뺀 사람들, 뺀 몸 그림이 방에 있나 */
const ghostCuts = () =>
  p.locator(".actor-ghost").evaluateAll((els) =>
    els.map((e) => {
      const id = (e.getAttribute("mask") ?? "").replace(/^url\(#|\)$/g, "");
      const m = document.getElementById(id);
      const cut = [...(m?.querySelectorAll("[data-ghost-cut]") ?? [])].flatMap((g) => g.getAttribute("data-ghost-cut").split(" "));
      const bodies = [...(m?.querySelectorAll("[data-ghost-cut] use") ?? [])].map((u) => Boolean(document.getElementById((u.getAttribute("href") ?? "").slice(1))));
      // 뺀 묶음 뒤에 다시 남긴 물건 조각의 수(누운 사람 앞의 이불 조각)
      const groups = [...(m?.children ?? [])];
      const firstCut = groups.findIndex((g) => g.hasAttribute("data-ghost-cut"));
      const after = firstCut < 0 ? 0 : groups.slice(firstCut + 1).filter((g) => !g.hasAttribute("data-ghost-cut")).length;
      return { mask: id, cut, bodies, after };
    }),
  );
const cuts = await ghostCuts();
const mineBehind = cuts.filter((g) => g.mask.includes(yun.me.id) && g.mask.includes(wardrobe.id));
const hersBehind = cuts.filter((g) => g.mask.includes(eun.me.id) && g.mask.includes(wardrobe.id));
check("겹쳐 서면 둘 다 옷장 뒤의 실루엣이 있다", mineBehind.length === 1 && hersBehind.length === 1, cuts);
check(
  "뒤 사람(나)의 실루엣은 앞 사람(상대)의 몸을 뺀다",
  mineBehind.length === 1 && mineBehind[0].cut.some((c) => c.includes(eun.me.id)) && mineBehind[0].bodies.length > 0 && mineBehind[0].bodies.every(Boolean),
  mineBehind,
);
check("앞 사람(상대)의 실루엣은 뒤 사람의 몸을 빼지 않는다", hersBehind.length === 1 && !hersBehind[0].cut.some((c) => c.includes(yun.me.id)), hersBehind);

// 누운 사람 너머: 침대를 방 가운데 (2, 3)으로(머리판이 y=3 쪽) 옮기고, 상대는 침대를 눌러 눕고, 나는 머리판 한가운데
// 바로 뒤 칸 (2, 2)에 선다. 침대 그림은 누운 사람 사이로 나뉘니, 내 실루엣의 mask 는 그린 차례대로 칠한다 - 상대의 보이는
// 몸은 빼고, 그 앞의 이불 조각은 다시 남긴다. 그 칸은 머리판 그림이 덮어 손으로는 못 누르니, 바닥 묶음에 그 자리의 클릭을
// 바로 보낸다.
const bed = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home.items.find((i) => i.key === "bed_wood");
await call(eun.cookie, "POST", `/items/${wardrobe.id}/store`, {});
await move(bed, 2, 3);
const settled = await p
  .locator(`[data-item="${wardrobe.id}"]`)
  .waitFor({ state: "detached", timeout: 15000 })
  .then(() => true)
  .catch(() => false);
check("옷장을 넣어 두면 내 창에서도 사라진다", settled);
// 상대 쿠키로 옮긴 것은 상대 창이 다시 읽지 않으니 새로 연다
await q.reload();
await q.locator("h1").first().waitFor();
await q.waitForTimeout(1500);
// 둘이 쓰는 침대는 누른 쪽에 눕는다: 왼쪽(머리판 한가운데 뒤 칸 (2, 2) 쪽) 요 위를 누른다
const lieAt = await ptOn(q, 2.6, 4.2, 0.72);
await q.mouse.click(lieAt.x, lieAt.y);
await p.keyboard.press("Escape");
at = await pt(2.5, 2.5);
await p.locator("[data-floor]").evaluate((el, { x, y }) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y })), at);
await p.waitForTimeout(9000);
const inBed = (who) => p.locator(`[data-item="${bed.id}"] [id$="-body-${who.replace(/[^\w-]/g, "")}"]`).count();
check("상대는 침대에 눕고 나는 머리판 뒤 칸에 선다", (await inBed(eun.me.id)) === 1 && (await cellOf(yun.me.id)) === "2,2", [await inBed(eun.me.id), await cellOf(yun.me.id)]);
const bedCuts = (await ghostCuts()).filter((g) => g.mask.includes(yun.me.id) && g.mask.includes(bed.id));
check(
  "침대 뒤에 서면 누운 상대의 몸을 내 실루엣에서 빼고, 그 앞 조각은 다시 남긴다",
  bedCuts.length === 1 && bedCuts[0].cut.some((c) => c.includes(eun.me.id)) && bedCuts[0].bodies.every(Boolean) && bedCuts[0].after > 0,
  bedCuts,
);
if (OUT) {
  const c = await pt(2, 3.2, 0.6);
  const clip = { x: Math.max(0, c.x - 120), y: Math.max(0, c.y - 110), width: 240, height: 190 };
  await p.screenshot({ path: join(OUT, `bed-${ENGINE}.png`), clip });
  await p.evaluate(() => document.querySelectorAll("[data-ghost-cut]").forEach((g) => g.setAttribute("display", "none")));
  await p.screenshot({ path: join(OUT, `bed-nocut-${ENGINE}.png`), clip });
  await p.evaluate(() => document.querySelectorAll("[data-ghost-cut]").forEach((g) => g.removeAttribute("display")));
}
await ctx2.close();
check("화면 오류 없음", errors.length === 0, errors);
await browser.close();
console.log(`\n${ENGINE}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
