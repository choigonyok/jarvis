// 둘이 사는 둥지의 API 시험: 옷장, 콕 찌르기, 방 넓히기, 용돈·세트, 기념일, 연대기, 도감, 하트·꽃·순위, 누가 놀러 오나,
// 막기·신고, 선물, 액자 사진, 날씨, 둥지 떠나기, 놀러 온 이웃의 실시간 통로(계획·몸짓).
// 시간이 흘러야 생기는 일(함께한 날, 기념일)은 로컬 D1 파일을 직접 고쳐 앞당긴다.
//
//   node --experimental-sqlite e2e/life.mjs [http://127.0.0.1:8788] [.wrangler-test]

import { DatabaseSync } from "node:sqlite";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const PERSIST = process.argv[3] ?? ".wrangler-test";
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

class Client {
  constructor(label) {
    this.label = label;
    this.cookie = "";
  }
  async req(method, path, body, raw) {
    const res = await fetch(BASE + "/api" + path, {
      method,
      headers: { "content-type": raw ? raw.type : "application/json", "x-dungji": "1", cookie: this.cookie },
      body: raw ? raw.body : body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0];
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("json")) return { status: res.status, type, bytes: (await res.arrayBuffer()).byteLength };
    return { status: res.status, ...(await res.json().catch(() => null)) };
  }
  get = (p) => this.req("GET", p);
  post = (p, b = {}) => this.req("POST", p, b);
  put = (p, b = {}) => this.req("PUT", p, b);
  patch = (p, b = {}) => this.req("PATCH", p, b);
  del = (p) => this.req("DELETE", p);
}

const stamp = Date.now().toString(36).slice(-5);
async function signup(c, login, name, extra) {
  const r = await c.post("/auth/signup", { login: `${login}_${stamp}`, name, pw: await pbkdf2(`${login}_${stamp}`, "pw-12345"), ...extra });
  return r.me;
}
const sky = new Client("하늘");
const sea = new Client("바다");
const moon = new Client("달님");
const meSky = await signup(sky, "sky", "하늘", { mode: "create", homeName: `숲속 둥지 ${stamp}` });
const slug = meSky.home;
const first = await sky.get(`/homes/${slug}`);
const meSea = await signup(sea, "sea", "바다", { mode: "join", invite: first.home.invite });
const meMoon = await signup(moon, "moon", "달님", { mode: "create", homeName: `달빛 다락방 ${stamp}` });
const moonSlug = meMoon.home;
const homeId = one("SELECT id FROM couples WHERE slug = ?", slug).id;
const moonId = one("SELECT id FROM couples WHERE slug = ?", moonSlug).id;

// ── 처음 둥지 ──
check("첫 방문에 하루 용돈(예쁨으로 정한 깃털)", first.rewards.some((r) => r.reason.startsWith("오늘의 용돈")), first.rewards);
check("용돈은 둥지에 하루 한 번(둘째 사람에게는 없다)", !(await sea.get(`/homes/${slug}`)).rewards.some((r) => r.reason.startsWith("오늘의 용돈")));
let home = (await sky.get(`/homes/${slug}`)).home;
check("방은 7칸, 둘이 함께한 지 1일째", home.size === 7 && home.together === 1, [home.size, home.together]);
check("두 사람의 모습: 곰과 고양이", home.members[0].look.hood === "hood_bear" && home.members[1].look.hood === "hood_cat", home.members.map((m) => m.look));
check("마지막으로 들어온 때가 적힌다", home.members.every((m) => Date.now() - m.seenAt < 120_000), home.members.map((m) => m.seenAt));
check("예쁨 0~100", home.beauty > 0 && home.beauty <= 100, home.beauty);
check("새 칸들", Array.isArray(home.traces) && home.hearts.today === 0 && typeof home.photos === "object" && home.privacy === "all", home);
const chronicle0 = (await sky.get("/chronicle")).chronicle;
check("연대기: 둥지를 지은 날과 둘이 함께 살기 시작한 날", chronicle0.some((e) => e.kind === "home") && chronicle0.some((e) => e.kind === "pair"), chronicle0);
const col0 = (await sky.get("/collection")).collection;
check("도감: 처음 물건들", col0.keys.includes("bed_wood") && col0.keys.includes("wall_window"), col0.keys);

