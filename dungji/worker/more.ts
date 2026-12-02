// 볼 사람·갖고 싶은 것·사는 길·남는 것의 API: 별, 생일, 찜, 포장 선물 풀기, 둥지가 가진 것(몸짓·네컷·동물 옷),
// 각인, 방 통째로 저장, 시즌 패스, 날씨 장수, 함께 키우는 동물, 위젯, 주제 집들이. 그리고 아침 9시에 도는 찜 알림과
// 지난주 집들이 정산. index.ts 의 공통 도우미(Helpers)를 받아 같은 규칙으로 쓴다.

import type { Context, Hono } from "hono";
import { itemDef, plantDef } from "../shared/catalog";
import type { ContestEntryView, ContestView, Engrave, RoomSet, RoomSnapshot, StarsView, WidgetView, Wishes } from "../shared/api";
import {
  boothDef,
  CONTEST_PRIZES,
  daysToBirthday,
  elo,
  goodOf,
  isBirthday,
  applyCare,
  MAX_PETS,
  MEALS,
  monthOf,
  motionDef,
  PASS_FREE,
  PASS_LEVELS,
  PASS_PREMIUM,
  PASS_STARS,
  PASS_XP,
  passLevel,
  passSlot,
  petDef,
  petWearDef,
  type CareAct,
  seasonGoods,
  seasonKey,
  STAR_PACKS,
  tagLine,
  themeOf,
  tickCare,
  VOTE_FEATHERS,
  VOTE_PAID_PER_DAY,
  weekKey,
  weekLastDay,
} from "../shared/goods";
import { anniversaryOn, nextAnniversary, togetherDays } from "../shared/growth";
import { charArt, readLook, wearDef } from "../shared/look";
import { UNNAMED } from "../shared/news";
import { dayKey, fitsFloor, fitsWall, newPlant, type Placed, type TankState } from "../shared/rules";
import { ESSENTIALS, lastEssentialText, MEAL_TABLES } from "../shared/essentials";
import { boxesOf, closetFits, closetOf, holdsOf, insideOf, isGarment } from "../shared/storage";
import { foodName, fridgeOf, pickFood, plateName, platesNow, readFood, readPlates, type Food, type Plate } from "../shared/meals";
import { careOf, funNow, getCouple, landing, NO_SPACE, syncFun, tick, type CareRow, type CoupleRow, type ItemRow, type Landing } from "./home";
import { insideJarvis } from "./auth";
import type { AppEnv, Env, Helpers } from "./index";
import { payMode } from "./paymode";
import { tellOne } from "./push";
import { fail, josa, newId, text } from "./util";
import { channelOf } from "./webpush";

type C = Context<AppEnv>;

/** 별을 더하거나 뺀다(사람마다, 내역과 함께). 모자라면 CHECK 에 막혀 write 가 '별이 모자라요'로 바꾼다. */
export function starStmts(db: D1Database, userId: string, delta: number, reason: string, t: number) {
  return [
    db.prepare("UPDATE users SET stars = stars + ? WHERE id = ?").bind(delta, userId),
    db.prepare("INSERT INTO star_ledger (user_id, delta, reason, at) VALUES (?, ?, ?, ?)").bind(userId, delta, reason, t),
  ];
}

/**
 * 새로 들어오는 물건 한 줄: 방의 빈자리에, 방이 차면 수납 가구 안에(worker/home.ts 의 landing). 둘 다 없으면
 * '자리가 없어요'로 멈춘다. overflow 면(주제 집들이 상처럼 거절할 수 없는 것) 칸이 차도 넣는다.
 */
