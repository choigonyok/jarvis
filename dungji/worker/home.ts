// 둥지 하나의 상태: 시간을 흘려 먼지·화분·어항을 지금 값으로 맞추고, 화면에 보낼 모양을 만든다.

import { fishDef, itemDef, plantDef, tankDef, type ItemDef } from "../shared/catalog";
import type { Engrave, FishItem, HomeView, ItemView, Member, PassView, PeddlerView, PetView, PresentView, Privacy, Trace, Visitor } from "../shared/api";
import { beauty } from "../shared/beauty";
import { funOf, tickCare, type Care, type FunNow } from "../shared/goods";
import { anniversaryOn, nextAnniversary, togetherDays } from "../shared/growth";
import { isOutlook } from "../shared/outlook";
import { placeDef, type Weather } from "../shared/places";
import { MEAL_TABLES } from "../shared/essentials";
import { fridgeOf, mealEventLine, PLATE_MS, platesNow, readFood, readMealTimes, readPlates, settleMeals } from "../shared/meals";
import { boxesOf, roomiest } from "../shared/storage";
import {
  cleanliness,
  DIRT_MAX,
  dirtSlot,
  findSpot,
  fishView,
  fitsFloor,
  fitsWall,
  MESSY_AT,
  plantView,
  spawnDirt,
  tickFish,
  tickPlant,
  tickTank,
  type DirtKind,
  type FishState,
  type Placed,
  type PlantState,
  type TankState,
} from "../shared/rules";
import { newId } from "./util";

export interface CoupleRow {
  id: string;
  slug: string;
  name: string;
  intro: string;
  since: string | null;
  coins: number;
  storage_slots: number;
  /** 처음 가구(서랍장·옷걸이 스탠드)를 놓았는가 */
  kit: number;
  wallpaper: string;
  floor: string;
  themes: string;
  invite_code: string | null;
  listed: number;
  dirt_slot: number;
  visits_total: number;
  active_at: number;
  created_at: number;
  size: number;
  paired_at: number | null;
  privacy: Privacy;
  place: string | null;
  /** 마지막으로 받아 온 날씨(JSON, shared/places.ts 의 Weather) */
  weather: string | null;
  /** 냉장고의 음식 수(food 의 길이와 함께 바꾼다) */
  meals: number;
  /** 냉장고의 음식(JSON Food[], 넣은 차례). NULL 이면 아직 하나하나 적기 전: meals 만큼 언제 샀는지 모르는 도시락 */
  food: string | null;
  /** 아침·점심·저녁을 차리는 시각(JSON, NULL 이면 기본 시각) */
  meal_times: string | null;
  /** 끼니를 어디까지 셌나(0 이면 처음 읽는 때부터) */
  meal_t: number;
  /** 식탁에 차려 둔 접시(JSON Plate[], 사람마다 하나. 예전 모양도 읽는다 - shared/meals.ts 의 readPlates) */
  plates: string | null;
  /** 창밖 풍경(shared/outlook.ts, NULL 이면 하늘만) */
  outlook: string | null;
  /** 즐거움: TV·음악이 켜진 때(ms, 꺼져 있으면 NULL, shared/goods.ts 의 FunNow) */
  tv_at: number | null;
  music_at: number | null;
}

/** 사람의 돌봄 값이 든 줄(care_t 에 잰 값, 아직 잰 적 없으면 들어온 때부터 센다) */
export interface CareRow {
  full: number;
  clean: number;
  mood: number;
  care_t: number;
  created_at: number;
}

export const careOf = (r: CareRow): Care => ({ full: r.full, clean: r.clean, mood: r.mood, t: r.care_t || r.created_at });

/** 그 블라썸의 TV·음악이 켜진 때 */
export const funNow = (c: Pick<CoupleRow, "tv_at" | "music_at">): FunNow => ({ tv: c.tv_at ?? null, music: c.music_at ?? null });

/** 답할 때의 돌봄 값: 지금까지 흐른 만큼 바꾼 값(정수). fun 은 그 블라썸의 TV·음악이 켜진 때. */
export function careNow(r: CareRow, now: number, fun: FunNow) {
  const c = tickCare(careOf(r), now, fun);
  return { full: Math.round(c.full), clean: Math.round(c.clean), mood: Math.round(c.mood) };
}

