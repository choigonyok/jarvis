// 현관(로그인·가입) 화면을 실제로 눌러 보는 시험: 그림이 서는지, 틀린 로그인, 가입해서 들어가기, 나갔다가 다시 들어가기,
// 초대 링크, jarvis 로 들어온 사람이 아이디·비밀번호를 정해 밖에서 들어오기, 폰·패드·컴퓨터 크기에서 넘치지 않는지.
//
//   node --experimental-sqlite e2e/entry.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit]

import { chromium, webkit } from "playwright-core";
import { DatabaseSync } from "node:sqlite";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const PERSIST = process.argv[3] ?? ".wrangler-test";
const ENGINE = process.argv[4] ?? "chromium";
const d1dir = join(PERSIST, "v3/d1/miniflare-D1DatabaseObject");
const db = new DatabaseSync(join(d1dir, readdirSync(d1dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")));
// 시험은 같은 주소에서 여러 번 가입한다: 하루 가입 시도 수를 비운다. jarvis 의 두 자리도 새로 시작한다.
db.prepare("DELETE FROM claims WHERE kind = 'signup'").run();
db.prepare("DELETE FROM sso_links").run();

let failed = 0;
let passed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}

const SSO_SECRET = process.env.JARVIS_SSO_SECRET ?? "local-test-secret-for-dungji";
async function ticket(who) {
  const exp = Math.floor(Date.now() / 1000) + 60;
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SSO_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`dungji:${who}:${exp}:${nonce}`)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `v1.${who}.${exp}.${nonce}.${sig}`;
}

const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const errors = [];
async function fresh(size = { width: 390, height: 844 }, colorScheme = "light") {
  const ctx = await browser.newContext({ viewport: size, timezoneId: "Asia/Seoul", locale: "ko-KR", colorScheme });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return page;
}
const visible = (loc, ms = 8000) => loc.waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
/** 현관이 다 선 뒤(둥근 글자를 받고 둘이 올라선 뒤) */
async function entry(page, path = "/") {
  await page.goto(BASE + path);
  await page.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
  await page.waitForTimeout(800);
}
const tag = Date.now().toString(36).slice(-5);
const PW = "password-1";

// ── 그림 ──
const a = await fresh();
await entry(a);
check("이름은 화면 읽기에 한 번", (await a.locator("h1").count()) === 1 && (await a.locator("h1").innerText()) === "블라썸");
check(
  "이름은 두 벽 사이에 건 리본 한 장에 한 줄로",
  (await a.locator(".entry-ribbon").count()) === 1 && (await a.locator(".entry-ribbon").textContent())?.trim() === "블라썸" && (await a.locator(".entry-wall .entry-ribbon").count()) === 0,
);
const art = await a.evaluate(() => [...document.querySelectorAll(".entry-char img")].map((i) => i.complete && i.naturalWidth > 0));
check("곰과 토끼 그림(앞·눈 둘·뒤)이 다 받아졌다", art.length === 8 && art.every(Boolean), art);
check("그림은 화면 읽기에서 뺀다", (await a.locator(".entry-scene").getAttribute("aria-hidden")) === "true");
check("둥근 글자를 받았다", await a.evaluate(() => document.fonts.check("1em Jua", "블라썸")));
check("처음에는 들어가기", (await a.getByRole("tab", { name: "들어가기" }).getAttribute("aria-selected")) === "true");
check("둘은 앞을 보고 서 있다", (await a.locator(".entry-char.is-away").count()) === 0);
check("주소창 색이 현관의 색", (await a.locator('meta[name="theme-color"]').getAttribute("content")) === "#E6E3EE");

// ── 틀린 로그인 ──
await a.getByLabel("아이디").fill("nobody_here");
await a.getByLabel("비밀번호", { exact: true }).click();
check("비밀번호 칸에서는 둘이 뒤돌아 있다", (await a.locator(".entry-char.is-away").count()) === 2);
await a.getByLabel("비밀번호", { exact: true }).fill("wrong-pass-1");
await a.getByRole("button", { name: "비밀번호 보기" }).click();
check(
  "보기를 누르면 적은 것이 보이고, 커서는 그 칸에 남고, 둘은 그대로 뒤돌아 있다",
  (await a.getByLabel("비밀번호", { exact: true }).getAttribute("type")) === "text" && (await a.getByLabel("비밀번호", { exact: true }).evaluate((el) => document.activeElement === el)) && (await a.locator(".entry-char.is-away").count()) === 2,
);
await a.getByRole("button", { name: "비밀번호 숨기기" }).click();
const busy = a.locator(".entry-scene.is-busy").waitFor({ timeout: 4000 }).then(() => true, () => false);
await a.getByRole("button", { name: "둥지로 들어가기" }).click();
check("확인하는 동안 둘이 뛴다", await busy);
check("틀리면 까닭을 그 칸 아래에", await visible(a.getByRole("alert").filter({ hasText: "아이디나 비밀번호가 맞지 않아요." })));
const pwBox = a.getByLabel("비밀번호", { exact: true });
check("틀리면 비밀번호 칸으로", (await pwBox.evaluate((el) => document.activeElement === el)) && (await pwBox.getAttribute("aria-invalid")) === "true");
check("틀리면 둘이 고개를 젓는다", (await a.locator(".entry-scene.is-oops-a, .entry-scene.is-oops-b").count()) === 1);

// ── 가입해서 들어가기 ──
await a.getByRole("tab", { name: "들어가기" }).focus();
await a.keyboard.press("ArrowRight");
check("화살표로 칸을 바꾼다", (await a.getByRole("tab", { name: "처음이에요" }).getAttribute("aria-selected")) === "true" && new URL(a.url()).pathname === "/signup");
check("새 둥지 만들기가 골라져 있다", await a.getByRole("radio", { name: /새 둥지 만들기/ }).isChecked());
await a.getByLabel("둥지 이름").fill(`현관 둥지 ${tag}`);
await a.getByLabel("내 이름").fill("하늘");
await a.getByLabel("아이디").fill(`ent_${tag}`);
await a.getByLabel("비밀번호", { exact: true }).fill(PW);
await a.getByLabel("비밀번호 한 번 더").fill("password-2");
await a.getByRole("button", { name: "둥지 만들기" }).click();
check("두 비밀번호가 다르면 그 칸에 말한다", (await visible(a.getByRole("alert").filter({ hasText: "두 비밀번호가 달라요." }))) && (await a.getByLabel("비밀번호 한 번 더").evaluate((el) => document.activeElement === el)));
await a.getByLabel("비밀번호 한 번 더").fill(PW);
await a.getByRole("button", { name: "둥지 만들기" }).click();
await a.waitForURL(/\/h\//, { timeout: 15000 });
const slug = decodeURIComponent(new URL(a.url()).pathname.slice(3));
check("가입하면 내 둥지로", await visible(a.getByRole("heading", { name: `현관 둥지 ${tag}` })));
check("둥지에서는 주소창 색이 앱의 바탕색", (await a.locator('meta[name="theme-color"]').getAttribute("content")) === "#f9fafb");

// ── 나갔다가 다시 들어가기 ──
await a.getByRole("button", { name: "둥지 설정" }).click();
await a.getByRole("button", { name: "나가기" }).click();
// 나가면 현관이 바로 서고, 이어서 첫 주소로 다시 연다: 다시 열린 뒤의 현관을 기다린다.
await a.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
await a.waitForTimeout(700);
await a.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
check("나가면 현관으로", await visible(a.getByRole("button", { name: "둥지로 들어가기" })));
await a.getByLabel("아이디").fill(`ENT_${tag}`);
await a.getByLabel("비밀번호", { exact: true }).fill(PW);
await a.getByLabel("비밀번호", { exact: true }).press("Enter");
await a.waitForURL(/\/h\//, { timeout: 15000 });
check("아이디·비밀번호로 다시 들어간다(큰 글자로 적어도)", decodeURIComponent(new URL(a.url()).pathname.slice(3)) === slug);

// ── 초대 링크 ──
await a.getByRole("button", { name: "둥지 설정" }).click();
const code = (await a.locator('[aria-label^="초대 코드"]').innerText()).trim();
const b = await fresh();
await entry(b, `/signup?invite=${code}`);
check("초대 링크는 처음이에요·초대받았어요·코드가 적힌 채로", (await b.getByRole("tab", { name: "처음이에요" }).getAttribute("aria-selected")) === "true" && (await b.getByRole("radio", { name: /초대받았어요/ }).isChecked()) && (await b.getByLabel("초대 코드").inputValue()) === code, code);
await b.getByLabel("초대 코드").fill("ZZZZZZ");
await b.getByLabel("내 이름").fill("바다");
await b.getByLabel("아이디").fill(`enb_${tag}`);
await b.getByLabel("비밀번호", { exact: true }).fill(PW);
await b.getByLabel("비밀번호 한 번 더").fill(PW);
await b.getByRole("button", { name: "둥지에 들어가기" }).click();
check("틀린 초대 코드는 그 칸에 말한다", (await visible(b.getByRole("alert").filter({ hasText: "초대 코드를 찾지 못했어요" }))) && (await b.getByLabel("초대 코드").evaluate((el) => document.activeElement === el)));
await b.getByLabel("초대 코드").fill(code.toLowerCase());
await b.getByRole("button", { name: "둥지에 들어가기" }).click();
await b.waitForURL(/\/h\//, { timeout: 15000 });
check("초대받은 사람은 같은 둥지로", decodeURIComponent(new URL(b.url()).pathname.slice(3)) === slug);

// ── jarvis 로 들어온 사람이 밖에서 들어올 아이디·비밀번호를 정한다 ──
const j = await fresh();
await j.goto(`${BASE}/api/sso/jarvis?ticket=${encodeURIComponent(await ticket("owner"))}`);
await j.waitForURL(/\/h\//, { timeout: 15000 });
const jSlug = decodeURIComponent(new URL(j.url()).pathname.slice(3));
const nameSheet = j.getByRole("dialog", { name: "블라썸에 처음 왔어요" });
await nameSheet.waitFor();
await nameSheet.locator("input").first().fill("하늘");
await nameSheet.getByRole("button").last().click();
await nameSheet.waitFor({ state: "hidden" });
await j.getByRole("button", { name: "둥지 설정" }).click();
const settings = j.getByRole("dialog", { name: "둥지 설정" });
check("jarvis 안에서는 나가기 대신 밖에서 들어오기", (await visible(settings.getByRole("button", { name: "아이디·비밀번호 정하기" }))) && (await settings.getByRole("button", { name: "나가기" }).count()) === 0);
await settings.getByRole("button", { name: "아이디·비밀번호 정하기" }).click();
const outside = j.getByRole("dialog", { name: "jarvis 밖에서 들어오기" });
await outside.getByLabel("아이디").fill(`ent_${tag}`);
await outside.getByLabel("비밀번호", { exact: true }).fill(PW);
await outside.getByLabel("비밀번호 한 번 더").fill(PW);
await outside.getByRole("button", { name: "정하기" }).click();
check("남이 쓰는 아이디는 그 자리에서 말한다", await visible(outside.getByRole("alert").filter({ hasText: "이미 누가 쓰는 아이디예요." })));
await outside.getByLabel("아이디").fill(`enj_${tag}`);
await outside.getByRole("button", { name: "정하기" }).click();
await outside.waitFor({ state: "hidden" });
await j.getByRole("button", { name: "둥지 설정" }).click();
check("정한 뒤에는 그 아이디와 다시 정하기", (await visible(settings.getByText(`아이디 enj_${tag} 로`))) && (await visible(settings.getByRole("button", { name: "아이디·비밀번호 다시 정하기" }))));
const o = await fresh();
await entry(o);
await o.getByLabel("아이디").fill(`enj_${tag}`);
await o.getByLabel("비밀번호", { exact: true }).fill(PW);
await o.getByRole("button", { name: "둥지로 들어가기" }).click();
await o.waitForURL(/\/h\//, { timeout: 15000 });
check("정한 아이디로 밖에서 같은 둥지에 들어온다", decodeURIComponent(new URL(o.url()).pathname.slice(3)) === jSlug);
await o.getByRole("button", { name: "둥지 설정" }).click();
check("밖에서 들어온 화면에는 나가기", (await visible(o.getByRole("dialog", { name: "둥지 설정" }).getByRole("button", { name: "나가기" }))) && (await o.getByRole("button", { name: /아이디·비밀번호/ }).count()) === 0);

// ── 이웃 둥지의 주소로 온 사람은 들어간 뒤 그 둥지를 본다 ──
const d = await fresh();
await entry(d, `/h/${encodeURIComponent(slug)}`);
await d.getByRole("tab", { name: "처음이에요" }).click();
await d.getByRole("tab", { name: "들어가기" }).click();
check("칸을 바꿔도 온 주소는 그대로", decodeURIComponent(new URL(d.url()).pathname.slice(3)) === slug);
await d.getByLabel("아이디").fill(`enj_${tag}`);
await d.getByLabel("비밀번호", { exact: true }).fill(PW);
await d.getByRole("button", { name: "둥지로 들어가기" }).click();
const landed = await visible(d.locator("h1", { hasText: `현관 둥지 ${tag}` }));
check("들어가면 그 둥지", landed && decodeURIComponent(new URL(d.url()).pathname.slice(3)) === slug, { url: d.url(), h1: await d.locator("h1").allInnerTexts() });

// ── 크기마다 ──
for (const [name, size, things] of [
  ["작은 폰", { width: 320, height: 568 }, false],
  ["폰", { width: 390, height: 844 }, false],
  ["폰 가로", { width: 844, height: 390 }, false],
  ["패드", { width: 820, height: 1180 }, false],
  ["컴퓨터", { width: 1440, height: 900 }, true],
]) {
  for (const path of ["/", "/signup"]) {
    const p = await fresh(size);
    await entry(p, path);
    const m = await p.evaluate(() => {
      const box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const small = [...document.querySelectorAll(".entry-main button, .entry-main input:not(.sr-only), .entry-choice")].filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.className || el.tagName);
      const feet = Math.max(...[...document.querySelectorAll(".entry-char")].map((el) => el.getBoundingClientRect().bottom));
      return {
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        small,
        gap: box(".entry-card").top - feet,
        things: getComputedStyle(document.querySelector(".entry-thing")).display !== "none",
        ribbon: ((r) => r.left >= 0 && r.right <= innerWidth && r.top >= 0)(box(".entry-ribbon")),
        // 리본 아래 끝(가운데)이 둘의 머리 위에 있다
        above: box(".entry-ribbon").bottom - Math.min(...[...document.querySelectorAll(".entry-char")].map((el) => el.getBoundingClientRect().top)),
      };
    });
    check(`${name} ${path}: 옆으로 넘치지 않고, 누르는 것은 44px, 카드는 둘의 발 아래, 리본은 화면 안·둘의 머리 위`, m.over <= 0 && m.small.length === 0 && m.gap >= 0 && m.ribbon && m.above <= 0 && m.things === things, m);
    await p.context().close();
  }
}

// ── 밤 ──
const n = await fresh({ width: 390, height: 844 }, "dark");
await entry(n);
const night = await n.evaluate(() => ({ theme: document.documentElement.dataset.theme, floor: getComputedStyle(document.querySelector(".entry")).backgroundColor, body: getComputedStyle(document.body).backgroundColor, bar: document.querySelector('meta[name="theme-color"]').getAttribute("content") }));
check("기기가 밤이면 현관도 밤", night.theme === "dark" && night.floor === "rgb(25, 26, 36)" && night.body === night.floor && night.bar === "#302E40", night);

check("화면 오류 없음", errors.length === 0, errors);
await browser.close();
db.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