// ── 옷장 ──
sql("UPDATE couples SET coins = 5000 WHERE id = ?", homeId);
let w = await sky.get("/wardrobe");
check("옷장: 처음엔 산 옷이 없다", w.wardrobe.owned.length === 0 && w.wardrobe.look.hood === "hood_bear", w);
let r = await sky.put("/me/look", { look: { hood: "hood_rabbit", color: "color_cream" } });
check("없는 옷은 입을 수 없다", r.status === 409, r);
r = await sky.post("/shop/wear", { key: "hood_rabbit" });
check("토끼 후드를 산다", r.status === 200 && r.wardrobe.owned.includes("hood_rabbit") && r.coins === 4920, r);
check("같은 옷은 두 번 사지 않는다", (await sky.post("/shop/wear", { key: "hood_rabbit" })).status === 409);
check("누구나 가진 옷은 팔지 않는다", (await sky.post("/shop/wear", { key: "hood_bear" })).status === 404);
r = await sky.post("/shop/wear", { key: "hat_beret", for: "partner" });
const beretBox = r.home?.presents?.find((p) => !p.toMe);
check("상대에게 베레모를 선물하면 포장 상자로 방에 놓인다", r.status === 200 && beretBox?.from === "하늘", r);
check("상자를 둔 사람은 풀 수 없다", (await sky.post(`/presents/${beretBox?.id}/open`)).status === 403);
const unwrapped = await sea.post(`/presents/${beretBox?.id}/open`);
check("받은 사람이 풀면 무엇인지와 꼬리표가 나온다", unwrapped.status === 200 && unwrapped.opened?.key === "hat_beret" && unwrapped.opened?.tag?.startsWith("하늘"), unwrapped);
const seaW = await sea.get("/wardrobe");
check("상대의 옷장에 선물이 들어온다(준 사람 이름과 함께)", seaW.wardrobe.owned.includes("hat_beret") && seaW.wardrobe.gifts.hat_beret === "하늘", seaW.wardrobe);
// 이미 가진 옷도 상대에게 없으면 선물한다(내 것은 그대로, 한 벌 더 사서)
w = await sky.get("/wardrobe");
check("옷장이 상대가 가진 옷을 알려 준다", w.wardrobe.partnerHas.includes("hat_beret") && !w.wardrobe.partnerHas.includes("hood_rabbit"), w.wardrobe.partnerHas);
const coinsBeforeGift = (await sky.get(`/homes/${slug}`)).home.coins;
r = await sky.post("/shop/wear", { key: "hood_rabbit", for: "partner" });
const rabbitBox = r.home?.presents?.find((p) => !p.toMe);
check("이미 가진 옷도 상대에게 없으면 선물한다", r.status === 200 && Boolean(rabbitBox) && r.home.coins === coinsBeforeGift - 80, r);
w = await sky.get("/wardrobe");
check("선물해도 내 옷은 그대로", w.wardrobe.owned.includes("hood_rabbit"), w.wardrobe.owned);
check("상대에게 가는 중인 옷은 선물할 수 없는 옷이다", w.wardrobe.partnerHas.includes("hood_rabbit"), w.wardrobe.partnerHas);
check("상대에게 가는 중인 옷은 또 선물하지 않는다", (await sky.post("/shop/wear", { key: "hood_rabbit", for: "partner" })).status === 409);
await sea.post(`/presents/${rabbitBox?.id}/open`);
check("상대가 푼 옷은 상대의 옷장에", (await sea.get("/wardrobe")).wardrobe.owned.includes("hood_rabbit"));
check("상대가 가진 옷은 선물하지 않는다", (await sky.post("/shop/wear", { key: "hat_beret", for: "partner" })).status === 409);
r = await sky.put("/me/look", { look: { hood: "hood_rabbit", color: "color_pink", hat: null, glasses: null } });
check("산 후드와 누구나 가진 색을 입는다", r.status === 200 && r.wardrobe.look.hood === "hood_rabbit" && r.wardrobe.look.color === "color_pink", r);
check("입은 모습이 둥지에 보인다", (await sea.get(`/homes/${slug}`)).home.members.find((m) => m.id === meSky.id).look.hood === "hood_rabbit");
const firstChars = (await sea.get(`/homes/${slug}`)).home.members.map((m) => [m.id === meSky.id, m.look.char]);
check("처음 캐릭터: 먼저 온 사람은 곰, 나중에 온 사람은 토끼", firstChars.every(([isSky, ch]) => ch === (isSky ? "char_bear" : "char_rabbit")), firstChars);
r = await sky.put("/me/look", { look: { char: "char_cat", hood: "hood_rabbit", color: "color_pink", hat: null, glasses: null } });
check("캐릭터는 깃털 없이 바꾼다", r.status === 200 && r.wardrobe.look.char === "char_cat", r);
r = await sky.put("/me/look", { look: { hood: "hood_rabbit", color: "color_palesky", hat: null, glasses: null } });
check("캐릭터 없이 보낸 모습은 지금 캐릭터를 둔다", r.status === 200 && r.wardrobe.look.char === "char_cat" && r.wardrobe.look.color === "color_palesky", r);

