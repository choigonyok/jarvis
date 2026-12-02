// 볼 사람·갖고 싶은 것·사는 길·남는 것의 API 시험: 별, 생일, 찜, 시즌 물건, 포장 선물과 꼬리표, 둥지가 가진 것(몸짓·네컷),
// 각인, 시즌 패스, 방 통째로 저장, 날씨 장수, 함께 키우는 동물, 캐릭터 돌보기(밥·씻기기, 도시락), 즐거움(TV·음악), 물건 켜고 끄기, 위젯, 주제 집들이(투표·정산).
// 별 충전은 결제가 붙기 전이라 로컬 D1 파일에 별을 넣어 시험한다. 날씨·패스 점수·지난주 출품작도 파일을 고쳐 앞당긴다.
//
//   node --experimental-sqlite e2e/more.mjs [http://127.0.0.1:8788] [.wrangler-test]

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
  constructor() {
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
const sky = new Client();
const sea = new Client();
const moon = new Client();
const star = new Client();
const meSky = await signup(sky, "sky", "하늘", { mode: "create", homeName: `숲속 둥지 ${stamp}` });
const slug = meSky.home;
const first = await sky.get(`/homes/${slug}`);
const meSea = await signup(sea, "sea", "바다", { mode: "join", invite: first.home.invite });
const meMoon = await signup(moon, "moon", "달님", { mode: "create", homeName: `달빛 다락방 ${stamp}` });
const meStar = await signup(star, "star", "별님", { mode: "create", homeName: `별빛 오두막 ${stamp}` });
const homeId = one("SELECT id FROM couples WHERE slug = ?", slug).id;
const moonId = one("SELECT id FROM couples WHERE slug = ?", meMoon.home).id;
const starId = one("SELECT id FROM couples WHERE slug = ?", meStar.home).id;
sql("UPDATE couples SET coins = 5000 WHERE id IN (?, ?, ?)", homeId, moonId, starId);
const home = async (c = sky) => (await c.get(`/homes/${slug}`)).home;
const month = Number(new Date(Date.now() + 9 * 3_600_000).toISOString().slice(5, 7));

// ── 별 ──
let r = await sky.get("/stars");
check("별: 처음엔 0개, 충전 꾸러미 셋, 결제는 아직", r.stars.stars === 0 && r.stars.packs.length === 3 && r.stars.payments === false, r);
r = await sky.post("/stars/charge", { pack: "pack_30" });
check("결제 대행사가 붙기 전에는 충전이 '준비 중'", r.status === 503 && r.error === "no_payments", r);
check("운영자 길은 비밀이 없으면 닫혀 있다", (await sky.post("/admin/stars", { login: `sky_${stamp}`, stars: 10 })).status === 404);
sql("UPDATE users SET stars = 500 WHERE id IN (?, ?)", meSky.id, meSea.id);
check("둥지에 내 별이 보인다", (await home()).stars === 500);

// ── 생일·찜 ──
r = await sea.put("/me/birthday", { birthday: "13-40" });
check("맞지 않는 생일은 받지 않는다", r.status === 400, r);
r = await sea.put("/me/birthday", { birthday: "02-14" });
check("생일을 적는다", r.status === 200 && r.me.birthday === "02-14", r);
r = await sea.put("/wishes/wall_neon_text");
check("찜한다", r.status === 200 && r.wishes.mine.includes("wall_neon_text"), r);
check("누구나 가진 것은 찜하지 않는다", (await sea.put("/wishes/color_cream")).status === 404);
r = await sky.get("/wishes");
check("상대의 찜이 보인다", r.wishes.partner.includes("wall_neon_text") && r.wishes.partnerName === "바다", r);

// ── 시즌 물건 ──
const seasonItem = { 12: "fireplace", 1: "newyear_table", 2: "choco_fountain" }[month];
const otherSeason = month === 1 ? "choco_fountain" : "newyear_table";
if (seasonItem) {
  r = await sky.post("/shop/item", { key: seasonItem });
  check(`이달(${month}월)의 시즌 물건을 별로 산다`, r.status === 200 && r.home.stars === 500 - { fireplace: 50, newyear_table: 40, choco_fountain: 40 }[seasonItem], r);
}
r = await sky.post("/shop/item", { key: otherSeason });
check("다른 달의 시즌 물건은 팔지 않는다", r.status === 404, r);
check("장수의 물건은 상점에서 팔지 않는다", (await sky.post("/shop/item", { key: "snowman" })).status === 404);

// ── 포장 선물과 꼬리표 ──
const starsBefore = (await home()).stars;
r = await sky.post("/shop/item", { key: "wall_neon_text", for: "partner", note: "찜한 것" });
const box = r.home?.presents?.[0];
check("상대에게 산 것은 포장 상자로 방에 놓인다", r.status === 200 && box && !box.toMe && box.from === "하늘" && r.home.stars === starsBefore - 40, r);
check("상자에는 무엇인지 보이지 않는다", box && !("key" in box));
check("받는 사람에게는 풀 수 있는 상자", (await home(sea)).presents.find((p) => p.id === box?.id)?.toMe === true);
r = await sea.post(`/presents/${box?.id}/open`);
check("받은 사람이 풀면: 무엇인지, 꼬리표, 쪽지", r.status === 200 && r.opened.key === "wall_neon_text" && r.opened.tag === "하늘이 준 것" && r.opened.note === "찜한 것", r.opened);
const neon = r.home.items.find((i) => i.key === "wall_neon_text");
check("푼 물건에 꼬리표가 붙고 처음 글자가 새겨진다", neon?.tag?.from === "하늘" && neon?.engrave?.text === "우리 둘", neon);
check("한 번 푼 상자는 다시 못 푼다", (await sea.post(`/presents/${box?.id}/open`)).status === 404);
check("연대기에 남는다", (await sea.get("/chronicle")).chronicle.some((e) => e.kind === "present" && e.title.includes("글자 네온")));

// ── 각인 ──
r = await sea.patch(`/items/${neon?.id}/engrave`, { text: "하늘♥바다" });
check("글자를 새긴다", r.status === 200 && r.home.items.find((i) => i.id === neon?.id)?.engrave?.text === "하늘♥바다", r);
check("여덟 자가 넘으면 못 새긴다", (await sea.patch(`/items/${neon?.id}/engrave`, { text: "아주아주긴글자열개" })).status === 400);
r = await sky.post("/shop/item", { key: "wall_calendar_date" });
const cal = r.home?.items.find((i) => i.key === "wall_calendar_date");
r = await sky.patch(`/items/${cal?.id}/engrave`, { date: "2025-03-14", label: "처음 만난 날" });
check("기념일 달력에 날짜와 이름을 새긴다", r.status === 200 && r.home.items.find((i) => i.id === cal?.id)?.engrave?.date === "2025-03-14", r);
check("새길 수 없는 물건", (await sky.patch(`/items/${first.home.items[0].id}/engrave`, { text: "a" })).status === 409);

// ── 둥지가 가진 것: 커플 몸짓·네컷 꾸밈·동물 옷 ──
r = await sky.post("/shop/unlock", { key: "motion_hands" });
check("커플 몸짓을 별로 들인다(둥지에 하나)", r.status === 200 && r.home.unlocks.includes("motion_hands"), r);
check("상대에게도 있다", (await home(sea)).unlocks.includes("motion_hands"));
check("이미 있는 것은 다시 사지 않는다", (await sea.post("/shop/unlock", { key: "motion_hands" })).status === 409);
r = await sky.post("/shop/unlock", { key: "booth_frame_film" });
check("네컷 틀을 꽃잎으로 들인다", r.status === 200 && r.home.unlocks.includes("booth_frame_film"), r);
check("누구나 가진 틀은 팔지 않는다", (await sky.post("/shop/unlock", { key: "booth_frame_white" })).status === 404);

// ── 짝 옷 ──
r = await sky.post("/shop/wear", { key: "outfit_ketchup" });
check("짝 옷을 사면 내 몫은 옷장에", r.status === 200 && r.wardrobe.owned.includes("outfit_ketchup"), r);
const pairBox = (await home(sea)).presents.find((p) => p.toMe);
r = await sea.post(`/presents/${pairBox?.id}/open`);
check("다른 한 벌은 상대에게 상자로", r.status === 200 && r.opened.key === "outfit_mustard", r.opened);
r = await sea.put("/me/look", { look: { hood: "hood_cat", color: "color_pink", outfits: { day: "outfit_mustard", night: null, rain: null, snow: null } } });
check("상황마다 옷을 고른다(평소에 머스터드)", r.status === 200 && r.wardrobe.look.outfits.day === "outfit_mustard" && r.wardrobe.look.outfits.night === null, r.wardrobe?.look);
r = await sea.put("/me/look", { look: { hood: "hood_cat", color: "color_pink", outfits: { day: "outfit_santa", night: null, rain: null, snow: null } } });
check("없는 옷은 입지 못한다", r.status === 409, r);
r = await sea.put("/me/look", { look: { hood: "hood_cat", color: "color_pink" } });
check("옷 칸이 없는 화면이 보낸 모습은 지금 옷을 둔다", r.status === 200 && r.wardrobe.look.outfits.day === "outfit_mustard", r.wardrobe?.look);
check("짝 옷은 선물로 따로 보내지 않는다", (await sky.post("/shop/wear", { key: "outfit_heart_l", for: "partner" })).status === 409);

// ── 시즌 패스 ──
r = await sky.post("/pass/claim", { slot: "f1" });
check("닿지 않은 단계는 받지 못한다", r.status === 409, r);
const season = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 7);
sql("INSERT INTO passes (couple_id, season, xp) VALUES (?, ?, 320) ON CONFLICT (couple_id, season) DO UPDATE SET xp = 320", homeId, season);
const coins0 = (await home()).coins;
r = await sky.post("/pass/claim", { slot: "f1" });
check("1단계(누구나 줄): 꽃잎 20", r.status === 200 && r.home.coins === coins0 + 20, r);
check("같은 칸은 두 번 받지 않는다", (await sea.post("/pass/claim", { slot: "f1" })).status === 409);
check("패스를 열기 전에는 아래 줄을 받지 못한다", (await sky.post("/pass/claim", { slot: "p1" })).status === 409);
r = await sea.post("/pass/premium");
check("한 사람이 별 100으로 열면", r.status === 200 && r.home.pass.premium === true && r.home.stars === 400, r.home?.pass);
check("둘 다 열린다", (await home()).pass.premium === true);
check("두 번 열지 않는다", (await sky.post("/pass/premium")).status === 409);
r = await sky.post("/pass/claim", { slot: "p1" });
check(
  "열면 이미 닿은 단계의 아래 줄도 받는다(꽃잎 50, 별은 사서만 얻는다)",
  r.status === 200 && r.rewards.some((x) => x.delta === 50 && x.reason === "시즌 패스 1단계") && !r.rewards.some((x) => x.reason.includes("별")),
  r.rewards,
);
r = await sky.post("/pass/claim", { slot: "p3" });
check("3단계 아래 줄: 이달의 시즌 물건", r.status === 200 && r.rewards.some((x) => x.reason.includes("받았어요")), r.rewards);

