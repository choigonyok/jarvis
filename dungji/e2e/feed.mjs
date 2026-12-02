// 이웃 피드(worker/posts.ts, src/pages/Feed.tsx)와 바뀐 탭(우리 방·일기·이웃·상점·이벤트·더 보기)의 시험.
//  - API: 사진 게시물(1~4장, 종류·크기 검사), 누가 누구의 것을 보는지(모두·이웃만·둘만·막기, 사진도), 글 길이,
//    댓글(한 겹)·좋아요·지우기·신고, 한 사람의 게시물과 수, 쪽 넘기기.
//  - 화면: 탭 바(별·방명록 칸이 없고 상점·더 보기가 시트를 연다), 상점 안의 별, 따로 떨어진 안내 단추, 칩 순서(행복도·청결도·꽃잎·별),
//    톱니바퀴 설정, 이웃 칸의 세 칸(피드·놀러 가기·방명록), 사진 올리기·좋아요(두 번 눌러도)·댓글·프로필 격자, 지난 주소.
//
//   node --experimental-sqlite e2e/feed.mjs [http://127.0.0.1:8788] [.wrangler-test] [chromium|webkit] [찍을 폴더]

import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";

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
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${JSON.stringify(detail).slice(0, 400)}` : ""}`);
}

async function pbkdf2(login, pw) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(`dungji:v1:${login}`), iterations: 600_000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const stamp = Date.now().toString(36).slice(-5);
async function signup(login, name, extra) {
  const res = await fetch(BASE + "/api/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json", "x-dungji": "1" },
    body: JSON.stringify({ login: `${login}_${stamp}`, name, pw: await pbkdf2(`${login}_${stamp}`, "pw-12345"), ...extra }),
  });
  if (!res.ok) throw new Error(`signup ${login}: ${res.status} ${await res.text()}`);
  const cookie = res.headers.get("set-cookie").split(";")[0];
  const me = (await res.json()).me;
  const call = async (method, path, body) => {
    const r = await fetch(BASE + "/api" + path, {
      method,
      headers: { cookie, "x-dungji": "1", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: r.status, json };
  };
  return { cookie, me, call };
}

/** 시험 사진: 가로·세로와 칠할 색으로 PNG 한 장 */
function png(w, h, [r, g, b]) {
  const img = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) img.data.set([r, g, b, 255], i * 4);
  return PNG.sync.write(img);
}
const PHOTO = png(400, 500, [214, 120, 140]);
/** 게시물 올리기(여러 부분 양식) */
async function upload(who, { body = "", photos = [PHOTO], sizes } = {}) {
  const form = new FormData();
  form.set("body", body);
  photos.forEach((p, i) => {
    form.append("photo", new Blob([p], { type: "image/png" }), `p${i}.png`);
    form.append("size", sizes?.[i] ?? "400,500");
  });
  const r = await fetch(BASE + "/api/posts", { method: "POST", headers: { cookie: who.cookie, "x-dungji": "1" }, body: form });
  return { status: r.status, json: await r.json().catch(() => null) };
}

const sky = await signup("sky", "하늘", { mode: "create", homeName: `숲속 둥지 ${stamp}` });
const invite = (await sky.call("GET", `/homes/${sky.me.home}`)).json.home.invite;
const sea = await signup("sea", "바다", { mode: "join", invite });
const moon = await signup("moon", "달님", { mode: "create", homeName: `달빛 다락방 ${stamp}` });
const star = await signup("star", "별님", { mode: "create", homeName: `별 헤는 방 ${stamp}` });
const wolf = await signup("wolf", "늑대", { mode: "create", homeName: `늑대 굴 ${stamp}` });
await star.call("PATCH", "/home", { privacy: "none" });
await wolf.call("PATCH", "/home", { privacy: "neighbors" });

const ids = (r) => (r.json.posts ?? []).map((p) => p.id);

