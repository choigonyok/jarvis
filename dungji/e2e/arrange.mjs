// 꾸미기 저장·돌아가기 시험: 꾸미는 동안 옮기기·돌리기·넣어 두기는 화면에만 있고(서버는 그대로), '다 꾸몄어요'에서 한 번에
// 저장하고(/items/arrange), '돌아가기'는 저장하지 않고 꾸미기 전으로. 칸을 바꾸면 저장, 사기 전에도 저장, 저장이 막히면 꾸미기에
// 남는다, 상대가 바꾼 것을 다시 읽어도 화면에 둔 자리는 그대로. API: 서로 자리 바꾸기·겹치면 아무것도 안 바뀜·필수 가구·없는 물건.
//
//   node --experimental-sqlite e2e/arrange.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]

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

const sky = await signup("asky", "하늘", { mode: "create", homeName: `꾸미는 방 ${tag}` });
const slug = sky.me.home;
const invite = (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home.invite;
const sea = await signup("asea", "바다", { mode: "join", invite });
const homeId = db.prepare("SELECT id FROM couples WHERE slug = ?").get(slug).id;
db.prepare("UPDATE couples SET coins = 2000 WHERE id = ?").run(homeId);

const home = async () => (await call(sky.cookie, "GET", `/homes/${slug}`)).json.home;
const items = (await home()).items;
const idOf = (key) => items.find((i) => i.key === key).id;
const lamp = idOf("lamp_floor");
const coat = idOf("coat_rack");
const tulip = idOf("plant_tulip");
const table = idOf("table_dining");
const bed = idOf("bed_wood");
const dresser = idOf("dresser");
const fridge = idOf("fridge_mini");
/** 서버의 자리: 'x,y,돌린 정도[,벽]', 넣어 뒀으면 'storage:<수납 가구>' */
const saved = async (id) => {
  const i = (await home()).items.find((x) => x.id === id);
  if (!i) return null;
  return i.place === "room" ? `${i.x},${i.y},${i.turn}${i.wall ? `,${i.wall}` : ""}` : `storage:${i.inside}`;
};

// ── API: 한 번에 저장 ──
{
  // 램프 (0,4) 와 옷걸이 (0,3): 하나씩은 서로의 자리에 못 가지만 한 번에는 바꿀 수 있다
  let r = await call(sky.cookie, "POST", "/items/arrange", { items: [{ id: lamp, x: 0, y: 3, turn: 0, wall: null }, { id: coat, x: 0, y: 4, turn: 0, wall: null }] });
  check("API: 둘이 서로 자리를 바꾸면 한 번에 저장된다", r.status === 200 && (await saved(lamp)) === "0,3,0" && (await saved(coat)) === "0,4,0", { status: r.status, body: r.json, lamp: await saved(lamp), coat: await saved(coat) });
  r = await call(sky.cookie, "POST", "/items/arrange", { items: [{ id: lamp, x: 0, y: 4, turn: 0, wall: null }, { id: coat, x: 0, y: 3, turn: 0, wall: null }] });
  check("API: 다시 바꿔 제자리", r.status === 200 && (await saved(lamp)) === "0,4,0" && (await saved(coat)) === "0,3,0");
  // 하나가 막히면 아무것도 바뀌지 않는다
  r = await call(sky.cookie, "POST", "/items/arrange", { items: [{ id: tulip, x: 4, y: 6, turn: 0, wall: null }, { id: lamp, x: 0, y: 3, turn: 0, wall: null }] });
  check("API: 하나라도 다른 물건과 겹치면 409, 아무것도 안 바뀐다", r.status === 409 && (await saved(tulip)) === "5,0,0" && (await saved(lamp)) === "0,4,0", { status: r.status, body: r.json });
  check("API: 막힌 까닭에 그 물건 이름", r.json?.error === "no_room" && r.json.message.startsWith("스탠드를 둔 자리에"), r.json);
  r = await call(sky.cookie, "POST", "/items/arrange", { items: [{ id: bed, into: dresser }] });
  check("API: 마지막 침대는 넣어 두지 못한다(필수 가구)", r.status === 409 && (await saved(bed)) === "0,1,0", r.json);
  r = await call(sky.cookie, "POST", "/items/arrange", { items: [{ id: "nope", x: 1, y: 1, turn: 0, wall: null }] });
  check("API: 없는 물건은 404", r.status === 404);
  r = await call(sky.cookie, "POST", "/items/arrange", { items: [] });
  check("API: 빈 목록은 400", r.status === 400);
  r = await call(sky.cookie, "POST", "/items/arrange", { items: [{ id: tulip, into: dresser }, { id: lamp, x: 5, y: 0, turn: 0, wall: null }] });
  check("API: 넣어 둔 화분 자리로 램프를 옮기는 것도 한 번에", r.status === 200 && (await saved(tulip)) === `storage:${dresser}` && (await saved(lamp)) === "5,0,0", { status: r.status, body: r.json });
  // 되돌려 둔다(꺼내기는 따로)
  await call(sky.cookie, "POST", "/items/arrange", { items: [{ id: lamp, x: 0, y: 4, turn: 0, wall: null }] });
  r = await call(sky.cookie, "POST", `/items/${tulip}/place`, { x: 5, y: 0, turn: 0 });
  check("API: 화분을 다시 꺼내 둔다", r.status === 200 && (await saved(tulip)) === "5,0,0" && (await saved(lamp)) === "0,4,0");
  r = await call(sea.cookie, "POST", "/items/arrange", { items: [{ id: lamp, x: 1, y: 4, turn: 0, wall: null }] });
  check("API: 같은 블라썸의 상대도 저장한다", r.status === 200 && (await saved(lamp)) === "1,4,0");
  await call(sky.cookie, "POST", "/items/arrange", { items: [{ id: lamp, x: 0, y: 4, turn: 0, wall: null }] });
}

const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const errors = [];
async function open(size) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, timezoneId: "Asia/Seoul", locale: "ko-KR" });
  await ctx.addInitScript(SEEN_JOINED);
  await ctx.addCookies([{ name: "dj", value: sky.cookie.split("=")[1], url: BASE }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  const writes = [];
  page.on("request", (r) => r.method() !== "GET" && r.url().includes("/api/items") && writes.push(r.url().replace(BASE, "")));
  await page.goto(`${BASE}/h/${slug}`);
  await page.locator(".room-view .room-svg").waitFor();
  await page.waitForTimeout(700);
  return { page, writes };
}
const visible = (loc, ms = 3000) => loc.waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
const btn = (page, name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
const shot = async (page, name) => SHOTS && page.screenshot({ path: join(SHOTS, `${name}.png`) });
const toastHas = (page, text, ms = 3000) => visible(page.getByText(text).first(), ms);
/** 화면에 그려진 자리(data-at), 방에 없으면 null */
const drawn = async (page, id) => {
  const el = page.locator(`.room-view [data-item="${id}"]`).first();
  return (await el.count()) ? el.getAttribute("data-at") : null;
};
async function startEditing(page) {
  await btn(page, "블라썸 안내").click();
  await btn(page, "지금 꾸미기").click();
  await visible(btn(page, "다 꾸몄어요"));
}
async function pick(page, id) {
  await page.locator(`.room-view [data-item="${id}"]`).first().focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
}
const editing = (page) => btn(page, "다 꾸몄어요").isVisible();

// ── 넓은 화면 ──
{
  const { page, writes } = await open({ width: 1280, height: 800 });
  await startEditing(page);
  check("꾸미기 줄에 '돌아가기'와 '다 꾸몄어요'", (await btn(page, "저장하지 않고 돌아가기").isVisible()) && (await btn(page, "다 꾸몄어요").isVisible()));
  check("돌아가기 단추의 글자는 '돌아가기'", (await btn(page, "저장하지 않고 돌아가기").innerText()).trim() === "돌아가기");
  await pick(page, lamp);
  await btn(page, "오른쪽 아래로").click();
  await page.waitForTimeout(400);
  check("화살표로 옮기면 화면에서는 옮겨진다", (await drawn(page, lamp)) === "1,4,0", await drawn(page, lamp));
  check("꾸미는 동안은 서버에 쓰지 않는다", (await saved(lamp)) === "0,4,0" && writes.length === 0, { saved: await saved(lamp), writes });
  await pick(page, table);
  await page.keyboard.press("r");
  await page.waitForTimeout(300);
  check("돌리기도 화면에만", (await drawn(page, table)) === "5,2,1" && (await saved(table)) === "5,2,0", { drawn: await drawn(page, table), saved: await saved(table) });
  await pick(page, tulip);
  await btn(page, "넣어 두기").click();
  check("넣어 두기도 알리고 화면에서 빠진다", (await toastHas(page, "서랍장에 넣었어요")) && (await drawn(page, tulip)) === null);
  check("넣어 둔 것도 서버에는 아직 방에", (await saved(tulip)) === "5,0,0" && writes.length === 0, writes);
  await shot(page, "wide-editing");
  await btn(page, "저장하지 않고 돌아가기").click();
  check("돌아가기: 되돌렸다고 알린다", await toastHas(page, "꾸미기 전으로 되돌렸어요"));
  check("돌아가기: 꾸미기가 닫힌다", !(await editing(page)));
  check(
    "돌아가기: 화면이 꾸미기 전 자리로(램프·식탁·화분)",
    (await drawn(page, lamp)) === "0,4,0" && (await drawn(page, table)) === "5,2,0" && (await drawn(page, tulip)) === "5,0,0",
    { lamp: await drawn(page, lamp), table: await drawn(page, table), tulip: await drawn(page, tulip) },
  );
  check("돌아가기: 서버에 아무것도 쓰지 않았다", writes.length === 0 && (await saved(lamp)) === "0,4,0" && (await saved(tulip)) === "5,0,0", writes);

  // 다시 꾸며 저장
  await startEditing(page);
  await pick(page, lamp);
  await btn(page, "오른쪽 아래로").click();
  await pick(page, table);
  await page.keyboard.press("r");
  await pick(page, tulip);
  await btn(page, "넣어 두기").click();
  await page.waitForTimeout(300);
  await btn(page, "다 꾸몄어요").click();
  check("다 꾸몄어요: 저장했다고 알린다", await toastHas(page, "꾸민 방을 저장했어요"));
  check("다 꾸몄어요: 한 번에 저장(요청 하나)", writes.length === 1 && writes[0] === "/api/items/arrange", writes);
  check(
    "다 꾸몄어요: 서버에 옮긴 자리·돌린 것·넣어 둔 것",
    (await saved(lamp)) === "1,4,0" && (await saved(table)) === "5,2,1" && (await saved(tulip)) === `storage:${dresser}`,
    { lamp: await saved(lamp), table: await saved(table), tulip: await saved(tulip) },
  );
  check("다 꾸몄어요: 꾸미기가 닫히고 화면은 저장한 그대로", !(await editing(page)) && (await drawn(page, lamp)) === "1,4,0" && (await drawn(page, tulip)) === null);

  // 꾸민 것이 없으면 아무것도 보내지 않는다
  writes.length = 0;
  await startEditing(page);
  await btn(page, "다 꾸몄어요").click();
  await page.waitForTimeout(400);
  check("꾸민 것이 없으면 다 꾸몄어요도 아무것도 보내지 않는다", writes.length === 0 && !(await editing(page)), writes);
  await startEditing(page);
  await pick(page, lamp);
  await btn(page, "왼쪽 위로").click();
  await btn(page, "오른쪽 아래로").click();
  await btn(page, "다 꾸몄어요").click();
  await page.waitForTimeout(400);
  check("옮겼다가 제자리로 오면 보낼 것이 없다", writes.length === 0, writes);

  // 상대가 그사이 바꿔도 화면에 둔 자리는 그대로, 저장하면 둘 다
  await startEditing(page);
  await pick(page, lamp);
  await btn(page, "오른쪽 아래로").click();
  let r = await call(sea.cookie, "POST", `/items/${fridge}/move`, { x: 6, y: 4, turn: 0 });
  check("상대가 냉장고를 옮겼다", r.status === 200);
  const seen = await page.waitForFunction((id) => document.querySelector(`.room-view [data-item="${id}"]`)?.getAttribute("data-at") === "6,4,0", fridge, { timeout: 6000 }).then(() => true, () => false);
  check("꾸미는 중에도 상대가 옮긴 것이 보인다", seen, await drawn(page, fridge));
  check("다시 읽어도 화면에 둔 램프 자리는 그대로", (await drawn(page, lamp)) === "2,4,0", await drawn(page, lamp));
  // 상대가 램프 자리를 먼저 차지하면 저장이 막히고 꾸미기에 남는다
  r = await call(sea.cookie, "POST", `/items/${coat}/move`, { x: 2, y: 4, turn: 0 });
  check("상대가 옷걸이를 램프를 둔 칸으로", r.status === 200);
  await page.waitForTimeout(1200);
  writes.length = 0;
  await btn(page, "다 꾸몄어요").click();
  check("저장이 막히면 까닭을 알리고", await toastHas(page, "둔 자리에 다른 물건이 있어요"));
  check("꾸미기에 그대로 남는다(화면의 램프도)", (await editing(page)) && (await drawn(page, lamp)) === "2,4,0" && (await saved(lamp)) === "1,4,0", { drawn: await drawn(page, lamp), saved: await saved(lamp) });
  await btn(page, "저장하지 않고 돌아가기").click();
  await page.waitForTimeout(300);
  check("그때 돌아가면 저장된 자리로", !(await editing(page)) && (await drawn(page, lamp)) === "1,4,0", await drawn(page, lamp));

  // 칸을 바꾸면 꾸민 것을 저장하고 나간다
  await startEditing(page);
  await pick(page, lamp);
  await btn(page, "왼쪽 위로").click();
  writes.length = 0;
  await page.getByRole("navigation", { name: "블라썸 메뉴" }).getByRole("button", { name: "일기" }).filter({ visible: true }).first().click();
  check("꾸미는 중 다른 칸으로 가면 저장한다", (await toastHas(page, "꾸민 방을 저장했어요")) && (await saved(lamp)) === "0,4,0", { saved: await saved(lamp), writes });
  check("그리고 그 칸이 열린다", (await visible(page.getByRole("region", { name: "일기", exact: true }))) && !(await editing(page)));
  await page.getByRole("button", { name: "일기 닫기" }).click();
  await page.waitForTimeout(300);

  // 놓아 보던 물건을 사면 그 전에 꾸민 것도 저장된다(산 물건이 저장된 방에 놓이게)
  await startEditing(page);
  await pick(page, lamp);
  await btn(page, "오른쪽 아래로").click();
  await page.getByRole("navigation", { name: "블라썸 메뉴" }).getByRole("button", { name: "상점" }).filter({ visible: true }).first().click();
  const shop = page.getByRole("dialog", { name: "상점" });
  check("꾸미는 중에도 상점이 열린다", await visible(shop));
  await shop.getByRole("tab", { name: "가구" }).click();
  await shop.locator("li", { hasText: "낮은 탁자" }).first().getByRole("button", { name: "놓아 보기" }).click();
  check("놓아 보기는 꾸미기를 이어 간다(옮긴 램프도 그대로)", (await editing(page)) && (await drawn(page, lamp)) === "1,4,0" && (await drawn(page, "trial")) !== null, { lamp: await drawn(page, lamp) });
  await page.getByRole("button", { name: /이 자리에 사기/ }).filter({ visible: true }).first().click();
  await page.waitForTimeout(800);
  const after = await home();
  check(
    "사면 그 전에 옮긴 램프도 저장되고 산 탁자가 방에",
    (await saved(lamp)) === "1,4,0" && after.items.some((i) => i.key === "table_low" && i.place === "room"),
    { lamp: await saved(lamp), low: after.items.filter((i) => i.key === "table_low") },
  );
  await btn(page, "저장하지 않고 돌아가기").click();
  await page.waitForTimeout(300);
  check("산 뒤 돌아가도 산 것과 그 전에 저장된 것은 그대로", (await drawn(page, lamp)) === "1,4,0" && (await saved(lamp)) === "1,4,0");
  await page.context().close();
}

// ── 폰: 단추 배치 ──
{
  const { page } = await open({ width: 390, height: 844 });
  await startEditing(page);
  const row = async () => {
    const a = await btn(page, "저장하지 않고 돌아가기").boundingBox();
    const b = await btn(page, "다 꾸몄어요").boundingBox();
    return { a, b };
  };
  let { a, b } = await row();
  check("폰: 고른 것이 없으면 돌아가기·다 꾸몄어요 한 줄(돌아가기가 왼쪽)", a && b && Math.abs(a.y - b.y) < 2 && a.x < b.x && a.height >= 44 && b.height >= 44, { a, b });
  await pick(page, lamp);
  ({ a, b } = await row());
  const store = await btn(page, "넣어 두기").boundingBox();
  check("폰: 고르면 넣어 두기는 위 줄, 마치는 둘은 아래 줄에 나란히", store && a && b && store.y + store.height <= a.y && Math.abs(a.y - b.y) < 2, { store, a, b });
  const over = await page.evaluate(() => {
    const bar = document.querySelector(".edit-bar");
    return bar ? bar.scrollWidth - bar.clientWidth : -1;
  });
  check("폰: 꾸미기 줄이 옆으로 넘치지 않는다", over === 0, over);
  await shot(page, "phone-editing");
  await btn(page, "저장하지 않고 돌아가기").click();
  await page.context().close();
}

check("화면 오류 없음", errors.length === 0, errors);
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