// ── 방 통째로 저장하기 ──
r = await sky.post("/rooms/sets", { name: "겨울 방" });
check("지금 방을 저장한다", r.status === 200 && r.sets[0].name === "겨울 방" && r.sets[0].room.items.length > 3, r);
const setId = r.sets[0].id;
const bed = (await home()).items.find((i) => i.key === "bed_wood");
check("방의 하나뿐인 침대는 넣어 두지 못한다(필수 가구)", (await sky.post(`/items/${bed.id}/store`)).error === "essential");
// 침대를 치운 옛 방처럼(필수 가구 전): 저장한 방으로 바꾸면 돌아오는지 본다
sql("UPDATE items SET place = 'storage', stored_at = ?, inside = NULL WHERE id = ?", Date.now(), bed.id);
check("(준비) 침대를 넣어 두기", (await home()).items.find((i) => i.id === bed.id).place === "storage");
r = await sky.post(`/rooms/sets/${setId}/apply`);
const bedBack = r.home?.items.find((i) => i.id === bed.id);
check("저장한 방으로 바꾸면 그 자리로 돌아온다", r.status === 200 && bedBack.place === "room" && bedBack.x === bed.x && bedBack.y === bed.y, bedBack);
r = await sky.del(`/rooms/sets/${setId}`);
check("저장한 방을 지운다", r.status === 200 && r.sets.length === 0, r);