// ── API ──
{
  const p1 = await upload(sky, { body: "오늘 튤립을 들였어요 https://example.com/tulip." });
  check("사진 게시물 올리기", p1.status === 200 && p1.json.post.body.startsWith("오늘 튤립") && p1.json.post.author.mine && p1.json.post.author.name === "하늘", p1.json);
  check("사진 크기가 실린다", JSON.stringify(p1.json.post.photos) === "[[400,500]]", p1.json.post?.photos);
  const skyPost = p1.json.post.id;
  check("사진 없이는 올리지 못한다(양식)", (await upload(sky, { body: "글만", photos: [] })).status === 400);
  check("사진 없이는 올리지 못한다(JSON)", (await sky.call("POST", "/posts", { body: "글만" })).status === 400);
  check("사진은 4장까지", (await upload(sky, { photos: [PHOTO, PHOTO, PHOTO, PHOTO, PHOTO] })).status === 400);
  check("사진이 아닌 파일은 받지 않는다", (await upload(sky, { photos: [Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>".repeat(4))] })).status === 415);
  check("글은 500자까지", (await upload(sky, { body: "가".repeat(501) })).status === 400);
  const emoji = await upload(sky, { body: "🌷".repeat(500) });
  check("그림 글자 500개는 500자로 센다", emoji.status === 200, emoji.status);
  if (emoji.status === 200) await sky.call("DELETE", `/posts/${emoji.json.post.id}`);
  const odd = await upload(sky, { photos: [PHOTO, PHOTO], sizes: ["4000,1", "x"] });
  check("이상한 사진 크기는 다듬는다(2:1 안, 모르면 정사각형)", odd.status === 200 && JSON.stringify(odd.json.post.photos) === "[[2,1],[1080,1080]]", odd.json?.post?.photos);
  await sky.call("DELETE", `/posts/${odd.json.post.id}`);

  const starPost = (await upload(star, { body: "둘만 보는 사진" })).json.post.id;
  const wolfPost = (await upload(wolf, { body: "이웃만 보는 사진" })).json.post.id;

  let feed = await moon.call("GET", "/posts");
  check("모두에게 열린 블라썸의 게시물은 이웃이 본다", ids(feed).includes(skyPost), ids(feed));
  check("둘만 지내는 블라썸의 게시물은 이웃이 못 본다", !ids(feed).includes(starPost));
  check("이웃만인 블라썸의 게시물은 먼저 놀러 오기 전엔 못 본다", !ids(feed).includes(wolfPost));
  check("둘만 지내는 블라썸 사람은 자기 것을 본다", ids(await star.call("GET", "/posts")).includes(starPost));
  check("함께 사는 사람도 우리 것을 본다", ids(await sea.call("GET", "/posts")).includes(skyPost));
  const seaView = (await sea.call("GET", "/posts")).json.posts.find((p) => p.id === skyPost);
  check("함께 사는 사람의 것: ours 이고 mine 아님, 지울 수 없음", seaView.author.ours && !seaView.author.mine && !seaView.canDelete, seaView.author);

  // 사진 받기
  const photo = await fetch(`${BASE}/api/posts/${skyPost}/photos/0`, { headers: { cookie: moon.cookie } });
  const bytes = new Uint8Array(await photo.arrayBuffer());
  check("볼 수 있는 게시물의 사진을 받는다", photo.status === 200 && photo.headers.get("content-type") === "image/png" && bytes.length === PHOTO.length, [photo.status, photo.headers.get("content-type")]);
  check("사진은 nosniff·private·오래 둔다", photo.headers.get("x-content-type-options") === "nosniff" && photo.headers.get("cache-control") === "private, max-age=31536000, immutable", photo.headers.get("cache-control"));
  check("다른 API 는 그대로 남기지 않는다", (await moon.call("GET", "/posts")).status === 200 && (await fetch(`${BASE}/api/posts`, { headers: { cookie: moon.cookie } })).headers.get("cache-control") === "no-store");
  check("못 보는 게시물의 사진은 404", (await fetch(`${BASE}/api/posts/${starPost}/photos/0`, { headers: { cookie: moon.cookie } })).status === 404);
  check("로그인하지 않으면 사진을 못 받는다", (await fetch(`${BASE}/api/posts/${skyPost}/photos/0`)).status === 401);

  await wolf.call("GET", `/homes/${moon.me.home}`); // 늑대가 달님 블라썸에 먼저 놀러 간다
  feed = await moon.call("GET", "/posts");
  check("이웃만인 블라썸이 먼저 놀러 오면 그 게시물이 보인다", ids(feed).includes(wolfPost));
  check("남의 블라썸 게시물을 열 수 없다(둘만)", (await moon.call("GET", `/posts/${starPost}`)).status === 404);

  // 댓글·좋아요
  const r1 = await moon.call("POST", "/posts", { body: "예뻐요!", parent: skyPost });
  check("댓글 달기: 게시물과 댓글을 돌려준다", r1.status === 200 && r1.json.post.id === skyPost && r1.json.replies.length === 1 && r1.json.post.replies === 1, r1.json);
  check("댓글은 300자까지", (await moon.call("POST", "/posts", { body: "가".repeat(301), parent: skyPost })).status === 400);
  const reply = r1.json.replies[0].id;
  const r2 = await sea.call("POST", "/posts", { body: "고마워요", parent: reply });
  check("댓글에 단 댓글도 같은 게시물 아래로(한 겹)", r2.status === 200 && r2.json.replies.length === 2 && r2.json.replies.every((x) => x.parent === skyPost), r2.json.replies?.map((x) => x.parent));
  const feedItem = (await moon.call("GET", "/posts")).json.posts.find((p) => p.id === skyPost);
  check("피드의 댓글 수", feedItem.replies === 2, feedItem);
  check("피드에는 게시물만", !ids(await moon.call("GET", "/posts")).includes(reply));
  check("댓글 id 로 열면 게시물이 열린다", (await moon.call("GET", `/posts/${reply}`)).json.post?.id === skyPost);

  const l1 = await moon.call("PUT", `/posts/${skyPost}/like`);
  const l2 = await moon.call("PUT", `/posts/${skyPost}/like`);
  const l3 = await sea.call("PUT", `/posts/${skyPost}/like`);
  check("좋아요는 한 사람에 하나", l1.json.likes === 1 && l2.json.likes === 1 && l3.json.likes === 2 && l2.json.liked, [l1.json, l2.json, l3.json]);
  const moonSees = (await moon.call("GET", "/posts")).json.posts.find((p) => p.id === skyPost);
  check("내가 누른 좋아요가 보인다", moonSees.liked && moonSees.likes === 2, moonSees);
  const l4 = await moon.call("DELETE", `/posts/${skyPost}/like`);
  check("좋아요 끄기", l4.json.likes === 1 && !l4.json.liked, l4.json);
  check("댓글에도 좋아요", (await sky.call("PUT", `/posts/${reply}/like`)).json.likes === 1);
  check("못 보는 게시물엔 좋아요를 못 누른다", (await moon.call("PUT", `/posts/${starPost}/like`)).status === 404);

  // 지우기
  check("남의 게시물은 지울 수 없다", (await moon.call("DELETE", `/posts/${skyPost}`)).status === 404);
  const th = (await sky.call("GET", `/posts/${skyPost}`)).json;
  check("게시물 주인은 달린 댓글을 지울 수 있다(canDelete)", th.replies.find((x) => x.id === reply)?.canDelete === true);
  check("내 댓글은 내가 지울 수 있다", (await moon.call("GET", `/posts/${skyPost}`)).json.replies.find((x) => x.id === reply)?.canDelete === true);
  check("게시물 주인이 남의 댓글 지우기", (await sky.call("DELETE", `/posts/${reply}`)).status === 200);
  const after = (await sky.call("GET", `/posts/${skyPost}`)).json;
  check("지우면 댓글 수가 줄어든다", after.post.replies === 1 && after.replies.length === 1, after.post);

  // 한 사람의 게시물
  const au = await moon.call("GET", `/posts?author=${sky.me.id}`);
  check("한 사람의 게시물: 그 사람·게시물 수·게시물만", au.status === 200 && au.json.author?.name === "하늘" && au.json.author.slug === sky.me.home && au.json.author.count === 1 && au.json.posts.every((p) => p.author.id === sky.me.id), au.json.author);
  check("못 보는 사람의 게시물 모음은 404", (await moon.call("GET", `/posts?author=${star.me.id}`)).status === 404);

  // 신고
  check("게시물 신고", (await moon.call("POST", "/reports", { kind: "post", target: skyPost, reason: "시험" })).status === 200);
  check("신고가 남는다", db.prepare("SELECT COUNT(*) AS n FROM reports WHERE kind = 'post' AND target = ?").get(skyPost).n === 1);

  // 막기: 서로 보이지 않는다
  const moonPost = (await upload(moon, { body: "달님의 사진" })).json.post.id;
  await sky.call("POST", "/blocks", { slug: moon.me.home });
  check("막으면 막힌 쪽이 내 게시물을 못 본다", !ids(await moon.call("GET", "/posts")).includes(skyPost));
  check("막으면 막힌 쪽이 내 사진도 못 받는다", (await fetch(`${BASE}/api/posts/${skyPost}/photos/0`, { headers: { cookie: moon.cookie } })).status === 404);
  check("막으면 나도 막은 블라썸 게시물을 못 본다", !ids(await sky.call("GET", "/posts")).includes(moonPost));
  check("막힌 쪽은 내 게시물에 댓글을 못 단다", (await moon.call("POST", "/posts", { body: "또 왔어요", parent: skyPost })).status === 404);
  await sky.call("DELETE", `/blocks/${moon.me.home}`);
  check("막기를 풀면 다시 보인다", ids(await moon.call("GET", "/posts")).includes(skyPost));

  // 게시물을 지우면 사진·댓글·좋아요도
  check("게시물 지우기", (await sky.call("DELETE", `/posts/${skyPost}`)).status === 200);
  check(
    "게시물을 지우면 사진·댓글·좋아요도 사라진다",
    db.prepare("SELECT COUNT(*) AS n FROM posts WHERE parent_id = ?").get(skyPost).n === 0 &&
      db.prepare("SELECT COUNT(*) AS n FROM post_likes WHERE post_id = ?").get(skyPost).n === 0 &&
      db.prepare("SELECT COUNT(*) AS n FROM post_photos WHERE post_id = ?").get(skyPost).n === 0,
  );

  // 하루 한도와 쪽 넘기기
  let limited = 0;
  for (let i = 0; i < 22; i++) if ((await upload(moon, { body: `쪽 넘기기 ${i}` })).status === 429) limited++;
  check("하루 20개까지(달님은 이미 하나 올렸다)", limited === 3, limited);
  db.prepare("DELETE FROM claims WHERE kind = 'post'").run();
  for (let i = 19; i < 22; i++) await upload(moon, { body: `쪽 넘기기 ${i}` });
  // 같은 때에 올린 것 둘: 쪽 경계에 걸려도 빠지지 않는다
  const tie = db.prepare("SELECT at FROM posts WHERE author_id = ? AND parent_id IS NULL ORDER BY at DESC LIMIT 1 OFFSET 19").get(moon.me.id).at;
  db.prepare("UPDATE posts SET at = ? WHERE id = (SELECT id FROM posts WHERE author_id = ? AND parent_id IS NULL ORDER BY at DESC LIMIT 1 OFFSET 20)").run(tie, moon.me.id);
  const pg1 = await moon.call("GET", `/posts?author=${moon.me.id}`);
  const last = pg1.json.posts.at(-1);
  const pg2 = await moon.call("GET", `/posts?author=${moon.me.id}&before=${last.at}&beforeId=${last.id}`);
  const all = [...ids(pg1), ...ids(pg2)];
  check("20개씩, 그 앞은 before 로(같은 때의 것도 빠지지 않는다)", pg1.json.posts.length === 20 && pg1.json.more && pg2.json.posts.length === 3 && !pg2.json.more && new Set(all).size === 23, [pg1.json.posts.length, pg2.json.posts.length]);
  db.prepare("DELETE FROM claims WHERE kind IN ('post', 'post-reply')").run();
}

// ── 화면 ──
const { chromium, webkit } = await import("playwright-core");
const browser = await (ENGINE === "webkit" ? webkit : chromium).launch(ENGINE === "webkit" ? {} : { channel: "chrome" });
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const SEEN = () => {
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    return typeof key === "string" && key.startsWith("dungji:joined:") ? "1" : get.call(this, key);
  };
};
async function open(who, viewport, path = `/h/${who.me.home}`) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const [name, value] = who.cookie.split("=");
  await ctx.addCookies([{ name, value, url: BASE }]);
  await ctx.addInitScript(SEEN);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE + path);
  await page.locator(".home").first().waitFor({ timeout: 20_000 });
  return { ctx, page, errors };
}
const nav = (page) => page.locator(".tabs-bottom:visible, .tabs-top:visible").first();
const tabNames = async (page) => (await nav(page).locator(".tab-label").allInnerTexts()).map((s) => s.trim());

for (const [label, viewport] of [
  ["폰", { width: 390, height: 844 }],
  ["넓은 화면", { width: 1440, height: 900 }],
]) {
  const { ctx, page, errors } = await open(sky, viewport);
  await page.locator(".room-view").waitFor({ timeout: 20_000 });
  check(`${label}: 탭은 우리 방·일기·이웃·상점·이벤트·더 보기`, JSON.stringify(await tabNames(page)) === JSON.stringify(["우리 방", "일기", "이웃", "상점", "이벤트", "더 보기"]), await tabNames(page));
  check(`${label}: 도구 줄이 없다`, (await page.locator(".rail").count()) === 0);
  const guide = page.getByRole("button", { name: "블라썸 안내" });
  const gb = await guide.boundingBox();
  check(`${label}: 안내 단추는 방 위 오른쪽에 따로`, gb && gb.x + gb.width > viewport.width - 60 && gb.y < 200, gb);
  await guide.click();
  await page.getByRole("dialog", { name: "블라썸 안내" }).waitFor({ timeout: 3000 });
  await page.waitForTimeout(400);
  const gd = await page.getByRole("dialog", { name: "블라썸 안내" }).boundingBox();
  check(`${label}: 안내 시트가 화면 안에`, gd && gd.y >= 0 && gd.x >= 0 && gd.x + gd.width <= viewport.width, gd);
  await page.keyboard.press("Escape");
  const chips = await page.locator(".chips > .chip").evaluateAll((els) => els.map((e) => (e.getAttribute("aria-label") || e.textContent || "").replace(/\s+/g, " ").trim()));
  check(`${label}: 칩은 행복도·꽃잎 차례(청결도는 행복도의 깨끗함에 든다)`, /행복도/.test(chips[0]) && /꽃잎/.test(chips[1]) && !chips.some((c) => /청결도/.test(c)), chips);
  check(`${label}: 행복도는 % 없이 수`, !/%/.test(chips[0]) && /\d+/.test(chips[0]), chips[0]);
  check(`${label}: 설정은 톱니바퀴`, (await page.locator(".home-gear svg.lucide-settings").count()) === 1);
  const centered = await page.evaluate(() => {
    const port = document.querySelector(".room-view");
    const cs = getComputedStyle(port.parentElement);
    const r = port.getBoundingClientRect();
    const pl = parseFloat(cs.paddingLeft);
    const pr = parseFloat(cs.paddingRight);
    return { mid: Math.round(r.left + pl + (r.width - pl - pr) / 2), screen: Math.round(innerWidth / 2) };
  });
  check(`${label}: 방은 화면 가운데`, Math.abs(centered.mid - centered.screen) <= 1, centered);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `feed-room-${label}-${ENGINE}.png`) });

  // 상점 탭: 시트, 그 안의 별
  await nav(page).getByRole("button", { name: "상점" }).click();
  const shop = page.getByRole("dialog", { name: "상점" });
  await shop.waitFor({ timeout: 5000 });
  check(`${label}: 상점 탭은 상점 시트를 연다`, await shop.isVisible());
  await shop.getByRole("tab", { name: "별" }).click();
  await shop.getByText("내 별").waitFor({ timeout: 5000 });
  check(`${label}: 상점 안에서 별을 본다`, await shop.getByText("내 별").isVisible());
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `feed-shop-stars-${label}-${ENGINE}.png`) });
  await page.keyboard.press("Escape");
  await shop.waitFor({ state: "detached", timeout: 3000 });

  // 더 보기 탭
  await nav(page).getByRole("button", { name: "더 보기" }).click();
  const more = page.getByRole("dialog", { name: "더 보기" });
  await more.waitFor({ timeout: 5000 });
  check(`${label}: 더 보기 탭은 더 보기 시트를 연다`, await more.getByText("연대기").isVisible());
  await page.keyboard.press("Escape");
  await more.waitFor({ state: "detached", timeout: 3000 });

  // 이웃 칸: 피드
  await nav(page).getByRole("button", { name: "이웃" }).click();
  await page.getByRole("tablist", { name: "이웃에서 볼 것" }).waitFor({ timeout: 5000 });
  const subs = await page.getByRole("tablist", { name: "이웃에서 볼 것" }).getByRole("tab").allInnerTexts();
  check(`${label}: 이웃 칸은 피드·놀러 가기·방명록`, JSON.stringify(subs.map((s) => s.trim())) === JSON.stringify(["피드", "놀러 가기", "방명록"]), subs);
  // 새 게시물: 사진 두 장(정사각형·가로로 긴 것)과 한마디
  const text = `${label} 화면에서 올린 사진 ${stamp}`;
  await page.getByRole("button", { name: /오늘의 우리 블라썸을 올려요/ }).click();
  const make = page.getByRole("dialog", { name: "새 게시물" });
  await make.waitFor({ timeout: 5000 });
  check(`${label}: 사진을 고르기 전엔 올리지 못한다`, await make.getByRole("button", { name: "사진을 먼저 골라 주세요" }).isDisabled());
  await make.locator('input[type="file"]').setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: png(600, 600, [120, 170, 214]) },
    { name: "b.png", mimeType: "image/png", buffer: png(1200, 300, [240, 200, 120]) },
  ]);
  await make.getByRole("img", { name: "고른 사진 2" }).waitFor({ timeout: 8000 });
  check(`${label}: 고른 사진 두 장이 보인다`, (await make.locator(".new-thumb").count()) === 2);
  await make.getByRole("textbox", { name: "게시물 글" }).fill(text);
  await make.getByRole("button", { name: "피드에 올리기" }).click();
  await make.waitFor({ state: "detached", timeout: 8000 });
  const card = page.locator(".feed-list .post-card").first();
  await card.getByText(text).waitFor({ timeout: 5000 });
  check(`${label}: 올린 게시물이 맨 위에`, (await card.innerText()).includes(text));
  const ratio = await card.locator(".post-photos").evaluate((el) => el.getBoundingClientRect().width / el.getBoundingClientRect().height);
  check(`${label}: 사진 틀은 첫 사진 비율(정사각형)`, Math.abs(ratio - 1) < 0.02, ratio);
  await card.locator(".post-photos img").first().waitFor({ timeout: 5000 });
  const loaded = await card.locator(".post-photos img").first().evaluate((img) => img.complete && img.naturalWidth > 0);
  check(`${label}: 사진이 서버에서 온다`, loaded);
  check(`${label}: 두 장이면 1/2 표시`, (await card.locator(".post-count").innerText()).trim() === "1/2");
  // 좋아요: 단추로 켜고 끄고, 사진을 두 번 누르면 켜진다
  const likeBtn = card.getByRole("button", { name: "좋아요", exact: true });
  await likeBtn.click();
  await card.getByText("좋아요 1개").waitFor({ timeout: 5000 });
  check(`${label}: 좋아요를 누르면 켜지고 수가 보인다`, (await likeBtn.getAttribute("aria-pressed")) === "true");
  await likeBtn.click();
  await card.getByText("좋아요 1개").waitFor({ state: "detached", timeout: 5000 });
  const photoBox = await card.locator(".post-photos").boundingBox();
  await page.mouse.dblclick(photoBox.x + photoBox.width / 2, photoBox.y + photoBox.height / 2);
  const bloomed = await card.locator(".post-burst").waitFor({ state: "attached", timeout: 2000 }).then(() => true, () => false);
  await card.getByText("좋아요 1개").waitFor({ timeout: 5000 });
  check(`${label}: 사진을 두 번 누르면 좋아요와 하트`, (await likeBtn.getAttribute("aria-pressed")) === "true" && bloomed);
  const faded = await card.locator(".post-burst").waitFor({ state: "detached", timeout: 3000 }).then(() => true, () => false);
  check(`${label}: 하트는 한 번 피고 사라진다`, faded);
  // 댓글
  await card.getByRole("button", { name: "댓글 달기" }).click();
  const sheet = page.getByRole("dialog", { name: "댓글" });
  await sheet.waitFor({ timeout: 5000 });
  check(`${label}: 댓글 시트 맨 위에 게시물 글`, (await sheet.locator(".comment.is-caption").innerText()).includes(text));
  const focused = await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "댓글", null, { timeout: 4000 }).then(() => true, () => false);
  check(`${label}: 댓글 단추로 열면 입력칸에 손이 간다`, focused);
  await sheet.getByRole("textbox", { name: "댓글" }).fill("시트에서 단 댓글");
  await sheet.getByRole("button", { name: "게시" }).click();
  await sheet.getByText("시트에서 단 댓글").waitFor({ timeout: 5000 });
  check(`${label}: 시트에서 댓글을 단다`, (await sheet.locator(".comments > .comment").count()) === 1);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `feed-comments-${label}-${ENGINE}.png`) });
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached", timeout: 3000 });
  check(`${label}: 피드에 '댓글 1개 모두 보기'`, (await card.getByRole("button", { name: "댓글 1개 모두 보기" }).count()) === 1);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `feed-list-${label}-${ENGINE}.png`) });
  // 이름을 누르면 프로필(사진 격자), 칸을 누르면 그 게시물
  await card.locator(".post-head .post-name").click();
  const prof = page.getByRole("dialog", { name: "하늘님" });
  await prof.getByText(/게시물 \d+/).waitFor({ timeout: 5000 });
  check(`${label}: 이름을 누르면 프로필(우리 블라썸, 게시물 수)`, (await prof.getByText("우리 블라썸").isVisible()) && /게시물 \d+/.test(await prof.innerText()));
  await prof.locator(".grid-cell").first().waitFor({ timeout: 5000 });
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `feed-profile-${label}-${ENGINE}.png`) });
  await prof.locator(".grid-cell").first().click();
  const one = page.getByRole("dialog", { name: "게시물" });
  await one.getByText(text).waitFor({ timeout: 5000 });
  check(`${label}: 격자를 누르면 그 게시물`, (await one.innerText()).includes(text));
  await page.keyboard.press("Escape");
  await one.waitFor({ state: "detached", timeout: 3000 });
  const box = await page.locator(".feed").boundingBox();
  check(`${label}: 가로로 넘치지 않는다`, (await page.evaluate(() => document.documentElement.scrollWidth)) <= viewport.width && box.x >= 0, box);
  check(`${label}: 피드는 한 줄기 470px 까지`, box.width <= 470.5, box.width);

  // 방명록 칸
  await page.getByRole("tab", { name: "방명록" }).click();
  await page.getByRole("heading", { name: "우리 방명록" }).waitFor({ timeout: 5000 });
  check(`${label}: 이웃 칸 안의 우리 방명록`, await page.getByRole("heading", { name: "우리 방명록" }).isVisible());
  check(`${label}: 화면 오류 없음`, errors.length === 0, errors);
  await ctx.close();
}