/**
 * TV·음악이 켜진 때를 방의 물건에 맞춘다(켜고 끄기·넣어 두기·팔기·방 바꾸기 뒤에 부른다): 방에 켜진 TV(음악)가 생기면 그때부터,
 * 다 꺼지면 NULL. 바뀌면 먼저 두 사람의 돌봄 값을 그때까지 옛 상태로 셈해 적는다(즐거움은 켜진 동안의 셈이 다르다).
 */
export async function syncFun(db: D1Database, coupleId: string, t: number) {
  const [home, on] = await db.batch([
    db.prepare("SELECT tv_at, music_at FROM couples WHERE id = ?").bind(coupleId),
    db.prepare("SELECT key FROM items WHERE couple_id = ? AND place = 'room' AND onoff = 1").bind(coupleId),
  ]);
  const old = (home.results as Pick<CoupleRow, "tv_at" | "music_at">[])[0];
  if (!old) return;
  const kinds = new Set((on.results as { key: string }[]).map((r) => funOf(r.key)));
  const next = { tv: kinds.has("tv") ? (old.tv_at ?? t) : null, music: kinds.has("music") ? (old.music_at ?? t) : null };
  if (next.tv === (old.tv_at ?? null) && next.music === (old.music_at ?? null)) return;
  const people = await db.prepare("SELECT id, full, clean, mood, care_t, created_at FROM users WHERE couple_id = ?").bind(coupleId).all<{ id: string } & CareRow>();
  const was = funNow(old);
  await db.batch([
    ...people.results.map((u) => {
      const c = tickCare(careOf(u), t, was);
      return db.prepare("UPDATE users SET full = ?, clean = ?, mood = ?, care_t = ? WHERE id = ? AND care_t = ?").bind(c.full, c.clean, c.mood, t, u.id, u.care_t);
    }),
    db.prepare("UPDATE couples SET tv_at = ?, music_at = ? WHERE id = ? AND tv_at IS ? AND music_at IS ?").bind(next.tv, next.music, coupleId, old.tv_at ?? null, old.music_at ?? null),
  ]);
}

export interface ItemRow {
  id: string;
  couple_id: string;
  key: string;
  place: "room" | "storage";
  x: number;
  y: number;
  /** 돌린 정도(0~3). 칸 이름은 좌우 뒤집기만 있던 때의 것이라 flip 이고, 그때의 0·1 이 지금의 0·1 과 같은 방향이다. */
  flip: number;
  wall: "left" | "right" | null;
  state: string | null;
  stored_at: number | null;
  created_at: number;
  /** 받은 물건: 팔아도 꽃잎이 없다 */
  gift: number;
  /** 꼬리표: 준 사람(우리 둥지의 상대), 그날 */
  from_id: string | null;
  occasion: string | null;
  /** 각인(JSON, shared/api.ts 의 Engrave) */
  engrave: string | null;
  /** 넣어 둔 물건이 든 수납 가구(shared/storage.ts) */
  inside: string | null;
  /** 누르면 켜고 끄는 물건의 켜짐(1 켬, 0 끔, 누른 적 없으면 null, shared/toggles.ts) */
  onoff: number | null;
}

export interface FishRow {
  id: string;
  couple_id: string;
  tank_id: string;
  species: string;
  name: string;
  hunger: number;
  growth: number;
  hungry_at: number | null;
  t: number;
  created_at: number;
}

export interface DirtRow {
  id: string;
  couple_id: string;
  x: number;
  y: number;
  kind: DirtKind;
  created_at: number;
}

export interface HomeState {
  items: ItemRow[];
  fish: FishRow[];
  dirt: DirtRow[];
  /** 둥지에 사는 사람들(들어온 차례): 끼니마다 이 사람들의 접시를 차린다 */
  people: string[];
}

export async function getCouple(db: D1Database, by: { id?: string; slug?: string }) {
  if (by.id) return db.prepare("SELECT * FROM couples WHERE id = ?").bind(by.id).first<CoupleRow>();
  return db.prepare("SELECT * FROM couples WHERE slug = ?").bind(by.slug ?? "").first<CoupleRow>();
}