// ── 날씨 장수 ──
await sky.patch("/home", { place: "seoul" });
sql("UPDATE couples SET weather = ? WHERE id = ?", JSON.stringify({ key: "seoul", sky: "snow", temp: -2, at: Date.now() }), homeId);
let h = await home();
check("눈 오는 날 장수가 온다(물건 둘, 그 겨울 첫눈이면 눈사람)", h.peddler?.sky === "snow" && h.peddler.stock.length === 2 && h.peddler.firstSnow && h.peddler.stock.includes("snowman"), h.peddler);
check("손님에게는 장수가 보이지 않는다", (await moon.get(`/homes/${slug}`)).home.peddler === undefined);
r = await sky.post("/peddler/buy", { key: "snowman" });
check("장수에게서 별로 산다", r.status === 200 && r.home.items.some((i) => i.key === "snowman"), r);
check("가져오지 않은 물건은 못 산다", (await sky.post("/peddler/buy", { key: "umbrella_stand" })).status === 409);
sql("UPDATE couples SET weather = ? WHERE id = ?", JSON.stringify({ key: "seoul", sky: "clear", temp: 3, at: Date.now() }), homeId);
check("맑으면 장수가 없다", (await home()).peddler === null);

// ── 함께 키우는 동물 ──
r = await sky.post("/pets", { kind: "cat", name: "나비" });
check("고양이를 데려온다(꽃잎 300)", r.status === 200 && r.home.pets.length === 1 && r.home.pets[0].name === "나비", r.home?.pets);
const pet = r.home.pets[0];
check("이웃에게도 보인다", (await moon.get(`/homes/${slug}`)).home.pets.length === 1);
check("없는 옷은 입히지 못한다", (await sky.patch(`/pets/${pet.id}`, { wear: "petwear_ribbon" })).status === 409);
await sky.post("/shop/unlock", { key: "petwear_ribbon" });
r = await sky.patch(`/pets/${pet.id}`, { wear: "petwear_ribbon", name: "나비야" });
check("동물 옷을 들여 입히고 이름을 바꾼다", r.status === 200 && r.home.pets[0].wear === "petwear_ribbon" && r.home.pets[0].name === "나비야", r.home?.pets);
await sea.post("/pets", { kind: "dog", name: "콩이" });
check("셋째는 데려오지 못한다(둘까지)", (await sky.post("/pets", { kind: "cat", name: "셋째" })).status === 409);

