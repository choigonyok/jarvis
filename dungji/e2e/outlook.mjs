// 창밖 풍경 시험(shared/outlook.ts): 설정에서 풍경 하나를 고르면 방의 네모 창·동그란 창·통창·파노라마 통창 모두에 그 풍경이 보이고(시각에 맞춰),
// 손님도 같은 풍경을 보며, 하늘만으로 되돌릴 수 있다. 없는 풍경은 받지 않는다.
//
//   node --experimental-sqlite e2e/outlook.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]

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
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 400)}` : ""}`);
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

const sky = await signup("osky", "하늘", { mode: "create", homeName: `풍경 방 ${tag}` });
const slug = sky.me.home;
const invite = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.invite;
const sea = await signup("osea", "바다", { mode: "join", invite });
const moon = await signup("omoon", "달", { mode: "create", homeName: `이웃 방 ${tag}` });

// ── API ──
let r = await call(sky.cookie, "GET", `/homes/${slug}`);
check("처음에는 풍경 없이 하늘만", r.json.home.outlook === null, r.json.home.outlook);
r = await call(sky.cookie, "PATCH", "/home", { outlook: "volcano" });
check("없는 풍경은 받지 않는다", r.status === 400, r);
r = await call(sky.cookie, "PATCH", "/home", { outlook: "river" });
check("강 뷰를 고른다", r.status === 200 && r.json.home.outlook === "river", r.json?.home?.outlook);
r = await call(moon.cookie, "GET", `/homes/${slug}`);
check("손님에게도 같은 풍경", r.json.home.outlook === "river", r.json.home.outlook);
r = await call(sky.cookie, "PATCH", "/home", { intro: "풍경을 바꾸지 않는 저장" });
check("다른 것만 저장하면 풍경은 그대로", r.json.home.outlook === "river", r.json.home.outlook);
r = await call(sky.cookie, "PATCH", "/home", { outlook: null });
check("하늘만으로 되돌린다", r.json.home.outlook === null, r.json.home.outlook);

// 동그란 창·통창·파노라마 통창을 들인다(네모 창은 처음 방의 오른쪽 벽에 있다)
const homeId = db.prepare("SELECT id FROM couples WHERE slug = ?").get(slug).id;
db.prepare("UPDATE couples SET coins = coins + 1500 WHERE id = ?").run(homeId);
r = await call(sky.cookie, "POST", "/shop/item", { key: "wall_round_window" });
const round = r.json?.home?.items.find((i) => i.key === "wall_round_window");
check("(준비) 동그란 창을 들인다", r.status === 200 && round?.place === "room", r.json);
r = await call(sky.cookie, "POST", "/shop/item", { key: "wall_window_tall" });
const tall = r.json?.home?.items.find((i) => i.key === "wall_window_tall");
check("(준비) 통창을 들인다(벽의 빈 세 칸)", r.status === 200 && tall?.place === "room" && tall.wall !== null, r.json);
// 파노라마 통창(벽 다섯 칸): 빈 다섯 칸이 없으면 넣어 두고, 자리를 비우면 꺼내 건다
r = await call(sky.cookie, "POST", "/shop/item", { key: "wall_window_wide" });
const wide = r.json?.home?.items.find((i) => i.key === "wall_window_wide");
check("벽에 빈 다섯 칸이 없으면 파노라마 통창은 넣어 둔다", r.status === 200 && wide?.place === "storage", r.json?.home?.items?.filter((i) => i.wall));
// 오른쪽 벽: 통창 0~2, 네모 창 3~4, 동그란 창 5. 왼쪽 벽: 시계를 끝(6)으로 옮겨 0~4 를 비운다
db.prepare("UPDATE items SET wall = 'right', x = 0, y = 0 WHERE id = ?").run(tall.id);
db.prepare("UPDATE items SET wall = 'right', x = 5, y = 0 WHERE id = ?").run(round.id);
db.prepare("UPDATE items SET x = 6 WHERE couple_id = ? AND key = 'wall_clock'").run(homeId);
r = await call(sky.cookie, "POST", `/items/${wide.id}/place`, { x: 0, wall: "left" });
check("자리를 비우면 왼쪽 벽에 다섯 칸으로 건다", r.status === 200 && r.json.home.items.find((i) => i.id === wide.id)?.place === "room", r.json);