// ── 콕 찌르기 ──
check("상대를 콕 찌른다", (await sky.post("/poke")).ok === true);
check("혼자 사는 둥지에서는 찌를 상대가 없다", (await moon.post("/poke")).status === 409);

// ── 방 넓히기 ──
r = await sky.post("/home/grow");
check("함께한 날이 모자라면 넓히지 못한다", r.status === 409 && r.error === "too_soon", r);
const clock = (await sky.get(`/homes/${slug}`)).home.items.find((i) => i.key === "wall_clock");
sql("UPDATE couples SET paired_at = paired_at - 10 * 86400000 WHERE id = ?", homeId);
const coinsBefore = one("SELECT coins FROM couples WHERE id = ?", homeId).coins;
r = await sky.post("/home/grow");
check("함께 11일째: 8칸으로 넓힌다(깃털 200)", r.status === 200 && r.home.size === 8 && one("SELECT coins FROM couples WHERE id = ?", homeId).coins === coinsBefore - 200, r.home?.size);
check("왼쪽 벽 장식은 제자리(먼 끝에서 센 자리가 한 칸 밀린다)", r.home.items.find((i) => i.id === clock.id).x === clock.x + 1, [clock.x, r.home.items.find((i) => i.id === clock.id)?.x]);
check("넓힌 날이 연대기에(그때의 방과 함께)", (await sky.get("/chronicle")).chronicle.some((e) => e.kind === "grow" && e.room?.size === 8));
check("한 번에 한 칸: 9칸은 30일째부터", (await sky.post("/home/grow")).error === "too_soon");
check("넓힌 방의 끝 칸에도 물건을 놓는다", (await sky.post("/shop/item", { key: "stool" })).status === 200);
const stool = (await sky.get(`/homes/${slug}`)).home.items.find((i) => i.key === "stool");
check("8칸 방의 (7, 7)", (await sky.post(`/items/${stool.id}/move`, { x: 7, y: 7, turn: 0 })).status === 200);