async function newItemStmt(
  db: D1Database,
  couple: CoupleRow,
  key: string,
  t: number,
  opts: { at?: { x: number; y: number }; from?: string | null; occasion?: string | null; engrave?: Engrave | null; overflow?: boolean } = {},
) {
  const def = itemDef(key)!;
  const state = await tick(db, couple, t);
  const where: Landing | null = landing(state.items, couple.size, def, { at: opts.at ?? null, overflow: opts.overflow });
  if (!where) fail(409, "no_space", NO_SPACE);
  const itemState = def.kind === "plant" ? newPlant(t, plantDef(def.key)!) : def.kind === "tank" ? ({ clarity: 100, t } satisfies TankState) : null;
  const id = newId();
  return {
    id,
    where,
    stmts: [
      db
        .prepare(
          `INSERT INTO items (id, couple_id, key, place, x, y, flip, wall, state, stored_at, created_at, from_id, occasion, engrave, inside)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          couple.id,
          def.key,
          where.place,
          where.x,
          where.y,
          where.turn,
          where.wall,
          itemState ? JSON.stringify(itemState) : null,
          where.place === "storage" ? t : null,
          t,
          opts.from ?? null,
          opts.occasion ?? null,
          opts.engrave ? JSON.stringify(opts.engrave) : null,
          where.place === "storage" ? where.inside : null,
        ),
      db.prepare("INSERT OR IGNORE INTO collected (couple_id, key, at) VALUES (?, ?, ?)").bind(couple.id, def.key, t),
    ],
  };
}

const subj = (word: string) => josa(word, "이", "가");

export function mountMore(app: Hono<AppEnv>, h: Helpers) {
  // ── 별 ──────────────────────────────────────────────────────

  app.get("/stars", async (c) => {
    const user = h.requireUser(c);
    const db = c.env.DB;
    const [me, rows] = await db.batch([
      db.prepare("SELECT stars FROM users WHERE id = ?").bind(user.id),
      db.prepare("SELECT delta, reason, at FROM star_ledger WHERE user_id = ? ORDER BY at DESC, id DESC LIMIT 30").bind(user.id),
    ]);
    const mode = payMode(c.env, user.couple_id);
    const view: StarsView = {
      stars: (me.results[0] as { stars: number } | undefined)?.stars ?? 0,
      packs: STAR_PACKS,
      history: rows.results as StarsView["history"],
      payments: mode !== null,
      test: mode?.test ?? false,
      via: mode?.via ?? null,
    };
    return c.json({ stars: view });
  });

  // 충전(주문·결제·그만두기)은 worker/pay.ts

  /** 운영자가 별을 넣어 준다(머리글 x-admin 이 ADMIN_SECRET 과 같을 때만): 결제 오류 보상, 시험 */
  app.post("/admin/stars", async (c) => {
    const secret = c.env.ADMIN_SECRET;
    if (!secret || c.req.header("x-admin") !== secret) fail(404, "not_found", "그런 주소가 없어요.");
    const b = await h.body<{ login: string; stars: number; reason: string }>(c);
    const n = Number(b.stars);
    if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 10_000) fail(400, "bad_input", "별 수가 맞지 않아요.");
    const u = await c.env.DB.prepare("SELECT id FROM users WHERE login = ?").bind(String(b.login ?? "")).first<{ id: string }>();
    if (!u) fail(404, "no_user", "그런 사람이 없어요.");
    await h.write(c.env.DB, starStmts(c.env.DB, u.id, n, text(b.reason ?? "운영자가 넣은 별", "까닭", 1, 30), h.now()));
    return c.json({ ok: true });
  });

  // ── 생일 ────────────────────────────────────────────────────

  app.put("/me/birthday", async (c) => {
    const user = h.requireUser(c);
    const b = await h.body<{ birthday: string | null }>(c);
    if (b.birthday !== null && !isBirthday(b.birthday)) fail(400, "bad_input", "생일은 월과 날로 적어 주세요.");
    await c.env.DB.prepare("UPDATE users SET birthday = ? WHERE id = ?").bind(b.birthday ?? null, user.id).run();
    return c.json({ me: await h.meOf(c.env.DB, user.id, insideJarvis(c)) });
  });

  // ── 찜 ──────────────────────────────────────────────────────

  async function wishes(db: D1Database, userId: string, coupleId: string): Promise<Wishes> {
    const partner = await db.prepare("SELECT id, name FROM users WHERE couple_id = ? AND id <> ?").bind(coupleId, userId).first<{ id: string; name: string }>();
    const [mine, theirs] = await db.batch([
      db.prepare("SELECT key FROM wishes WHERE user_id = ? ORDER BY at DESC").bind(userId),
      db.prepare("SELECT key FROM wishes WHERE user_id = ? ORDER BY at DESC").bind(partner?.id ?? ""),
    ]);
    const keys = (r: D1Result) => (r.results as { key: string }[]).map((x) => x.key).filter((k) => goodOf(k));
    return { mine: keys(mine), partner: keys(theirs), partnerName: partner?.name ?? null };
  }

  app.get("/wishes", async (c) => {
    const user = h.requireUser(c);
    return c.json({ wishes: await wishes(c.env.DB, user.id, user.couple_id) });
  });

  app.put("/wishes/:key", async (c) => {
    const user = h.requireUser(c);
    const key = c.req.param("key");
    const g = goodOf(key);
    if (!g || g.free) fail(404, "no_item", "찜할 수 없는 것이에요.");
    const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM wishes WHERE user_id = ?").bind(user.id).first<{ n: number }>();
    if ((n?.n ?? 0) >= 60) fail(409, "too_many", "찜은 60개까지예요. 하나를 빼고 다시 찜해 주세요.");
    await c.env.DB.prepare("INSERT OR IGNORE INTO wishes (user_id, key, at) VALUES (?, ?, ?)").bind(user.id, key, h.now()).run();
    return c.json({ wishes: await wishes(c.env.DB, user.id, user.couple_id) });
  });

  app.delete("/wishes/:key", async (c) => {
    const user = h.requireUser(c);
    await c.env.DB.prepare("DELETE FROM wishes WHERE user_id = ? AND key = ?").bind(user.id, c.req.param("key")).run();
    return c.json({ wishes: await wishes(c.env.DB, user.id, user.couple_id) });
  });

  // ── 포장 선물 풀기 ──────────────────────────────────────────

  app.post("/presents/:id/open", async (c) => {
    const { user, couple } = await h.myHome(c);
    const db = c.env.DB;
    const p = await db
      .prepare("SELECT * FROM presents WHERE id = ? AND couple_id = ? AND opened_at IS NULL")
      .bind(c.req.param("id"), couple.id)
      .first<{ id: string; from_id: string; to_id: string; kind: "item" | "wear" | "unlock"; key: string; note: string; occasion: string | null; x: number; y: number }>();
    if (!p) fail(404, "no_present", "그 선물 상자가 없어요.");
    if (p.to_id !== user.id) fail(403, "not_yours", "상대가 풀 선물이에요. 상대가 들어오면 같이 봐요.");
    const t = h.now();
    const from = (await db.prepare("SELECT name FROM users WHERE id = ?").bind(p.from_id).first<{ name: string }>())?.name ?? "상대";
    const g = goodOf(p.key);
    const name = g?.name ?? "선물";
    const stmts: D1PreparedStatement[] = [db.prepare("UPDATE presents SET opened_at = ? WHERE id = ? AND opened_at IS NULL").bind(t, p.id)];
    let where: "room" | "storage" | "wardrobe" | "unlock" = "unlock";
    let box: string | null = null;
    if (p.kind === "item" && itemDef(p.key)) {
      const def = itemDef(p.key)!;
      const made = await newItemStmt(db, couple, p.key, t, {
        at: { x: p.x, y: p.y },
        from: p.from_id,
        occasion: p.occasion,
        engrave: def.engrave ? h.firstEngrave(def.engrave, couple, t) : null,
      });
      stmts.push(...made.stmts);
      where = made.where.place;
      box = made.where.box;
    } else if (p.kind === "wear" && wearDef(p.key)) {
      stmts.push(db.prepare("INSERT OR IGNORE INTO wears (user_id, key, from_id, at, occasion) VALUES (?, ?, ?, ?, ?)").bind(user.id, p.key, p.from_id, t, p.occasion));
      where = "wardrobe";
    } else {
      stmts.push(db.prepare("INSERT OR IGNORE INTO unlocks (couple_id, key, by_id, at) VALUES (?, ?, ?, ?)").bind(couple.id, p.key, p.from_id, t));
    }
    stmts.push(
      h.chronicleStmt(db, couple.id, "present", `${subj(from)} ${p.occasion ? `${p.occasion}에 ` : ""}준 ${josa(name, "을", "를")} 풀었어요`, null, t),
      h.passXp(db, couple.id, PASS_XP.present, t),
    );
    const r = await h.write(db, stmts);
    h.mustChange(r[0]);
    h.notify(c, couple.id, "home", [{ k: "unwrap", name }]);
    const placeLine = where === "room" ? "방에 놓았어요" : where === "storage" ? `${box ?? "수납 가구"}에 넣었어요` : where === "wardrobe" ? "옷장에 넣었어요" : "이제 둘이 쓸 수 있어요";
    return h.respondHome(c, couple.id, [], undefined, {
      opened: { key: p.key, name, from, occasion: p.occasion, note: p.note, tag: tagLine(from, p.occasion), where: placeLine },
    });
  });

  // ── 둥지가 가진 것: 커플 몸짓, 네컷 꾸밈, 동물 옷 ──────────

  app.post("/shop/unlock", async (c) => {
    const { user, couple } = await h.myHome(c);
    const b = await h.body<{ key: string; for: "me" | "partner"; note: string }>(c);
    const key = String(b.key ?? "");
    const motion = motionDef(key);
    const booth = boothDef(key);
    const petWear = petWearDef(key);
    if (!motion && !(booth && booth.price > 0) && !petWear) fail(404, "no_item", "그런 것은 팔지 않아요.");
    const name = motion?.name ?? (booth ? `네컷 ${booth.name}` : `동물 ${petWear!.name}`);
    const price = { feathers: motion ? 0 : (booth?.price ?? petWear!.price), stars: motion?.stars ?? 0 };
    const db = c.env.DB;
    const owned = await db.prepare("SELECT 1 FROM unlocks WHERE couple_id = ? AND key = ?").bind(couple.id, key).first();
    const boxed = await db.prepare("SELECT 1 FROM presents WHERE couple_id = ? AND key = ? AND opened_at IS NULL").bind(couple.id, key).first();
    if (owned || boxed) fail(409, "owned", "이미 블라썸에 있어요.");
    if (b.for === "partner") return h.giftItem(c, user, couple, { kind: "unlock", key, name, ...price }, b.note);
    await h.mustAfford(db, user, couple, price.feathers, price.stars);
    const t = h.now();
    await h.write(db, [
      ...(price.stars ? starStmts(db, user.id, -price.stars, `${name} 사기`, t) : h.coinStmts(db, couple.id, -price.feathers, `${name} 사기`, user.id, t)),
      db.prepare("INSERT INTO unlocks (couple_id, key, by_id, at) VALUES (?, ?, ?, ?)").bind(couple.id, key, user.id, t),
    ]);
    h.notify(c, couple.id, "home", [{ k: "unlock", name }]);
    return h.respondHome(c, couple.id, [{ delta: -price.feathers, reason: `${josa(name, "을", "를")} 샀어요` }]);
  });

  // ── 각인 ────────────────────────────────────────────────────

  app.patch("/items/:id/engrave", async (c) => {
    const { couple, item } = await h.myItem(c, c.req.param("id"));
    const def = itemDef(item.key);
    if (!def?.engrave) fail(409, "no_engrave", "새길 수 없는 물건이에요.");
    const b = await h.body<Engrave>(c);
    let engrave: Engrave;
    if (def.engrave === "text") engrave = { text: text(b.text, "새길 글자", 1, 8) };
    else {
      if (typeof b.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || Number.isNaN(Date.parse(`${b.date}T00:00:00Z`)))
        fail(400, "bad_input", "날짜를 골라 주세요.");
      engrave = { date: b.date, label: text(b.label ?? "", "이름", 1, 8) };
    }
    await c.env.DB.prepare("UPDATE items SET engrave = ? WHERE id = ? AND couple_id = ?").bind(JSON.stringify(engrave), item.id, couple.id).run();
    h.notify(c, couple.id, "home", [{ k: "decorate" }]);
    return h.respondHome(c, couple.id);
  });

  // ── 방 통째로 저장하기 ──────────────────────────────────────

  type SetData = { wallpaper: string; floor: string; items: { id: string; key: string; x: number; y: number; turn: number; wall: "left" | "right" | null }[] };

  async function roomSets(db: D1Database, couple: CoupleRow): Promise<RoomSet[]> {
    const [rows, items] = await db.batch([
      db.prepare("SELECT id, name, data, at FROM room_sets WHERE couple_id = ? ORDER BY at DESC").bind(couple.id),
      db.prepare("SELECT id FROM items WHERE couple_id = ?").bind(couple.id),
    ]);
    const have = new Set((items.results as { id: string }[]).map((r) => r.id));
    return (rows.results as { id: string; name: string; data: string; at: number }[]).map((r) => {
      const d = JSON.parse(r.data) as SetData;
      const kept = d.items.filter((i) => have.has(i.id));
      const room: RoomSnapshot = { size: couple.size, wallpaper: d.wallpaper, floor: d.floor, items: kept.map(({ key, x, y, turn, wall }) => ({ key, x, y, turn, wall })) };
      return { id: r.id, name: r.name, at: r.at, room, missing: d.items.length - kept.length };
    });
  }

  app.get("/rooms/sets", async (c) => {
    const { couple } = await h.myHome(c);
    return c.json({ sets: await roomSets(c.env.DB, couple) });
  });

  app.post("/rooms/sets", async (c) => {
    const { couple } = await h.myHome(c);
    const b = await h.body<{ name: string }>(c);
    const name = text(b.name, "이름", 1, 12);
    const db = c.env.DB;
    const n = await db.prepare("SELECT COUNT(*) AS n FROM room_sets WHERE couple_id = ?").bind(couple.id).first<{ n: number }>();
    if ((n?.n ?? 0) >= 12) fail(409, "too_many", "방은 열두 벌까지 저장해요. 하나를 지우고 저장해 주세요.");
    const t = h.now();
    const state = await tick(db, couple, t);
    const data: SetData = {
      wallpaper: couple.wallpaper,
      floor: couple.floor,
      items: state.items.filter((i) => i.place === "room").map((i) => ({ id: i.id, key: i.key, x: i.x, y: i.y, turn: i.flip, wall: i.wall })),
    };
    await db.prepare("INSERT INTO room_sets (id, couple_id, name, data, at) VALUES (?, ?, ?, ?, ?)").bind(newId(), couple.id, name, JSON.stringify(data), t).run();
    return c.json({ sets: await roomSets(db, couple) });
  });

  /**
   * 저장한 방으로 바꾼다: 그 방에 있던 물건은 그 자리로, 나머지는 바뀐 방에 남는 수납 가구 안으로(빈 칸만큼).
   * 칸이 모자라거나, 물건이 든 수납 가구가 방에서 빠지게 되면 바꾸지 않고 그렇다고 말한다.
   */
  app.post("/rooms/sets/:id/apply", async (c) => {
    const { couple } = await h.myHome(c);
    const db = c.env.DB;
    const row = await db.prepare("SELECT name, data FROM room_sets WHERE id = ? AND couple_id = ?").bind(c.req.param("id"), couple.id).first<{ name: string; data: string }>();
    if (!row) fail(404, "no_set", "저장한 방이 없어요.");
    const d = JSON.parse(row.data) as SetData;
    const t = h.now();
    const state = await tick(db, couple, t);
    const want = new Map(d.items.filter((i) => state.items.some((x) => x.id === i.id)).map((i) => [i.id, i]));
    // 필수 가구(shared/essentials.ts): 저장한 방에 그 종류가 없으면 지금 방의 것을 그 자리에 그대로 둔다. 저장한 방의 물건과
    // 겹치면 맞추지 못한다(그 종류가 방에서 빠지니).
    const setRoom: Placed[] = [...want.values()].map((i) => ({ id: i.id, key: i.key, x: i.x, y: i.y, turn: i.turn, wall: i.wall }));
    for (const e of ESSENTIALS) {
      if (setRoom.some((p) => e.is(p.key))) continue;
      const cur = state.items.find((i) => i.place === "room" && e.is(i.key));
      if (!cur) continue;
      const def = itemDef(cur.key)!;
      const fits = cur.wall ? fitsWall(setRoom, couple.size, def, cur.wall, cur.x) : fitsFloor(setRoom, couple.size, def, cur.x, cur.y, cur.flip);
      if (!fits) fail(409, "essential", `'${row.name}'에는 ${josa(e.name, "이", "가")} 없고, 지금 ${e.name} 자리에 다른 물건이 와요. ${lastEssentialText(e)}`);
      const keep = { id: cur.id, key: cur.key, x: cur.x, y: cur.y, turn: cur.flip, wall: cur.wall };
      setRoom.push(keep);
      want.set(cur.id, keep);
    }
    const themes = JSON.parse(couple.themes) as string[];
    const stmts: D1PreparedStatement[] = [];
    // 바뀐 방에 남는 수납 가구와 그 빈 칸(안에 든 물건 중 방으로 나오는 것은 칸을 비운다)
    const after = state.items.map((i) => (want.has(i.id) ? { ...i, place: "room" as const, inside: null } : i));
    const boxes = boxesOf(after.filter((i) => want.has(i.id) || i.place === "storage")).map((b) => ({ ...b, free: b.holds - b.used }));
    for (const it of state.items) {
      if (want.has(it.id) || it.place !== "room") continue;
      if (holdsOf(it.key) > 0 && insideOf(state.items, it.id).some((x) => !want.has(x.id)))
        fail(409, "not_empty", `${josa(itemDef(it.key)!.name, "이", "가")} 방에서 빠져요. 안에 든 물건을 먼저 꺼내 주세요.`);
    }
    // 바뀐 방의 옷 가구가 지금 가진 옷을 다 걸 수 있어야 한다
    const closet = await h.closetFor(db, couple.id);
    const hangsAfter = closetOf(state.items.filter((i) => want.has(i.id)).map((i) => ({ key: i.key, place: "room" as const })));
    if (closet.used > Math.max(hangsAfter, 0) && hangsAfter < closet.hangs)
      fail(409, "closet_in_use", `바뀐 방에는 옷 ${closet.used}벌을 걸 자리가 모자라요(옷 가구 ${hangsAfter}벌). 옷장·행거·옷걸이 스탠드를 그 방에 두고 저장해 주세요.`);
    for (const it of state.items) {
      const w = want.get(it.id);
      if (w) stmts.push(db.prepare("UPDATE items SET place = 'room', x = ?, y = ?, flip = ?, wall = ?, stored_at = NULL, inside = NULL WHERE id = ?").bind(w.x, w.y, w.turn, w.wall, it.id));
      else if (it.place === "room") {
        const box = boxes.find((b) => b.free > 0 && b.id !== it.id);
        if (!box) fail(409, "no_space", "바뀐 방에 넣어 둘 칸이 모자라요. 수납 가구를 더 두거나 물건을 팔아 주세요.");
        box.free--;
        stmts.push(db.prepare("UPDATE items SET place = 'storage', inside = ?, stored_at = ? WHERE id = ?").bind(box.id, t, it.id));
      }
    }
    if (themes.includes(d.wallpaper) && themes.includes(d.floor))
      stmts.push(db.prepare("UPDATE couples SET wallpaper = ?, floor = ? WHERE id = ?").bind(d.wallpaper, d.floor, couple.id));
    if (stmts.length) await h.write(db, stmts);
    // 방이 바뀌며 켜 둔 TV·음악이 빠지거나 들어오면 즐거움의 켜진 때도 맞춘다
    await syncFun(db, couple.id, t);
    h.notify(c, couple.id, "home", [{ k: "roomset", name: row.name }]);
    return h.respondHome(c, couple.id, [{ delta: 0, reason: `방을 '${row.name}'에 맞췄어요` }]);
  });

  app.delete("/rooms/sets/:id", async (c) => {
    const { couple } = await h.myHome(c);
    await c.env.DB.prepare("DELETE FROM room_sets WHERE id = ? AND couple_id = ?").bind(c.req.param("id"), couple.id).run();
    return c.json({ sets: await roomSets(c.env.DB, couple) });
  });

  // ── 시즌 패스 ───────────────────────────────────────────────

  /** 한 사람이 별로 열면 둘 다: 이미 연 둥지면 별을 빼지 않는다(한 묶음 안에서 조건으로). */
  app.post("/pass/premium", async (c) => {
    const { user, couple } = await h.myHome(c);
    const db = c.env.DB;
    const t = h.now();
    const season = seasonKey(t);
    const row = await db.prepare("SELECT premium_by FROM passes WHERE couple_id = ? AND season = ?").bind(couple.id, season).first<{ premium_by: string | null }>();
    if (row?.premium_by) fail(409, "owned", "이달의 패스는 이미 열려 있어요.");
    await h.mustAfford(db, user, couple, 0, PASS_STARS);
    const r = await h.write(db, [
      db.prepare("INSERT OR IGNORE INTO passes (couple_id, season) VALUES (?, ?)").bind(couple.id, season),
      db
        .prepare(
          `UPDATE users SET stars = stars - ? WHERE id = ? AND stars >= ?
           AND NOT EXISTS (SELECT 1 FROM passes WHERE couple_id = ? AND season = ? AND premium_by IS NOT NULL)`,
        )
        .bind(PASS_STARS, user.id, PASS_STARS, couple.id, season),
      db.prepare("UPDATE passes SET premium_by = ?, premium_at = ? WHERE couple_id = ? AND season = ? AND changes() > 0").bind(user.id, t, couple.id, season),
      db.prepare("INSERT INTO star_ledger (user_id, delta, reason, at) SELECT ?, ?, ?, ? WHERE changes() > 0").bind(user.id, -PASS_STARS, "시즌 패스 열기", t),
    ]);
    h.mustChange(r[1]);
    h.notify(c, couple.id, "home", [{ k: "pass" }]);
    return h.respondHome(c, couple.id, [{ delta: 0, reason: "이달의 패스를 열었어요. 둘 다 받을 수 있어요" }]);
  });

  app.post("/pass/claim", async (c) => {
    const { user, couple } = await h.myHome(c);
    const b = await h.body<{ slot: string }>(c);
    const m = /^([fp])(\d{1,2})$/.exec(String(b.slot ?? ""));
    if (!m) fail(400, "bad_input", "받을 칸을 골라 주세요.");
    const track = m[1] as "f" | "p";
    const level = Number(m[2]);
    if (level < 1 || level > PASS_LEVELS) fail(400, "bad_input", "그런 칸은 없어요.");
    const db = c.env.DB;
    const t = h.now();
    const season = seasonKey(t);
    const row = await db.prepare("SELECT xp, premium_by, claimed FROM passes WHERE couple_id = ? AND season = ?").bind(couple.id, season).first<{ xp: number; premium_by: string | null; claimed: string }>();
    const xp = row?.xp ?? 0;
    if (passLevel(xp) < level) fail(409, "locked", `${level}단계에 닿으면 받을 수 있어요.`);
    if (track === "p" && !row?.premium_by) fail(409, "locked", "패스를 열면 받을 수 있어요.");
    const claimed = row ? (JSON.parse(row.claimed) as string[]) : [];
    const slot = passSlot(track, level);
    if (claimed.includes(slot)) fail(409, "claimed", "이미 받은 칸이에요.");
    const reward = (track === "f" ? PASS_FREE : PASS_PREMIUM)[level - 1];
    const reason = `시즌 패스 ${level}단계`;
    const stmts: D1PreparedStatement[] = [
      db.prepare("INSERT OR IGNORE INTO passes (couple_id, season) VALUES (?, ?)").bind(couple.id, season),
      db.prepare("UPDATE passes SET claimed = ? WHERE couple_id = ? AND season = ? AND claimed = ?").bind(JSON.stringify([...claimed, slot]), couple.id, season, row?.claimed ?? "[]"),
    ];
    const lines: { delta: number; reason: string }[] = [];
    let feathers = reward.feathers ?? 0;
    if (reward.good !== undefined) {
      const key = seasonGoods(monthOf(t))[reward.good];
      if (key && itemDef(key)) {
        const made = await newItemStmt(db, couple, key, t, { engrave: itemDef(key)!.engrave ? h.firstEngrave(itemDef(key)!.engrave!, couple, t) : null });
        stmts.push(...made.stmts);
        lines.push({ delta: 0, reason: `${josa(itemDef(key)!.name, "을", "를")} 받았어요` });
      } else if (key && wearDef(key)) {
        const has = await db.prepare("SELECT 1 FROM wears WHERE user_id = ? AND key = ?").bind(user.id, key).first();
        if (has) feathers += 100;
        else {
          // 옷 자리가 없으면 받지 않는다(칸은 그대로 남아 자리를 만든 뒤 받는다)
          if (isGarment(key)) {
            const closet = await h.closetFor(db, couple.id);
            if (!closetFits(closet)) h.noCloset(closet);
          }
          stmts.push(db.prepare("INSERT INTO wears (user_id, key, from_id, at) VALUES (?, ?, NULL, ?)").bind(user.id, key, t));
          lines.push({ delta: 0, reason: `${josa(wearDef(key)!.name, "을", "를")} 받았어요` });
        }
      } else feathers += 100;
    }
    if (feathers) stmts.push(...h.coinStmts(db, couple.id, feathers, reason, user.id, t));
    const r = await h.write(db, stmts);
    h.mustChange(r[1]);
    if (feathers) lines.push({ delta: feathers, reason });
    return h.respondHome(c, couple.id, lines);
  });

  // ── 날씨 장수 ───────────────────────────────────────────────

  app.post("/peddler/buy", async (c) => {
    const { user, couple } = await h.myHome(c);
    const b = await h.body<{ key: string }>(c);
    const db = c.env.DB;
    const t = h.now();
    const peddler = await h.peddlerOf(db, couple, t);
    const key = String(b.key ?? "");
    if (!peddler || !peddler.stock.includes(key)) fail(409, "gone", "장수가 오늘 가져온 물건이 아니에요.");
    const def = itemDef(key)!;
    await h.mustAfford(db, user, couple, 0, def.stars);
    const made = await newItemStmt(db, couple, key, t);
    await h.write(db, [...starStmts(db, user.id, -(def.stars ?? 0), `날씨 장수의 ${def.name}`, t), ...made.stmts]);
    h.notify(c, couple.id, "home", [{ k: "buy", name: def.name }]);
    return h.respondHome(c, couple.id, [{ delta: 0, reason: made.where.place === "room" ? `${josa(def.name, "을", "를")} 방에 놓았어요` : `${josa(def.name, "을", "를")} ${made.where.box ?? "수납 가구"}에 넣었어요` }], { id: made.id, place: made.where.place });
  });

  // ── 함께 키우는 동물 ────────────────────────────────────────

  app.post("/pets", async (c) => {
    const { user, couple } = await h.myHome(c);
    const b = await h.body<{ kind: string; name: string }>(c);
    const def = petDef(String(b.kind ?? ""));
    if (!def) fail(404, "no_pet", "그런 동물은 없어요.");
    const name = text(b.name, "이름", 1, 8);
    const db = c.env.DB;
    const n = await db.prepare("SELECT COUNT(*) AS n FROM pets WHERE couple_id = ?").bind(couple.id).first<{ n: number }>();
    if ((n?.n ?? 0) >= MAX_PETS) fail(409, "too_many", `동물은 ${MAX_PETS}마리까지 함께 살 수 있어요.`);
    if (couple.coins < def.price) fail(409, "no_coins", `꽃잎이 ${def.price - couple.coins}개 모자라요.`);
    const t = h.now();
    await h.write(db, [
      ...h.coinStmts(db, couple.id, -def.price, `${def.name} 데려오기`, user.id, t),
      db.prepare("INSERT INTO pets (id, couple_id, kind, name, wear, at) VALUES (?, ?, ?, ?, NULL, ?)").bind(newId(), couple.id, def.kind, name, t),
      h.chronicleStmt(db, couple.id, "pet", `${def.name} ${josa(name, "을", "를")} 데려왔어요`, null, t),
    ]);
    h.notify(c, couple.id, "home", [{ k: "pet", name: `${def.name} ${name}` }]);
    return h.respondHome(c, couple.id, [{ delta: -def.price, reason: `${josa(name, "이", "가")} 블라썸에 왔어요` }]);
  });

  app.patch("/pets/:id", async (c) => {
    const { couple } = await h.myHome(c);
    const b = await h.body<{ name: string; wear: string | null }>(c);
    const db = c.env.DB;
    const pet = await db.prepare("SELECT id FROM pets WHERE id = ? AND couple_id = ?").bind(c.req.param("id"), couple.id).first();
    if (!pet) fail(404, "no_pet", "그 동물이 없어요.");
    if (b.name !== undefined) await db.prepare("UPDATE pets SET name = ? WHERE id = ?").bind(text(b.name, "이름", 1, 8), c.req.param("id")).run();
    if (b.wear !== undefined) {
      if (b.wear !== null) {
        if (!petWearDef(String(b.wear))) fail(404, "no_item", "그런 옷은 없어요.");
        const has = await db.prepare("SELECT 1 FROM unlocks WHERE couple_id = ? AND key = ?").bind(couple.id, b.wear).first();
        if (!has) fail(409, "not_owned", "그 옷은 아직 없어요.");
      }
      await db.prepare("UPDATE pets SET wear = ? WHERE id = ?").bind(b.wear, c.req.param("id")).run();
    }
    h.notify(c, couple.id, "home", [{ k: "decorate" }]);
    return h.respondHome(c, couple.id);
  });

  // ── 캐릭터 돌보기 ───────────────────────────────────────────
  //
  // 둘 중 누구의 캐릭터든 돌본다: 밥(냉장고의 음식 하나를 꺼낸다)·씻기기. 아직 할 때가 아니면 그렇다고 말한다. 즐거움은 돌봄이
  // 아니라 방의 TV·음악을 켜 두는 동안 오른다(shared/goods.ts 의 FUN).
  // 꽃잎은 주지 않고 패스 점수만 오른다. 상대를 돌보면 상대가 알림으로 안다(나를 돌본 것도 상대에게는 한 줄).
  const CARE: Record<CareAct, { busy: [string, string]; xp: number; self: string; other: (name: string) => string }> = {
    feed: { busy: ["full", "아직 배불러요."], xp: PASS_XP.careFeed, self: "밥을 먹었어요", other: (n) => `${n}에게 밥을 차려 줬어요` },
    wash: { busy: ["clean", "아직 깨끗해요."], xp: PASS_XP.careWash, self: "씻었어요", other: (n) => `${josa(n, "을", "를")} 씻겨 줬어요` },
  };
  for (const act of ["feed", "wash"] as const) {
    app.post(`/members/:id/${act}`, async (c) => {
      const { user, couple } = await h.myHome(c);
      const db = c.env.DB;
      const who = await db
        .prepare("SELECT id, name, named, full, clean, mood, care_t, created_at FROM users WHERE id = ? AND couple_id = ?")
        .bind(c.req.param("id"), couple.id)
        .first<{ id: string; name: string; named: number } & CareRow>();
      if (!who) fail(404, "no_member", "그 사람은 이 블라썸에 없어요.");
      const t = h.now();
      const rule = CARE[act];
      const next = applyCare(careOf(who), act, t, funNow(couple));
      if (!next) fail(409, rule.busy[0], rule.busy[1]);
      // 밥은 냉장고에서 하나 꺼낸다: 고른 음식(냉장고 시트), 고르지 않았으면 먼저 넣은 것. 끼니의 접시는 /meals/eat 으로 자기가 먹는다.
      let eaten: { left: Food[]; name: string } | null = null;
      if (act === "feed") {
        const b = await h.body<{ food: Food }>(c);
        await tick(db, couple, t);
        const food = readFood(couple.food, couple.meals);
        if (!food.length) fail(409, "no_meal", "냉장고에 음식이 없어요. 끼니를 기다리거나 도시락을 사 주세요.");
        const k = pickFood(food, b.food && typeof b.food === "object" ? b.food : null);
        if (k < 0) fail(409, "no_food", "그 음식은 벌써 꺼냈어요.");
        eaten = { left: food.filter((_, i) => i !== k), name: foodName(food[k]) };
      }
      // 다른 요청이 먼저 돌봤으면(care_t 가 바뀌었으면) 다시 누르게 한다. 음식은 돌본 때에만, 그새 냉장고가 바뀌지 않았을 때 꺼낸다.
      const r = await h.write(db, [
        db.prepare("UPDATE users SET full = ?, clean = ?, mood = ?, care_t = ? WHERE id = ? AND care_t = ?").bind(next.full, next.clean, next.mood, t, who.id, who.care_t),
        ...(eaten
          ? [db.prepare("UPDATE couples SET food = ?, meals = ? WHERE id = ? AND food IS ? AND changes() > 0").bind(JSON.stringify(eaten.left), eaten.left.length, couple.id, couple.food)]
          : []),
        h.passXp(db, couple.id, rule.xp, t),
      ]);
      h.mustChange(r[0]);
      const self = who.id === user.id;
      const name = who.named ? who.name : UNNAMED;
      h.notify(c, couple.id, "home", [{ k: "care", what: act, self }]);
      const reason = eaten ? (self ? `${josa(eaten.name, "을", "를")} 먹었어요` : `${name}에게 ${josa(eaten.name, "을", "를")} 꺼내 줬어요`) : self ? rule.self : rule.other(name);
      return h.respondHome(c, couple.id, [{ delta: 0, reason }]);
    });
  }

  // 접시 먹기: 식탁에 차려진 그 사람의 접시(끼니나 냉장고에서 꺼내 차린 것)를 먹는다. 배가 불러도 먹는다 - 접시에 음식이
  // 있으면 늘 먹기 아이콘이 뜬다(shared/meals.ts). 상대 접시면 상대에게 먹인다(상대 배가 찬다).
  app.post("/meals/eat", async (c) => {
    const { user, couple } = await h.myHome(c);
    const b = await h.body<{ who: string }>(c);
    const db = c.env.DB;
    const t = h.now();
    await tick(db, couple, t);
    const whoId = typeof b.who === "string" && b.who ? b.who : user.id;
    const self = whoId === user.id;
    const plates = platesNow(readPlates(couple.plates), t);
    const plate = plates.find((p) => p.who === whoId);
    if (!plate) fail(409, "no_plate", self ? "내 접시에 차려진 음식이 없어요." : "그 접시에 차려진 음식이 없어요.");
    const who = await db
      .prepare("SELECT id, name, named, full, clean, mood, care_t, created_at FROM users WHERE id = ? AND couple_id = ?")
      .bind(whoId, couple.id)
      .first<{ id: string; name: string; named: number } & CareRow>();
    if (!who) fail(404, "no_member", "그 사람은 이 블라썸에 없어요.");
    const care = tickCare(careOf(who), t, funNow(couple));
    const left = plates.filter((p) => p !== plate);
    // 다른 요청이 먼저 돌봤으면(care_t 가 바뀌었으면) 다시 누르게 한다. 접시는 먹인 때에만, 그새 식탁이 바뀌지 않았을 때 치운다.
    const r = await h.write(db, [
      db.prepare("UPDATE users SET full = 100, clean = ?, mood = ?, care_t = ? WHERE id = ? AND care_t = ?").bind(care.clean, care.mood, t, who.id, who.care_t),
      db.prepare("UPDATE couples SET plates = ? WHERE id = ? AND plates IS ? AND changes() > 0").bind(left.length ? JSON.stringify(left) : null, couple.id, couple.plates),
      h.passXp(db, couple.id, PASS_XP.careFeed, t),
    ]);
    h.mustChange(r[0]);
    h.notify(c, couple.id, "home", [{ k: "care", what: "feed", self }]);
    const name = plateName(plate);
    return h.respondHome(c, couple.id, [{ delta: 0, reason: self ? `${josa(name, "을", "를")} 먹었어요` : `${who.named ? who.name : UNNAMED}에게 ${josa(name, "을", "를")} 먹였어요` }]);
  });

  // 접시에 차리기(냉장고 시트): 냉장고에서 고른 음식을 그 사람의 빈 접시에 올린다. 한 시간 안에 먹지 않으면 그 음식 그대로
  // 냉장고로 돌아간다(냉장고가 꽉 찼으면 상한다). 냉장고와 식탁을 한 줄에서 바꾼다(그새 바뀌었으면 다시 누르게 한다).
  app.post("/meals/serve", async (c) => {
    const { user, couple } = await h.myHome(c);
    const b = await h.body<{ who: string; food: Food }>(c);
    const db = c.env.DB;
    const t = h.now();
    const state = await tick(db, couple, t);
    if (!state.items.some((i) => i.place === "room" && MEAL_TABLES.includes(i.key))) fail(409, "no_table", "방에 식탁이 있어야 차려요.");
    const whoId = typeof b.who === "string" && b.who ? b.who : user.id;
    const self = whoId === user.id;
    if (!state.people.includes(whoId)) fail(404, "no_member", "그 사람은 이 블라썸에 없어요.");
    const plates = platesNow(readPlates(couple.plates), t);
    if (plates.some((p) => p.who === whoId)) fail(409, "plate_full", self ? "내 접시에 이미 음식이 있어요. 먼저 먹어요." : "그 접시에 이미 음식이 있어요.");
    const food = readFood(couple.food, couple.meals);
    const k = pickFood(food, b.food && typeof b.food === "object" ? b.food : null);
    if (k < 0) fail(409, "no_food", "그 음식은 벌써 꺼냈어요.");
    const left = food.filter((_, i) => i !== k);
    const next: Plate[] = [...plates, { who: whoId, food: food[k], at: t, set: true }];
    const r = await h.write(db, [
      db
        .prepare("UPDATE couples SET plates = ?, food = ?, meals = ? WHERE id = ? AND plates IS ? AND food IS ?")
        .bind(JSON.stringify(next), JSON.stringify(left), left.length, couple.id, couple.plates, couple.food),
    ]);
    h.mustChange(r[0]);
    const name = foodName(food[k]);
    h.notify(c, couple.id, "home", [{ k: "serve", name, self }]);
    let whose = "내";
    if (!self) {
      const row = await db.prepare("SELECT name, named FROM users WHERE id = ?").bind(whoId).first<{ name: string; named: number }>();
      whose = row?.named ? row.name : UNNAMED;
    }
    return h.respondHome(c, couple.id, [{ delta: 0, reason: `${josa(name, "을", "를")} ${whose} 접시에 차렸어요` }]);
  });

  // 도시락 사기: 하나씩 꽃잎으로 사서 냉장고에 넣는다(냉장고 칸만큼만). 둥지가 함께 쓴다.
  // 꽃잎과 냉장고를 한 줄에서 바꾼다: 그새 냉장고가 바뀌었으면(끼니가 들어왔거나 누가 꺼냈으면) 꽃잎도 쓰지 않고 다시 누르게 한다.
  app.post("/meals", async (c) => {
    const { user, couple } = await h.myHome(c);
    const db = c.env.DB;
    const t = h.now();
    const state = await tick(db, couple, t);
    const cap = fridgeOf(state.items);
    const food = readFood(couple.food, couple.meals);
    if (!cap) fail(409, "no_fridge", "방에 냉장고가 있어야 도시락을 넣어 둬요.");
    if (food.length + MEALS.count > cap) fail(409, "fridge_full", `냉장고가 꽉 찼어요(${cap}칸). 냉장고의 음식을 먼저 먹어 주세요.`);
    if (couple.coins < MEALS.price) fail(409, "no_coins", `꽃잎이 ${MEALS.price - couple.coins}개 모자라요.`);
    const next: Food[] = [...food, ...Array.from({ length: MEALS.count }, () => ({ kind: "box" as const, at: t }))];
    const r = await h.write(db, [
      db
        .prepare("UPDATE couples SET food = ?, meals = ?, coins = coins - ? WHERE id = ? AND food IS ?")
        .bind(JSON.stringify(next), next.length, MEALS.price, couple.id, couple.food),
      db
        .prepare("INSERT INTO ledger (couple_id, delta, reason, by_id, at) SELECT ?, ?, ?, ?, ? WHERE changes() > 0")
        .bind(couple.id, -MEALS.price, `${MEALS.name} ${MEALS.count}개`, user.id, t),
    ]);
    h.mustChange(r[0]);
    h.notify(c, couple.id, "home", [{ k: "buy", name: `${MEALS.name} ${MEALS.count}개` }]);
    return h.respondHome(c, couple.id, [{ delta: -MEALS.price, reason: `${MEALS.name} ${MEALS.count}개` }]);
  });

  // ── 위젯 ────────────────────────────────────────────────────

  app.get("/widget", async (c) => {
    const user = h.requireUser(c);
    const db = c.env.DB;
    const [tok, img] = await db.batch([
      db.prepare("SELECT widget_token FROM users WHERE id = ?").bind(user.id),
      db.prepare("SELECT at FROM widget_images WHERE couple_id = ?").bind(user.couple_id),
    ]);
    const view: WidgetView = {
      token: (tok.results[0] as { widget_token: string | null } | undefined)?.widget_token ?? null,
      imageAt: (img.results[0] as { at: number } | undefined)?.at ?? null,
    };
    return c.json({ widget: view });
  });

  /** 위젯 주소를 새로 만든다(전 주소는 바로 못 쓴다) */
  app.post("/widget/token", async (c) => {
    const user = h.requireUser(c);
    const token = newId(24);
    await c.env.DB.prepare("UPDATE users SET widget_token = ? WHERE id = ?").bind(token, user.id).run();
    return c.json({ widget: { token, imageAt: null } satisfies WidgetView });
  });

  /** 화면이 그린 우리 방 그림(PNG)을 받아 둔다: 위젯이 이 그림을 보여 준다 */
  app.put("/widget/image", async (c) => {
    const { couple } = await h.myHome(c);
    if (!(c.req.header("content-type") ?? "").startsWith("image/png")) fail(415, "bad_type", "PNG 그림만 받아요.");
    const buf = await c.req.arrayBuffer();
    if (buf.byteLength < 100 || buf.byteLength > 800_000) fail(413, "too_big", "그림이 너무 커요.");
    const head = new Uint8Array(buf, 0, 8);
    if (head[0] !== 0x89 || head[1] !== 0x50 || head[2] !== 0x4e || head[3] !== 0x47) fail(415, "bad_type", "PNG 그림만 받아요.");
    const t = h.now();
    await c.env.DB.prepare("INSERT INTO widget_images (couple_id, data, at) VALUES (?, ?, ?) ON CONFLICT (couple_id) DO UPDATE SET data = excluded.data, at = excluded.at")
      .bind(couple.id, buf, t)
      .run();
    return c.json({ at: t });
  });

  async function widgetUser(c: C) {
    const token = c.req.param("token") ?? "";
    if (!/^[A-Za-z0-9]{24}$/.test(token)) fail(404, "not_found", "그런 주소가 없어요.");
    const u = await c.env.DB.prepare("SELECT id, name, couple_id, look, created_at FROM users WHERE widget_token = ?").bind(token).first<{ id: string; name: string; couple_id: string; look: string | null; created_at: number }>();
    if (!u) fail(404, "not_found", "그런 주소가 없어요.");
    return u;
  }

  /** 위젯이 읽는 우리 둥지 한 장: 이름, 함께한 날, 둘의 모습(그림 주소), 상대가 들어와 있나, 방 그림 주소 */
  app.get("/w/:token", async (c) => {
    const u = await widgetUser(c);
    const db = c.env.DB;
    const couple = (await getCouple(db, { id: u.couple_id }))!;
    const t = h.now();
    const [people, img] = await db.batch([
      db.prepare("SELECT id, name, look, seen_at FROM users WHERE couple_id = ? ORDER BY created_at").bind(couple.id),
      db.prepare("SELECT at FROM widget_images WHERE couple_id = ?").bind(couple.id),
    ]);
    const online = await h.onlineOf(c.env, couple.id);
    const origin = new URL(c.req.url).origin;
    const person = (r: { id: string; name: string; look: string | null; seen_at: number }, i: number) => {
      const look = readLook(r.look, i, r.id);
      const ch = look.char.replace(/^char_/, "");
      return { name: r.name, online: online.includes(r.id), seenAt: r.seen_at, sprite: `${origin}${charArt(`/chars/${ch}`, `se-${look.color}`)}` };
    };
    const list = (people.results as { id: string; name: string; look: string | null; seen_at: number }[]).map(person);
    const meIdx = (people.results as { id: string }[]).findIndex((r) => r.id === u.id);
    const imageAt = (img.results[0] as { at: number } | undefined)?.at ?? null;
    const today = dayKey(t);
    const next = nextAnniversary(couple.since, today);
    return c.json({
      home: couple.name,
      together: togetherDays(couple.paired_at, t),
      next: next ? { label: next.label, inDays: next.inDays } : null,
      me: list[meIdx] ?? null,
      partner: list.find((_, i) => i !== meIdx) ?? null,
      room: imageAt ? `${origin}/api/w/${c.req.param("token")}/room.png?v=${imageAt}` : null,
      at: t,
    });
  });

  app.get("/w/:token/room.png", async (c) => {
    const u = await widgetUser(c);
    const row = await c.env.DB.prepare("SELECT data FROM widget_images WHERE couple_id = ?").bind(u.couple_id).first<{ data: ArrayBuffer }>();
    if (!row) fail(404, "no_image", "아직 방 그림이 없어요. 블라썸을 한 번 열어 주세요.");
    return new Response(row.data, { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=300" } });
  });

  // ── 주제 집들이 ─────────────────────────────────────────────

  type EntryRow = { id: string; week: string; couple_id: string; title: string; room: string; score: number; wins: number; shown: number; place: number | null; name: string; slug: string };
  const ENTRY_SELECT = `SELECT e.id, e.week, e.couple_id, e.title, e.room, e.score, e.wins, e.shown, e.place, c.name, c.slug
     FROM contest_entries e JOIN couples c ON c.id = e.couple_id`;
  const entryView = (r: EntryRow, mine: string): ContestEntryView => ({
    id: r.id,
    title: r.title,
    home: r.name,
    slug: r.slug,
    room: JSON.parse(r.room) as RoomSnapshot,
    score: Math.round(r.score),
    wins: r.wins,
    shown: r.shown,
    place: r.place,
    mine: r.couple_id === mine,
  });

  app.get("/contest", async (c) => {
    const user = h.requireUser(c);
    const db = c.env.DB;
    const t = h.now();
    const week = weekKey(t);
    const lastWeek = weekKey(t - 7 * 86_400_000);
    const [mine, top, count, last, votes] = await db.batch([
      db.prepare(`${ENTRY_SELECT} WHERE e.week = ? AND e.couple_id = ?`).bind(week, user.couple_id),
      db.prepare(`${ENTRY_SELECT} WHERE e.week = ? AND e.shown > 0 ORDER BY e.score DESC, e.wins DESC LIMIT 10`).bind(week),
      db.prepare("SELECT COUNT(*) AS n FROM contest_entries WHERE week = ?").bind(week),
      db.prepare(`${ENTRY_SELECT} WHERE e.week = ? AND e.place IS NOT NULL ORDER BY e.place LIMIT 3`).bind(lastWeek),
      db.prepare("SELECT n FROM claims WHERE user_id = ? AND day = ? AND kind = 'vote'").bind(user.id, dayKey(t)),
    ]);
    const rows = (r: D1Result) => (r.results as EntryRow[]).map((x) => entryView(x, user.couple_id));
    const view: ContestView = {
      week,
      theme: themeOf(week),
      until: weekLastDay(t),
      mine: rows(mine)[0] ?? null,
      top: rows(top),
      entries: (count.results[0] as { n: number } | undefined)?.n ?? 0,
      last: (last.results as EntryRow[]).length ? { week: lastWeek, theme: themeOf(lastWeek), top: rows(last) } : null,
      paidVotes: (votes.results[0] as { n: number } | undefined)?.n ?? 0,
    };
    return c.json({ contest: view });
  });

  /** 출품: 지금 방, 또는 연대기에 남긴 그날의 방(chronicle). 투표가 시작되기 전까지는 바꿀 수 있다. */
  app.post("/contest/entry", async (c) => {
    const { couple } = await h.myHome(c);
    const b = await h.body<{ title: string; chronicle: string }>(c);
    const title = text(b.title, "출품작 이름", 1, 20);
    const db = c.env.DB;
    const t = h.now();
    const week = weekKey(t);
    let room: RoomSnapshot;
    if (b.chronicle) {
      const row = await db.prepare("SELECT room FROM chronicle WHERE id = ? AND couple_id = ? AND room IS NOT NULL").bind(String(b.chronicle), couple.id).first<{ room: string }>();
      if (!row) fail(404, "no_room", "연대기에 그날의 방이 없어요.");
      room = JSON.parse(row.room) as RoomSnapshot;
    } else room = h.snapshot(couple, (await tick(db, couple, t)).items);
    if (room.items.length < 3) fail(409, "empty", "물건을 세 개 넘게 놓은 방을 내 주세요.");
    const had = await db.prepare("SELECT shown FROM contest_entries WHERE week = ? AND couple_id = ?").bind(week, couple.id).first<{ shown: number }>();
    if (had && had.shown > 0) fail(409, "voting", "투표가 시작되어 이번 주 출품작은 바꿀 수 없어요.");
    await db
      .prepare(
        `INSERT INTO contest_entries (id, week, couple_id, title, room, at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (week, couple_id) DO UPDATE SET title = excluded.title, room = excluded.room, at = excluded.at`,
      )
      .bind(newId(), week, couple.id, title, JSON.stringify(room), t)
      .run();
    return c.json({ ok: true });
  });

  /** 고를 두 방: 내 것이 아니고, 막은 둥지가 아니고, 내가 이미 고른 짝이 아닌 것. 덜 보인 방부터. */
  app.get("/contest/pair", async (c) => {
    const user = h.requireUser(c);
    const db = c.env.DB;
    const week = weekKey(h.now());
    const rows = await db
      .prepare(
        `${ENTRY_SELECT} WHERE e.week = ? AND e.couple_id <> ?
         AND e.couple_id NOT IN (SELECT blocked_id FROM blocks WHERE couple_id = ?)
         AND ? NOT IN (SELECT blocked_id FROM blocks WHERE couple_id = e.couple_id)
         ORDER BY e.shown, RANDOM() LIMIT 12`,
      )
      .bind(week, user.couple_id, user.couple_id, user.couple_id)
      .all<EntryRow>();
    const list = rows.results;
    const voted = await db.prepare("SELECT a, b FROM contest_votes WHERE week = ? AND voter_id = ?").bind(week, user.id).all<{ a: string; b: string }>();
    const seen = new Set(voted.results.map((v) => `${v.a}:${v.b}`));
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = list[i].id < list[j].id ? [list[i], list[j]] : [list[j], list[i]];
        if (seen.has(`${a.id}:${b.id}`)) continue;
        await db.batch([
          db.prepare("UPDATE contest_entries SET shown = shown + 1 WHERE id = ?").bind(a.id),
          db.prepare("UPDATE contest_entries SET shown = shown + 1 WHERE id = ?").bind(b.id),
        ]);
        return c.json({ pair: { a: entryView(a, user.couple_id), b: entryView(b, user.couple_id) } });
      }
    return c.json({ pair: null });
  });

  app.post("/contest/vote", async (c) => {
    const user = h.requireUser(c);
    const b = await h.body<{ a: string; b: string; winner: string }>(c);
    const [a, bb] = [String(b.a ?? ""), String(b.b ?? "")].sort();
    const winner = String(b.winner ?? "");
    if (!a || !bb || a === bb || (winner !== a && winner !== bb)) fail(400, "bad_input", "둘 중 하나를 골라 주세요.");
    const db = c.env.DB;
    const t = h.now();
    const week = weekKey(t);
    const rows = await db.prepare("SELECT id, couple_id, score FROM contest_entries WHERE week = ? AND id IN (?, ?)").bind(week, a, bb).all<{ id: string; couple_id: string; score: number }>();
    if (rows.results.length !== 2) fail(404, "no_entry", "이번 주 출품작이 아니에요.");
    if (rows.results.some((r) => r.couple_id === user.couple_id)) fail(409, "own", "우리 방은 고를 수 없어요.");
    const loser = winner === a ? bb : a;
    const ws = rows.results.find((r) => r.id === winner)!.score;
    const ls = rows.results.find((r) => r.id === loser)!.score;
    const [nw, nl] = elo(ws, ls);
    const ins = await db.prepare("INSERT OR IGNORE INTO contest_votes (week, voter_id, a, b, winner, at) VALUES (?, ?, ?, ?, ?, ?)").bind(week, user.id, a, bb, winner, t).run();
    if (!ins.meta.changes) fail(409, "voted", "이미 고른 짝이에요.");
    await db.batch([
      db.prepare("UPDATE contest_entries SET score = ?, wins = wins + 1 WHERE id = ?").bind(nw, winner),
      db.prepare("UPDATE contest_entries SET score = ? WHERE id = ?").bind(nl, loser),
    ]);
    const rewards: { delta: number; reason: string }[] = [];
    if (await h.claim(db, user.id, dayKey(t), "vote", VOTE_PAID_PER_DAY)) {
      await h.write(db, [...h.coinStmts(db, user.couple_id, VOTE_FEATHERS, "집들이 투표", user.id, t), h.passXp(db, user.couple_id, PASS_XP.vote, t)]);
      rewards.push({ delta: VOTE_FEATHERS, reason: "집들이 투표" });
    }
    return c.json({ ok: true, rewards });
  });
}

// ── 아침 9시 ────────────────────────────────────────────────────

/**
 * 찜 알림: 상대의 생일이나 둘의 기념일이 사흘 남았으면 상대가 찜한 것을 한 통 알린다. 이 기기로 알림 받기를 켠 사람은
 * 웹 푸시로, 아니면 jarvis 에서 들어온 사람만 jarvis 알림으로 받는다(worker/push.ts 의 tellOne).
 * 같은 날 같은 사람에게는 한 번(jarvis 는 key, 기기는 같은 꼬리표).
 */
export async function tellWishes(env: Env, t: number) {
  const rows = await env.DB.prepare(
    `SELECT u.id, u.couple_id, u.name, u.birthday, l.subject, c.since, c.slug,
            EXISTS (SELECT 1 FROM push_subs s WHERE s.user_id = u.id) AS push,
            p.id AS pid, p.name AS pname, p.birthday AS pbirthday
     FROM users u LEFT JOIN sso_links l ON l.user_id = u.id AND l.provider = 'jarvis'
     JOIN couples c ON c.id = u.couple_id
     JOIN users p ON p.couple_id = u.couple_id AND p.id <> u.id
     WHERE l.subject IS NOT NULL OR EXISTS (SELECT 1 FROM push_subs s WHERE s.user_id = u.id)`,
  ).all<{
    id: string;
    couple_id: string;
    name: string;
    birthday: string | null;
    subject: string | null;
    since: string | null;
    slug: string;
    push: number;
    pid: string;
    pname: string;
    pbirthday: string | null;
  }>();
  const today = dayKey(t);
  const in3 = dayKey(t + 3 * 86_400_000);
  let sent = 0;
  for (const r of rows.results) {
    if (!channelOf(r)) continue;
    const anniv = anniversaryOn(r.since, in3);
    const birthday = r.pbirthday && daysToBirthday(r.pbirthday, today) === 3;
    if (!anniv && !birthday) continue;
    const wished = await env.DB.prepare("SELECT key FROM wishes WHERE user_id = ? ORDER BY at DESC LIMIT 5").bind(r.pid).all<{ key: string }>();
    const names = wished.results.map((w) => goodOf(w.key)?.name).filter(Boolean) as string[];
    const what = birthday ? `${r.pname}님의 생일` : `둘의 ${anniv!.label}`;
    const body = names.length ? `${r.pname}님이 찜한 것: ${names[0]}${names.length > 1 ? ` 외 ${names.length - 1}개` : ""}` : `${r.pname}님에게 줄 선물을 골라 볼까요?`;
    const once = `wish:${r.couple_id}:${birthday ? "bday" : anniv!.day}:${in3}`;
    try {
      const res = await tellOne(env, r, { title: `${what}이 사흘 남았어요`, body: `블라썸 · ${body}`, key: `${once}:${r.subject}`, url: `/h/${r.slug}`, tag: once });
      if (res.sent) sent++;
    } catch (err) {
      console.warn("찜 알림을 보내지 못했습니다", { err: String(err) });
    }
  }
  return sent;
}

/**
 * 지난주 집들이 정산: 점수 순으로 1·2·3등에 꽃잎과 트로피, 연대기 한 줄. 한 번만(정산한 주는 milestones 의 contest 칸).
 * 두 번 넘게 투표에 나온 방만 등수에 든다.
 */
export async function settleContests(env: Env, t: number, h: Pick<Helpers, "coinStmts" | "chronicleStmt" | "write">) {
  const db = env.DB;
  const week = weekKey(t - 7 * 86_400_000);
  const mark = await db.prepare("INSERT OR IGNORE INTO milestones (couple_id, key, at) VALUES ('contest', ?, ?)").bind(`settled:${week}`, t).run();
  if (!mark.meta.changes) return 0;
  const rows = await db.prepare("SELECT id, couple_id FROM contest_entries WHERE week = ? AND shown >= 2 ORDER BY score DESC, wins DESC LIMIT 3").bind(week).all<{ id: string; couple_id: string }>();
  const theme = themeOf(week);
  let n = 0;
  for (const [i, r] of rows.results.entries()) {
    const couple = await db.prepare("SELECT * FROM couples WHERE id = ?").bind(r.couple_id).first<CoupleRow>();
    if (!couple) continue;
    const made = await newItemStmt(db, couple, "trophy", t, { engrave: { text: `${i + 1}등 · ${theme}`.slice(0, 12) }, overflow: true });
    await h.write(db, [
      db.prepare("UPDATE contest_entries SET place = ? WHERE id = ?").bind(i + 1, r.id),
      ...h.coinStmts(db, couple.id, CONTEST_PRIZES[i], `주제 집들이 ${i + 1}등`, null, t),
      ...made.stmts,
      h.chronicleStmt(db, couple.id, "contest", `주제 집들이 '${theme}' ${i + 1}등`, null, t),
    ]);
    n++;
  }
  return n;
}

export type { ItemRow };
