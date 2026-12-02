// 옷 자리(shared/storage.ts 의 hangs·closetOf, worker 의 closetFor) API 시험: 방에 놓인 옷 가구(옷장 12·행거 8·옷걸이 스탠드 4벌)
// 만큼만 둘이 옷을 가진다. 다 차면 사기·선물·짝 옷·패스의 옷을 받지 못하고, 색은 옷이 아니라 상관없고, 가는 중인 상자도 세며,
// 옷이 걸려 있는 옷 가구는 넣어 두거나 그 가구가 없는 방으로 바꾸지 못한다.
//
//   node --experimental-sqlite e2e/closet.mjs [http://127.0.0.1:8788] [.wrangler-test]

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
  async req(method, path, body) {
    const res = await fetch(BASE + "/api" + path, {
      method,
      headers: { "content-type": "application/json", "x-dungji": "1", cookie: this.cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0];
    return { status: res.status, ...(await res.json().catch(() => null)) };
  }
  get = (p) => this.req("GET", p);
  post = (p, b = {}) => this.req("POST", p, b);
}
const stamp = Date.now().toString(36).slice(-5);
async function signup(c, login, name, extra) {
  return (await c.post("/auth/signup", { login: `${login}_${stamp}`, name, pw: await pbkdf2(`${login}_${stamp}`, "pw-12345"), ...extra })).me;
}
const sky = new Client();
const sea = new Client();
const meSky = await signup(sky, "sky", "하늘", { mode: "create", homeName: `숲속 둥지 ${stamp}` });
const slug = meSky.home;
const meSea = await signup(sea, "sea", "바다", { mode: "join", invite: (await sky.get(`/homes/${slug}`)).home.invite });
const homeId = one("SELECT id FROM couples WHERE slug = ?", slug).id;
sql("UPDATE couples SET coins = 20000 WHERE id = ?", homeId);
sql("UPDATE users SET stars = 1000 WHERE id IN (?, ?)", meSky.id, meSea.id);
const closet = async (c = sky) => (await c.get("/wardrobe")).wardrobe.closet;
const buy = (key, who = "me", c = sky) => c.post("/shop/wear", { key, for: who });
const home = async () => (await sky.get(`/homes/${slug}`)).home;

// ── 처음: 옷걸이 스탠드 하나(4벌) ──
let cl = await closet();
check("처음 블라썸의 옷 자리: 옷걸이 스탠드 4벌, 옷 0벌", cl.hangs === 4 && cl.used === 0, cl);
const setSmall = (await sky.post("/rooms/sets", { name: "옷걸이만" })).set ?? (await sky.get("/rooms/sets")).sets?.[0];
check("옷걸이만 있는 방을 저장해 둔다", Boolean(setSmall?.id), setSmall);

// ── 다 차면 못 산다(색은 옷이 아니다) ──
for (const key of ["hat_cap", "hat_ribbon", "hat_beret", "hat_beanie"]) {
  const r = await buy(key);
  if (r.status !== 200) check(`모자 사기 ${key}`, false, r);
}
cl = await closet();
check("모자 넷을 사면 4/4벌", cl.used === 4 && cl.hangs === 4, cl);
let r = await buy("hat_crown");
check("다 차면 옷을 사지 못한다(까닭과 벌 수)", r.status === 409 && r.error === "no_closet" && r.message.includes("옷 4벌") && r.message.includes("걸 자리 4벌"), r);
check("꽃잎은 그대로(사지 않았다)", !(await sky.get("/wardrobe")).wardrobe.owned.includes("hat_crown"));
r = await buy("color_lemon");
check("색은 옷이 아니라 다 차도 산다", r.status === 200 && r.wardrobe.owned.includes("color_lemon") && r.wardrobe.closet.used === 4, r.wardrobe?.closet);
r = await buy("hat_crown", "partner");
check("다 차면 상대에게도 옷을 선물하지 못한다", r.status === 409 && r.error === "no_closet", r);
r = await sky.post("/items/" + one("SELECT id FROM items WHERE couple_id = ? AND key = 'coat_rack'", homeId).id + "/store", {});
check("방의 하나뿐인 옷 가구(옷걸이 스탠드)는 넣어 두지 못한다(필수 가구)", r.status === 409 && r.error === "essential", r);

// ── 행거를 들이면 8벌 더 ──
r = await sky.post("/shop/item", { key: "hanger_rack" });
const rack = (r.home?.items ?? []).find((i) => i.key === "hanger_rack");
check("행거를 사면 방에 놓인다", r.status === 200 && rack?.place === "room", { status: r.status, rack });
cl = await closet();
check("행거를 들이면 걸 자리 12벌", cl.hangs === 12 && cl.used === 4, cl);
r = await buy("hat_crown");
check("자리가 생기면 다시 산다", r.status === 200 && r.wardrobe.closet.used === 5, r.wardrobe?.closet);

// ── 상대에게 가는 상자도 센다, 풀 때는 다시 묻지 않는다 ──
r = await buy("glasses_alien", "partner");
check("상대에게 옷 선물(상자)", r.status === 200, r);
cl = await closet();
check("가는 중인 상자도 옷 자리를 차지한다", cl.used === 6, cl);
r = await buy("outfit_heart_l");
cl = await closet();
check("짝 옷은 두 벌 자리(내 것과 상대에게 가는 반쪽)", r.status === 200 && cl.used === 8, { status: r.status, cl });
const boxes = one("SELECT COUNT(*) AS n FROM presents WHERE couple_id = ? AND kind = 'wear' AND opened_at IS NULL", homeId).n;
for (const p of db.prepare("SELECT id FROM presents WHERE couple_id = ? AND kind = 'wear' AND opened_at IS NULL").all(homeId)) {
  const o = await sea.post(`/presents/${p.id}/open`);
  if (o.status !== 200) check(`상자 풀기 ${p.id}`, false, o);
}
cl = await closet(sea);
check("상자를 풀어도 옷 자리는 그대로(이미 세었다)", boxes === 2 && cl.used === 8, { boxes, cl });

// ── 남은 자리가 하나면 짝 옷은 못 산다 ──
for (const key of ["hat_cap", "hat_ribbon", "hat_beret"]) {
  const s = await buy(key, "me", sea);
  if (s.status !== 200) check(`바다 모자 ${key}`, false, s);
}
cl = await closet();
check("둘의 옷을 함께 센다(하늘 6 + 바다 5 = 11/12)", cl.used === 11 && cl.hangs === 12, cl);
r = await buy("outfit_ketchup");
check("자리가 하나 남으면 짝 옷(두 벌)은 사지 못한다", r.status === 409 && r.error === "no_closet", r);

// ── 옷이 걸린 옷 가구는 치우지 못한다 ──
r = await sky.post(`/items/${rack.id}/store`, {});
check("행거를 치우면 남는 자리(4벌)가 옷(11벌)보다 적어 넣어 두지 못한다", r.status === 409 && r.error === "closet_in_use" && r.message.includes("11벌"), r);
r = await sky.post(`/rooms/sets/${setSmall.id}/apply`);
check("옷걸이만 있던 방으로는 바꾸지 못한다(옷 11벌 > 4벌)", r.status === 409 && r.error === "closet_in_use", r);

// ── 패스의 시즌 옷(12·1·2월 프리미엄 10단계): 자리가 없으면 받지 못하고 칸은 남는다 ──
const month = Number(new Date(Date.now() + 9 * 3_600_000).toISOString().slice(5, 7));
if ([12, 1, 2].includes(month)) {
  const season = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 7);
  await buy("hat_beanie", "me", sea); // 12/12
  sql("INSERT OR REPLACE INTO passes (couple_id, season, xp, premium_by, premium_at, claimed) VALUES (?, ?, 1000, ?, ?, '[]')", homeId, season, meSky.id, Date.now());
  r = await sky.post("/pass/claim", { slot: "p10" });
  check("옷 자리가 다 차면 패스의 시즌 옷을 받지 못한다", r.status === 409 && r.error === "no_closet", r);
  check("받지 못한 칸은 남는다", !JSON.parse(one("SELECT claimed FROM passes WHERE couple_id = ? AND season = ?", homeId, season).claimed).includes("p10"));
  r = await sky.post("/shop/item", { key: "wardrobe" });
  check("옷장을 들이면(12벌) 걸 자리 24벌", r.status === 200 && (await closet()).hangs === 24, (await closet()));
  r = await sky.post("/pass/claim", { slot: "p10" });
  check("자리가 생기면 시즌 옷을 받는다", r.status === 200 && (await closet()).used === 13, { status: r.status, cl: await closet() });
} else console.log("(패스의 시즌 옷은 12·1·2월에만 있어 이번에는 건너뛴다)");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