export async function loadState(db: D1Database, coupleId: string): Promise<HomeState> {
  const [items, fish, dirt, people] = await db.batch([
    db.prepare("SELECT * FROM items WHERE couple_id = ? ORDER BY created_at").bind(coupleId),
    db.prepare("SELECT * FROM fish WHERE couple_id = ? ORDER BY created_at").bind(coupleId),
    db.prepare("SELECT * FROM dirt WHERE couple_id = ? ORDER BY created_at").bind(coupleId),
    db.prepare("SELECT id FROM users WHERE couple_id = ? ORDER BY created_at").bind(coupleId),
  ]);
  return {
    items: items.results as unknown as ItemRow[],
    fish: fish.results as unknown as FishRow[],
    dirt: dirt.results as unknown as DirtRow[],
    people: (people.results as { id: string }[]).map((r) => r.id),
  };
}

export const placed = (items: ItemRow[]): Placed[] =>
  items
    .filter((i) => i.place === "room")
    .map((i) => ({ id: i.id, key: i.key, x: i.x, y: i.y, turn: i.flip, wall: i.wall }));

export const parse = <T>(json: string | null): T => JSON.parse(json ?? "{}") as T;

/** 새로 들어오는 물건이 놓일 곳: 방에 놓을 자리, 아니면 수납 가구 안 */
export type Landing =
  | { place: "room"; x: number; y: number; turn: number; wall: "left" | "right" | null; box: null }
  | { place: "storage"; x: 0; y: 0; turn: 0; wall: null; inside: string | null; box: string | null };

/**
 * 산 물건·받은 선물·패스 보상이 들어갈 곳: 고른 자리(at)가 비어 있으면 거기에, 아니면 방의 빈자리(벽 쪽부터)에,
 * 방이 차면 빈 칸이 가장 많은 수납 가구 안에. 둘 다 없으면 null 이다(부른 쪽이 '자리가 없어요'라고 말한다).
 * overflow 면(주제 집들이 상처럼 거절할 수 없는 것) 칸이 차도 첫 수납 가구에, 수납 가구도 없으면 어느 가구에도 들지 않게 넣는다.
 */
export function landing(
  items: ItemRow[],
  size: number,
  def: ItemDef,
  opts: { at?: { x: number; y: number; turn?: number; wall?: "left" | "right" | null } | null; overflow?: boolean } = {},
): Landing | null {
  const room = placed(items);
  const at = opts.at && Number.isInteger(opts.at.x) && Number.isInteger(opts.at.y) ? opts.at : null;
  const turn = at && Number.isInteger(at.turn) ? (((at.turn ?? 0) % 4) + 4) % 4 : 0;
  if (at && def.kind === "wall" && (at.wall === "left" || at.wall === "right") && fitsWall(room, size, def, at.wall, at.x, undefined))
    return { place: "room", x: at.x, y: 0, turn: 0, wall: at.wall, box: null };
  if (at && def.kind !== "wall" && fitsFloor(room, size, def, at.x, at.y, turn, undefined)) return { place: "room", x: at.x, y: at.y, turn, wall: null, box: null };
  const spot = findSpot(room, size, def);
  if (spot) return { place: "room", ...spot, box: null };
  const box = roomiest(items);
  const first = box ?? (opts.overflow ? (boxesOf(items)[0] ?? null) : null);
  if (first) return { place: "storage", x: 0, y: 0, turn: 0, wall: null, inside: first.id, box: itemDef(first.key)?.name ?? null };
  return opts.overflow ? { place: "storage", x: 0, y: 0, turn: 0, wall: null, inside: null, box: null } : null;
}

/** 방에도 수납 가구에도 자리가 없을 때 */
export const NO_SPACE = "방에도 수납 가구에도 빈자리가 없어요. 물건을 팔거나 수납 가구를 들여 주세요.";

/** 이만큼 지나지 않았으면 다시 쓰지 않는다(읽을 때마다 쓰지 않게). */
const TICK_MIN = 60_000;