// ── 캐릭터 돌보기: 밥(도시락)·씻기기, 나도 상대도 ──
check("동물에는 돌봄 수치가 없다", !("full" in (await home()).pets[0]));
const memberOf = (view, id) => view.members.find((m) => m.id === id);
let mh = await home();
check("둘의 캐릭터에 배부름·깨끗함·즐거움이 있다(처음은 다 참), 도시락은 없다", [meSky.id, meSea.id].every((id) => memberOf(mh, id).full === 100 && memberOf(mh, id).clean === 100 && memberOf(mh, id).mood === 100) && mh.meals === 0, { members: mh.members, meals: mh.meals });
check("이웃에게는 냉장고 음식(수와 목록)이 가지 않고 돌봄 값은 간다", (await moon.get(`/homes/${slug}`)).home.meals === undefined && (await moon.get(`/homes/${slug}`)).home.food === undefined && typeof memberOf((await moon.get(`/homes/${slug}`)).home, meSky.id).full === "number");
r = await sky.post(`/members/${meSky.id}/feed`);
check("아직 배부르면 밥을 먹지 못한다", r.status === 409 && r.error === "full", r);
sql("UPDATE users SET full = 80, clean = 100, mood = 100, care_t = ? WHERE id = ?", Date.now() - 10 * 3_600_000, meSky.id);
mh = await home();
check("열 시간이 지나면 배부름이 줄고 깨끗함은 천천히 주고, 아무것도 켜져 있지 않으면 즐거움은 한 시간에 반 칸(10)씩 준다", memberOf(mh, meSky.id).full >= 37 && memberOf(mh, meSky.id).full <= 39 && memberOf(mh, meSky.id).mood >= 0 && memberOf(mh, meSky.id).mood <= 1 && memberOf(mh, meSky.id).clean >= 85 && memberOf(mh, meSky.id).clean <= 87, memberOf(mh, meSky.id));
r = await sky.post(`/members/${meSky.id}/feed`);
check("도시락이 없으면 밥을 먹지 못한다", r.status === 409 && r.error === "no_meal", r);
const coinsBeforeMeals = one("SELECT coins FROM couples WHERE id = ?", homeId).coins;
r = await sky.post("/meals");
check("도시락 하나를 사서 냉장고에 넣는다(꽃잎 6)", r.status === 200 && r.home.meals === 1 && r.home.fridge === 4 && one("SELECT coins FROM couples WHERE id = ?", homeId).coins === coinsBeforeMeals - 6, { status: r.status, meals: r.home?.meals, fridge: r.home?.fridge });
check("꽃잎 장부에 도시락이 남는다", one("SELECT delta, reason FROM ledger WHERE couple_id = ? ORDER BY rowid DESC LIMIT 1", homeId)?.reason === "도시락 1개");
for (let k = 0; k < 2; k++) await sky.post("/meals");
const xpBeforeCare = one("SELECT xp FROM passes WHERE couple_id = ? AND season = ?", homeId, season)?.xp ?? 0;
r = await sky.post(`/members/${meSky.id}/feed`);
check("냉장고에서 꺼내 먹으면 배가 다 차고 냉장고 음식이 하나 준다", r.status === 200 && memberOf(r.home, meSky.id).full === 100 && r.home.meals === 2 && r.home.food.length === 2 && r.rewards?.[0]?.reason === "도시락을 먹었어요", { me: r.home && memberOf(r.home, meSky.id), meals: r.home?.meals, rewards: r.rewards });
check("돌보면 패스 점수가 오르고(밥 2) 꽃잎은 그대로", one("SELECT xp FROM passes WHERE couple_id = ? AND season = ?", homeId, season).xp === xpBeforeCare + 2 && one("SELECT coins FROM couples WHERE id = ?", homeId).coins === coinsBeforeMeals - 18);
sql("UPDATE users SET full = 20, care_t = ? WHERE id = ?", Date.now(), meSea.id);
r = await sky.post(`/members/${meSea.id}/feed`);
check("상대에게 밥을 차려 준다(상대 배가 차고 냉장고 음식이 준다)", r.status === 200 && memberOf(r.home, meSea.id).full === 100 && r.home.meals === 1 && r.rewards?.[0]?.reason === "바다에게 도시락을 꺼내 줬어요", { sea: r.home && memberOf(r.home, meSea.id), rewards: r.rewards });
check("상대도 그것을 본다", memberOf(await home(sea), meSea.id).full === 100);
check("깨끗하면 씻지 못한다", (await sea.post(`/members/${meSea.id}/wash`)).error === "clean");
sql("UPDATE users SET clean = 30 WHERE id = ?", meSky.id);
r = await sea.post(`/members/${meSky.id}/wash`);
check("상대가 씻겨 주면 깨끗함이 다 찬다", r.status === 200 && memberOf(r.home, meSky.id).clean === 100 && r.rewards?.[0]?.reason === "하늘을 씻겨 줬어요", { sky: r.home && memberOf(r.home, meSky.id), rewards: r.rewards });
check("놀아 주기는 없다(즐거움은 TV·음악으로)", (await sky.post(`/members/${meSky.id}/play`)).status === 404);
check("이웃은 우리 캐릭터를 돌보지 못한다", (await moon.post(`/members/${meSky.id}/wash`)).status === 404);
check("다른 블라썸 사람은 돌보지 못한다", (await sky.post(`/members/${meMoon.id}/wash`)).status === 404);
// 음식을 하나하나 적기 전의 블라썸(food 가 NULL): 세어 온 도시락 수만큼 언제 샀는지 모르는 도시락으로 본다
sql("UPDATE couples SET food = NULL, meals = 4 WHERE id = ?", homeId);
r = await sky.post("/meals");
check("냉장고가 꽉 차면 도시락을 사지 못한다(작은 냉장고 4칸)", r.status === 409 && r.error === "fridge_full", r);
sql("UPDATE couples SET food = '[]', meals = 0 WHERE id = ?", homeId);
sql("UPDATE users SET full = 20, care_t = ? WHERE id = ?", Date.now(), meSky.id);
r = await sky.post(`/members/${meSky.id}/feed`);
check("도시락이 0 이면 배고파도 밥 먹기는 아무것도 바꾸지 않는다", r.status === 409 && r.error === "no_meal" && one("SELECT full FROM users WHERE id = ?", meSky.id).full === 20, r);

