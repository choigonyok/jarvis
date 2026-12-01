// 현관(들어가기·가입) 화면을 실제로 열어 보는 시험: 로고와 해·방 그림이 서는지, 네이버·Google 단추만 있는지(아이디·비밀번호 없이),
// 초대 코드 칸, 가입 주소와 초대 링크, 이웃 둥지 주소로 온 사람, 다녀온 까닭, jarvis 안(프레임)에서 열렸을 때, 나가기, jarvis 사람의 설정,
// 폰·패드·컴퓨터 크기에서 넘치지 않는지·두 단추가 첫 화면에 드는지, 밤. 단추를 눌러 들어가는 길은 e2e/oauth.mjs 가 가짜 네이버·Google 로 본다.
//
//   .dev.vars 에 네이버·Google 값과 TEST_PASSWORD_AUTH=1(README 의 '시험')을 두고 wrangler dev 를 띄운 뒤
//   node --experimental-sqlite e2e/entry.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit]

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
// 초대 코드 조회는 한 인터넷 주소에서 하루 60번까지다. 이 시험을 여러 번 돌려도 같은 답을 보게 오늘 센 수를 비우고 시작한다.
db.prepare("DELETE FROM claims WHERE kind = 'invite'").run();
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
async function pbkdf2(login, pw) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(`dungji:v1:${login}`), iterations: 600_000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
const errors = [];
async function fresh(size = { width: 390, height: 844 }, colorScheme = "light") {
  // 현관 시험은 웹 푸시의 서비스 워커를 쓰지 않는다. 서비스 워커가 페이지를 맡으면 웹킷의 page.route 가 요청을 잡지 못한다.
  const ctx = await browser.newContext({ viewport: size, timezoneId: "Asia/Seoul", locale: "ko-KR", colorScheme, serviceWorkers: "block" });
  await ctx.addInitScript(SEEN_JOINED);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return page;
}
const visible = (loc, ms = 8000) => loc.waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
/** 현관이 다 선 뒤(방 그림을 받고 들어선 뒤) */
async function entry(page, path = "/") {
  await page.goto(BASE + path);
  await page.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
  await page.waitForTimeout(800);
}
const hrefOf = async (page, name) => new URL((await page.getByRole("link", { name }).getAttribute("href")) ?? "", BASE);
const tag = Date.now().toString(36).slice(-5);

// ── 그림 ──
const a = await fresh();
await entry(a);
check("로고는 블라썸으로 한 번 읽힌다", (await a.getByRole("img", { name: "블라썸" }).count()) === 1);
check("큰 제목은 한 줄의 인사", (await a.locator("h1").count()) === 1 && (await a.locator("h1").innerText()).replace(/\s+/g, " ") === "해 질 무렵, 같이 돌아오는 방", await a.locator("h1").innerText());
const art = await a.evaluate(() => {
  const img = document.querySelector(".entry-room");
  return { room: Boolean(img?.complete && img.naturalWidth > 0), sun: Boolean(document.querySelector(".entry-sun")) };
});
check("해와 방 그림이 받아졌다", art.room && art.sun, art);
check("그림은 화면 읽기에서 뺀다", (await a.locator(".entry-scene").getAttribute("aria-hidden")) === "true");
// 웹킷은 글꼴 이름을 따옴표 없이 돌려준다
const pretendard = (el) => /^"?Pretendard Variable"?,/.test(getComputedStyle(el).fontFamily);
check("글꼴은 프리텐다드 하나", await a.evaluate(`(${pretendard})(document.querySelector("h1")) && (${pretendard})(document.querySelector(".entry-oauth"))`));
check("주소창 색이 현관의 바탕색", (await a.locator('meta[name="theme-color"]').getAttribute("content")) === "#f6e6da");

