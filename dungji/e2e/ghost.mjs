// 물건 뒤의 실루엣 시험(src/room/ghosts.ts, Room.tsx 의 실루엣 층): 내 사람을 방 가운데에 세우고 상대가 그 앞 칸으로
// 조리대·냉장고를 옮기면, 가린 물건의 그림 모양 안에서만 내 사람의 실루엣이 생기고 물건을 치우면 사라지는지.
// 실루엣은 화면 읽기·누르기에 끼지 않는다. 마지막 인자에 폴더를 주면 장면을 찍는다.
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
check("화면 오류 없음", errors.length === 0, errors);
await browser.close();
console.log(`\n${ENGINE}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