// ── 캐릭터의 행복도: 배부름·깨끗함(몸과 방 청결도의 평균)·즐거움의 평균 ──
mh = await home();
const happyOf = (m, room) => Math.round((m.full + (m.clean + room) / 2 + m.mood) / 3);
check("행복도는 배부름·깨끗함(몸·방 청결도 평균)·즐거움의 평균", [meSky.id, meSea.id].every((id) => Math.abs(memberOf(mh, id).happy - happyOf(memberOf(mh, id), mh.cleanliness)) <= 1), {
  members: mh.members.map((m) => [m.full, m.clean, m.mood, m.happy]),
  room: mh.cleanliness,
});
const happyBefore = memberOf(mh, meSky.id).happy;
sql("UPDATE couples SET food = NULL, meals = 3 WHERE id = ?", homeId);
r = await sky.post(`/members/${meSky.id}/feed`);
check("밥을 먹으면 행복도가 오른다", r.status === 200 && memberOf(r.home, meSky.id).happy > happyBefore, { before: happyBefore, after: r.home && memberOf(r.home, meSky.id).happy });
sql("UPDATE couples SET food = NULL, meals = 3 WHERE id = ?", homeId);

// ── 물건 켜고 끄기(TV·스탠드·레코드 …) ──
r = await sky.post("/shop/item", { key: "tv_stand" });
const tvId = r.added?.id;
const itemOf = (view, id) => view.items.find((i) => i.id === id);
check("새로 산 TV 는 누른 적이 없다(on 없음)", r.status === 200 && tvId && itemOf(r.home, tvId).on === undefined, { status: r.status, added: r.added });
r = await sky.post(`/items/${tvId}/toggle`, { on: true });
check("TV 를 켠다", r.status === 200 && itemOf(r.home, tvId).on === 1, r.home && itemOf(r.home, tvId));
check("상대도 켜진 TV 를 본다", itemOf(await home(sea), tvId).on === 1);
check("놀러 온 이웃도 켜진 TV 를 본다", itemOf((await moon.get(`/homes/${slug}`)).home, tvId)?.on === 1);
r = await sea.post(`/items/${tvId}/toggle`, { on: false });
check("상대가 끈다", r.status === 200 && itemOf(r.home, tvId).on === 0);
check("켤지 끌지 없으면 400", (await sky.post(`/items/${tvId}/toggle`, {})).status === 400);
const bedId = (await home()).items.find((i) => i.key === "bed_wood")?.id;
check("침대처럼 켜고 끄지 않는 물건은 409", (await sky.post(`/items/${bedId}/toggle`, { on: true })).error === "no_toggle");
check("이웃은 우리 물건을 켜지 못한다", (await moon.post(`/items/${tvId}/toggle`, { on: true })).status === 404);
const stored = await sky.post(`/items/${tvId}/store`);
r = await sky.post(`/items/${tvId}/toggle`, { on: true });
check("넣어 둔 물건은 켜지 못한다", stored.status === 200 && r.status === 409 && r.error === "not_room", { stored: stored.status, r });

