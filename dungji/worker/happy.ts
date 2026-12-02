// 행복도의 기록과 오전 10시의 꽃잎(shared/goods.ts 의 happyOf·happyPetals). 즐거움은 그 블라썸의 TV·음악이 켜진 때로 센다.
//  - 매시간 정각(cron): 사람마다 그때의 행복도를 happy_log 에 적는다. 방 청결도는 이웃 목록처럼 어림한다(estimateClean:
//    마지막으로 센 먼지에 그 뒤로 생겼을 먼지를 더한다 - 다음에 방을 열면 생길 먼지와 같다).
//  - 한국 시각 오전 10시: 둥지마다 둘의 지난 24시간(그 전 스물세 번과 지금) 평균을 내어 십의 자리만큼 꽃잎을 준다. 하루 한 번
//    (happy_petals 가 그날을 한 번만 받는다). 열어 둔 창에는 '바뀌었어요'를 보내 꽃잎 칩의 새 표시가 바로 뜬다.
//  - 날짜별 평균(그래프): 한국 날짜로 그날 적은 행복도의 평균.

import type { HappyDay } from "../shared/api";
import { happyOf, happyPetals, NO_FUN } from "../shared/goods";
import { dayKey, HOUR } from "../shared/rules";
import { careNow, estimateClean, funNow, type CareRow } from "./home";
import type { Env } from "./index";

/** 이만큼 들르지 않은 사람은 적지 않는다(떠난 둥지가 기록을 쌓지 않게) */
const ACTIVE_DAYS = 60;
const DAY = 24 * HOUR;
/** 한 번에 쓰는 줄 수 */
const CHUNK = 50;

/** 그 시각(정각)의 행복도를 사람마다 적는다 */
export async function logHappy(db: D1Database, at: number) {
  const h = Math.floor(at / HOUR);
  const [people, homes] = await db.batch([
    db.prepare("SELECT id, couple_id, full, clean, mood, care_t, created_at FROM users WHERE couple_id IS NOT NULL AND seen_at > ?").bind(at - ACTIVE_DAYS * DAY),
    db.prepare("SELECT c.id, c.dirt_slot, c.tv_at, c.music_at, (SELECT COUNT(*) FROM dirt d WHERE d.couple_id = c.id) AS spots FROM couples c"),
  ]);
  type Home = { id: string; dirt_slot: number; spots: number; tv_at: number | null; music_at: number | null };
  const byId = new Map((homes.results as Home[]).map((c) => [c.id, { clean: estimateClean(c.spots, c.dirt_slot, at), fun: funNow(c) }]));
  const rows = (people.results as ({ id: string; couple_id: string } & CareRow)[]).map((u) => {
    const home = byId.get(u.couple_id);
    const care = careNow(u, at, home?.fun ?? NO_FUN);
    return { id: u.id, happy: happyOf(care.full, care.clean, home?.clean ?? 100, care.mood) };
  });
  for (let i = 0; i < rows.length; i += CHUNK)
    await db.batch(rows.slice(i, i + CHUNK).map((r) => db.prepare("INSERT OR REPLACE INTO happy_log (user_id, h, happy) VALUES (?, ?, ?)").bind(r.id, h, r.happy)));
  return rows.length;
}

/**
 * 오전 10시의 꽃잎: 둥지마다 두 사람의 지난 24시간 평균(적은 것이 있는 사람만)을 다시 평균 내어 십의 자리만큼 준다.
 * 그날 이미 받은 둥지는 건너뛴다. 0개여도 그날 받은 것으로 적는다(내역 줄은 남기지 않는다).
 */
export async function happyPetalsDue(env: Env, at: number) {
  const db = env.DB;
  const h = Math.floor(at / HOUR);
  const day = dayKey(at);
  const rows = await db
    .prepare(
      `SELECT u.couple_id, l.user_id, AVG(l.happy) AS avg FROM happy_log l JOIN users u ON u.id = l.user_id
       WHERE l.h BETWEEN ? AND ? AND u.couple_id IS NOT NULL GROUP BY l.user_id`,
    )
    .bind(h - 23, h)
    .all<{ couple_id: string; user_id: string; avg: number }>();
  const homes = new Map<string, number[]>();
  for (const r of rows.results) homes.set(r.couple_id, [...(homes.get(r.couple_id) ?? []), r.avg]);
  const paid: string[] = [];
  for (const [coupleId, avgs] of homes) {
    const avg = avgs.reduce((a, b) => a + b, 0) / avgs.length;
    const petals = happyPetals(avg);
    const reason = `행복도 꽃잎(지난 24시간 평균 ${Math.floor(Math.round(avg * 100) / 100)})`;
    // 그날 처음 받는 둥지만: 받은 날을 적고(INSERT OR IGNORE), 적혔을 때만 내역 한 줄과 꽃잎을 더한다
    const r = await db.batch([
      db.prepare("INSERT OR IGNORE INTO happy_petals (couple_id, day, petals, avg, at) VALUES (?, ?, ?, ?, ?)").bind(coupleId, day, petals, avg, at),
      db.prepare("INSERT INTO ledger (couple_id, delta, reason, by_id, at) SELECT ?, ?, ?, NULL, ? WHERE changes() > 0 AND ? > 0").bind(coupleId, petals, reason, at, petals),
      db.prepare("UPDATE couples SET coins = coins + ? WHERE id = ? AND changes() > 0").bind(petals, coupleId),
    ]);
    if (r[0].meta.changes && petals > 0) paid.push(coupleId);
  }
  await Promise.all(
    paid.map((id) =>
      env.LIVE.get(env.LIVE.idFromName(id))
        .fetch("https://live/notify", { method: "POST", body: JSON.stringify({ what: "home", by: "" }) })
        .catch(() => undefined),
    ),
  );
  return paid.length;
}

/** 한국 날짜 day 에서 n 일 앞(음수면 뒤) */
export const shiftDay = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY).toISOString().slice(0, 10);

/** to(한국 날짜)까지 days 일의 날짜별 평균 행복도(오래된 날부터) */
export async function happyDays(db: D1Database, userId: string, to: string, days: number): Promise<HappyDay[]> {
  const first = shiftDay(to, days - 1);
  // 한국 날짜의 처음과 끝 시각(시간 단위)
  const start = Math.floor((Date.parse(`${first}T00:00:00Z`) - 9 * HOUR) / HOUR);
  const end = Math.floor((Date.parse(`${to}T00:00:00Z`) + DAY - 9 * HOUR) / HOUR) - 1;
  const rows = await db.prepare("SELECT h, happy FROM happy_log WHERE user_id = ? AND h BETWEEN ? AND ?").bind(userId, start, end).all<{ h: number; happy: number }>();
  const sum = new Map<string, { s: number; n: number }>();
  for (const r of rows.results) {
    const d = dayKey(r.h * HOUR);
    const v = sum.get(d) ?? { s: 0, n: 0 };
    sum.set(d, { s: v.s + r.happy, n: v.n + 1 });
  }
  return Array.from({ length: days }, (_, i) => {
    const day = shiftDay(to, days - 1 - i);
    const v = sum.get(day);
    return { day, avg: v ? Math.round((v.s / v.n) * 10) / 10 : null };
  });
}
