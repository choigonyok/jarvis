// 하루 세 끼·행복도·필수 가구의 API(shared/meals.ts, shared/essentials.ts, worker/happy.ts):
//  - 블라썸을 만들 때 끼니 시각을 정하고(규칙에 안 맞으면 다시), 설정에서 바꾼다
//  - 끼니 때가 되면 한 사람 한 접시, 접시는 배가 불러도 먹는다(상대 접시는 상대에게 먹인다), 한 시간이 지나면 냉장고로, 꽉 차면 상한다
//  - 냉장고의 음식을 빈 접시에 차린다(내 접시·상대 접시), 차린 음식도 한 시간이 지나면 그대로 냉장고로
//  - 도시락은 하나씩 사서 냉장고에, 냉장고 칸만큼
//  - 냉장고 음식은 하나하나(남은 끼니·도시락, 넣은 때) 적고, 고른 것을 꺼낸다. 적기 전의 블라썸은 세어 온 수만큼 도시락
//  - 필수 가구(식탁·냉장고·침대·수납·옷)의 마지막 하나는 넣어 두지 못한다
//  - 행복도 = (배부름 + 깨끗함 + 즐거움) ÷ 3, 깨끗함 = (몸 + 방 청결도) ÷ 2. 매시간 기록, 날짜별 평균, 오전 10시 꽃잎(둘의 평균의 십의 자리)과 꽃잎 칩의 새 표시
//
//   node --experimental-sqlite e2e/meals.mjs [http://127.0.0.1:8788] [.wrangler-test]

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
const stamp = Date.now().toString(36).slice(-5);
async function api(cookie, method, path, body) {
  const res = await fetch(BASE + "/api" + path, { method, headers: { "content-type": "application/json", "x-dungji": "1", cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, cookie: res.headers.get("set-cookie")?.split(";")[0], ...(await res.json().catch(() => null)) };
}
async function signup(login, name, extra) {
  const r = await api("", "POST", "/auth/signup", { login: `${login}_${stamp}`, name, pw: await pbkdf2(`${login}_${stamp}`, "pw-12345"), ...extra });
  return { status: r.status, error: r.error, cookie: r.cookie, me: r.me };
}
const H = 3_600_000;
const KST = 9 * H;
/** 한국 시각 오늘 자정(ms) */
const midnight = () => Math.floor((Date.now() + KST) / (24 * H)) * 24 * H - KST;

// ── 블라썸을 만들 때 끼니 시각 ──
let bad = await signup("bad", "하늘", { mode: "create", homeName: `끼니 ${stamp}`, meals: [480, 600, 1110] });
check("점심이 아침 4시간 안이면 만들지 않는다", bad.status === 400 && bad.error === "bad_meals", bad);
const sky = await signup("sky", "하늘", { mode: "create", homeName: `끼니 ${stamp}`, meals: [420, 720, 1140] });
check("끼니 시각을 정해 블라썸을 만든다", sky.status === 200, sky);
const slug = sky.me.home;
const homeId = one("SELECT id FROM couples WHERE slug = ?", slug).id;
const invite = (await api(sky.cookie, "GET", `/homes/${slug}`)).home.invite;
const sea = await signup("sea", "바다", { mode: "join", invite });
let r = await api(sky.cookie, "GET", `/homes/${slug}`);
check("정한 끼니 시각이 보인다(아침 7시·점심 12시·저녁 7시)", JSON.stringify(r.home.mealTimes) === "[420,720,1140]", r.home.mealTimes);
check("처음 방에 식탁과 작은 냉장고(4칸)", r.home.items.some((i) => i.key === "table_dining" && i.place === "room") && r.home.fridge === 4 && r.home.meals === 0, { fridge: r.home.fridge, meals: r.home.meals });
check("만든 때는 차린 접시가 없다", Array.isArray(r.home.plates) && r.home.plates.length === 0, r.home.plates);
const members = r.home.members.map((m) => m.id);

// ── 끼니 시각 바꾸기 ──
r = await api(sky.cookie, "PUT", "/home/meals", { times: [480, 720, 1320] });
check("저녁이 점심 9시간 넘게 뒤면 바꾸지 않는다", r.status === 400 && r.error === "bad_meals", r);
r = await api(sky.cookie, "PUT", "/home/meals", { times: [480, 750, 1110] });
check("끼니 시각을 바꾼다", r.status === 200 && JSON.stringify(r.home.mealTimes) === "[480,750,1110]", r.home?.mealTimes);

// ── 끼니 차리기: 지금 끼니 시각이 30분 전이었던 것처럼 ──
const now = Date.now();
const minute = (t) => Math.round((t - midnight()) / 60_000);
/** 지금보다 30분 전이 끼니인 시각(아침), 점심·저녁은 규칙대로 뒤에 */
const served = Math.floor((now - 30 * 60_000 - midnight()) / (30 * 60_000)) * 30 * 60_000 + midnight();
const b = ((minute(served) % 1440) + 1440) % 1440;
sql("UPDATE couples SET meal_times = ?, meal_t = ?, plates = NULL WHERE id = ?", JSON.stringify([b, (b + 300) % 1440, (b + 660) % 1440]), served - 60_000, homeId);
r = await api(sky.cookie, "GET", `/homes/${slug}`);
check(
  "끼니 때가 지나면 한 사람 한 접시씩 차린다",
  r.home.plates?.length === 2 && r.home.plates.every((p) => p.food.kind === "meal" && p.food.meal === 0 && !p.set && p.until === p.at + H) && members.every((id) => r.home.plates.some((p) => p.who === id)),
  r.home.plates,
);
r = await api(sky.cookie, "POST", "/meals/eat");
const mineAfter = r.home?.members.find((m) => m.id === sky.me.id);
check("배가 불러도 내 접시를 먹는다(배는 다 찬 그대로)", r.status === 200 && mineAfter.full === 100 && r.rewards?.[0]?.reason === "아침을 먹었어요", { status: r.status, me: mineAfter, rewards: r.rewards });
check("먹은 접시는 식탁에서 빠지고 상대 접시는 남는다", r.home.plates?.length === 1 && r.home.plates[0].who === sea.me.id, r.home.plates);
r = await api(sky.cookie, "POST", "/meals/eat");
check("내 접시는 한 번만", r.status === 409 && r.error === "no_plate", r);

// ── 한 시간이 지나면: 남은 접시는 냉장고로 ──
// 접시를 두 시간 전에 차린 것으로(끼니를 센 때 meal_t 는 그대로 - 다음 끼니는 아직이다)
const plates = JSON.parse(one("SELECT plates FROM couples WHERE id = ?", homeId).plates);
const old = now - 2 * H;
sql("UPDATE couples SET plates = ? WHERE id = ?", JSON.stringify(plates.map((p) => ({ ...p, at: old, food: { ...p.food, at: old } }))), homeId);
r = await api(sky.cookie, "GET", `/homes/${slug}`);
check("한 시간 안에 안 먹은 접시는 냉장고로 들어간다", r.home.plates.length === 0 && r.home.meals === 1, { plates: r.home.plates, meals: r.home.meals });
check("냉장고 음식 목록에 남은 아침 한 접시(넣은 때 = 차린 지 한 시간)", r.home.food?.length === 1 && r.home.food[0].kind === "meal" && r.home.food[0].meal === 0 && r.home.food[0].at === old + H, r.home.food);
check("연대기에 한 줄", one("SELECT title FROM chronicle WHERE couple_id = ? AND kind = 'meal' ORDER BY at DESC", homeId)?.title === "아침 1접시를 냉장고에 넣었어요");

// ── 냉장고가 꽉 찼으면 상한다 ──
const four = [r.home.food[0], { kind: "box", at: 0 }, { kind: "box", at: 0 }, { kind: "box", at: 0 }];
sql("UPDATE couples SET food = ?, meals = 4, plates = ? WHERE id = ?", JSON.stringify(four), JSON.stringify({ at: old, meal: 1, who: members }), homeId);
r = await api(sky.cookie, "GET", `/homes/${slug}`);
check("냉장고가 꽉 찼으면 남은 접시는 상해서 버린다(예전 모양의 접시도 읽는다)", r.home.meals === 4 && r.home.food.length === 4 && r.home.plates.length === 0, { meals: r.home.meals, food: r.home.food });
check("버린 것도 연대기에", Boolean(one("SELECT 1 AS n FROM chronicle WHERE couple_id = ? AND kind = 'meal' AND title = '냉장고가 꽉 차서 점심 2접시가 상했어요'", homeId)));

// ── 도시락: 하나씩 냉장고에 ──
r = await api(sky.cookie, "POST", "/meals");
check("냉장고가 꽉 차면 도시락을 사지 못한다", r.status === 409 && r.error === "fridge_full", r);
sql("UPDATE couples SET food = '[]', meals = 0, coins = 1000 WHERE id = ?", homeId);
const bought = Date.now();
r = await api(sky.cookie, "POST", "/meals");
check("도시락 하나를 사면 냉장고에 들어간다(산 때와 함께)", r.status === 200 && r.home.meals === 1 && r.home.food?.[0]?.kind === "box" && Math.abs(r.home.food[0].at - bought) < 10_000, r.home?.food);
check("도시락 값은 꽃잎 6, 장부에 한 줄", one("SELECT coins FROM couples WHERE id = ?", homeId).coins === 994 && one("SELECT reason FROM ledger WHERE couple_id = ? ORDER BY rowid DESC LIMIT 1", homeId)?.reason === "도시락 1개");
sql("UPDATE users SET full = 20, care_t = ? WHERE id = ?", Date.now(), sea.me.id);
r = await api(sky.cookie, "POST", `/members/${sea.me.id}/feed`);
check("냉장고에서 꺼내 상대에게 밥을 차려 준다", r.status === 200 && r.home.meals === 0 && r.home.food.length === 0 && r.home.members.find((m) => m.id === sea.me.id).full === 100 && r.rewards?.[0]?.reason === "바다에게 도시락을 꺼내 줬어요", r);

// ── 냉장고 음식 고르기: 고른 것을 꺼내고, 벌써 꺼낸 것은 다시 꺼내지 못한다 ──
const t0 = Date.now() - 3 * H;
const stock = [
  { kind: "box", at: t0 },
  { kind: "meal", meal: 1, at: t0 + 60_000 },
  { kind: "meal", meal: 2, at: t0 + 120_000 },
];
sql("UPDATE couples SET food = ?, meals = 3 WHERE id = ?", JSON.stringify(stock), homeId);
sql("UPDATE users SET full = 20, care_t = ? WHERE id = ?", Date.now(), sky.me.id);
r = await api(sky.cookie, "POST", `/members/${sky.me.id}/feed`, { food: stock[2] });
check("고른 음식(남은 저녁)을 꺼내 먹는다", r.status === 200 && r.rewards?.[0]?.reason === "남은 저녁을 먹었어요" && r.home.food.length === 2 && !r.home.food.some((f) => f.meal === 2), { status: r.status, rewards: r.rewards, food: r.home?.food });
sql("UPDATE users SET full = 20, care_t = ? WHERE id = ?", Date.now(), sky.me.id);
r = await api(sky.cookie, "POST", `/members/${sky.me.id}/feed`, { food: stock[2] });
check("벌써 꺼낸 음식은 다시 꺼내지 못한다(배는 그대로)", r.status === 409 && r.error === "no_food" && one("SELECT full FROM users WHERE id = ?", sky.me.id).full === 20, r);
r = await api(sky.cookie, "POST", `/members/${sky.me.id}/feed`);
check("고르지 않으면 먼저 넣은 것(도시락)을 꺼낸다", r.status === 200 && r.rewards?.[0]?.reason === "도시락을 먹었어요" && r.home.food.length === 1 && r.home.food[0].meal === 1, { rewards: r.rewards, food: r.home?.food });
check("냉장고 음식 수(meals)도 목록과 함께 준다", one("SELECT meals FROM couples WHERE id = ?", homeId).meals === 1);

// ── 음식을 하나하나 적기 전의 블라썸: 세어 온 수만큼 언제 샀는지 모르는 도시락 ──
sql("UPDATE couples SET food = NULL, meals = 2 WHERE id = ?", homeId);
r = await api(sky.cookie, "GET", `/homes/${slug}`);
check("적기 전의 도시락 둘이 목록으로 보인다(언제 샀는지 모름)", r.home.food?.length === 2 && r.home.food.every((f) => f.kind === "box" && f.at === 0), r.home.food);
check("처음 읽을 때 목록으로 적어 둔다", JSON.parse(one("SELECT food FROM couples WHERE id = ?", homeId).food ?? "null")?.length === 2);

// ── 냉장고는 켜고 끄지 않는다(누르면 음식 시트를 연다) ──
const fridgeItem = r.home.items.find((i) => i.key === "fridge_mini" && i.place === "room");
check("냉장고 켜기는 409", (await api(sky.cookie, "POST", `/items/${fridgeItem.id}/toggle`, { on: true })).error === "no_toggle");

// ── 냉장고의 음식을 접시에 차리고, 접시는 배가 불러도 먹는다(상대 접시는 상대에게 먹인다) ──
const t1 = Date.now() - 3 * H;
const supper = { kind: "meal", meal: 2, at: t1 + 1 };
const lunchbox = { kind: "box", at: t1 };
sql("UPDATE couples SET food = ?, meals = 2, plates = NULL WHERE id = ?", JSON.stringify([lunchbox, supper]), homeId);
r = await api(sky.cookie, "POST", "/meals/serve", { who: sky.me.id, food: supper });
check(
  "냉장고의 남은 저녁을 내 접시에 차린다",
  r.status === 200 && r.home.food.length === 1 && r.home.plates.length === 1 && r.home.plates[0].who === sky.me.id && r.home.plates[0].set && r.home.plates[0].food.meal === 2 && r.rewards?.[0]?.reason === "남은 저녁을 내 접시에 차렸어요",
  { status: r.status, plates: r.home?.plates, rewards: r.rewards },
);
r = await api(sky.cookie, "POST", "/meals/serve", { who: sky.me.id, food: lunchbox });
check("내 접시가 차 있으면 더 차리지 못한다", r.status === 409 && r.error === "plate_full", r);
r = await api(sky.cookie, "POST", "/meals/serve", { who: sea.me.id, food: supper });
check("벌써 꺼낸 음식은 차리지 못한다", r.status === 409 && r.error === "no_food", r);
r = await api(sky.cookie, "POST", "/meals/serve", { who: sea.me.id, food: lunchbox });
check("상대 접시에 도시락을 차린다", r.status === 200 && r.home.food.length === 0 && r.home.plates.length === 2 && r.rewards?.[0]?.reason === "도시락을 바다 접시에 차렸어요", { status: r.status, rewards: r.rewards });
sql("UPDATE users SET full = 100, care_t = ? WHERE id = ?", Date.now(), sky.me.id);
r = await api(sky.cookie, "POST", "/meals/eat");
check("배가 불러도 차린 음식을 먹는다", r.status === 200 && r.rewards?.[0]?.reason === "남은 저녁을 먹었어요" && r.home.plates.length === 1, { status: r.status, rewards: r.rewards });
sql("UPDATE users SET full = 30, care_t = ? WHERE id = ?", Date.now(), sea.me.id);
r = await api(sky.cookie, "POST", "/meals/eat", { who: sea.me.id });
check(
  "상대 접시는 상대에게 먹인다",
  r.status === 200 && r.home.members.find((m) => m.id === sea.me.id).full === 100 && r.rewards?.[0]?.reason === "바다에게 도시락을 먹였어요" && r.home.plates.length === 0,
  { status: r.status, rewards: r.rewards },
);
sql("UPDATE couples SET food = '[]', meals = 0, plates = ? WHERE id = ?", JSON.stringify([{ who: sky.me.id, food: { kind: "box", at: 77 }, at: Date.now() - 2 * H, set: true }]), homeId);
r = await api(sky.cookie, "GET", `/homes/${slug}`);
check("한 시간 안에 안 먹은 차린 음식은 그대로 냉장고로 돌아간다", r.home.plates.length === 0 && r.home.food.length === 1 && r.home.food[0].kind === "box" && r.home.food[0].at === 77, { plates: r.home.plates, food: r.home.food });

// ── 필수 가구: 마지막 하나는 넣어 두지 못한다 ──
const item = (key) => r.home.items.find((i) => i.key === key && i.place === "room");
r = await api(sky.cookie, "GET", `/homes/${slug}`);
for (const [key, name] of [
  ["table_dining", "식탁은"],
  ["fridge_mini", "냉장고는"],
  ["bed_wood", "침대는"],
  ["dresser", "수납 가구는"],
  ["coat_rack", "옷 가구는"],
]) {
  const res = await api(sky.cookie, "POST", `/items/${item(key).id}/store`);
  check(`방의 하나뿐인 ${name} 넣어 두지 못한다`, res.status === 409 && res.error === "essential" && res.message.startsWith(`${name} 방에 하나는`), res);
}
sql("UPDATE couples SET coins = 5000 WHERE id = ?", homeId);
r = await api(sky.cookie, "POST", "/shop/item", { key: "table_round" });
const roundId = r.added?.id;
r = await api(sky.cookie, "GET", `/homes/${slug}`);
const res = await api(sky.cookie, "POST", `/items/${item("table_dining").id}/store`);
check("식탁이 둘이면 하나는 넣어 둔다", res.status === 200 && res.home.items.find((i) => i.key === "table_dining").place === "storage", res);
check("그럼 남은 원탁은 넣어 두지 못한다", (await api(sky.cookie, "POST", `/items/${roundId}/store`)).error === "essential");

// ── 행복도: 배부름·깨끗함(몸·방 청결도)·즐거움의 평균 ──
sql("DELETE FROM dirt WHERE couple_id = ?", homeId);
sql("UPDATE users SET full = 60, clean = 80, mood = 90, care_t = ? WHERE id = ?", Date.now(), sky.me.id);
r = await api(sky.cookie, "GET", `/homes/${slug}`);
let me = r.home.members.find((m) => m.id === sky.me.id);
check("먼지가 없으면 깨끗함 = (몸 80 + 방 100) ÷ 2 = 90, 행복도 = (60 + 90 + 즐거움 90) ÷ 3 = 80", r.home.cleanliness === 100 && me.happy === 80, { clean: r.home.cleanliness, me });
for (let k = 0; k < 6; k++) sql("INSERT INTO dirt (id, couple_id, x, y, kind, created_at) VALUES (?, ?, ?, 6, 'dust', ?)", `d${k}_${stamp}`, homeId, k, Date.now());
r = await api(sky.cookie, "GET", `/homes/${slug}`);
me = r.home.members.find((m) => m.id === sky.me.id);
check("먼지 여섯 개(청결도 50)면 깨끗함 65, 행복도 72", r.home.cleanliness === 50 && me.happy === 72, { clean: r.home.cleanliness, me });
r = await api(sky.cookie, "POST", `/homes/${slug}/dirt/d0_${stamp}/clean`);
check("방을 치우면 행복도가 오른다", r.home.members.find((m) => m.id === sky.me.id).happy > me.happy, r.home.members.map((m) => m.happy));

// ── 날짜별 평균(그래프) ──
const hourNow = Math.floor(Date.now() / H);
sql("DELETE FROM happy_log WHERE user_id IN (?, ?)", sky.me.id, sea.me.id);
// 어제(한국 날짜)는 60 과 80, 오늘은 90
const today = new Date(Date.now() + KST).toISOString().slice(0, 10);
const yesterday = new Date(Date.now() + KST - 24 * H).toISOString().slice(0, 10);
const hourOf = (day, h) => Math.floor((Date.parse(`${day}T00:00:00Z`) - KST) / H) + h;
sql("INSERT INTO happy_log (user_id, h, happy) VALUES (?, ?, 60), (?, ?, 80)", sky.me.id, hourOf(yesterday, 3), sky.me.id, hourOf(yesterday, 15));
sql("INSERT INTO happy_log (user_id, h, happy) VALUES (?, ?, 90)", sky.me.id, hourOf(today, 0));
r = await api(sky.cookie, "GET", `/members/${sky.me.id}/happy?days=7`);
check("날짜별 평균: 이레, 오늘이 끝", r.days?.length === 7 && r.days[6].day === today && r.days[5].day === yesterday, r.days);
check("그날 적은 행복도의 평균, 없는 날은 null", r.days[5].avg === 70 && r.days[6].avg === 90 && r.days[0].avg === null, r.days);
r = await api(sky.cookie, "GET", `/members/${sky.me.id}/happy?days=7&to=${yesterday}`);
check("지난 날짜로 넘겨 본다", r.days[6].day === yesterday && r.days[6].avg === 70, r.days);
const moon = await signup("moon", "달", { mode: "create", homeName: `이웃 ${stamp}` });
check("다른 블라썸 사람의 그래프는 볼 수 없다", (await api(moon.cookie, "GET", `/members/${sky.me.id}/happy`)).status === 404);

// ── 오전 10시 꽃잎: 둘의 지난 24시간 평균의 십의 자리 ──
sql("DELETE FROM happy_log WHERE user_id IN (?, ?)", sky.me.id, sea.me.id);
sql("DELETE FROM happy_petals WHERE couple_id = ?", homeId);
// 하늘은 지난 24시간 평균 90, 바다는 70 → 둘의 평균 80 → 8개(이번 시각의 기록은 cron 이 새로 적는다)
for (let k = 1; k <= 23; k++) sql("INSERT INTO happy_log (user_id, h, happy) VALUES (?, ?, 90), (?, ?, 70)", sky.me.id, hourNow - k, sea.me.id, hourNow - k);
sql("UPDATE users SET full = 90, clean = 80, mood = 90, care_t = ? WHERE id = ?", Date.now(), sky.me.id);
sql("UPDATE users SET full = 70, clean = 40, mood = 70, care_t = ? WHERE id = ?", Date.now(), sea.me.id);
sql("DELETE FROM dirt WHERE couple_id = ?", homeId);
const coins0 = one("SELECT coins FROM couples WHERE id = ?", homeId).coins;
await fetch(`${BASE}/cdn-cgi/local/scheduled?cron=${encodeURIComponent("0 1 * * *")}`);
await new Promise((ok) => setTimeout(ok, 1500));
const logged = one("SELECT happy FROM happy_log WHERE user_id = ? AND h = ?", sky.me.id, hourNow)?.happy;
check("cron 이 이 시각의 행복도를 적는다(하늘 = (90 + (80 + 100) ÷ 2 + 90) ÷ 3 = 90)", logged === 90, logged);
const grant = one("SELECT petals, avg FROM happy_petals WHERE couple_id = ?", homeId);
check("둘의 평균 80 → 꽃잎 8개", grant?.petals === 8 && Math.floor(grant.avg) === 80 && one("SELECT coins FROM couples WHERE id = ?", homeId).coins === coins0 + 8, { grant, coins: one("SELECT coins FROM couples WHERE id = ?", homeId).coins - coins0 });
check("꽃잎 장부에 까닭", /^행복도 꽃잎/.test(one("SELECT reason FROM ledger WHERE couple_id = ? ORDER BY rowid DESC LIMIT 1", homeId)?.reason ?? ""));
await fetch(`${BASE}/cdn-cgi/local/scheduled?cron=${encodeURIComponent("0 1 * * *")}`);
await new Promise((ok) => setTimeout(ok, 1000));
check("하루에 한 번만", one("SELECT coins FROM couples WHERE id = ?", homeId).coins === coins0 + 8);
r = await api(sky.cookie, "GET", `/homes/${slug}`);
check("꽃잎 칩의 새 표시: 받은 꽃잎 8개", r.home.petalNew === 8, r.home.petalNew);
check("상대에게도 새 표시", (await api(sea.cookie, "GET", `/homes/${slug}`)).home.petalNew === 8);
await api(sky.cookie, "GET", "/ledger");
r = await api(sky.cookie, "GET", `/homes/${slug}`);
check("내역을 보면 내 새 표시는 지워진다(상대 것은 그대로)", !r.home.petalNew && (await api(sea.cookie, "GET", `/homes/${slug}`)).home.petalNew === 8, r.home.petalNew);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