// ── 즐거움: TV·음악이 켜져 있는 동안(둘 다), 너무 오래면 내린다 ──
const HOUR = 3_600_000;
const MIN = 60_000;
const funOf = () => one("SELECT tv_at, music_at FROM couples WHERE id = ?", homeId);
r = await sky.post(`/items/${tvId}/place`);
check("(준비) 넣어 둔 TV 를 다시 꺼내 놓는다", r.status === 200 && itemOf(r.home, tvId).place === "room", r.error);
sql("UPDATE users SET mood = 40, care_t = ? WHERE couple_id = ?", Date.now(), homeId);
r = await sky.post(`/items/${tvId}/toggle`, { on: true });
check("TV 를 켜면 켜진 때가 남고 화면에도 간다", typeof funOf().tv_at === "number" && funOf().music_at === null && typeof r.home.fun?.tv === "number", { db: funOf(), fun: r.home?.fun });
// 켠 지 1시간 1분이 지난 것으로: 30분마다 반 칸(10)씩 두 번
sql("UPDATE couples SET tv_at = ? WHERE id = ?", Date.now() - HOUR - MIN, homeId);
sql("UPDATE users SET mood = 40, care_t = ? WHERE couple_id = ?", Date.now() - HOUR - MIN, homeId);
mh = await home();
check("TV 를 1시간 보면 둘 다 즐거움이 반 칸씩 두 번 오른다(40 → 60)", [meSky.id, meSea.id].every((id) => memberOf(mh, id).mood === 60), mh.members.map((m) => m.mood));
// 켠 지 4시간: 3시간까지 여섯 번 오르고 3시간 30분·4시간에 내린다
sql("UPDATE couples SET tv_at = ? WHERE id = ?", Date.now() - 4 * HOUR - MIN, homeId);
sql("UPDATE users SET mood = 0, care_t = ? WHERE couple_id = ?", Date.now() - 4 * HOUR - MIN, homeId);
mh = await home();
check("TV 를 4시간 보면 3시간 30분부터 반 칸씩 내린다(0 → 60 → 40)", memberOf(mh, meSky.id).mood === 40, memberOf(mh, meSky.id).mood);
// 끄면 그때까지 센 값이 적히고, 그 뒤로는 아무것도 안 할 때처럼 준다
r = await sea.post(`/items/${tvId}/toggle`, { on: false });
check("TV 를 끄면 그때까지의 즐거움을 적고 켜진 때를 지운다", r.status === 200 && funOf().tv_at === null && r.home.fun?.tv === null && memberOf(r.home, meSky.id).mood === 40 && one("SELECT mood FROM users WHERE id = ?", meSky.id).mood === 40, { db: funOf(), mood: r.home && memberOf(r.home, meSky.id).mood });
// 음악: 레코드 플레이어를 켜 두면 10분마다 한 칸(20), 30분을 넘기면 40분부터 한 칸씩 내린다
r = await sky.post("/shop/item", { key: "record_player" });
const recId = r.added?.id;
r = await sky.post(`/items/${recId}/toggle`, { on: true });
check("레코드 플레이어를 켜면 음악이 켜진 때가 남는다", r.status === 200 && typeof funOf().music_at === "number", funOf());
sql("UPDATE couples SET music_at = ? WHERE id = ?", Date.now() - 30 * MIN - 30_000, homeId);
sql("UPDATE users SET mood = 10, care_t = ? WHERE couple_id = ?", Date.now() - 30 * MIN - 30_000, homeId);
mh = await home();
check("음악을 30분 들으면 한 칸씩 세 번 오른다(10 → 70)", memberOf(mh, meSea.id).mood === 70, memberOf(mh, meSea.id).mood);
sql("UPDATE couples SET music_at = ? WHERE id = ?", Date.now() - 50 * MIN - 30_000, homeId);
sql("UPDATE users SET mood = 10, care_t = ? WHERE couple_id = ?", Date.now() - 50 * MIN - 30_000, homeId);
mh = await home();
check("50분 들으면 40분부터 한 칸씩 내린다(10 → 70 → 30)", memberOf(mh, meSea.id).mood === 30, memberOf(mh, meSea.id).mood);
const stash = await sky.post(`/items/${recId}/store`);
check("켜 둔 채 넣어 두면 음악도 꺼진 것으로 센다", stash.status === 200 && funOf().music_at === null && stash.home.fun?.music === null, funOf());
r = await sky.post(`/items/${recId}/place`);
check("켜진 채 다시 꺼내 놓으면 그때부터 다시 센다", r.status === 200 && typeof funOf().music_at === "number" && Date.now() - funOf().music_at < 60_000, funOf());
await sky.post(`/items/${recId}/toggle`, { on: false });
check("끄면 다시 아무것도 켜져 있지 않다", funOf().music_at === null && funOf().tv_at === null, funOf());

