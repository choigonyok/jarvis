// 배경 음악(src/lib/bgm.ts) 시험: 첫 손짓 전에는 소리 판을 만들지 않고, 손짓하면 곡을 되풀이로 틀고,
// 설정의 켜고 끄기·크기가 바로 듣고 이 기기에 남는지, 화면이 안 보이거나 통화가 울리면 멈췄다가 이어지는지,
// 흐르는 동안만 소리 종류(navigator.audioSession)가 '음악 재생'이고 통화는 기본으로 돌린 뒤 마이크를 여는지.
// 브라우저의 자동 재생 막기를 그대로 둔다(flow.mjs 처럼 풀지 않는다).
//
//   node --experimental-sqlite e2e/bgm.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [촬영 폴더]

import { chromium, webkit } from "playwright-core";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const PERSIST = process.argv[3] ?? ".wrangler-test";
const ENGINE = process.argv[4] ?? "chromium";
const SHOTS = process.argv[5] ?? null;
const d1dir = join(PERSIST, "v3/d1/miniflare-D1DatabaseObject");
const db = new DatabaseSync(join(d1dir, readdirSync(d1dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")));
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
  return { cookie: r.cookie, me: r.json.me };
}

const yun = await signup("byun", "하늘", { mode: "create", homeName: `음악 둥지 ${tag}` });
const slug = yun.me.home;
const invite = (await call(yun.cookie, "GET", `/homes/${slug}`)).json.home.invite;
const eun = await signup("beun", "바다", { mode: "join", invite });

/** 소리 판과 곡을 엿본다: 만든 AudioContext, 시작한 곡(AudioBufferSourceNode), 곡이 이어진 크기 노드 */
const SPY = () => {
  for (const key of Object.keys(localStorage)) if (key.startsWith("dungji:joined:")) localStorage.setItem(key, "1");
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    return typeof key === "string" && key.startsWith("dungji:joined:") ? "1" : get.call(this, key);
  };
  // 소리 종류: 사파리에만 있다. 크롬에는 같은 모양의 가짜를 두고, 마이크를 열 때의 종류를 적어 둔다
  if (!("audioSession" in navigator)) Object.defineProperty(Navigator.prototype, "audioSession", { configurable: true, value: { type: "auto" } });
  if (navigator.mediaDevices?.getUserMedia) {
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (c) => {
      window.__micSession = navigator.audioSession.type;
      return gum(c);
    };
  }
  const Real = window.AudioContext;
  window.__ctxs = [];
  window.AudioContext = class extends Real {
    constructor(...a) {
      super(...a);
      window.__ctxs.push(this);
    }
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    window.__src = this;
    return start.apply(this, a);
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (this instanceof AudioBufferSourceNode) window.__gain = dest;
    return connect.call(this, dest, ...rest);
  };
};

const probe = (page) =>
  page.evaluate(() => {
    const s = window.__src;
    return {
      ctxs: window.__ctxs.length,
      state: s ? s.context.state : null,
      loop: s?.loop ?? null,
      length: s?.buffer?.length ?? null,
      rate: s?.buffer?.sampleRate ?? null,
      seconds: s?.buffer?.duration ?? null,
      time: s ? s.context.currentTime : null,
      gain: window.__gain ? Math.round(window.__gain.gain.value * 1000) / 1000 : null,
      session: navigator.audioSession?.type ?? null,
      mic: window.__micSession ?? null,
    };
  });
const near = (a, b, d = 0.03) => typeof a === "number" && Math.abs(a - b) <= d;

const engine = ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(ENGINE === "webkit" ? {} : { channel: "chrome", args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const errors = [];
const songAsked = { n: 0 };
async function open(user, { size = { width: 390, height: 844 }, theme = "dark", count = false } = {}) {
  const ctx = await browser.newContext({ viewport: size, timezoneId: "Asia/Seoul", locale: "ko-KR", colorScheme: theme, permissions: ENGINE === "webkit" ? [] : ["microphone"] });
  await ctx.addInitScript(SPY);
  await ctx.addCookies([{ name: "dj", value: user.cookie.split("=")[1], url: BASE }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${user.me.name}: ${e.message}`));
  if (count) page.on("request", (r) => r.url().includes("/bgm/") && songAsked.n++);
  await page.goto(BASE + `/h/${slug}`);
  await page.locator("h1").first().waitFor();
  return page;
}
const visible = (loc, ms = 6000) => loc.waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);

// ── 첫 손짓 ──
const a = await open(yun, { count: true });
await a.waitForTimeout(3200);
let p = await probe(a);
check("손짓 전에는 소리 판을 만들지 않는다", p.ctxs === 0, p);
check("손짓 전에는 소리 종류가 기본(auto)", p.session === "auto", p);
check("곡 파일은 미리 받아 둔다(첫 손짓에 바로 흐르게)", songAsked.n === 1, songAsked);
const head = await fetch(BASE + "/bgm/jazz-classical.m4a");
check("곡 파일이 m4a 로 나간다", head.ok && /audio\/(mp4|x-m4a|m4a|aac)/.test(head.headers.get("content-type") ?? ""), { status: head.status, type: head.headers.get("content-type") });
check("곡 파일은 1MB 아래", Number(head.headers.get("content-length") ?? (await head.arrayBuffer()).byteLength) < 1_000_000);

const gear = a.getByRole("button", { name: "블라썸 설정" });
await gear.click();
await a.waitForTimeout(2200);
p = await probe(a);
check("첫 손짓에 곡이 흐른다", p.state === "running" && p.length > 0, p);
check("곡을 되풀이로 튼다", p.loop === true, p);
check("흐르는 동안 소리 종류는 음악 재생(무음 모드에서도 들린다)", p.session === "playback", p);
check("곡 길이 그대로(60초)", near(p.seconds, 60, 0.12), p);
check("처음 크기는 절반(소리는 제곱 0.25)", near(p.gain, 0.25), p);
check("곡 파일은 한 번만 받는다", songAsked.n === 1, songAsked);

// ── 설정 ──
const sheet = a.getByRole("dialog", { name: "블라썸 설정" });
await sheet.waitFor();
const row = sheet.getByText("배경 음악", { exact: true });
await row.scrollIntoViewIfNeeded();
check("설정 '이 기기'에 배경 음악 줄", await row.isVisible());
const slider = sheet.getByRole("slider", { name: "배경 음악 크기" });
check("켜져 있으면 크기 막대가 보인다(50)", (await slider.inputValue()) === "50");
if (SHOTS) {
  mkdirSync(SHOTS, { recursive: true });
  await sheet.getByText("이 기기", { exact: true }).scrollIntoViewIfNeeded();
  await a.screenshot({ path: join(SHOTS, `bgm-setting-phone-dark-${ENGINE}.png`) });
}
await slider.fill("80");
await a.waitForTimeout(700);
p = await probe(a);
check("크기를 바꾸면 바로 바뀐다(0.8 → 0.64)", near(p.gain, 0.64), p);
check("크기는 이 기기에 남는다", (await a.evaluate(() => localStorage.getItem("dungji:bgm-level"))) === "0.8");

const before = p.time;
await sheet.getByRole("button", { name: "배경 음악 끄기" }).click();
await a.waitForTimeout(700);
p = await probe(a);
check("끄면 서서히 줄이고 멈춘다", p.state === "suspended" && near(p.gain, 0, 0.01), p);
check("끄면 소리 종류를 기본으로 돌린다", p.session === "auto", p);
check("끄면 크기 막대가 숨는다", !(await slider.isVisible()));
check("끈 것은 이 기기에 남는다", (await a.evaluate(() => localStorage.getItem("dungji:bgm"))) === "off");
await a.waitForTimeout(600);
const frozen = (await probe(a)).time;
check("꺼진 동안 곡이 흐르지 않는다", Math.abs(frozen - p.time) < 0.05, { at: p.time, later: frozen });

await sheet.getByRole("button", { name: "배경 음악 켜기" }).click();
await a.waitForTimeout(900);
p = await probe(a);
check("켜기를 누르면 그 손짓으로 바로 흐른다", p.state === "running" && near(p.gain, 0.64) && p.session === "playback", p);
check("다시 켜면 곡이 멈춘 자리에서 이어진다(처음부터 다시 받지 않는다)", p.time > before && songAsked.n === 1, { before, now: p.time, asked: songAsked.n });

// ── 화면이 안 보일 때 ──
const setVisible = (page, v) =>
  page.evaluate((v) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (v ? "visible" : "hidden") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => !v });
    document.dispatchEvent(new Event("visibilitychange"));
  }, v);
await setVisible(a, false);
await a.waitForTimeout(700);
p = await probe(a);
check("화면이 안 보이면 멈추고 소리 종류도 기본으로", p.state === "suspended" && p.session === "auto", p);
await setVisible(a, true);
await a.waitForTimeout(900);
p = await probe(a);
check("다시 보이면 이어서 흐른다", p.state === "running" && near(p.gain, 0.64) && p.session === "playback", p);
// 브라우저의 값으로 되돌린다(고정해 두면 다시 열 때도 보이는 것으로 읽혀 화면이 방을 새로 받다가 끊긴다)
await a.evaluate(() => {
  delete document.visibilityState;
  delete document.hidden;
});

// ── 꺼 두고 다시 열기 ──
await sheet.getByRole("button", { name: "배경 음악 끄기" }).click();
songAsked.n = 0;
await a.reload();
await a.locator("h1").first().waitFor();
await a.waitForTimeout(3200);
await gear.click();
await a.waitForTimeout(1200);
p = await probe(a);
check("꺼 두었으면 다시 열어 눌러도 소리 판을 만들지 않는다(소리 종류도 그대로)", p.ctxs === 0 && p.session === "auto", p);
check("꺼 두었으면 곡 파일도 받지 않는다", songAsked.n === 0, songAsked);
await sheet.getByRole("button", { name: "배경 음악 켜기" }).click();
await a.waitForTimeout(2600);
p = await probe(a);
check("거기서 켜면 받아서 바로 흐른다(크기는 남은 80)", p.state === "running" && near(p.gain, 0.64), p);
await sheet.getByRole("button", { name: "닫기" }).first().click().catch(() => a.keyboard.press("Escape"));

// ── 통화가 울리면 멈춘다 ──
if (ENGINE === "chromium") {
  const b = await open(eun);
  await b.getByRole("button", { name: "블라썸 설정" }).click();
  await b.waitForTimeout(2200);
  await b.keyboard.press("Escape");
  check("상대 쪽도 첫 손짓에 흐른다", (await probe(b)).state === "running");
  await a.waitForTimeout(800);
  await a.getByRole("button", { name: "바다님과 통화하기" }).click();
  check("거는 중", await visible(a.getByText("바다님에게 거는 중"), 3000));
  const ring = b.getByRole("alertdialog", { name: "하늘님의 전화" });
  check("상대에게 전화가 온다", await visible(ring, 8000));
  await a.waitForTimeout(500);
  p = await probe(a);
  check("거는 쪽은 소리 종류를 기본으로 돌린 뒤 마이크를 연다", p.mic === "auto", p);
  check("거는 동안 건 쪽 음악이 멈춘다", p.state === "suspended" && p.session === "auto", p);
  p = await probe(b);
  check("울리는 동안 받는 쪽 음악이 멈춘다", p.state === "suspended" && p.session === "auto", p);
  await ring.getByRole("button", { name: "받기" }).click();
  await a.getByText(/바다님과 통화 중/).waitFor({ timeout: 15000 }).catch(() => undefined);
  check("통화 중에도 멈춰 있다", (await probe(a)).state === "suspended" && (await probe(b)).state === "suspended");
  check("받는 쪽도 기본 종류에서 마이크를 연다", (await probe(b)).mic === "auto");
  await a.getByRole("button", { name: "끊기" }).click();
  await visible(b.getByText("통화가 끝났어요"), 5000);
  await a.waitForTimeout(1500);
  const [pa, pb] = [await probe(a), await probe(b)];
  check("끊으면 둘 다 다시 흐른다(음악 재생 종류로)", pa.state === "running" && pb.state === "running" && near(pa.gain, 0.64) && near(pb.gain, 0.25) && pa.session === "playback" && pb.session === "playback", { pa, pb });
}

// ── 낮 화면·넓은 화면의 설정 줄 ──
if (SHOTS) {
  for (const [name, size, theme] of [
    ["phone-light", { width: 390, height: 844 }, "light"],
    ["pad-dark", { width: 820, height: 1180 }, "dark"],
  ]) {
    const page = await open(yun, { size, theme });
    await page.getByRole("button", { name: "블라썸 설정" }).click();
    const s = page.getByRole("dialog", { name: "블라썸 설정" });
    await s.waitFor();
    await s.getByText("배경 음악", { exact: true }).scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS, `bgm-setting-${name}-${ENGINE}.png`) });
    await page.context().close();
  }
}

await browser.close();
if (errors.length) check("화면 오류 없음", false, errors.join("\n"));
console.log(`\n${ENGINE}: ${passed} passed, ${failed} failed`);
db.close();
process.exit(failed ? 1 : 0);
