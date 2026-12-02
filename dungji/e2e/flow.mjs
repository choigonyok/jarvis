// 화면을 실제로 눌러 보는 시험: 청소, 사기, 꺼내기, 끌어 옮기기, 물 주기, 일기, 방명록,
// 이웃 찾기, 상대가 바꾼 것이 바로 보이는지.
//
//   node --experimental-sqlite e2e/flow.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit]

import { chromium, webkit } from "playwright-core";
import { DatabaseSync } from "node:sqlite";
import { readdirSync } from "node:fs";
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
const ENGINE = process.argv[4] ?? "chromium";
const d1dir = join(PERSIST, "v3/d1/miniflare-D1DatabaseObject");
const db = new DatabaseSync(join(d1dir, readdirSync(d1dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")));
// 서버(workerd)가 같은 파일에 쓰는 동안 시험이 고치면 잠겨 있다: 바로 실패하지 않고 풀릴 때까지 기다린다
db.exec("PRAGMA busy_timeout = 5000");
// 시험은 같은 주소에서 여러 번 가입한다: 하루 가입 시도 수를 비운다.
db.prepare("DELETE FROM claims WHERE kind = 'signup'").run();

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
  return { cookie: r.cookie, me: r.json.me, login: `${login}_${tag}` };
}

const yun = await signup("fyun", "하늘", { mode: "create", homeName: `숲속 둥지 ${tag}` });
const slug = yun.me.home;
const invite = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home.invite;
const eun = await signup("feun", "바다", { mode: "join", invite });
const moon = await signup("fmoon", "달님", { mode: "create", homeName: `달빛 다락방 ${tag}` });
const homeId = db.prepare("SELECT id FROM couples WHERE slug = ?").get(slug).id;
db.prepare("UPDATE couples SET coins = 1000, dirt_slot = dirt_slot - 3 WHERE id = ?").run(homeId);

const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(
  ENGINE === "webkit"
    ? {}
    : { channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required"] },
);
const errors = [];
async function open(user, path, size = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport: size, hasTouch: false, timezoneId: "Asia/Seoul", locale: "ko-KR" });
  await ctx.addInitScript(SEEN_JOINED);
  await ctx.addCookies([{ name: "dj", value: user.cookie.split("=")[1], url: BASE }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${user.me.name}: ${e.message}`));
  if (process.env.DEBUG) {
    page.on("request", (r) => r.url().includes("/api/items") && console.log(`  [${user.me.name}] →`, r.method(), r.url().replace(BASE, "")));
    page.on("response", (r) => r.url().includes("/api/items") && console.log(`  [${user.me.name}] ←`, r.status(), r.url().replace(BASE, "")));
  }
  await page.goto(BASE + path);
  await page.locator("h1").first().waitFor();
  return page;
}
const visible = (loc, ms = 6000) => loc.waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
/** 토스트를 기다린다. 물건·먼지는 내 사람이 걸어가 닿은 뒤에 하니 그만큼 넉넉히(칸을 따라 걷는다) */
const toastHas = (page, text, ms = 12_000) => page.locator(".toast", { hasText: text }).first().waitFor({ timeout: ms }).then(() => true, () => false);
/** 먼지 수(가려진 먼지의 표시는 한 번만 센다) */
const dirtCount = (page) => page.evaluate(() => new Set([...document.querySelectorAll("[data-dirt]")].map((e) => e.getAttribute("data-dirt"))).size);
/** 사람이 실제로 누를 수 있는 먼지 하나를 누른다(그 자리의 맨 위 그림이 먼지인 것). */
async function tapDirt(page) {
  // 들어와 있는 사람의 캐릭터는 깨어서 돌아다니며 먼지를 몸으로 가릴 수 있다: 비켜설 때까지 잠깐씩 다시 찾고,
  // 그래도 가려져 있으면(한 자리에 오래 머문다) 키보드로 누른다 - 먼지는 초점을 받는 단추다.
  for (let tries = 0; tries < 8; tries++) {
    const pt = await freeDirt(page);
    if (pt) return page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(400);
  }
  const dirt = page.locator("[data-dirt]").last();
  if (!(await dirt.count())) throw new Error("먼지가 없어요");
  await dirt.focus();
  await page.keyboard.press("Enter");
}

/** 다른 것에 가리지 않은 먼지 하나의 가운데 */
async function freeDirt(page) {
  return page.evaluate(() => {
    for (const el of [...document.querySelectorAll("[data-dirt]")].reverse()) {
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (document.elementFromPoint(x, y)?.closest("[data-dirt]") === el) return { x, y };
    }
    return null;
  });
}

// ── 주인: 청소 ──
const a = await open(yun, `/h/${slug}`);
await a.locator("[data-dirt]").first().waitFor();
check("먼지 세 개가 보인다", (await dirtCount(a)) === 3, await dirtCount(a));
await tapDirt(a);
check("먼지를 누르면 꽃잎 +3", await toastHas(a, "청소"));
await a.waitForTimeout(300);
check("먼지가 두 개로", (await dirtCount(a)) === 2, await dirtCount(a));

// ── 행복도: 내 것만 칩 줄에. 배부름·깨끗함(씻은 정도·방 청결도)·즐거움의 평균. 사람을 누른 판에는 동작 단추만 ──
const homeNow = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home;
const happyMine = homeNow.members.find((m) => m.id === yun.me.id).happy;
check("칩 줄에는 청결도 칩이 없다(행복도의 깨끗함에 든다)", (await a.locator(".chip", { hasText: "청결도" }).count()) === 0);
const happyChip = a.locator('.chip[title="내 캐릭터 행복도"]');
check("칩 줄에 내 캐릭터의 행복도(배부름·깨끗함·즐거움의 평균)", (await visible(happyChip)) && (await happyChip.innerText()).includes(String(happyMine)), [await happyChip.innerText().catch(() => ""), happyMine]);
await happyChip.click();
const happyPanel = a.getByRole("dialog", { name: "행복도" });
const panelText = async () => (await happyPanel.innerText()).replace(/\s+/g, " ");
check("내 행복도를 누르면 배부름·깨끗함·즐거움이 보인다", (await visible(happyPanel)) && (await happyPanel.locator(".happy-parts li").count()) === 3 && (await panelText()).includes("배부름") && (await panelText()).includes("깨끗함") && (await panelText()).includes("즐거움"));
const graph = happyPanel.getByRole("region", { name: /날짜별 평균 행복도/ });
await graph.locator(".happy-bar").first().waitFor({ timeout: 8000 }).catch(() => undefined);
check("날짜별 평균 그래프: 한 쪽에 이레, 마지막 막대는 오늘", (await graph.locator(".happy-week").last().locator(".happy-bar").count()) === 7 && (await graph.locator(".happy-week").last().locator(".happy-bar").last().innerText()).includes("오늘"));
await a.keyboard.press("Escape");
check("Esc 로 닫으면 초점이 행복도 칩으로", !(await happyPanel.isVisible()) && (await a.evaluate(() => document.activeElement?.getAttribute("title"))) === "내 캐릭터 행복도");
/**
 * 사람 판을 연다: 그 사람에게 초점을 주고 Enter. 판은 방이 손으로 넘어가면 닫힌다 - 화면 밖 사람에게 초점을 주면 브라우저가
 * 방을 넘기고, 그 스크롤이 판이 열린 뒤에 도착하면 판이 닫힌다. 그래서 초점 뒤 스크롤이 가라앉을 때까지 기다렸다 Enter 를 누르고,
 * 잠깐 뒤에도 열려 있어야 연 것으로 본다.
 */
async function openActor(page, id, menu) {
  for (let k = 0; k < 4; k++) {
    if (await menu.isVisible().catch(() => false)) {
      await page.waitForTimeout(400);
      if (await menu.isVisible().catch(() => false)) return true;
    }
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator(`.room-view [data-actor="${id}"]`).first().focus();
    await page.waitForTimeout(300);
    await page.keyboard.press("Enter");
    await visible(menu, 3000);
  }
  return menu.isVisible();
}
/** 사람 판을 한 번에 읽는다(읽는 사이에 닫히지 않게): 단추 글, 칸 눈금·행복도 줄·안내의 수, 행복도·돌봄 말, 흐린 설명 줄. 판이 없으면 null */
const readMenu = (menu) =>
  menu
    .evaluate(
      (el) => ({
        buttons: [...el.querySelectorAll("button")].map((b) => b.innerText.trim()),
        meters: el.querySelectorAll('[role="meter"], .happy-line, .care-meters, .care-hint').length,
        words: (el.innerText.match(/행복도|배부름|깨끗함|즐거움|눌러요/g) ?? []).join(","),
        dim: el.querySelectorAll(".text-dim").length,
      }),
      undefined,
      { timeout: 3000 },
    )
    .catch(() => null);
const hasButtons = (m, names) => Boolean(m) && names.every((t) => m.buttons.some((x) => x.includes(t)));
const partnerMenu = a.getByRole("dialog", { name: "바다" });
check("상대를 누르면 사람 판이 뜬다", await openActor(a, eun.me.id, partnerMenu));
const partnerRead = await readMenu(partnerMenu);
check("상대 판에는 행복도·돌봄 수치·돌봄 안내가 없다", Boolean(partnerRead) && partnerRead.meters === 0 && partnerRead.words === "", partnerRead);
check("상대 판은 동작 단추(콕 찌르기·안아 주기·하이파이브)", hasButtons(partnerRead, ["콕 찌르기", "안아 주기", "하이파이브"]), partnerRead);
await a.keyboard.press("Escape");
const myMenu = a.getByRole("dialog", { name: "하늘(나)" });
check("나를 누르면 사람 판이 뜬다", await openActor(a, yun.me.id, myMenu));
const myRead = await readMenu(myMenu);
check("내 판에도 행복도·돌봄 수치가 없다", Boolean(myRead) && myRead.meters === 0 && myRead.words === "", myRead);
check("내 판은 동작 단추(손 흔들기·춤추기·옷 갈아입기)", hasButtons(myRead, ["손 흔들기", "춤추기", "옷 갈아입기"]), myRead);
check("내 판에는 제목과 단추만(한 줄 설명도 없다)", Boolean(myRead) && myRead.dim === 0, myRead);
await a.keyboard.press("Escape");

// ── 상점에서 사면 방에 놓이고 바로 고른 채 꾸미기 ──
// 우리 방 칸은 화면이 넘어가지 않는다: 낮은 폰에서도 방 그림이 화면 맨 위(투명한 머리 줄 뒤)부터 끝까지 채운다(이 대목만 화면을 낮춘다).
await a.setViewportSize({ width: 390, height: 560 });
await a.waitForTimeout(200);
const filled = await a.evaluate(() => ({
  scroll: document.documentElement.scrollHeight - innerHeight,
  head: Math.round(document.querySelector(".home-head").getBoundingClientRect().bottom),
  headBg: getComputedStyle(document.querySelector(".home-head")).backgroundColor,
  sky: Math.round(document.querySelector(".sky").getBoundingClientRect().top),
  bottom: Math.round(document.querySelector(".sky").getBoundingClientRect().bottom),
  vh: innerHeight,
}));
check(
  "우리 방은 넘어가지 않고 방 그림이 투명한 머리 줄 뒤부터 화면 끝까지 채운다",
  filled.scroll <= 0 && filled.sky === 0 && filled.head > 40 && filled.headBg === "rgba(0, 0, 0, 0)" && filled.bottom === filled.vh,
  filled,
);
await a.getByRole("button", { name: "상점", exact: true }).click();
// 시즌이 있는 달에는 '이달의 것' 칸이 먼저 열린다
await a.getByRole("tab", { name: "가구" }).click();
const card = a.locator("li", { hasText: "낮은 탁자" });
await card.getByRole("button", { name: "사기" }).click();
check("사면 방에 놓았다고 알린다", await toastHas(a, "방에 놓았어요"));
check("상점이 닫히고 꾸미기가 열린다", await visible(a.getByRole("button", { name: "다 꾸몄어요" })));
let state = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home;
const table = state.items.find((i) => i.key === "table_low");
check("탁자가 방에 놓였다", table?.place === "room", table);
const node = a.locator(`[data-item="${table.id}"]`);
check("산 탁자가 골라져 있다", (await node.getAttribute("aria-pressed")) === "true");
// 꾸미기로 들어가며 방과 옮기기 줄이 한 화면에 들어오게 부드럽게 옮긴다: 멈춘 뒤에 잰다.
// (시트를 닫는 뒤로가기가 그 스크롤을 끊거나 상점을 연 자리로 되돌리면 방 위쪽이 메뉴 줄 아래로 숨는다.)
await a.waitForTimeout(900);
const framed = await a.evaluate(() => {
  const nav = document.querySelector(".home-head").getBoundingClientRect();
  // 방 그림(하늘 층)은 투명한 머리 줄 뒤까지 늘어나 있다: 칩·줄이 서는 방 층이 머리 줄 아래에서 시작하는지 본다
  const room = document.querySelector(".home-room").getBoundingClientRect();
  const done = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("다 꾸몄어요")).getBoundingClientRect();
  return { navBottom: Math.round(nav.bottom), roomTop: Math.round(room.top), doneBottom: Math.round(done.bottom), vh: innerHeight };
});
check("산 뒤 방과 옮기기 줄이 한 화면에 보인다", framed.roomTop >= framed.navBottom && framed.doneBottom <= framed.vh, framed);
await a.setViewportSize({ width: 390, height: 844 });
await a.waitForTimeout(200);

// ── 꾸미기: 끌어서, 화살표 버튼으로, 키보드로 ──
// 아래는 방 칸의 화면 좌표를 바로 누른다: 방을 가장 작게(100%, 방 전체가 보이게) 줄이고 한다. 확대는 e2e/zoom.mjs.
for (let k = 0; k < 4 && !(await a.getByRole("button", { name: "방 작게 보기" }).isDisabled()); k++) {
  await a.getByRole("button", { name: "방 작게 보기" }).click();
  await a.waitForTimeout(350);
}
const target = { x: 2, y: 5 };
const free = !state.items.some((i) => i.place === "room" && i.x === target.x && i.y === target.y);
const pt = (gx, gy) =>
  a.evaluate(([gx, gy]) => {
    const svg = document.querySelector(".room-svg");
    const p = svg.createSVGPoint();
    p.x = (gx - gy) * 28;
    p.y = (gx + gy) * 14;
    const q = p.matrixTransform(svg.getScreenCTM());
    return { x: q.x, y: q.y };
  }, [gx, gy]);
// 탁자의 윗면 가운데(높이 0.37)를 잡아, 목표 칸 가운데에 놓는다
// 화면에서 높이 h 만큼 위 = 바닥 좌표를 (-h, -h) 옮긴 자리
const top = await pt(table.x + 0.5 - 0.37, table.y + 0.5 - 0.37);
const from = { x: top.x, y: top.y };
const to = await pt(target.x + 0.5, target.y + 0.5);
await a.mouse.move(from.x, from.y);
await a.mouse.down();
for (let k = 1; k <= 8; k++) await a.mouse.move(from.x + ((to.x - from.x) * k) / 8, from.y + ((to.y - from.y) * k) / 8);
await a.mouse.up();
await a.waitForTimeout(600);
// 꾸미는 동안은 화면에만 둔다('다 꾸몄어요'에서 한 번에 저장 - e2e/arrange.mjs): 자리는 그려진 자리(data-at)로 본다
/** 방에 그려진 물건의 자리 {x, y, turn} */
const drawnAt = async (id) => {
  const v = await a.locator(`.room-view [data-item="${id}"]`).first().getAttribute("data-at");
  const [x, y, turn] = (v ?? "").split(",").map(Number);
  return { x, y, turn };
};
const moved = await drawnAt(table.id);
check("끌어서 옮긴다", free && moved.x === target.x && moved.y === target.y, { moved, target });
await a.getByRole("button", { name: "오른쪽 아래로" }).click();
await a.waitForTimeout(300);
check("화살표 버튼으로 한 칸(오른쪽 아래 = x+1)", (await drawnAt(table.id)).x === target.x + 1, await drawnAt(table.id));
await a.locator(`[data-item="${table.id}"]`).focus();
await a.keyboard.press("ArrowLeft");
await a.waitForTimeout(300);
check("키보드 화살표로 한 칸", (await drawnAt(table.id)).x === target.x, await drawnAt(table.id));
// 돌리기: ↺ 는 시계 반대로 90도씩, ↻ 는 반대로. 네 방향을 다 돈다(2·3 은 뒷모습).
const turns = [];
for (let k = 0; k < 4; k++) {
  await a.getByRole("button", { name: "시계 반대 방향으로 돌리기" }).click();
  await a.waitForTimeout(250);
  turns.push((await drawnAt(table.id)).turn);
}
check("돌리기 버튼으로 네 방향을 돈다", turns.join(",") === "1,2,3,0", turns);
await a.getByRole("button", { name: "시계 방향으로 돌리기" }).click();
await a.waitForTimeout(250);
check("반대로 돌리기", (await drawnAt(table.id)).turn === 3, await drawnAt(table.id));
await a.locator(`[data-item="${table.id}"]`).focus();
await a.keyboard.press("r");
await a.waitForTimeout(250);
check("키보드 R 로 돌리기", (await drawnAt(table.id)).turn === 0, await drawnAt(table.id));
state = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home;
const tableSaved = state.items.find((i) => i.id === table.id);
check("꾸미는 동안 서버의 탁자는 산 자리 그대로", tableSaved.x === table.x && tableSaved.y === table.y && tableSaved.turn === table.turn, { tableSaved, table });

// ── 넣어 두면 서랍장 안에, 서랍장을 눌러 꺼내면 다시 고른 채 꾸미기 ──
await a.getByRole("button", { name: "넣어 두기" }).click();
check("넣어 두면 하나뿐인 수납 가구(서랍장)에 바로 넣고 알린다", await toastHas(a, "서랍장에 넣었어요"));
await a.getByRole("button", { name: "다 꾸몄어요" }).click();
const dresser = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home.items.find((i) => i.key === "dresser");
await a.locator(`[data-item="${dresser.id}"]`).focus();
await a.keyboard.press("Enter");
const box = a.getByRole("dialog", { name: "서랍장" });
// 시트는 내 사람이 서랍장 앞까지 걸어간 뒤에 열린다
check("서랍장을 누르면 걸어가서 안에 든 물건과 칸", (await visible(box, 15_000)) && (await visible(box.getByRole("img", { name: "8칸 중 1칸" }))));
await box.getByRole("button", { name: "방에 두기" }).click();
check("꺼내면 바로 꾸미기", await visible(a.getByRole("button", { name: "다 꾸몄어요" })));
await a.getByRole("button", { name: "다 꾸몄어요" }).click();

// ── 꾸미기 밖에서 길게 누르면 들어 올려 옮기고, 꾸미기 중엔 고르지 않은 물건도 처음 누른 채로 끈다 ──
const taken = (items, ignore) => {
  const set = new Set();
  const size = { bed_wood: [2, 2], table_low: [1, 1], lamp_floor: [1, 1], plant_tulip: [1, 1], dresser: [2, 1], coat_rack: [1, 1], table_dining: [2, 1], fridge_mini: [1, 1] };
  for (const i of items) {
    if (i.place !== "room" || i.wall || i.id === ignore || !size[i.key]) continue;
    const [w, d] = i.turn % 2 ? [...size[i.key]].reverse() : size[i.key];
    for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < d; dy++) set.add(`${i.x + dx},${i.y + dy}`);
  }
  return set;
};
/** 한 칸짜리 물건 옆의 빈 칸 */
const besideFree = (item, items) => {
  const busy = taken(items, item.id);
  return [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dy]) => ({ x: item.x + dx, y: item.y + dy })).find((c) => c.x >= 0 && c.y >= 0 && c.x < 7 && c.y < 7 && !busy.has(`${c.x},${c.y}`));
};
/** 마우스로 (바닥 칸 가운데) a → b 끌기. hold 만큼 누른 채 기다렸다가 움직인다. */
const dragCell = async (from, to, hold = 0) => {
  const p = await pt(from.x + 0.5, from.y + 0.5);
  const q = await pt(to.x + 0.5, to.y + 0.5);
  await a.mouse.move(p.x, p.y);
  await a.mouse.down();
  if (hold) await a.waitForTimeout(hold);
  for (let k = 1; k <= 8; k++) await a.mouse.move(p.x + ((q.x - p.x) * k) / 8, p.y + ((q.y - p.y) * k) / 8);
  await a.mouse.up();
  await a.waitForTimeout(600);
};
state = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home;
const lamp = state.items.find((i) => i.key === "lamp_floor");
const lampTo = besideFree(lamp, state.items);
await dragCell(lamp, lampTo, 700);
const lampNow = await drawnAt(lamp.id);
check("꾸미기 밖에서 길게 누르면 들어 올려 옮긴다", lampNow.x === lampTo.x && lampNow.y === lampTo.y, { lampNow, lampTo });
check("길게 눌러 옮기면 그 물건을 고른 채 꾸미기", (await visible(a.getByRole("button", { name: "다 꾸몄어요" }), 2000)) && (await a.locator(`[data-item="${lamp.id}"]`).getAttribute("aria-pressed")) === "true");
// 화면에 둔 램프 자리까지 본 방
const drafted = state.items.map((i) => (i.id === lamp.id ? { ...i, x: lampTo.x, y: lampTo.y } : i));
const tulip0 = state.items.find((i) => i.key === "plant_tulip");
const tulipTo = besideFree(tulip0, drafted);
await dragCell(tulip0, tulipTo);
const tulipNow = await drawnAt(tulip0.id);
check("꾸미기 중 고르지 않은 물건도 처음 누른 채로 끌어 옮긴다", tulipNow.x === tulipTo.x && tulipNow.y === tulipTo.y, { tulipNow, tulipTo });
// 빈 바닥을 눌렀다 떼면 고른 것을 놓을 뿐, 물건이 그리로 옮겨 가지 않는다
const busyNow = taken(drafted.map((i) => (i.id === tulip0.id ? { ...i, x: tulipTo.x, y: tulipTo.y } : i)));
const empty = [...Array(49).keys()].map((n) => ({ x: n % 7, y: Math.floor(n / 7) })).reverse().find((c) => !busyNow.has(`${c.x},${c.y}`) && !(c.x >= 3 && c.x <= 4 && c.y >= 3 && c.y <= 4));
const ep = await pt(empty.x + 0.5, empty.y + 0.5);
/** 방에 그려진 물건 모두의 자리 */
const allDrawn = () => a.evaluate(() => [...document.querySelectorAll(".room-view [data-item]")].map((e) => `${e.getAttribute("data-item")}@${e.getAttribute("data-at")}`).sort().join(" "));
const beforeTap = await allDrawn();
await a.mouse.click(ep.x, ep.y);
await a.waitForTimeout(600);
check("빈 바닥을 누르면 고른 것만 놓는다(물건이 순간이동하지 않는다)", (await allDrawn()) === beforeTap && (await a.locator('.room-svg [aria-pressed="true"]').count()) === 0);
await a.getByRole("button", { name: "다 꾸몄어요" }).click();
await a.waitForTimeout(600);
state = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home;
const lampSaved = state.items.find((i) => i.id === lamp.id);
const tulipSaved = state.items.find((i) => i.id === tulip0.id);
check(
  "다 꾸몄어요로 옮긴 램프·화분이 함께 저장된다",
  lampSaved.x === lampTo.x && lampSaved.y === lampTo.y && tulipSaved.x === tulipTo.x && tulipSaved.y === tulipTo.y,
  { lampSaved, lampTo, tulipSaved, tulipTo },
);

// ── 가구를 누르면 내 사람이 그 앞까지 걸어간 뒤에 켜고 끈다: 낮은 탁자는 찻잔을 차린다(shared/toggles.ts) ──
await a.waitForTimeout(500);
const tableEl = a.locator(`[data-item="${table.id}"]`);
const tableOn = async () => (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home.items.find((i) => i.id === table.id)?.on;
/** 걸어가 닿을 때까지(최대 ms) 기다리며 다시 본다 */
const until = async (fn, ms = 9000) => {
  for (const end = Date.now() + ms; Date.now() < end; await a.waitForTimeout(250)) if (await fn()) return true;
  return false;
};
/** 내 사람이 선 칸(사람 노드의 data-cell) */
const mePos = async () => {
  const cell = await a.locator(`.room-view [data-actor="${yun.me.id}"]`).first().getAttribute("data-cell").catch(() => null);
  if (!cell) return null;
  const [x, y] = cell.split(",").map(Number);
  return { x: x + 0.5, y: y + 0.5 };
};
const before = await tableOn();
await tableEl.focus();
await a.keyboard.press("Enter");
await a.waitForTimeout(250);
check("가구를 누르면 바로 켜지지 않고 내 사람이 걸어간다", (await tableOn()) === before);
check("걸어가 닿으면 켜진다(낮은 탁자에 찻잔, 시트 없이)", (await until(async () => (await tableOn()) === 1)) && (await tableEl.getAttribute("aria-label")).includes("켜짐") && !(await a.getByRole("dialog", { name: "낮은 탁자" }).isVisible().catch(() => false)));
const at = await mePos();
check("내 사람은 탁자에 한 변이 닿은 칸에 서 있다", Boolean(at) && Math.abs(at.x - (table.x + 0.5)) + Math.abs(at.y - (table.y + 0.5)) <= 1.05, { at, table: [table.x, table.y] });
await tableEl.focus();
await a.keyboard.press("Enter");
check("다시 누르면 꺼진다", (await until(async () => (await tableOn()) === 0)) && !(await tableEl.getAttribute("aria-label")).includes("켜짐"));

// ── 화분 물 주기 ──
const tulip = state.items.find((i) => i.key === "plant_tulip");
db.prepare("UPDATE items SET state = ? WHERE id = ?").run(JSON.stringify({ water: 10, growth: 20, dryAt: null, t: Date.now() }), tulip.id);
await a.waitForTimeout(300);
await a.reload();
await a.locator(".room-view .room-svg").waitFor();
// 화분을 누르면 내 사람이 그 앞까지 걸어간 뒤에 화분 시트가 뜬다(방 아래 할 일 카드는 없다)
await a.locator(`[data-item="${tulip.id}"]`).first().focus();
await a.keyboard.press("Enter");
const pot = a.getByRole("dialog", { name: "튤립 화분" });
check("화분을 누르면 걸어가서 화분 시트", await visible(pot, 15_000));
await pot.getByRole("button", { name: "물 주기" }).click();
check("목마른 화분에 물 주기 +2", await toastHas(a, "물 주기"));
await a.keyboard.press("Escape");
state = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home;
check("화분의 물이 가득", state.items.find((i) => i.id === tulip.id).plant.water === 100);

// ── 일기 ──
await a.getByRole("button", { name: "일기" }).first().click();
await a.getByLabel("일기", { exact: true }).fill("오늘은 탁자를 옮겼다.");
await a.getByRole("button", { name: "일기 저장" }).click();
check("일기 저장 +15", await toastHas(a, "오늘 일기"));
check("쓴 일기가 보인다", await a.getByText("오늘은 탁자를 옮겼다.").isVisible());

// ── 상대 화면: 실시간으로 바뀌는 것 ──
const b = await open(eun, `/h/${slug}`);
await b.waitForTimeout(800);
check("상대 화면에도 같은 방(먼지 둘)", (await dirtCount(b)) === 2, await dirtCount(b));
await tapDirt(b);
await toastHas(b, "청소");
await a.getByRole("button", { name: "우리 방" }).first().click();
await until(async () => (await dirtCount(a)) === 1, 5000);
check("상대가 치우면 내 화면에서도 사라진다(새로 고침 없이)", (await dirtCount(a)) === 1, await dirtCount(a));

// ── 이웃이 놀러 와서 청소를 돕고 방명록을 남긴다 ──
const c = await open(moon, `/h/${slug}`);
check("놀러 온 이웃에게 도움 안내", await c.getByText("오늘 3개 더 치워 줄 수 있어요").isVisible());
await tapDirt(c);
check("이웃 청소 +2", await toastHas(c, "이웃 방 청소"));
await c.getByRole("button", { name: "한마디 남기기" }).click();
await c.getByLabel("방명록에 남길 말").fill("탁자가 귀여워요!");
await c.getByRole("button", { name: "남기기" }).click();
check("방명록 +5", await toastHas(c, "방명록"));
check("남긴 방명록이 보인다", await c.getByText("탁자가 귀여워요!").first().isVisible());
// 이웃이 남긴 방명록이 실시간으로 오면 탭에 새 글 점('새 글')이 붙어 이름이 '이웃 새 글'이 된다
await a.getByRole("button", { name: /^이웃( 새 글)?$/ }).first().click();
await a.getByRole("tab", { name: /^방명록/ }).click();
check("주인 방명록에 이웃 글", await visible(a.getByText("탁자가 귀여워요!").first(), 3000));
await a.getByRole("button", { name: "답글" }).first().click();
await a.getByLabel("답글").fill("고마워요");
await a.getByRole("button", { name: "달기" }).click();
check("답글", await visible(a.getByText("고마워요").first(), 3000));

// ── 이웃 찾기와 놀러 가기 ──
await a.getByRole("tab", { name: "놀러 가기" }).click();
await a.getByPlaceholder("블라썸이나 사람 이름").fill("달빛 다락방");
await a.getByRole("link", { name: new RegExp(`달빛 다락방 ${tag}`) }).first().click();
await a.locator("h1", { hasText: `달빛 다락방 ${tag}` }).waitFor();
check("이웃 둥지로 놀러 간다", a.url().includes(moon.me.home));
await a.getByRole("link", { name: "우리 블라썸", exact: true }).click();
await a.getByPlaceholder("블라썸이나 사람 이름").waitFor();
check("우리 둥지로 돌아오면 보던 이웃 칸이 다시 열린다", a.url().includes(slug) && a.url().includes("tab=neighbors"), a.url());
await a.getByRole("button", { name: "우리 방" }).first().click();
await a.locator("h1", { hasText: `숲속 둥지 ${tag}` }).waitFor();

check("머리 줄에 통화 단추가 없다", (await a.getByRole("button", { name: /통화/ }).count()) === 0);

// ── 돌봄은 단추가 아니라 가구 위 아이콘으로: 냉장고 위 도시락, 식탁 위 밥그릇(차려진 내 끼니), 욕조 위 거품 ──
{
  // 냉장고 음식을 하나하나 적기 전처럼(food NULL): 도시락 셋
  db.prepare("UPDATE couples SET coins = coins + 400, food = NULL, meals = 3, plates = NULL WHERE id = ?").run(homeId);
  const bought = [(await call(yun.cookie, "POST", "/shop/item", { key: "bathtub" })).json.added?.id];
  db.prepare("UPDATE users SET full = 20, clean = 30, mood = 100, care_t = ? WHERE id = ?").run(Date.now(), eun.me.id);
  const c = await open(yun, `/h/${slug}`);
  await c.locator(".room-view .room-svg").waitFor();
  await c.waitForTimeout(800);
  const fridgePin = c.locator('[data-care="fridge"]');
  const feedPin = c.locator('[data-care="feed"]');
  const washPin = c.locator('[data-care="wash"]');
  const wait = async (fn, ms = 15_000) => {
    for (const end = Date.now() + ms; Date.now() < end; await c.waitForTimeout(250)) if (await fn()) return true;
    return false;
  };
  /** 아이콘에 초점을 주고 Enter: 곧 뜬 알림(갈 길이 없다 등)과 내 사람의 칸을 남겨 실패할 때 보여 준다 */
  const press = async (pin) => {
    const from = await c.locator(`.room-view [data-actor="${yun.me.id}"]`).first().getAttribute("data-cell").catch(() => null);
    await pin.focus();
    await c.keyboard.press("Enter");
    await c.waitForTimeout(600);
    return { from, toasts: await c.locator(".toast").allInnerTexts().catch(() => []) };
  };
  const roomNow = async () => (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home.items.filter((i) => i.place === "room").map((i) => [i.key, i.x, i.y, i.turn]);
  check("냉장고 위에 도시락 아이콘이 뜬다(상대가 배고프고 냉장고에 음식이 있다)", (await fridgePin.count()) === 1 && (await fridgePin.getAttribute("aria-label")).includes("바다에게 밥 차려 주기"), await fridgePin.getAttribute("aria-label").catch(() => null));
  check("차린 끼니가 없으면 식탁 위 밥그릇은 없다", (await feedPin.count()) === 0);
  check("욕조 위에 거품 아이콘이 뜬다(상대가 꼬질꼬질하다)", (await washPin.count()) === 1);
  check("놀 거리 아이콘은 없다(즐거움은 TV·음악을 켜 두는 동안 오른다)", (await c.locator('[data-care="play"]').count()) === 0);
  // 상대에게 초점을 주고 Enter 로 판을 연다. 밤에는 나가 있는 상대가 침대에 드는 순간 사람 노드가 바뀌어(서 있는 몸 →
  // 앉은 사람의 누르는 곳) 초점이 사라질 수 있으니, 판이 안 열렸으면 다시 연다.
  const menu = c.getByRole("dialog", { name: "바다" });
  check("상대에게 초점을 주고 Enter 를 누르면 사람 판이 뜬다", await openActor(c, eun.me.id, menu));
  const careRead = await readMenu(menu);
  check("사람 판에 돌봄 단추가 없다", Boolean(careRead) && !careRead.buttons.some((b) => /밥 차려 주기|씻겨 주기|놀아 주기|밥 먹기/.test(b)), careRead);
  check("사람 판에는 돌봄 안내도 없다(돌봄은 가구 위 아이콘으로)", Boolean(careRead) && careRead.meters === 0 && !careRead.words.includes("눌러요"), careRead);
  await c.keyboard.press("Escape");
  const fed = () => call(yun.cookie, "GET", `/homes/${slug}`).then((r) => r.json.home);
  let pressed = await press(fridgePin);
  const fridgeDone = await wait(async () => {
    const h = await fed();
    return h.members.find((m) => m.id === eun.me.id).full === 100 && h.meals === 2;
  });
  check("도시락을 누르면 냉장고까지 걸어가 상대에게 밥을 차려 준다(냉장고 음식 하나)", fridgeDone, fridgeDone ? undefined : { ...pressed, room: await roomNow() });
  check("다 먹으면 도시락 아이콘이 사라진다", await wait(async () => (await fridgePin.count()) === 0, 4000));
  pressed = await press(washPin);
  const washed = await wait(async () => (await fed()).members.find((m) => m.id === eun.me.id).clean === 100);
  check("거품을 누르면 욕조까지 가서 상대를 씻겨 준다", washed, washed ? undefined : { ...pressed, room: await roomNow() });

  // 너무 오래 켜 둔 TV: 즐거움이 내릴 차례(켠 지 3시간이 지나면)부터 TV 위에 끄기 아이콘, 누르면 TV 앞까지 가서 끈다
  db.prepare("UPDATE couples SET coins = coins + 400 WHERE id = ?").run(homeId);
  const tv = (await call(yun.cookie, "POST", "/shop/item", { key: "tv_stand" })).json.added?.id;
  // 빈자리 찾기는 벽 쪽부터라 침대 뒤 구석에 놓일 수 있다: 걸어갈 수 있는 앞쪽 바닥으로
  const moved = (await call(yun.cookie, "POST", `/items/${tv}/move`, { x: 3, y: 5, turn: 0 })).json;
  await call(yun.cookie, "POST", `/items/${tv}/toggle`, { on: true });
  const offPin = c.locator('[data-care="off"]');
  const reloadAt = async (ago) => {
    db.prepare("UPDATE couples SET tv_at = ? WHERE id = ?").run(Date.now() - ago, homeId);
    await c.reload();
    await c.locator(".room-view .room-svg").waitFor();
    await c.waitForTimeout(600);
  };
  await reloadAt(60 * 60_000);
  check("TV 를 켠 지 한 시간이면 끄기 아이콘이 없다(즐거움이 오르는 중)", Boolean(tv) && !moved.error && (await offPin.count()) === 0, { tv, moved, pins: await offPin.count() });
  await reloadAt(3 * 60 * 60_000 + 60_000);
  check("켠 지 3시간이 지나면 TV 위에 끄기 아이콘이 뜬다", (await visible(offPin, 5000)) && (await offPin.getAttribute("aria-label")).includes("TV 장 끄기"), await offPin.getAttribute("aria-label").catch(() => null));
  pressed = await press(offPin);
  const turnedOff = await wait(async () => (await fed()).items.find((i) => i.id === tv)?.on === 0);
  check("끄기 아이콘을 누르면 TV 앞까지 걸어가 끈다", turnedOff, turnedOff ? undefined : { ...pressed, room: await roomNow() });
  check("끄면 끄기 아이콘이 사라지고 TV 를 본 시간도 지운다", (await wait(async () => (await offPin.count()) === 0, 4000)) && db.prepare("SELECT tv_at FROM couples WHERE id = ?").get(homeId).tv_at === null);
  // 뒤의 시험이 방의 길을 그대로 보게 TV 는 서랍장에 넣어 둔다
  const box = (await fed()).items.find((i) => i.key === "dresser" && i.place === "room")?.id;
  await call(yun.cookie, "POST", `/items/${tv}/store`, { into: box });

  // 끼니: 식탁에 차려진 내 접시(한 시간 안) → 식탁 위 밥그릇 → 가서 먹는다
  const servedAt = Date.now() - 60_000;
  db.prepare("UPDATE couples SET plates = ? WHERE id = ?").run(JSON.stringify({ at: servedAt, meal: 1, who: [yun.me.id, eun.me.id] }), homeId);
  db.prepare("UPDATE users SET full = 50, care_t = ? WHERE id = ?").run(Date.now(), yun.me.id);
  await c.reload();
  await c.locator(".room-view .room-svg").waitFor();
  check("내 접시가 차려져 있으면 식탁 위에 밥그릇 아이콘", await visible(feedPin, 5000) && (await feedPin.getAttribute("aria-label")).includes("점심 먹기"));
  check("식탁 접시 둘에 밥이 차려져 있다", (await c.locator('[data-item] path[d*="a 4.6 2.6"]').count()) >= 2);
  pressed = await press(feedPin);
  const ate = await wait(async () => {
    const h = await fed();
    return h.members.find((m) => m.id === yun.me.id).full === 100 && h.plates?.length === 1 && h.plates[0].who === eun.me.id;
  });
  check("밥그릇을 누르면 식탁까지 걸어가 내 접시를 먹는다", ate, ate ? undefined : { ...pressed, room: await roomNow() });
  check("상대 접시에 음식이 남아 있으면 아이콘은 상대에게 먹이기로", await wait(async () => ((await feedPin.getAttribute("aria-label").catch(() => "")) ?? "").includes("바다에게 점심 먹이기"), 4000));

  // ── 냉장고를 누르면 그 앞까지 가서 안에 든 음식을 하나하나 본다(src/pages/fridge.tsx) ──
  const leftAt = Date.now() - 5 * 60_000;
  db.prepare("UPDATE couples SET food = ?, meals = 2, plates = NULL WHERE id = ?").run(
    JSON.stringify([
      { kind: "meal", meal: 1, at: leftAt },
      { kind: "box", at: leftAt + 60_000 },
    ]),
    homeId,
  );
  db.prepare("UPDATE users SET full = 50, care_t = ? WHERE id = ?").run(Date.now(), yun.me.id);
  db.prepare("UPDATE users SET full = 20, care_t = ? WHERE id = ?").run(Date.now(), eun.me.id);
  await c.reload();
  await c.locator(".room-view .room-svg").waitFor();
  const fridgeItem = (await fed()).items.find((i) => i.key === "fridge_mini" && i.place === "room");
  const fridgeSheet = c.getByRole("dialog", { name: "작은 냉장고" });
  const tapFridge = async () => {
    await c.locator(`[data-item="${fridgeItem.id}"]`).first().focus();
    await c.keyboard.press("Enter");
  };
  await tapFridge();
  check("냉장고를 누르면 걸어가 닿은 뒤에 시트가 뜬다", await visible(fridgeSheet, 15_000));
  const stand = (await c.locator(`.room-view [data-actor="${yun.me.id}"]`).first().getAttribute("data-cell").catch(() => null))?.split(",").map(Number);
  check("내 사람은 냉장고에 한 변이 닿은 칸에 서 있다", Boolean(stand) && Math.abs(stand[0] - fridgeItem.x) + Math.abs(stand[1] - fridgeItem.y) === 1, { stand, fridge: [fridgeItem.x, fridgeItem.y] });
  const foods = fridgeSheet.getByRole("list", { name: "냉장고의 음식" }).getByRole("listitem");
  const foodText = await foods.allInnerTexts().catch(() => []);
  check("넣은 차례로 음식 하나하나: 남은 점심(들어온 날), 도시락(산 날)", foodText.length === 2 && foodText[0].includes("남은 점심") && foodText[0].includes("오늘 들어왔어요") && foodText[1].includes("도시락") && foodText[1].includes("오늘 샀어요"), foodText);
  check("칸 눈금: 4칸 중 2칸이 비어 있다", (await fridgeSheet.innerText()).includes("4칸 중 2칸이 비어 있어요"));
  check("둘의 배를 말한다(나는 출출해요, 바다는 배고파요)", (await fridgeSheet.innerText()).includes("나는 출출해요, 바다는 배고파요"));
  check("음식마다 내 접시·상대 접시에 차리기", (await fridgeSheet.getByRole("button", { name: "남은 점심을 내 접시에 차리기" }).count()) === 1 && (await fridgeSheet.getByRole("button", { name: "도시락을 바다 접시에 차리기" }).count()) === 1);
  // 배부른 나도 차린 음식은 먹는다(접시에 음식이 있으면 늘 밥그릇 아이콘)
  db.prepare("UPDATE users SET full = 95, care_t = ? WHERE id = ?").run(Date.now(), yun.me.id);
  await fridgeSheet.getByRole("button", { name: "남은 점심을 내 접시에 차리기" }).click();
  const set = await wait(async () => {
    const h = await fed();
    return h.food.length === 1 && h.food[0].kind === "box" && h.plates?.length === 1 && h.plates[0].who === yun.me.id && h.plates[0].set;
  });
  check("고른 음식(남은 점심)을 내 접시에 차린다", set && (await toastHas(c, "남은 점심을 내 접시에 차렸어요", 5000)));
  check("차리면 시트가 닫힌다", await wait(async () => !(await fridgeSheet.isVisible().catch(() => false)), 4000));
  check("차린 접시 위에 늘 밥그릇 아이콘(배가 불러도)", await wait(async () => ((await feedPin.getAttribute("aria-label").catch(() => "")) ?? "").includes("남은 점심 먹기"), 5000));
  pressed = await press(feedPin);
  const eaten = await wait(async () => {
    const h = await fed();
    return (h.plates?.length ?? 0) === 0 && h.members.find((m) => m.id === yun.me.id).full === 100;
  });
  check("밥그릇을 누르면 걸어가 차린 음식을 먹는다", eaten && (await toastHas(c, "남은 점심을 먹었어요", 8000)), eaten ? undefined : { ...pressed, room: await roomNow() });
  check("다 먹으면 밥그릇 아이콘이 사라진다", await wait(async () => (await feedPin.count()) === 0, 4000));
  await tapFridge();
  check("다시 열면 도시락 하나", (await visible(fridgeSheet, 15_000)) && (await foods.count()) === 1);
  await fridgeSheet.getByRole("button", { name: /도시락 사기/ }).click();
  check("시트에서 도시락을 사면 목록에 더해진다", await wait(async () => (await foods.count()) === 2, 6000));
  await c.keyboard.press("Escape");
  check("Esc 로 닫는다", await wait(async () => !(await fridgeSheet.isVisible().catch(() => false)), 3000));
  await c.context().close();
  db.prepare("UPDATE couples SET plates = NULL WHERE id = ?").run(homeId);
  for (const id of bought) if (id) db.prepare("DELETE FROM items WHERE id = ?").run(id);
}

// ── 방 아래 할 일 카드는 없고, ⓘ 안내 시트에 기본 규칙, 옷은 상점의 옷 칸에서 사고 옷장에서는 갈아입기만 ──
{
  db.prepare("UPDATE couples SET coins = coins + 400 WHERE id = ?").run(homeId);
  const g = await open(yun, `/h/${slug}`);
  await g.locator(".room-view .room-svg").waitFor();
  await g.waitForTimeout(600);
  check("둘이 사는 블라썸의 방 아래에 할 일 카드가 없다", (await g.locator(".home-bottom .today").count()) === 0 && !(await g.locator(".home-bottom").innerText().catch(() => "")).includes("할 일"));
  await g.getByRole("button", { name: "블라썸 안내" }).click();
  const guide = g.getByRole("dialog", { name: "블라썸 안내" });
  check("ⓘ 를 누르면 블라썸 안내 시트", await visible(guide));
  const text = (await guide.innerText()).replace(/\s+/g, " ");
  const times = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home.mealTimes;
  const clock = (m) => `${Math.floor(m / 60) < 12 ? "오전" : "오후"} ${Math.floor(m / 60) % 12 || 12}시${m % 60 ? ` ${m % 60}분` : ""}`;
  check("안내: 이 블라썸의 끼니 시각", text.includes(`아침 ${clock(times[0])}, 점심 ${clock(times[1])}, 저녁 ${clock(times[2])}에 식탁에`), text.slice(0, 400));
  check("안내: 냉장고는 한 시간 뒤 들어오고 꽉 차면 상한다(칸 수)", text.includes("차린 지 한 시간 안에 먹지 않은 접시는 냉장고로") && text.includes("상해서 버려요") && text.includes("작은 냉장고 4칸, 양문 냉장고 8칸"));
  check("안내: 오전 10시 꽃잎", text.includes("매일 오전 10시에 둘의 지난 24시간 평균 행복도"));
  check("안내: 잠은 밤 11시부터 아침 7시", text.includes("밤 11시부터 아침 7시까지는 대개 침대에서 자요"));
  check("안내: 옷은 옷 가구에 걸 수 있는 만큼만(벌 수)", text.includes("걸 수 있는 만큼만 살 수 있어요") && text.includes("옷장 12벌, 행거 8벌, 옷걸이 스탠드 4벌"));
  check("안내: 꼭 있어야 하는 가구", text.includes("식탁, 냉장고, 침대, 수납 가구, 옷 가구는 방에 하나씩은"));
  await g.keyboard.press("Escape");

  // 상점의 옷 칸: 옷 자리 한 줄, 종류, 내 캐릭터가 입은 그림의 카드
  await g.getByRole("button", { name: "상점", exact: true }).click();
  const shop = g.getByRole("dialog", { name: "상점" });
  await visible(shop);
  await shop.getByRole("tab", { name: "옷", exact: true }).click();
  check("상점에 옷 칸: 옷 자리 한 줄", await visible(shop.getByText(/옷 \d+\/\d+벌/), 8000));
  await shop.getByRole("radio", { name: "모자" }).click();
  const hat = shop.locator("li").filter({ has: g.getByRole("button", { name: "사기" }) }).first();
  const hatName = (await hat.locator("p").first().innerText().catch(() => "")).trim();
  await hat.getByRole("button", { name: "사기" }).click();
  check("상점에서 모자를 산다", Boolean(hatName) && (await toastHas(g, `${hatName}`, 6000)), hatName);
  const owned = (await call(yun.cookie, "GET", "/wardrobe")).json.wardrobe.owned;
  check("산 모자가 내 옷장에", owned.some((k) => k.startsWith("hat_")), owned);
  check("산 옷은 '가진 옷'", await visible(shop.locator("li", { hasText: hatName }).getByRole("button", { name: "가진 옷" }), 5000));
  await g.keyboard.press("Escape");

  // 옷장: 가진 옷만, 사기·선물 단추 없이. 아래 '상점 가기'는 상점의 옷 칸으로
  const rack = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home.items.find((i) => i.key === "coat_rack" && i.place === "room");
  await g.locator(`[data-item="${rack.id}"]`).first().focus();
  await g.keyboard.press("Enter");
  const ward = g.getByRole("dialog", { name: "옷장" });
  check("옷걸이 스탠드를 누르면 옷장", await visible(ward, 15_000));
  await ward.getByRole("tab", { name: "모자" }).click();
  check("옷장의 모자 칸에 산 모자", await visible(ward.getByRole("button", { name: hatName }), 5000));
  check("옷장에는 사기·선물 단추가 없다", (await ward.getByRole("button", { name: /사기|선물/ }).count()) === 0);
  await ward.getByRole("button", { name: "상점 가기" }).click();
  check("옷장의 '상점 가기'는 상점의 옷 칸을 연다", (await visible(shop)) && (await shop.getByRole("tab", { name: "옷", exact: true }).getAttribute("aria-selected")) === "true");
  await g.context().close();
}

await browser.close();
if (errors.length) check("화면 오류 없음", false, errors.join("\n"));
console.log(`\n${ENGINE}: ${passed} passed, ${failed} failed`);
db.close();
process.exit(failed ? 1 : 0);