// ── 처음 판: 네이버·Google 만 ──
check(
  "단추는 네이버로 시작하기, Google 계정으로 계속하기 차례(처음 온 사람도 다시 온 사람도 같다)",
  (await a.locator(".entry-oauths a").allInnerTexts()).map((t) => t.trim()).join("|") === "네이버로 시작하기|Google 계정으로 계속하기",
  await a.locator(".entry-oauths a").allInnerTexts(),
);
check("단추는 각 공급자의 시작 주소", (await hrefOf(a, "네이버로 시작하기")).pathname === "/api/auth/naver/start" && (await hrefOf(a, "Google 계정으로 계속하기")).pathname === "/api/auth/google/start");
check("단추 바로 아래에 받지 않는 것 한 줄(개인정보처리방침과 같은 말)", await visible(a.locator(".entry-promise").getByText("이메일·사진·전화번호는 받지 않아요.")));
check(
  "아이디·비밀번호 칸도, 칸 바꾸기도 없다",
  (await a.locator(".entry-panel input").count()) === 0 && (await a.getByRole("tab").count()) === 0 && (await a.getByLabel("아이디").count()) === 0,
);
check("방침과 약관 링크", (await hrefOf(a, "개인정보처리방침")).pathname === "/privacy" && (await hrefOf(a, "이용약관")).pathname === "/terms");

// ── 초대 코드로 들어가기: 그 자리에서 칸이 열리고, 찾은 코드만 단추가 들고 간다 ──
await a.getByRole("button", { name: "초대 코드로 들어가기" }).click();
const codeBox = a.getByLabel("초대 코드");
check("초대 코드 칸이 열리고 손이 간다", (await visible(codeBox)) && (await codeBox.evaluate((el) => el === document.activeElement)));
await a.waitForTimeout(500);
const coding = await a.evaluate(() => ({ sub: getComputedStyle(document.querySelector(".entry-sub")).display, scene: Math.round(document.querySelector(".entry-scene").getBoundingClientRect().width) }));
check("폰에서 코드를 적는 동안 부제를 접고 그림을 줄인다(칸과 단추가 키보드 위로)", coding.sub === "none" && coding.scene <= 232, coding);
await codeBox.fill("zzz999");
check(
  "없는 코드는 찾지 못했다고 하고(칸도 잘못으로 표시), 단추는 코드를 들고 가지 않는다",
  (await visible(a.getByText("이 코드로는 블라썸을 찾지 못했어요."))) && (await codeBox.getAttribute("aria-invalid")) === "true" && !(await hrefOf(a, "네이버로 시작하기")).searchParams.has("invite"),
);
await codeBox.fill("ㅁㅠㅊ");
check("한글 자판으로 적으면 영문으로 바꾸라고 한다", await visible(a.getByText("한글 자판으로 적고 있어요. 영문으로 바꿔서 적어 주세요.")));
// 코드 탓이 아닌 실패(한도·연결 끊김)는 그렇게 말하고, 칸을 잘못으로 표시하지 않고, 단추가 코드를 그대로 들고 간다
await a.route("**/api/invite/**", (r) => r.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "too_many", message: "잠시 뒤에 다시 해 주세요." }) }));
await codeBox.fill("bcd-345");
check(
  "붙여 넣은 하이픈은 빼고 대문자로, 한도에 걸리면 지금은 확인할 수 없다고 하고 단추가 코드를 들고 간다",
  (await codeBox.inputValue()) === "BCD345" &&
    (await visible(a.getByText("오늘은 코드를 더 확인할 수 없어요."))) &&
    (await a.getByRole("button", { name: "다시 확인하기" }).count()) === 0 &&
    (await codeBox.getAttribute("aria-invalid")) === null &&
    (await hrefOf(a, "네이버로 시작하기")).searchParams.get("invite") === "BCD345",
  await codeBox.inputValue(),
);
await a.unroute("**/api/invite/**");
await a.route("**/api/invite/**", (r) => r.abort("internetdisconnected"));
await codeBox.fill("CDE456");
check("연결이 끊기면 그렇게 말하고 다시 확인하기를 둔다", (await visible(a.getByText("인터넷에 연결되지 않았어요."))) && (await visible(a.getByRole("button", { name: "다시 확인하기" }))));
await a.unroute("**/api/invite/**");
await a.getByRole("button", { name: "초대 코드 없이 들어가기" }).click();
check("칸을 닫으면 처음대로", (await a.locator(".entry-panel input").count()) === 0 && (await visible(a.getByRole("button", { name: "초대 코드로 들어가기" }))));