// ── 세트 ──
await sky.post("/shop/item", { key: "shelf_book" });
r = await sky.get(`/homes/${slug}`);
check("'원목 침실'을 다 놓으면 처음 한 번 깃털", r.rewards.some((x) => x.reason.includes("원목 침실") && x.delta === 80), r.rewards);
check("세트 보상은 한 번", !(await sky.get(`/homes/${slug}`)).rewards.some((x) => x.reason.includes("원목 침실")));
check("도감의 세트: 다 놓였고 받았다", (await sky.get("/collection")).collection.sets.find((s) => s.key === "set_bedroom")?.claimed === true);

// ── 기념일 ──
const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const since = new Date(Date.parse(`${today}T00:00:00Z`) - 99 * 86_400_000).toISOString().slice(0, 10);
sql("UPDATE couples SET since = ? WHERE id = ?", since, homeId);
r = await sky.get(`/homes/${slug}`);
check("오늘이 100일이면 기념일", r.home.anniversary === "100일", r.home.anniversary);
check("기념일 선물이 우편함에 왔다고 알린다", r.rewards.some((x) => x.reason.includes("100일")), r.rewards);
let gifts = (await sky.get("/gifts")).gifts;
check("선물함: 둥지가 준 풍선 다발", gifts.length === 1 && gifts[0].key === "balloons" && gifts[0].from === null, gifts);
check("기념일 선물은 한 번", !(await sky.get(`/homes/${slug}`)).rewards.some((x) => x.reason.includes("100일")) && (await sky.get("/gifts")).gifts.length === 1);
r = await sky.post(`/gifts/${gifts[0].id}/open`);
check("선물을 열면 방에 놓인다", r.status === 200 && r.added && r.home.items.some((i) => i.id === r.added.id && i.key === "balloons"), r);
check("한정 물건은 상점에서 팔지 않는다", (await sky.post("/shop/item", { key: "cake_stand" })).status === 404);
check("기념일이 연대기에", (await sky.get("/chronicle")).chronicle.some((e) => e.kind === "anniv"));
sql("UPDATE couples SET since = NULL WHERE id = ?", homeId);

// ── 연대기: 오늘의 방 남기기 ──
check("오늘의 방을 남긴다", (await sky.post("/chronicle", { title: "처음 꾸민 날" })).ok === true);
check("하루 한 번", (await sea.post("/chronicle", { title: "또" })).status === 409);

// ── 이웃: 하트·꽃·순위 ──
check("우리 둥지에는 하트를 줄 수 없다", (await sky.post(`/homes/${slug}/heart`)).status === 409);
const coins1 = one("SELECT coins FROM couples WHERE id = ?", homeId).coins;
r = await moon.post(`/homes/${slug}/heart`);
check("이웃이 하트를 준다: 주인 둥지에 깃털 3", r.status === 200 && r.home.hearts.today === 1 && r.home.hearts.mine && one("SELECT coins FROM couples WHERE id = ?", homeId).coins === coins1 + 3, r.home?.hearts);
check("하트는 하루 한 번", (await moon.post(`/homes/${slug}/heart`)).status === 409);
const best = (await moon.get("/neighbors/best")).best;
check("이번 주 하트를 많이 받은 둥지", best.some((b) => b.slug === slug && b.hearts >= 1), best);
r = await moon.post(`/homes/${slug}/trace`, { x: 3.4, y: 4.2 });
check("꽃을 두고 간다", r.status === 200 && r.home.traces.some((t) => t.name === "달님" && Math.abs(t.x - 3.4) < 0.01), r.home?.traces);
check("꽃은 하루 한 송이", (await moon.post(`/homes/${slug}/trace`, { x: 2, y: 2 })).status === 409);
check("방 밖에는 두지 못한다", (await moon.post(`/homes/${slug}/trace`, { x: 99, y: 1 })).status === 400);
check("주인이 꽃을 본다", (await sky.get(`/homes/${slug}`)).home.traces.length === 1);