/**
 * now 까지 시간을 흘린다: 새 먼지, 방에 놓인 화분의 물·자람, 어항의 맑기와 물고기.
 * 넣어 둔 것은 멈춰 있다. 쓰기는 조건부라 다른 요청이 먼저 바꿨으면 그쪽을 남긴다.
 */
export async function tick(db: D1Database, couple: CoupleRow, now: number): Promise<HomeState> {
  const state = await loadState(db, couple.id);
  const stmts: D1PreparedStatement[] = [];

  const slot = dirtSlot(now);
  if (slot > couple.dirt_slot) {
    const spawned = spawnDirt(couple.id, couple.dirt_slot, now, state.dirt, placed(state.items), couple.size);
    stmts.push(
      db.prepare("UPDATE couples SET dirt_slot = ? WHERE id = ? AND dirt_slot < ?").bind(slot, couple.id, slot),
    );
    for (const s of spawned) {
      stmts.push(
        db
          .prepare("INSERT OR IGNORE INTO dirt (id, couple_id, x, y, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(s.id, couple.id, s.x, s.y, s.kind, now),
      );
      if (!state.dirt.some((d) => d.id === s.id))
        state.dirt.push({ ...s, couple_id: couple.id, created_at: now });
    }
    couple.dirt_slot = slot;
  }

  const messy = state.dirt.length >= MESSY_AT;
  for (const item of state.items) {
    if (item.place !== "room") continue;
    const def = itemDef(item.key);
    if (def?.kind === "plant") {
      const pdef = plantDef(item.key)!;
      const before = parse<PlantState>(item.state);
      if (now - before.t < TICK_MIN) continue;
      const next = JSON.stringify(tickPlant(pdef, before, now, messy));
      stmts.push(db.prepare("UPDATE items SET state = ? WHERE id = ? AND state = ?").bind(next, item.id, item.state));
      item.state = next;
    } else if (def?.kind === "tank") {
      const before = parse<TankState>(item.state);
      if (now - before.t < TICK_MIN) continue;
      for (const f of state.fish) {
        if (f.tank_id !== item.id) continue;
        const next = tickFish(fishState(f), before, now);
        stmts.push(
          db
            .prepare("UPDATE fish SET hunger = ?, growth = ?, hungry_at = ?, t = ? WHERE id = ? AND t = ?")
            .bind(next.hunger, next.growth, next.hungryAt, next.t, f.id, f.t),
        );
        Object.assign(f, { hunger: next.hunger, growth: next.growth, hungry_at: next.hungryAt, t: next.t });
      }
      const next = JSON.stringify(tickTank(before, now));
      stmts.push(db.prepare("UPDATE items SET state = ? WHERE id = ? AND state = ?").bind(next, item.id, item.state));
      item.state = next;
    }
  }

  stmts.push(...mealStmts(db, couple, state, now));

  if (stmts.length) await db.batch(stmts);
  return state;
}

/**
 * 끼니를 now 까지 흘리는 쓰기(shared/meals.ts 의 settleMeals): 차릴 때가 된 끼니마다 사는 사람 수만큼 접시를 놓고(방에 식탁이
 * 없으면 차리지 않는다), 한 시간이 지난 접시는 냉장고로 넣거나 버린다. 치운 것은 연대기 한 줄로 남긴다.
 * 냉장고에 넣은 접시는 음식 목록(couples.food)에 남은 끼니로 하나씩 들어간다. 다른 요청이 먼저 흘렸거나 냉장고에서 꺼냈으면
 * (meal_t·접시·음식이 바뀌었으면) 그쪽을 남긴다.
 */
function mealStmts(db: D1Database, couple: CoupleRow, state: HomeState, now: number): D1PreparedStatement[] {
  const from = couple.meal_t || now;
  const table = state.items.some((i) => i.place === "room" && MEAL_TABLES.includes(i.key));
  const before = readPlates(couple.plates);
  const food0 = readFood(couple.food, couple.meals);
  const { state: next, events } = settleMeals({ t: from, plates: before, food: food0 }, readMealTimes(couple.meal_times), table ? state.people : [], fridgeOf(state.items), now);
  const plates = next.plates.length ? JSON.stringify(next.plates) : null;
  const food = JSON.stringify(next.food);
  if (next.t === couple.meal_t && plates === couple.plates && food === couple.food) return [];
  const stmts = [
    db
      .prepare("UPDATE couples SET meal_t = ?, plates = ?, food = ?, meals = ? WHERE id = ? AND meal_t = ? AND plates IS ? AND food IS ?")
      .bind(next.t, plates, food, next.food.length, couple.id, couple.meal_t, couple.plates, couple.food),
  ];
  const line = mealEventLine(events);
  if (line) {
    const at = events[events.length - 1].at;
    stmts.push(
      db
        .prepare("INSERT INTO chronicle (id, couple_id, kind, title, room, at) SELECT ?, ?, 'meal', ?, NULL, ? WHERE changes() > 0")
        .bind(newId(), couple.id, line, at),
    );
  }
  couple.meal_t = next.t;
  couple.plates = plates;
  couple.food = food;
  couple.meals = next.food.length;
  return stmts;
}

/** 지금 식탁에 남은 접시(화면에 보낼 모양): 사람마다 무엇이 올랐고 언제 치우나 */
export function platesView(couple: CoupleRow, now: number): HomeView["plates"] {
  return platesNow(readPlates(couple.plates), now).map((p) => ({ who: p.who, food: p.food, at: p.at, until: p.at + PLATE_MS, ...(p.set ? { set: true } : {}) }));
}

export const fishState = (f: FishRow): FishState => ({
  hunger: f.hunger,
  growth: f.growth,
  hungryAt: f.hungry_at,
  t: f.t,
});

/** 각인 JSON 을 읽는다(모르는 값은 버린다) */
export function readEngrave(raw: string | null): Engrave | undefined {
  if (!raw) return undefined;
  try {
    const v = JSON.parse(raw) as Engrave;
    const out: Engrave = {};
    if (typeof v.text === "string") out.text = v.text;
    if (typeof v.date === "string") out.date = v.date;
    if (typeof v.label === "string") out.label = v.label;
    return out;
  } catch {
    return undefined;
  }
}

function itemView(item: ItemRow, fish: FishRow[], now: number, names: Record<string, string>): ItemView {
  const def = itemDef(item.key);
  const view: ItemView = {
    id: item.id,
    key: item.key,
    place: item.place,
    x: item.x,
    y: item.y,
    turn: item.flip,
    wall: item.wall,
  };
  if (item.place === "storage") view.inside = item.inside;
  if (item.onoff === 0 || item.onoff === 1) view.on = item.onoff;
  if (item.from_id) view.tag = { from: names[item.from_id] ?? "상대", occasion: item.occasion };
  const engrave = readEngrave(item.engrave);
  if (engrave) view.engrave = engrave;
  if (def?.kind === "plant") {
    // 넣어 둔 화분은 멈춘 그대로 보인다.
    const s = parse<PlantState>(item.state);
    view.plant = plantView(plantDef(item.key)!, s, item.place === "room" ? now : s.t);
  } else if (def?.kind === "tank") {
    const tank = parse<TankState>(item.state);
    const at = item.place === "room" ? now : tank.t;
    view.tank = {
      clarity: Math.round(tank.clarity),
      capacity: tankDef(item.key)!.capacity,
      fish: fish
        .filter((f) => f.tank_id === item.id)
        .map(
          (f): FishItem => ({
            id: f.id,
            species: fishDef(f.species) ? f.species : "fish_gold",
            name: f.name,
            ...fishView(fishState(f), tank, at),
          }),
        ),
    };
  }
  return view;
}

export interface ViewExtras {
  owner: boolean;
  members: Member[];
  visits: { today: number; recent: Visitor[] };
  helpLeft?: number;
  traces: Trace[];
  hearts: { today: number; mine: boolean };
  /** 사진을 넣은 액자와 그 판 */
  photos: { item_id: string; at: number }[];
  /** 주인에게만: 열지 않은 선물 */
  gifts?: number;
  presents: PresentView[];
  pets: PetView[];
  stars?: number;
  unlocks?: string[];
  pass?: PassView;
  peddler?: PeddlerView | null;
  birthdays?: Record<string, string | null>;
  payments?: boolean;
  firsts?: HomeView["firsts"];
  /** 내가 꽃잎 내역을 본 뒤로 행복도로 받은 꽃잎 */
  petalNew?: number;
}

/** 저장해 둔 날씨: 동네가 바뀌었으면 버린다. */
export function weatherOf(couple: CoupleRow): (Weather & { place: string }) | null {
  const place = placeDef(couple.place);
  if (!place || !couple.weather) return null;
  try {
    const w = JSON.parse(couple.weather) as Weather & { key?: string };
    return w.key === place.key ? { sky: w.sky, temp: w.temp, at: w.at, place: place.name } : null;
  } catch {
    return null;
  }
}

export function homeView(couple: CoupleRow, state: HomeState, now: number, extra: ViewExtras): HomeView {
  const items = state.items
    .filter((i) => extra.owner || i.place === "room")
    .sort((a, b) => (a.stored_at ?? 0) - (b.stored_at ?? 0))
    .map((i) => itemView(i, state.fish, now, Object.fromEntries(extra.members.map((m) => [m.id, m.name]))));
  const today = new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
  const anniv = anniversaryOn(couple.since, today);
  const next = nextAnniversary(couple.since, today);
  const roomViews = items.filter((i) => i.place === "room");
  const w = weatherOf(couple);
  const view: HomeView = {
    id: couple.id,
    slug: couple.slug,
    name: couple.name,
    intro: couple.intro,
    since: couple.since,
    size: couple.size,
    together: togetherDays(couple.paired_at, now),
    anniversary: anniv?.label ?? null,
    nextAnniversary: next ? { label: next.label, day: next.day, inDays: next.inDays } : null,
    beauty: beauty(roomViews, couple.size, state.dirt.length).score,
    weather: w ? { sky: w.sky, temp: w.temp, place: w.place } : null,
    traces: extra.traces,
    hearts: extra.hearts,
    photos: Object.fromEntries(extra.photos.filter((p) => roomViews.some((i) => i.id === p.item_id) || extra.owner).map((p) => [p.item_id, extra.owner ? p.at : null])),
    wallpaper: couple.wallpaper,
    floor: couple.floor,
    outlook: isOutlook(couple.outlook) ? couple.outlook : null,
    fun: funNow(couple),
    members: extra.members,
    cleanliness: cleanliness(state.dirt.length),
    dirt: state.dirt.map((d) => ({ id: d.id, x: d.x, y: d.y, kind: d.kind })),
    items,
    visits: { today: extra.visits.today, total: couple.visits_total, recent: extra.visits.recent },
    owner: extra.owner,
    presents: extra.presents,
    pets: extra.pets,
    plates: platesView(couple, now),
  };
  if (extra.owner) {
    view.coins = couple.coins;
    view.themes = JSON.parse(couple.themes) as string[];
    view.invite = extra.members.length < 2 ? couple.invite_code : null;
    view.listed = Boolean(couple.listed);
    view.privacy = couple.privacy;
    view.place = couple.place;
    view.gifts = extra.gifts ?? 0;
    view.stars = extra.stars ?? 0;
    view.unlocks = extra.unlocks ?? [];
    if (extra.pass) view.pass = extra.pass;
    view.peddler = extra.peddler ?? null;
    view.birthdays = extra.birthdays ?? {};
    view.payments = Boolean(extra.payments);
    view.food = readFood(couple.food, couple.meals);
    view.meals = view.food.length;
    view.fridge = fridgeOf(state.items);
    view.mealTimes = readMealTimes(couple.meal_times);
    if (extra.petalNew) view.petalNew = extra.petalNew;
    if (extra.firsts) view.firsts = extra.firsts;
  } else {
    view.helpLeft = extra.helpLeft ?? 0;
  }
  return view;
}

/** 이웃 목록에서 쓰는 어림 청결도: 마지막으로 센 먼지에 그 뒤로 생겼을 먼지를 더한다. */
export function estimateClean(spots: number, lastSlot: number, now: number) {
  const more = Math.max(0, dirtSlot(now) - lastSlot);
  return cleanliness(Math.min(DIRT_MAX, spots + more));
}