// ── 가입 주소, 초대 링크, 이웃 둥지 주소 ──
await entry(a, "/signup");
check(
  "가입 주소는 단추가 시작하기",
  (await visible(a.getByRole("link", { name: "네이버로 시작하기" }))) && (await visible(a.getByRole("link", { name: "Google 계정으로 계속하기" }))),
);
await a.route("**/api/invite/ABC234", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ invite: { home: "봄날의 방", by: "하늘" } }) }));
await entry(a, "/signup?invite=abc-234");
const invited = await hrefOf(a, "네이버로 시작하기");
check(
  "초대 링크는 초대받았어요와 초대장, 단추가 초대 코드를 들고 간다",
  (await visible(a.getByRole("heading", { name: "초대받았어요" }))) &&
    (await visible(a.locator(".entry-slip").getByText("봄날의 방"))) &&
    invited.searchParams.get("invite") === "ABC234" &&
    (await hrefOf(a, "Google 계정으로 계속하기")).searchParams.get("invite") === "ABC234",
  invited.href,
);
await a.unroute("**/api/invite/ABC234");
await entry(a, "/signup?invite=ZZZ999");
const linkBox = a.getByLabel("초대 코드");
check(
  "찾지 못한 초대 링크: 제목이 맞지 않다고 하고, 그 코드를 칸에 넣어 열고(잘못 표시), 단추는 들고 가지 않는다",
  (await visible(a.getByRole("heading", { name: "초대 링크가 맞지 않아요" }))) &&
    (await linkBox.inputValue()) === "ZZZ999" &&
    (await linkBox.getAttribute("aria-invalid")) === "true" &&
    !(await hrefOf(a, "네이버로 시작하기")).searchParams.has("invite"),
);
check("저절로 열린 칸은 손을 가져가지 않는다(키보드를 띄우지 않는다)", await linkBox.evaluate((el) => el !== document.activeElement));
check("폰에서도 이미 함께 사는 사람에게 그대로 들어오면 된다고 한다", await visible(a.getByText("이미 함께 살고 있다면 아래 단추로 그대로 들어오면 돼요.")));
// 코드에 없는 글자(0·1·I·O): 서버에 묻지 않고 바로 알린다
const asked = [];
a.on("request", (r) => r.url().includes("/api/invite/") && asked.push(r.url()));
await linkBox.fill("abc0ef");
check(
  "코드에 없는 글자는 묻지 않고 바로 알린다(칸도 잘못으로 표시)",
  (await visible(a.getByText("초대 코드에는 0·1·I·O 가 들어가지 않아요."))) && (await linkBox.getAttribute("aria-invalid")) === "true" && asked.length === 0,
  asked,
);
await entry(a, "/h/abc234");
check("이웃 둥지 주소로 온 사람: 들어간 뒤 그 둥지로 가게 단추가 주소를 들고 간다", (await hrefOf(a, "네이버로 시작하기")).searchParams.get("next") === "/h/abc234");
check("블라썸 주소로 온 사람에게는 그 블라썸을 보려면 들어오라고 한다", await visible(a.getByText("이 블라썸을 보려면 먼저 들어와 주세요.")));

// ── 다녀온 까닭 ──
await entry(a, "/?oauth=fail&via=naver");
check("네이버에서 확인하지 못하면 카드에 까닭, 주소의 표시는 지운다", (await visible(a.getByRole("alert").filter({ hasText: "네이버에서 확인하지 못했어요." }))) && !new URL(a.url()).searchParams.has("oauth"), a.url());
await entry(a, "/?oauth=cancel&via=google");
check("그만두고 돌아오면 말없이", (await a.getByRole("alert").count()) === 0);
await entry(a, "/?oauth=nobody&via=naver");
const nobody = a.locator(".entry-note");
check(
  "쓰던 블라썸이 없다는 말은 잘못이 아니라 안내(빨강 상자가 아니다)",
  (await visible(nobody.filter({ hasText: "쓰던 블라썸은 없어요." }))) && !(await nobody.evaluate((el) => el.classList.contains("is-bad"))) && (await nobody.getAttribute("role")) === "status",
);

