// 꾸미기의 겹친 물건 고르기(src/room/Room.tsx 의 itemsAt·cycle): 러그 위 소파처럼 겹친 자리를 누를 때마다 돌아가며 고르고,
// 고른 것을 그 자리에서 끌면 고른 것이 옮겨진다. 그리고 상대 머리 위 이름표에는 콕 찌르기 단추가 없고(이름만),
// 옷장 시트에 옷 자리 한 줄(옷 n/m벌)이 있다.
//
//   node --experimental-sqlite e2e/decorate.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]

import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const PERSIST = process.argv[3] ?? ".wrangler-test";
const ENGINE = process.argv[4] ?? "chromium";
const SHOTS = process.argv[5] ?? null;
const d1dir = join(PERSIST, "v3/d1/miniflare-D1DatabaseObject");
const db = new DatabaseSync(join(d1dir, readdirSync(d1dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")));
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
const sky = await signup("sky", "하늘", { mode: "create", homeName: `숲속 둥지 ${stamp}` });
const slug = sky.me.home;
const invite = (await api(sky.cookie, "GET", `/homes/${slug}`)).home.invite;
await signup("sea", "바다", { mode: "join", invite });
const homeId = one("SELECT id FROM couples WHERE slug = ?", slug).id;
sql("UPDATE couples SET coins = 20000 WHERE id = ?", homeId);

// 러그(처음 물건, 3,3 에 2×2) 위에 소파를 놓는다
let r = await api(sky.cookie, "POST", "/shop/item", { key: "sofa_two" });
const sofaId = r.home.items.find((i) => i.key === "sofa_two").id;
const rugId = r.home.items.find((i) => i.key === "rug_round").id;
r = await api(sky.cookie, "POST", `/items/${sofaId}/move`, { x: 3, y: 3, turn: 0 });
check("소파를 러그 위(3,3)에 놓는다", r.status === 200, r);
const pos = (id) => one("SELECT x, y FROM items WHERE id = ?", id);
const sofaAt = pos(sofaId);

const { chromium, webkit } = await import("playwright-core");
const browser = await (ENGINE === "webkit" ? webkit : chromium).launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const SEEN_JOINED = () => {
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    return typeof key === "string" && key.startsWith("dungji:joined:") ? "1" : get.call(this, key);
  };
};
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/**
 * 소파와 러그가 함께 눌리는 자리(화면 좌표): 소파 그림 안을 훑어, 맨 위가 소파이고 그 아래에 러그도 잡히는 곳.
 * 맨 위가 소파여야 누르기가 방에 닿는다(꾸미기 줄 같은 떠 있는 판이 덮은 곳은 그 판이 받는다).
 */
const overlapPoint = (page) =>
  page.evaluate(
    ([a, b]) => {
      const box = document.querySelector(`[data-item="${a}"]`).getBoundingClientRect();
      for (let fy = 0.95; fy > 0.4; fy -= 0.05)
        for (let fx = 0.2; fx < 0.85; fx += 0.05) {
          const x = box.left + box.width * fx;
          const y = box.top + box.height * fy;
          const ids = document.elementsFromPoint(x, y).map((el) => el.closest("[data-item]")?.getAttribute("data-item"));
          if (ids[0] === a && ids.includes(b)) return { x, y };
        }
      return null;
    },
    [sofaId, rugId],
  );
/** 그 물건이 맨 위에서 눌리는 자리(앞의 물건에 가리지 않은 곳) */
const topPoint = (page, id) =>
  page.evaluate((id) => {
    const box = document.querySelector(`[data-item="${id}"]`).getBoundingClientRect();
    for (let fy = 0.1; fy < 0.95; fy += 0.05)
      for (let fx = 0.2; fx < 0.85; fx += 0.05) {
        const x = box.left + box.width * fx;
        const y = box.top + box.height * fy;
        const top = document.elementsFromPoint(x, y).map((el) => el.closest("[data-item]")?.getAttribute("data-item")).find(Boolean);
        if (top === id) return { x, y };
      }
    return null;
  }, id);
const pressed = async (page, id) => (await page.locator(`.room-svg [data-item="${id}"]`).getAttribute("aria-pressed")) === "true";

for (const [label, opts] of [
  ["desktop", { viewport: { width: 1280, height: 860 } }],
  ["phone", ENGINE === "webkit" ? { viewport: { width: 393, height: 852 }, hasTouch: true } : { viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true }],
]) {
  const ctx = await browser.newContext({ deviceScaleFactor: 2, ...opts });
  const [name, value] = sky.cookie.split("=");
  await ctx.addCookies([{ name, value, url: BASE }]);
  await ctx.addInitScript(SEEN_JOINED);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/h/${encodeURIComponent(slug)}`);
  await page.locator(".room-svg").first().waitFor({ timeout: 20_000 });
  await page.waitForTimeout(800);

  // 상대 이름표: 이름만, 콕 찌르기 단추 없음
  const tag = page.locator(".room-svg .actor-tag");
  await tag.first().waitFor({ timeout: 10_000 });
  check(`${label}: 상대 머리 위 이름표는 이름만`, (await tag.first().textContent())?.trim() === "바다");
  check(`${label}: 이름표에 콕 찌르기 단추가 없다`, (await page.locator('.room-svg [role="button"][aria-label*="콕 찌르기"]').count()) === 0);

  const p = await overlapPoint(page);
  check(`${label}: 소파와 러그가 함께 눌리는 자리가 있다`, Boolean(p), p);
  if (!p) {
    await ctx.close();
    continue;
  }
  // 꾹 눌러 꾸미기(눌린 소파를 고른 채)
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.waitForTimeout(900);
  await page.mouse.up();
  await page.getByRole("button", { name: "다 꾸몄어요" }).waitFor({ timeout: 5_000 });
  check(`${label}: 겹친 자리를 꾹 누르면 위의 소파를 고른 채 꾸미기`, (await pressed(page, sofaId)) && !(await pressed(page, rugId)));
  const tap = (q) => (label === "phone" ? page.touchscreen.tap(q.x, q.y) : page.mouse.click(q.x, q.y));
  // 꾸미기에 들어가면 아래에 꾸미기 줄이 떠서 꾹 누른 자리를 덮을 수 있다(넓은 화면에서 소파 아랫부분). 덮이지 않은 겹친 자리를 다시 찾는다.
  const q = (await overlapPoint(page)) ?? p;
  await tap(q);
  await page.waitForTimeout(250);
  check(`${label}: 같은 자리를 누르면 아래의 러그`, (await pressed(page, rugId)) && !(await pressed(page, sofaId)));
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `decorate-${label}-rug-${ENGINE}.png`) });
  await tap(q);
  await page.waitForTimeout(250);
  check(`${label}: 한 번 더 누르면 다시 소파(돌아가며)`, (await pressed(page, sofaId)) && !(await pressed(page, rugId)));
  await tap(q);
  await page.waitForTimeout(250);
  check(`${label}: 또 누르면 러그`, await pressed(page, rugId));

  // 고른 러그를 그 자리에서 끌면 러그가 옮겨진다(소파는 그대로). 꾸미는 동안은 화면에만 있으니 그려진 자리(data-at)로 보고,
  // 다음 크기도 같은 자리에서 시작하게 '돌아가기'로 꾸미기 전으로 돌린다(저장하지 않는다).
  if (label === "desktop") {
    const drawnPos = async (id) => {
      const [x, y] = ((await page.locator(`.room-view [data-item="${id}"]`).first().getAttribute("data-at")) ?? "").split(",").map(Number);
      return { x, y };
    };
    const rugBefore = await drawnPos(rugId);
    await page.mouse.move(q.x, q.y);
    await page.mouse.down();
    for (let k = 1; k <= 10; k++) await page.mouse.move(q.x - k * 9, q.y + k * 5);
    await page.mouse.up();
    let rugNow = await drawnPos(rugId);
    for (let i = 0; i < 20 && rugNow.x === rugBefore.x && rugNow.y === rugBefore.y; i++) {
      await page.waitForTimeout(150);
      rugNow = await drawnPos(rugId);
    }
    const sofaNow = await drawnPos(sofaId);
    check(`${label}: 고른 러그를 겹친 자리에서 끌면 러그가 옮겨진다(소파는 그대로)`, (rugNow.x !== rugBefore.x || rugNow.y !== rugBefore.y) && sofaNow.x === sofaAt.x && sofaNow.y === sofaAt.y, { rugBefore, rugNow, sofaNow });
    await page.getByRole("button", { name: "저장하지 않고 돌아가기" }).click();
    await page.waitForTimeout(400);
    const rugBack = await drawnPos(rugId);
    check(`${label}: 돌아가면 러그가 제자리(저장하지 않았다)`, rugBack.x === rugBefore.x && rugBack.y === rugBefore.y && pos(rugId).x === rugBefore.x && pos(rugId).y === rugBefore.y, { rugBack, saved: pos(rugId), rugBefore });
  } else {
    await page.getByRole("button", { name: "다 꾸몄어요" }).click();
    await page.waitForTimeout(400);
  }

  // 옷장 시트의 옷 자리 한 줄(옷걸이 스탠드 4벌)
  const rack = one("SELECT id FROM items WHERE couple_id = ? AND key = 'coat_rack'", homeId).id;
  const rp = await topPoint(page, rack);
  if (rp) await tap(rp);
  const sheet = page.getByRole("dialog", { name: "옷장" });
  if (!(await sheet.isVisible().catch(() => false))) {
    const dress = page.getByRole("button", { name: /옷 갈아입기|갈아입기/ }).filter({ visible: true });
    if (await dress.first().isVisible().catch(() => false)) await dress.first().click();
  }
  await sheet.getByText(/옷 \d+\/\d+벌/).waitFor({ timeout: 8_000 }).catch(() => undefined);
  const text = (await sheet.innerText().catch(() => "")).replace(/\s+/g, " ");
  check(`${label}: 옷장 시트에 옷 자리 '옷 0/4벌'`, text.includes("옷 0/4벌"), text.slice(0, 200));
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `decorate-${label}-wardrobe-${ENGINE}.png`) });
  check(`${label}: 화면 오류 없음`, errors.length === 0, errors);
  await ctx.close();
}

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