// ── 화면 ──
const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const errors = [];
async function open(cookie, size, at, touch = false) {
  const ctx = await browser.newContext({ viewport: size, hasTouch: touch, isMobile: touch && ENGINE !== "webkit", deviceScaleFactor: 2, timezoneId: "Asia/Seoul", locale: "ko-KR" });
  await ctx.addInitScript(SEEN_JOINED);
  await ctx.addCookies([{ name: "dj", value: cookie.split("=")[1], url: BASE }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install({ time: new Date(at) });
  await page.goto(`${BASE}/h/${slug}`);
  await page.locator(".room-view .room-svg").waitFor();
  await page.waitForTimeout(900);
  return page;
}
const panes = (page) => page.locator(".room-view .win-parallax").count();

const DAY = "2026-12-02T14:10:00+09:00";
const NIGHT = "2026-12-02T22:30:00+09:00";
const a = await open(sky.cookie, { width: 390, height: 844 }, DAY, true);
check("하늘만이면 창에 풍경이 없다", (await panes(a)) === 0);

await a.getByRole("button", { name: "블라썸 설정" }).click();
const sheet = a.getByRole("dialog", { name: "블라썸 설정" });
await sheet.waitFor();
const group = sheet.getByRole("radiogroup", { name: "창밖 풍경" });
await group.scrollIntoViewIfNeeded();
check("설정에 창밖 풍경 칸(여섯 풍경 + 하늘만)", (await group.getByRole("radio").count()) === 7);
check("지금은 하늘만이 골라져 있다", (await group.getByRole("radio", { name: "풍경 없이 하늘만" }).getAttribute("aria-checked")) === "true");
const mountain = group.getByRole("radio", { name: "산 뷰, 낮은 층" });
await mountain.click();
check("산 뷰를 누르면 골라진다", (await mountain.getAttribute("aria-checked")) === "true");
const box = await group.boundingBox();
check("폰에서 칸이 화면 안에 든다", box && box.x >= 0 && box.x + box.width <= 390, box);
if (SHOTS) await group.screenshot({ path: join(SHOTS, `outlook-pick-phone-${ENGINE}.png`) });
await sheet.getByRole("button", { name: "저장", exact: true }).click();
await sheet.waitFor({ state: "hidden" });
await a.waitForTimeout(600);
check("저장하면 네모 창·동그란 창·통창·파노라마 통창 모두 풍경", (await panes(a)) === 4, await panes(a));
check("서버에도 산 뷰", (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.outlook === "mountain");
if (SHOTS) await a.screenshot({ path: join(SHOTS, `outlook-room-phone-day-${ENGINE}.png`) });

// 상대·손님 화면, 밤
const b = await open(sea.cookie, { width: 820, height: 1180 }, NIGHT, true);
check("상대(패드)도 같은 풍경", (await panes(b)) === 4);
if (SHOTS) await b.screenshot({ path: join(SHOTS, `outlook-room-pad-night-${ENGINE}.png`) });
const g = await open(moon.cookie, { width: 1440, height: 900 }, DAY);
check("손님(넓은 화면)도 같은 풍경", (await panes(g)) === 4);
if (SHOTS) await g.screenshot({ path: join(SHOTS, `outlook-room-wide-day-${ENGINE}.png`) });

// 하늘만으로 되돌리기
await a.getByRole("button", { name: "블라썸 설정" }).click();
await sheet.waitFor();
await group.getByRole("radio", { name: "풍경 없이 하늘만" }).click();
await sheet.getByRole("button", { name: "저장", exact: true }).click();
await sheet.waitFor({ state: "hidden" });
await a.waitForTimeout(600);
check("하늘만으로 되돌리면 창에 풍경이 없다", (await panes(a)) === 0);

check("화면 오류 없음", errors.length === 0, errors);
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