// ── 누가 놀러 오나 ──
await sky.patch("/home", { privacy: "none" });
r = await moon.get(`/homes/${slug}`);
check("'우리만'이면 이웃이 들어오지 못한다", r.status === 403 && r.error === "closed", r);
check("방명록도 닫힌다", (await moon.post(`/homes/${slug}/guestbook`, { body: "안녕" })).status === 403);
await sky.patch("/home", { privacy: "neighbors" });
r = await moon.get(`/homes/${slug}`);
check("'이웃만': 우리가 놀러 간 적 없는 둥지는 못 들어온다", r.status === 403 && r.error === "neighbors", r);
check("이웃 목록·순위에 나오지 않는다", !(await moon.get("/neighbors")).neighbors.some((n) => n.slug === slug));
await sea.get(`/homes/${moonSlug}`);
check("우리가 놀러 가면 그 둥지는 이웃이 된다", (await moon.get(`/homes/${slug}`)).status === 200);
await sky.patch("/home", { privacy: "all" });
check("방문 설정을 고르지 않은 값은 거절", (await sky.patch("/home", { privacy: "secret" })).status === 400);

// ── 막기·신고 ──
await moon.post(`/homes/${slug}/guestbook`, { body: "놀러 왔어요" });
check("막기", (await sky.post("/blocks", { slug: moonSlug })).ok === true);
r = await moon.get(`/homes/${slug}`);
check("막힌 둥지의 사람은 들어오지 못한다", r.status === 403 && r.error === "blocked", r);
check("막은 쪽도 막힌 둥지에 들어가지 않는다", (await sky.get(`/homes/${moonSlug}`)).status === 403);
check("막힌 둥지의 방명록 글은 숨는다", (await sky.get(`/homes/${slug}/guestbook`)).entries.length === 0);
check("막은 둥지 목록", (await sky.get("/blocks")).blocks.some((b) => b.slug === moonSlug));
await sky.del(`/blocks/${moonSlug}`);
check("풀면 다시 들어온다", (await moon.get(`/homes/${slug}`)).status === 200);
const entry = (await sky.get(`/homes/${slug}/guestbook`)).entries[0];
check("신고", (await sky.post("/reports", { kind: "guestbook", target: entry.id, reason: "광고 글" })).ok === true && one("SELECT COUNT(*) AS n FROM reports WHERE target = ?", entry.id).n === 1);
check("까닭 없는 신고는 거절", (await sky.post("/reports", { kind: "guestbook", target: entry.id, reason: "" })).status === 400);

// ── 선물 ──
await sky.post("/shop/item", { key: "teddy_big" });
let teddy = (await sky.get(`/homes/${slug}`)).home.items.find((i) => i.key === "teddy_big");
check("방에 있는 물건은 보내지 못한다", (await sky.post(`/items/${teddy.id}/gift`, { to: moonSlug, note: "고마워요" })).status === 409);
await sky.post(`/items/${teddy.id}/store`);
r = await sky.post(`/items/${teddy.id}/gift`, { to: moonSlug, note: "놀러 와 줘서 고마워요" });
check("넣어 둔 물건을 이웃에게 보낸다", r.status === 200 && !r.home.items.some((i) => i.id === teddy.id), r);
gifts = (await moon.get("/gifts")).gifts;
check("받은 둥지의 선물함(보낸 둥지와 한마디)", gifts.length === 1 && gifts[0].key === "teddy_big" && gifts[0].from?.slug === slug && gifts[0].note.includes("고마워요"), gifts);
check("받은 둥지의 집에 선물 수", (await moon.get(`/homes/${moonSlug}`)).home.gifts === 1);
r = await moon.post(`/gifts/${gifts[0].id}/open`);
check("열면 방이나 수납 가구로", r.status === 200 && r.added, r);
check("다시 열 수 없다", (await moon.post(`/gifts/${gifts[0].id}/open`)).status === 404);
await moon.post(`/items/${r.added.id}/store`);
const moonCoins = one("SELECT coins FROM couples WHERE id = ?", moonId).coins;
r = await moon.post(`/items/${r.added.id}/sell`);
check("받은 물건은 팔아도 깃털이 없다", r.status === 200 && one("SELECT coins FROM couples WHERE id = ?", moonId).coins === moonCoins, [moonCoins, one("SELECT coins FROM couples WHERE id = ?", moonId).coins]);