// 낮은 폰에서 다녀온 까닭이 뜨면 그림을 줄이고 부제를 접어 두 단추가 첫 화면에 남는다
for (const size of [{ width: 375, height: 553 }, { width: 320, height: 568 }]) {
  const low = await fresh(size);
  await entry(low, "/?oauth=fail&via=naver");
  const m = await low.evaluate(() => ({ fold: Math.max(...[...document.querySelectorAll(".entry-oauth")].map((b) => b.getBoundingClientRect().bottom)) <= innerHeight, sub: document.querySelector(".entry-sub")?.getBoundingClientRect().height ?? 0 }));
  check(`낮은 폰(${size.width}×${size.height})에 다녀온 까닭이 뜨면 두 단추가 첫 화면에, 부제는 접힌다`, m.fold && m.sub === 0, m);
  await low.context().close();
}

// ── jarvis 안(프레임)에서 열린 현관 ──
await a.route(`${BASE}/frame-test`, (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><iframe src="/" style="width:390px;height:844px;border:0"></iframe>` }));
await a.goto(`${BASE}/frame-test`);
const framed = a.frameLocator("iframe");
check(
  "프레임 안에서는 단추 대신 jarvis 에서 다시 열라고 한다",
  (await visible(framed.getByText("jarvis 에서 블라썸을 다시 열어 주세요."))) && (await framed.locator(".entry-oauth").count()) === 0,
);
await a.context().close();

// ── 첫 물음이 끊기면: 준비 중이 아니라 연결이 끊겼다고 하고, 다시 시도하면 단추가 선다 ──
{
  const m = await fresh();
  await m.route("**/api/me", (r) => r.abort("internetdisconnected"));
  await m.goto(BASE + "/");
  check(
    "첫 물음이 끊기면 연결이 끊겼다고 하고 다시 시도하기를 둔다",
    (await visible(m.getByText("인터넷에 연결되지 않았어요. 연결되면 다시 불러올게요."))) && (await visible(m.getByRole("button", { name: "다시 시도하기" }))),
  );
  await m.unroute("**/api/me");
  await m.getByRole("button", { name: "다시 시도하기" }).click();
  check("다시 시도하면 단추가 선다", await visible(m.getByRole("link", { name: "네이버로 시작하기" })));
  await m.context().close();
}

// ── 네이버에서 돌아와 계정을 불러오는 동안: 빈 판 대신 한 줄, 그림은 처음부터 가입 카드 크기 ──
{
  const w = await fresh();
  await w.route("**/api/auth/pending", async (r) => {
    await new Promise((ok) => setTimeout(ok, 1500));
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ provider: "naver", nickname: "냇물" }) });
  });
  await w.goto(BASE + "/signup?oauth=new&via=naver");
  check(
    "돌아와 계정을 불러오는 동안 한 줄, 그림은 가입 카드 크기",
    (await visible(w.getByRole("status").filter({ hasText: "네이버에서 확인한 계정을 불러오고 있어요." }), 1400)) && (await w.locator(".entry.is-form").count()) === 1,
  );
  check("불러오면 가입 카드", await visible(w.getByRole("region", { name: "네이버로 확인했어요" })));
  await w.context().close();
}

// ── 앱 안 브라우저(카카오톡): Google 은 막힌다고 하고 바깥 브라우저로 ──
const KAKAO_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.9.0";
const KAKAO_ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S921N Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 KAKAOTALK/10.9.0 (INAPP)";
// 카카오톡 안 브라우저는 위아래에 제 막대를 두어 폰 화면보다 낮다(아이폰 15 에서 대략 390×670)
async function inapp(ua, size = { width: 390, height: 670 }) {
  const ctx = await browser.newContext({ viewport: size, userAgent: ua, timezoneId: "Asia/Seoul", locale: "ko-KR", serviceWorkers: "block" });
  await ctx.addInitScript(SEEN_JOINED);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return page;
}
{
  const k = await inapp(KAKAO_IOS);
  await entry(k);
  const note = k.locator(".entry-note");
  check(
    "아이폰 카카오톡: Google 은 막힌다고 하고 사파리에서 열라고, 주소 복사하기",
    (await visible(note)) && (await note.innerText()).includes("카카오톡 안에서는 Google 로그인이 막혀요. 사파리에서 열어 주세요.") && (await visible(k.getByRole("button", { name: "주소 복사하기" }))),
    await note.innerText().catch(() => ""),
  );
  const firstScreen = await k.evaluate(() => {
    const naver = [...document.querySelectorAll(".entry-oauth")].find((a) => a.textContent?.includes("네이버"));
    const r = naver?.getBoundingClientRect();
    return { bottom: r ? Math.round(r.bottom) : null, height: innerHeight, note: Math.round(document.querySelector(".entry-note")?.getBoundingClientRect().height ?? 0) };
  });
  check("카카오톡 화면 높이에서도 알림 아래 네이버 단추가 첫 화면에 들고, 알림은 두 줄 안쪽", firstScreen.bottom !== null && firstScreen.bottom <= firstScreen.height && firstScreen.note <= 64, firstScreen);
  const before = k.url();
  await k.getByRole("link", { name: "Google 계정으로 계속하기" }).click();
  check("아이폰 카카오톡에서 Google 을 누르면 그쪽으로 가지 않고 주소를 사파리에서 열라고 한다", (await visible(k.getByText(/주소를 복사했어요|이 주소를 열어 주세요/))) && k.url() === before, k.url());
  check("네이버 단추는 그대로 네이버로 간다", (await hrefOf(k, "네이버로 시작하기")).pathname === "/api/auth/naver/start");
  await k.context().close();
}
{
  const k = await inapp(KAKAO_ANDROID);
  const outside = [];
  k.on("framenavigated", (f) => f === k.mainFrame() && outside.push(f.url()));
  await k.goto(BASE + "/");
  await k.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
  await k.waitForTimeout(800);
  check(
    "안드로이드 카카오톡: 처음 한 번 바깥 브라우저로 넘겨 보고, 그 뒤엔 바깥 브라우저로 열기 단추",
    (await k.evaluate(() => sessionStorage.getItem("dungji:outside"))) === "1" && (await visible(k.getByRole("button", { name: "바깥 브라우저로 열기" }))),
    outside,
  );
  check("안드로이드 카카오톡 알림은 단추가 넘겨 주니 어디서 열라는 말을 덧붙이지 않는다", !(await k.locator(".entry-note").innerText()).includes("열어 주세요"), await k.locator(".entry-note").innerText());
  await k.context().close();
}

// ── 들어갔다가 나가기 ──
const o = await fresh();
const login = `ent_${tag}`;
const made = await o.request.post(`${BASE}/api/auth/signup`, {
  headers: { "x-dungji": "1" },
  data: { login, name: "하늘", pw: await pbkdf2(login, "password-1"), mode: "create", homeName: `현관 둥지 ${tag}` },
});
check("시험 계정을 만든다(TEST_PASSWORD_AUTH)", made.status() === 200, await made.text());
await o.goto(BASE + "/");
await o.waitForURL(/\/h\//, { timeout: 15000 });
check("들어와 있으면 첫 주소가 내 둥지", await visible(o.getByRole("heading", { name: `현관 둥지 ${tag}` })));
check("둥지에서는 주소창 색이 앱의 바탕색", (await o.locator('meta[name="theme-color"]').getAttribute("content")) === "#f6e6da");
await o.getByRole("button", { name: "블라썸 설정" }).click();
const oset = o.getByRole("dialog", { name: "블라썸 설정" });
check(
  "밖에서 들어온 설정: 네이버·Google 잇기 줄과 로그아웃, 아이디·비밀번호는 없다",
  (await visible(oset.getByText("네이버로 들어오기"))) && (await visible(oset.getByText("Google 계정으로 들어오기"))) && (await visible(oset.getByRole("button", { name: "로그아웃" }))) && (await oset.getByText(/아이디|비밀번호/).count()) === 0,
);
await oset.getByRole("button", { name: "로그아웃" }).click();
// 나가면 현관이 바로 서고, 이어서 첫 주소로 다시 연다: 다시 열린 뒤의 현관을 기다린다.
await o.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
await o.waitForTimeout(700);
await o.locator(".entry-scene.is-ready").waitFor({ timeout: 8000 });
check("나가면 현관으로", (await visible(o.getByRole("link", { name: "네이버로 시작하기" }))) && (await o.request.get(`${BASE}/api/me`).then((r) => r.json())).me === null);
await o.context().close();

// ── 찾은 초대 코드: 칸 아래 초대장 한 장, 손은 첫 단추로(폰은 키보드가 내려간다), 단추가 그 코드를 들고 간다 ──
const ownCode = db.prepare("SELECT invite_code FROM couples WHERE name = ?").get(`현관 둥지 ${tag}`)?.invite_code;
const f = await fresh();
await entry(f);
await f.getByRole("button", { name: "초대 코드로 들어가기" }).click();
await f.getByLabel("초대 코드").fill(String(ownCode).toLowerCase());
const slip = f.locator(".entry-slip");
const slipText = (await visible(slip)) ? await slip.innerText() : "";
check("찾은 코드는 칸 아래 초대장 한 장(블라썸 이름, 누가 불렀는지)", slipText.includes(`현관 둥지 ${tag}`) && slipText.includes("불렀어요."), slipText);
await f.waitForTimeout(300);
check(
  "찾으면 손이 첫 단추로 가고, 단추가 그 코드를 들고 간다",
  (await f.evaluate(() => document.activeElement?.textContent?.trim())) === "네이버로 시작하기" && (await hrefOf(f, "네이버로 시작하기")).searchParams.get("invite") === ownCode,
  ownCode,
);
check("찾은 코드 칸은 잘못으로 표시하지 않는다", (await f.getByLabel("초대 코드").getAttribute("aria-invalid")) === null);
await f.context().close();

// ── jarvis 사람의 설정: 네이버·Google 을 이으면 밖에서도 ──
const j = await fresh();
await j.goto(`${BASE}/api/sso/jarvis?ticket=${encodeURIComponent(await ticket("owner"))}`);
await j.waitForURL(/\/h\//, { timeout: 15000 });
const nameSheet = j.getByRole("dialog", { name: "블라썸에 처음 왔어요" });
await nameSheet.waitFor();
await nameSheet.locator("input").first().fill("하늘");
await nameSheet.getByRole("button").last().click();
await nameSheet.waitFor({ state: "hidden" });
await j.getByRole("button", { name: "블라썸 설정" }).click();
const jset = j.getByRole("dialog", { name: "블라썸 설정" });
await jset.getByRole("link", { name: "잇기" }).nth(1).waitFor({ timeout: 8000 }).catch(() => undefined);
check(
  "jarvis 안: 밖에서 들어오기는 네이버·Google 잇기(새 창), 로그아웃과 아이디·비밀번호는 없다",
  (await visible(jset.getByText("네이버나 Google 계정을 이으면 jarvis 없이"))) &&
    (await jset.getByRole("link", { name: "잇기" }).count()) === 2 &&
    (await jset.getByRole("button", { name: "로그아웃" }).count()) === 0 &&
    (await jset.getByText(/아이디|비밀번호/).count()) === 0,
);
await j.context().close();

// ── 크기마다 ──
// 폰은 한 줄기(그림 위, 단추 아래), 패드부터는 판이 그림 위에 떠서 그림의 오른쪽 아래를 덮는다. 두 단추는 늘 첫 화면에 든다.
for (const [name, size, split] of [
  ["작은 폰", { width: 320, height: 568 }, false],
  ["SE", { width: 375, height: 667 }, false],
  ["폰", { width: 390, height: 844 }, false],
  ["폰 가로", { width: 844, height: 390 }, true],
  ["패드", { width: 820, height: 1180 }, true],
  ["컴퓨터", { width: 1440, height: 900 }, true],
]) {
  for (const path of ["/", "/signup"]) {
    const p = await fresh(size);
    await entry(p, path);
    const m = await p.evaluate(() => {
      const box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const small = [...document.querySelectorAll(".entry-panel button, .entry-panel a, .entry-panel input:not(.sr-only)")].filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.className || el.tagName);
      const scene = box(".entry-scene");
      const panel = box(".entry-panel");
      const buttons = [...document.querySelectorAll(".entry-oauth")].map((el) => el.getBoundingClientRect());
      const actions = box(".entry-actions");
      return {
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        small,
        // 두 단추는 같은 너비로 판을 채우고, 첫 화면 안에 있다
        wide: buttons.length === 2 && buttons.every((r) => Math.abs(r.width - buttons[0].width) < 1 && r.width > actions.width * 0.95),
        fold: Math.max(...buttons.map((r) => r.bottom)) <= innerHeight,
        // 패드부터는 판이 그림 위에 떠서 그림의 오른쪽 아래를 덮는다: 둘이 겹치고, 겹친 곳의 가운데가 그림의 오른쪽 아래 쪽이며, 거기서 판이 위다
        float: ((x, y) =>
          scene.left < panel.left &&
          panel.left < scene.right - 20 &&
          panel.top < scene.bottom - 20 &&
          x > scene.left + scene.width / 2 &&
          y >= scene.top + scene.height * 0.4 &&
          Boolean(document.elementFromPoint(x, y)?.closest(".entry-panel")))(
          (panel.left + Math.min(scene.right, panel.right)) / 2,
          (Math.max(scene.top, panel.top) + Math.min(scene.bottom, panel.bottom)) / 2,
        ),
        // 폰은 그림이 판 위에
        stacked: scene.bottom <= panel.top + 1,
        // 해는 그림 뒤 가운데
        sun: ((s) => Math.abs(s.left + s.width / 2 - (scene.left + scene.width / 2)) < 2)(box(".entry-sun")),
        // 포커스 링과 단추 사이의 띠는 단추가 놓인 바탕의 색(카드 위에서는 카드 색, 폰의 바탕 위에서는 바탕 색)
        ring: ((cs) => cs.getPropertyValue("--ring-gap").trim() === cs.getPropertyValue("--glass").trim())(getComputedStyle(document.querySelector(".entry-oauth"))),
      };
    });
    check(
      `${name} ${path}: 옆으로 넘치지 않고, 누르는 것은 44px, 두 단추는 같은 너비로 첫 화면에, ${split ? "카드가 그림의 오른쪽 아래를 덮는다(포커스 띠는 카드 색)" : "그림은 위"}`,
      m.over <= 0 && m.small.length === 0 && m.wide && m.fold && m.sun && (split ? m.float && m.ring : m.stacked && !m.ring),
      m,
    );
    await p.context().close();
  }
}

// ── 밤 ──
const n = await fresh({ width: 390, height: 844 }, "dark");
await entry(n);
const night = await n.evaluate(() => ({ theme: document.documentElement.dataset.theme, floor: getComputedStyle(document.querySelector(".entry")).backgroundColor, body: getComputedStyle(document.body).backgroundColor, bar: document.querySelector('meta[name="theme-color"]').getAttribute("content") }));
check("기기가 밤이면 현관도 밤(에스프레소)", night.theme === "dark" && night.floor === "rgb(31, 24, 20)" && night.body === night.floor && night.bar === "#1f1814", night);

check("화면 오류 없음", errors.length === 0, errors);
await browser.close();
db.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