// 지난 주소
{
  const { ctx, page } = await open(sky, { width: 390, height: 844 }, `/h/${sky.me.home}?tab=stars`);
  const shop = page.getByRole("dialog", { name: "상점" });
  await shop.waitFor({ timeout: 8000 });
  check("?tab=stars 는 상점의 별을 연다", (await shop.getByRole("tab", { name: "별" }).getAttribute("aria-selected")) === "true");
  await ctx.close();
}
{
  const { ctx, page } = await open(sky, { width: 390, height: 844 }, `/h/${sky.me.home}?tab=guestbook`);
  await page.getByRole("heading", { name: "우리 방명록" }).waitFor({ timeout: 8000 });
  check("?tab=guestbook 은 이웃 칸의 방명록", new URL(page.url()).search.includes("view=guestbook"), page.url());
  await ctx.close();
}
// 놀러 간 블라썸: 탭은 방·방명록, 오른쪽 할 것 칸 그대로(넓은 화면)
{
  const { ctx, page } = await open(moon, { width: 1440, height: 900 }, `/h/${sky.me.home}`);
  await page.locator(".room-view").waitFor({ timeout: 20_000 });
  check("놀러 간 블라썸 탭은 방·방명록", JSON.stringify(await tabNames(page)) === JSON.stringify(["방", "방명록"]), await tabNames(page));
  check("놀러 간 블라썸은 안내 단추가 없다", (await page.getByRole("button", { name: "블라썸 안내" }).count()) === 0);
  check("놀러 간 블라썸 넓은 화면은 오른쪽 할 것 칸", (await page.locator(".home-side").count()) === 1);
  await ctx.close();
}
// 알림 주소(?post=)로 열면 그 게시물의 댓글
{
  const p = (await upload(moon, { body: "알림으로 여는 게시물" })).json.post.id;
  await sky.call("POST", "/posts", { body: "댓글 알림 시험", parent: p });
  const { ctx, page } = await open(moon, { width: 390, height: 844 }, `/h/${moon.me.home}?tab=neighbors&post=${p}`);
  const sheet = page.getByRole("dialog", { name: "댓글" });
  await sheet.getByText("댓글 알림 시험").waitFor({ timeout: 8000 });
  check("?post= 로 열면 그 게시물의 댓글", await sheet.getByText("댓글 알림 시험").isVisible());
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached", timeout: 3000 });
  check("닫으면 주소에서 post 가 빠진다", !new URL(page.url()).search.includes("post="), page.url());
  await ctx.close();
}

await browser.close();
console.log(`\n${ENGINE}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