// ── 액자 사진 ──
await sky.post("/shop/item", { key: "wall_photo" });
const frame = (await sky.get(`/homes/${slug}`)).home.items.find((i) => i.key === "wall_photo");
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(600).fill(7), 0xff, 0xd9]);
r = await sky.req("PUT", `/items/${frame.id}/photo`, undefined, { type: "image/jpeg", body: jpeg });
check("액자에 사진을 넣는다", r.status === 200 && typeof r.home.photos[frame.id] === "number", r);
check("사진 액자가 아니면 넣지 못한다", (await sky.req("PUT", `/items/${teddy.id}/photo`, undefined, { type: "image/jpeg", body: jpeg })).status === 404);
check("사진이 아니면 거절", (await sky.req("PUT", `/items/${frame.id}/photo`, undefined, { type: "text/html", body: "<b>hi</b>" })).status === 415);
r = await sky.get(`/photos/${frame.id}`);
check("둘은 사진을 받는다", r.status === 200 && r.type.startsWith("image/jpeg") && r.bytes === jpeg.length, r);
check("이웃은 사진을 받지 못한다", (await moon.get(`/photos/${frame.id}`)).status === 404);
check("이웃에게는 사진이 있다는 것만(흐리게)", (await moon.get(`/homes/${slug}`)).home.photos[frame.id] === null);
check("사진 빼기", (await sky.del(`/items/${frame.id}/photo`)).home.photos[frame.id] === undefined);

// ── 날씨 ──
check("모르는 동네는 거절", (await sky.patch("/home", { place: "atlantis" })).status === 400);
await sky.patch("/home", { place: "seoul" });
let weather = null;
for (let i = 0; i < 20 && !weather; i++) {
  await new Promise((ok) => setTimeout(ok, 500));
  weather = (await sky.get(`/homes/${slug}`)).home.weather;
}
if (weather) check("서울 날씨가 창밖에", weather.place === "서울" && typeof weather.temp === "number" && ["clear", "cloudy", "fog", "rain", "snow", "storm"].includes(weather.sky), weather);
else console.log("skip 날씨: Open-Meteo 에 닿지 못했다(인터넷 없음)");