// ── 위젯 ──
r = await sky.get("/widget");
check("위젯 주소는 처음엔 없다", r.widget.token === null, r);
r = await sky.post("/widget/token");
const token = r.widget.token;
check("위젯 주소를 만든다", /^[A-Za-z0-9]{24}$/.test(token ?? ""), r);
const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (ch) => ch.charCodeAt(0));
const big = new Uint8Array(200);
big.set(png);
r = await sky.req("PUT", "/widget/image", undefined, { type: "image/png", body: big });
check("화면이 그린 방 그림을 올린다", r.status === 200 && typeof r.at === "number", r);
check("PNG 가 아니면 받지 않는다", (await sky.req("PUT", "/widget/image", undefined, { type: "image/png", body: new Uint8Array(200) })).status === 415);
const widget = await (await fetch(`${BASE}/api/w/${token}`)).json();
check("위젯 주소는 로그인 없이: 둥지 이름, 둘의 모습 그림, 방 그림 주소", widget.home.startsWith("숲속 둥지") && widget.me?.sprite.includes("/chars/") && widget.partner?.name === "바다" && widget.room?.includes("room.png"), widget);
const roomPng = await fetch(`${BASE}/api/w/${token}/room.png`);
check("방 그림을 PNG 로 준다", roomPng.status === 200 && roomPng.headers.get("content-type") === "image/png");
check("모르는 주소는 없다", (await fetch(`${BASE}/api/w/AAAAAAAAAAAAAAAAAAAAAAAA`)).status === 404);