// ── 놀러 온 이웃의 실시간 통로 ──
function socket(client, path) {
  return new Promise((ok, no) => {
    const ws = new WebSocket(BASE.replace("http", "ws") + "/api" + path, { headers: { cookie: client.cookie } });
    const got = [];
    ws.onmessage = (e) => e.data !== "pong" && got.push(JSON.parse(e.data));
    ws.onopen = () => ok({ ws, got });
    ws.onerror = (e) => no(e);
  });
}
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const host = await socket(sky, "/live");
await wait(300);
const guest = await socket(moon, `/live?home=${slug}`);
await wait(600);
const hello = guest.got.find((m) => m.type === "hello");
check("손님 통로: 서버 시각을 받는다", hello && Math.abs(hello.now - Date.now()) < 5000, hello);
const pres = [...host.got].reverse().find((m) => m.type === "presence");
check("주인 창에 놀러 온 이웃(이름·둥지·모습)", pres?.guests?.some((g) => g.id === meMoon.id && g.name === "달님" && g.slug === moonSlug && g.look?.hood), pres);
check("이웃은 둘의 '들어와 있음'에 들지 않는다", pres && !pres.online.includes(meMoon.id), pres);
guest.ws.send(JSON.stringify({ type: "plan", plan: { from: [3, 3], to: { x: 5.5, y: 2.5 }, at: Date.now(), until: Date.now() + 60_000 } }));
await wait(400);
const plan = host.got.find((m) => m.type === "plan");
check("손님이 걸으면 주인 창도 같은 계획을 받는다(보낸 사람은 서버가 적는다)", plan?.plan.who === meMoon.id && plan.plan.to.x === 5.5, plan);
host.ws.send(JSON.stringify({ type: "emote", e: "wave", to: meMoon.id }));
await wait(400);
check("주인이 손을 흔들면 손님 창이 받는다", guest.got.some((m) => m.type === "emote" && m.e === "wave" && m.from === meSky.id && m.to === meMoon.id), guest.got.filter((m) => m.type === "emote"));
guest.ws.send(JSON.stringify({ type: "call", sdp: "x" }));
await wait(300);
check("손님은 통화 신호를 보낼 수 없다", !host.got.some((m) => m.type === "call"));
guest.ws.send(JSON.stringify({ type: "plan", plan: { from: [3, 3], to: { x: 999, y: 1 } } }));
await wait(300);
check("방 밖으로 가는 계획은 버린다", host.got.filter((m) => m.type === "plan").length === 1);
// 막으면 손님 창이 닫힌다
const closed = new Promise((ok) => (guest.ws.onclose = (e) => ok(e.code)));
await sky.post("/blocks", { slug: moonSlug });
check("막으면 그 둥지의 손님 창이 닫힌다", (await Promise.race([closed, wait(3000).then(() => "timeout")])) === 4003);
await sky.del(`/blocks/${moonSlug}`);
// 마지막 창을 닫으면 그때가 그 사람이 마지막으로 있었던 때다(방의 캐릭터가 혼자 지내기 시작하고, 잠든 상대가 언제부터 자는지의 바닥)
const second = await socket(sky, "/live");
await wait(300);
const anHourAgo = Date.now() - 3_600_000;
sql("UPDATE users SET seen_at = ? WHERE id = ?", anHourAgo, meSky.id);
host.ws.close();
await wait(600);
check("창 하나를 닫아도 다른 창이 열려 있으면 그대로", one("SELECT seen_at FROM users WHERE id = ?", meSky.id).seen_at === anHourAgo);
const closedAt = Date.now();
second.ws.close();
await wait(800);
const seen = one("SELECT seen_at FROM users WHERE id = ?", meSky.id).seen_at;
check("마지막 창을 닫으면 그때를 남긴다", seen >= closedAt - 1000 && seen <= Date.now(), { seen, closedAt });

// ── 둥지 떠나기 ──
await sea.put("/diary/" + today, { mood: "sun", body: "오늘의 일기" });
check("혼자 사는 둥지는 떠날 수 없다", (await moon.post("/me/leave", { diary: "keep" })).status === 409);
r = await sea.post("/me/leave", { diary: "delete", homeName: "바다의 새 둥지" });
check("떠나면 새 둥지에서 다시 시작한다", r.status === 200 && r.me.home !== slug && r.me.partner === null, r);
home = (await sky.get(`/homes/${slug}`)).home;
check("남은 둥지: 혼자, 새 초대 코드, 방은 그대로", home.members.length === 1 && /^[A-Z2-9]{6}$/.test(home.invite ?? "") && home.size === 8, [home.members.length, home.invite, home.size]);
check("떠난 사람이 고른 대로 일기를 지웠다", one("SELECT COUNT(*) AS n FROM diary WHERE couple_id = ? AND author_id = ?", homeId, meSea.id).n === 0);
check("떠난 사람의 옷장은 따라간다", (await sea.get("/wardrobe")).wardrobe.owned.includes("hat_beret"));
const seaHome = (await sea.get(`/homes/${r.me.home}`)).home;
check("새 둥지: 처음 물건들과 연대기", seaHome.items.length >= 6 && (await sea.get("/chronicle")).chronicle.some((e) => e.kind === "home"));
check("방 넓히기의 함께한 날은 다시 센다", home.together === 0, home.together);

console.log(`\n${passed} passed, ${failed} failed`);
db.close();
process.exit(failed ? 1 : 0);