// ── 주제 집들이 ──
r = await sky.get("/contest");
check("이번 주 주제와 마감일", typeof r.contest.theme === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.contest.until) && r.contest.mine === null, r.contest);
for (const c of [moon, star]) await c.post("/shop/item", { key: "sofa_two" });
r = await moon.post("/contest/entry", { title: "달빛 거실" });
check("방을 낸다", r.status === 200, r);
r = await star.post("/contest/entry", { title: "별빛 다락" });
r = await sky.post("/contest/entry", { title: "숲속 방" });
const pair = await sky.get("/contest/pair");
check("고를 두 방: 우리 방은 나오지 않는다", pair.pair && !pair.pair.a.mine && !pair.pair.b.mine && pair.pair.a.id !== pair.pair.b.id, pair);
r = await sky.post("/contest/vote", { a: pair.pair.a.id, b: pair.pair.b.id, winner: pair.pair.b.id });
check("하나를 고르면 꽃잎 1", r.status === 200 && r.rewards[0]?.delta === 1, r);
check("같은 짝은 다시 고르지 않는다", (await sky.post("/contest/vote", { a: pair.pair.a.id, b: pair.pair.b.id, winner: pair.pair.a.id })).status === 409);
const winner = one("SELECT score, wins FROM contest_entries WHERE id = ?", pair.pair.b.id);
check("고른 방의 점수가 오른다", winner.score > 1000 && winner.wins === 1, winner);
check("투표에 나온 방은 그 주에 바꾸지 못한다", (await moon.post("/contest/entry", { title: "바꾼 이름" })).status === 409);
const mineEntry = (await moon.get("/contest")).contest.mine;
check("내 출품작이 보인다", mineEntry?.title === "달빛 거실" && mineEntry.shown >= 1, mineEntry);
// 지난주 출품작으로 정산: 두 번 넘게 나온 방만 등수에
const week = (ms) => {
  const d = new Date(ms + 9 * 3_600_000);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) + 3);
  const jan4 = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const w = 1 + Math.round((date - jan4) / 86_400_000 / 7 - 3 / 7 + ((jan4.getUTCDay() + 6) % 7) / 7);
  return `${date.getUTCFullYear()}-W${String(w).padStart(2, "0")}`;
};
const lastWeek = week(Date.now() - 7 * 86_400_000);
const room = JSON.stringify({ size: 7, wallpaper: "paper_plain", floor: "floor_wood", items: [] });
sql("DELETE FROM milestones WHERE couple_id = 'contest' AND key = ?", `settled:${lastWeek}`);
sql("DELETE FROM contest_entries WHERE week = ?", lastWeek);
sql("INSERT INTO contest_entries (id, week, couple_id, title, room, score, wins, shown, at) VALUES (?, ?, ?, '지난주 1등', ?, 1100, 5, 6, ?)", `w1-${stamp}`, lastWeek, moonId, room, Date.now());
sql("INSERT INTO contest_entries (id, week, couple_id, title, room, score, wins, shown, at) VALUES (?, ?, ?, '지난주 2등', ?, 1050, 3, 6, ?)", `w2-${stamp}`, lastWeek, starId, room, Date.now());
const moonCoins = one("SELECT coins FROM couples WHERE id = ?", moonId).coins;
await fetch(`${BASE}/cdn-cgi/local/scheduled?cron=${encodeURIComponent("0 0 * * *")}`);
await new Promise((ok) => setTimeout(ok, 1500));
check("아침 9시: 지난주 1등에 꽃잎 300과 트로피", one("SELECT coins FROM couples WHERE id = ?", moonId).coins === moonCoins + 300 && one("SELECT 1 AS n FROM items WHERE couple_id = ? AND key = 'trophy'", moonId), one("SELECT coins FROM couples WHERE id = ?", moonId));
check("등수가 남는다", one("SELECT place FROM contest_entries WHERE id = ?", `w1-${stamp}`).place === 1 && one("SELECT place FROM contest_entries WHERE id = ?", `w2-${stamp}`).place === 2);
check("지난주 결과가 보인다", (await sky.get("/contest")).contest.last?.top[0]?.title === "지난주 1등");

// ── 살펴보기에 쓰는 것: 이웃 방의 물건에도 꼬리표가 보인다 ──
const visitNeon = (await moon.get(`/homes/${slug}`)).home.items.find((i) => i.key === "wall_neon_text");
check("이웃에게도 꼬리표와 각인이 보인다", visitNeon?.tag?.from === "하늘" && visitNeon?.engrave?.text === "하늘♥바다", visitNeon);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
