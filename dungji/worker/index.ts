import { Hono, type Context } from "hono";
import {
  fishDef,
  ITEMS,
  itemDef,
  plantDef,
  STARTER,
  tankDef,
  themeDef,
} from "../shared/catalog";
import { allowance, completeSets, SETS } from "../shared/beauty";
import { anniversaryGift, anniversaryOn, nextRoom, togetherDays } from "../shared/growth";
import { lookProblem, pairOther, readLook, wearDef, type Look } from "../shared/look";
import { funOf, HAPPY_PETAL_HOUR, happyOf, occasionOn, onSale, PASS_XP, peddlerStock, seasonKey, winterOf, type FunNow } from "../shared/goods";
import { lastEssential, lastEssentialText, MEAL_TABLES } from "../shared/essentials";
import { ON_TOP_TEXT } from "../shared/tops";
import { DEFAULT_MEALS, foodOf, mealTimesError, type MealTimes } from "../shared/meals";
import { isOutlook } from "../shared/outlook";
import { placeDef, skyOf, WEATHER_EVERY, type Weather } from "../shared/places";
import {
  MOODS,
  type BestHome,
  type ChronicleEntry,
  type CollectionView,
  type GiftView,
  type Privacy,
  type RoomSnapshot,
  type Trace,
  type Wardrobe,
  type DiaryComment,
  type DiaryDay,
  type DiaryEntry,
  type DiaryMonth,
  type GuestEntry,
  type LedgerRow,
  type Member,
  type Neighbor,
  type Reward,
  type Visitor,
} from "../shared/api";
import {
  carried,
  cleanliness,
  dayKey,
  dirtSlot,
  HOUR,
  findSpot,
  fitsFloor,
  fitsWall,
  harvestPlant,
  LIMIT,
  MESSY_AT,
  newPlant,
  perches,
  plantView,
  REWARD,
  sellPrice,
  START_COINS,
  tickPlant,
  type PlantState,
  type TankState,
} from "../shared/rules";
import {
  autoLogin,
  checkClientHash,
  checkPassword,
  endSession,
  guardLogin,
  hashForStore,
  insideJarvis,
  LOGIN_RE,
  noteFail,
  sessionUser,
  startSession,
  type UserRow,
} from "./auth";
import {
  estimateClean,
  getCouple,
  homeView,
  landing,
  loadState,
  NO_SPACE,
  careNow,
  funNow,
  syncFun,
  parse,
  placed,
  readEngrave,
  tick,
  weatherOf,
  type CoupleRow,
  type CareRow,
  type ItemRow,
} from "./home";
import { boxesOf, canDress, closetFits, closetOf, hangsOf, holdsOf, insideOf, isDressing, isGarment, roomiest, type Closet } from "../shared/storage";
import { happyDays, happyPetalsDue, logHappy } from "./happy";
import { mountMore, starStmts, tellWishes, settleContests } from "./more";
import { mountPay } from "./pay";
import { payMode } from "./paymode";
import { mountOauth, oauthOn } from "./oauth";
import { mountPosts } from "./posts";
import { mountPush, tellOne } from "./push";
import type { HomeView, PassView, PeddlerView, PetView, PresentView } from "../shared/api";
import { UNNAMED, UNSET_HOME_NAMES, type Act } from "../shared/news";
import { toggleOf } from "../shared/toggles";
import { HomeLive } from "./live";
import type { JarvisDoor } from "./tell";
import { fail, hmacHex, HttpError, inviteCode, isDay, josa, newId, sameText, text } from "./util";
import { channelOf } from "./webpush";

export { HomeLive };

export interface Env {
  DB: D1Database;
  LIVE: DurableObjectNamespace<HomeLive>;
  ASSETS: Fetcher;
  /**
   * jarvis 게이트웨이의 Nest 문(서비스 바인딩, edge/src/index.ts): 둘 중 한 사람이 한 일을 상대의
   * jarvis 알림으로 보낸다(worker/live.ts). 없으면(로컬, 다른 배포) 둥지 안에만 알린다.
   */
  JARVIS?: JarvisDoor;
  /** 시험용: 둥지를 떠난 뒤 상대에게 보내기까지 기다리는 밀리초(기본 30초, worker/tell.ts 의 GRACE) */
  TELL_AFTER_MS?: string;
  /** jarvis 웹과 나눠 가진 비밀: jarvis 가 서명한 입장권을 확인한다(api/sso/jarvis). */
  JARVIS_SSO_SECRET?: string;
  /** 모든 둥지의 별 충전을 받는 결제 대행사: "toss" 이고 토스페이먼츠 라이브 키가 있어야 열린다(worker/paymode.ts). 없으면 '준비 중'이다. */
  PAY_PROVIDER?: string;
  /**
   * 시험 결제를 켤 둥지의 id, 쉼표로 여럿("a1b2…,c3d4…"). 그 둥지의 사람은 돈 없이 충전한다: 토스페이먼츠 테스트 키가 있으면
   * 토스의 결제창(가상 승인), 없으면 블라썸 안의 시험 결제창(worker/pay.ts). "*"(모든 둥지)는 TEST_PASSWORD_AUTH=1 인 로컬에서만.
   */
  PAY_TEST_COUPLES?: string;
  /** 토스페이먼츠 결제창(API 개별 연동)의 클라이언트 키·시크릿 키. 테스트 키(test_ck_·test_sk_)는 시험 둥지만, 라이브 키는 PAY_PROVIDER=toss 일 때 모두가 쓴다. */
  TOSS_CLIENT_KEY?: string;
  TOSS_SECRET_KEY?: string;
  /** 시험용: api.tosspayments.com 대신 부르는 가짜 토스(TEST_PASSWORD_AUTH=1 일 때만) */
  TOSS_TEST_ORIGIN?: string;
  /** 운영자가 별을 넣어 주는 비밀(머리글 x-admin). 없으면 그 길이 닫혀 있다. */
  ADMIN_SECRET?: string;
  /** 네이버 로그인 앱(developers.naver.com)의 Client ID·Secret. 둘 다 있어야 네이버로 들어오기가 켜진다(worker/oauth.ts). */
  NAVER_CLIENT_ID?: string;
  NAVER_CLIENT_SECRET?: string;
  /** 네이버가 돌려보내는 주소(앱에 적은 Callback URL). 없으면 요청이 온 주소의 /api/auth/naver/callback */
  NAVER_CALLBACK?: string;
  /** 시험용: nid.naver.com·openapi.naver.com 대신 부르는 가짜 네이버 */
  NAVER_TEST_ORIGIN?: string;
  /** Google 로그인(Google Cloud 의 OAuth 클라이언트, 웹 애플리케이션)의 Client ID·Secret. 둘 다 있어야 켜진다. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Google 이 돌려보내는 주소(클라이언트에 적은 승인된 리디렉션 URI). 없으면 요청이 온 주소의 /api/auth/google/callback */
  GOOGLE_CALLBACK?: string;
  /** 시험용: accounts.google.com·oauth2.googleapis.com·openidconnect.googleapis.com 대신 부르는 가짜 Google */
  GOOGLE_TEST_ORIGIN?: string;
  /**
   * 이 기기로 알림 받기(웹 푸시, worker/push.ts)의 서버 열쇠(VAPID): 압축하지 않은 P-256 공개 열쇠(65바이트)와 비밀 수 d(32바이트),
   * 둘 다 base64url(scripts/vapid-keys.mjs 가 만든다). 둘 다 있어야 켜진다.
   */
  VAPID_PUBLIC?: string;
  VAPID_PRIVATE?: string;
  /** 푸시 서비스가 문제를 알릴 곳(https: 나 mailto:). 없으면 https://blossome.choigonyok.com */
  VAPID_SUBJECT?: string;
}

export type AppEnv = { Bindings: Env; Variables: { user: UserRow | null } };
type C = Context<AppEnv>;

const app = new Hono<AppEnv>().basePath("/api");

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.code, message: err.message }, err.status as 400);
  if (err instanceof SyntaxError) return c.json({ error: "bad_json", message: "보낸 내용을 읽지 못했어요." }, 400);
  console.error(err);
  return c.json({ error: "server", message: "잠깐 문제가 생겼어요. 다시 해 주세요." }, 500);
});

app.notFound((c) => c.json({ error: "not_found", message: "그런 주소가 없어요." }, 404));

app.use("*", async (c, next) => {
  // 다른 사이트가 쿠키를 싣고 쓰기를 보내지 못하게: 우리 화면만 이 머리글을 붙인다.
  if (c.req.method !== "GET" && c.req.method !== "HEAD" && c.req.header("x-dungji") !== "1")
    fail(403, "forbidden", "이 화면에서만 할 수 있어요.");
  c.set("user", await sessionUser(c));
  await next();
  // 바뀌지 않는 것(이웃 피드 사진처럼 immutable 을 단 응답)만 그대로 두고, 나머지는 남기지 않게
  if (!c.res.headers.get("Cache-Control")?.includes("immutable")) c.header("Cache-Control", "no-store");
});

// ── 공통 ────────────────────────────────────────────────────────

const now = () => Date.now();

function requireUser(c: C): UserRow {
  const user = c.get("user");
  if (!user) fail(401, "login", "로그인해 주세요.");
  return user;
}

async function body<T>(c: C): Promise<Partial<T>> {
  const raw = await c.req.text();
  if (!raw) return {};
  const v = JSON.parse(raw);
  return v && typeof v === "object" ? (v as Partial<T>) : {};
}

async function homeBySlug(c: C, slug: string) {
  const couple = await getCouple(c.env.DB, { slug });
  if (!couple) fail(404, "no_home", "그런 블라썸이 없어요.");
  return couple;
}

async function myHome(c: C) {
  const user = requireUser(c);
  const couple = await getCouple(c.env.DB, { id: user.couple_id });
  if (!couple) fail(404, "no_home", "블라썸을 찾지 못했어요.");
  return { user, couple };
}

function coinStmts(db: D1Database, coupleId: string, delta: number, reason: string, by: string | null, at: number) {
  return [
    db.prepare("UPDATE couples SET coins = coins + ? WHERE id = ?").bind(delta, coupleId),
    db
      .prepare("INSERT INTO ledger (couple_id, delta, reason, by_id, at) VALUES (?, ?, ?, ?, ?)")
      .bind(coupleId, delta, reason, by, at),
  ];
}

/** 이달의 시즌 패스에 둘이 함께 올리는 점수(꽃잎 보상과 같은 때) */
function passXp(db: D1Database, coupleId: string, xp: number, t: number) {
  return db
    .prepare("INSERT INTO passes (couple_id, season, xp) VALUES (?, ?, ?) ON CONFLICT (couple_id, season) DO UPDATE SET xp = xp + excluded.xp")
    .bind(coupleId, seasonKey(t), xp);
}

/** 여러 쓰기를 한 번에. 꽃잎·별이 모자라 막히면 무엇이 모자란지 알려 준다. */
async function write(db: D1Database, stmts: D1PreparedStatement[]) {
  try {
    return await db.batch(stmts);
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    if (m.includes("home_full")) fail(409, "home_full", "이 블라썸에는 이미 둘이 살고 있어요.");
    if (m.includes("CHECK constraint failed") && m.includes("stars")) fail(409, "no_stars", "별이 모자라요.");
    if (m.includes("CHECK constraint failed") && m.includes("meals")) fail(409, "no_meal", "도시락이 없어요. 도시락을 사 주세요.");
    if (m.includes("CHECK constraint failed")) fail(409, "no_coins", "꽃잎이 모자라요.");
    throw e;
  }
}

/** 하루 limit 번까지만 받는 것을 하나 받는다. 받았으면 true. */
async function claim(db: D1Database, userId: string, day: string, kind: string, limit: number) {
  const r = await db
    .prepare(
      `INSERT INTO claims (user_id, day, kind, n) VALUES (?, ?, ?, 1)
       ON CONFLICT (user_id, day, kind) DO UPDATE SET n = n + 1 WHERE n < ?`,
    )
    .bind(userId, day, kind, limit)
    .run();
  return r.meta.changes > 0;
}

/**
 * 쓸 데가 끝난 기록을 지운다(개인정보처리방침의 보유 기간): 하루 횟수(가입 시도의 IP 포함)는 7일 지난 날,
 * 로그인은 끝난 것, 로그인 실패(시험용 아이디·비밀번호 길에만 생긴다)는 하루 지난 것. 하루 횟수는 그날의 몫을 세는 데만 쓴다.
 */
export async function sweep(db: D1Database, t: number) {
  await db.batch([
    db.prepare("DELETE FROM claims WHERE day < ?").bind(dayKey(t - 7 * 24 * HOUR)),
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(t),
    db.prepare("DELETE FROM login_fails WHERE since < ?").bind(t - 24 * HOUR),
  ]);
}

function liveStub(env: Env, coupleId: string) {
  return env.LIVE.get(env.LIVE.idFromName(coupleId));
}

async function onlineOf(env: Env, coupleId: string): Promise<string[]> {
  try {
    const r = await liveStub(env, coupleId).fetch("https://live/presence");
    return ((await r.json()) as { online: string[] }).online;
  } catch {
    return [];
  }
}

/**
 * 그 둥지에 들어와 있는 둘에게 '바뀌었어요'를 알린다(응답을 기다리지 않는다). acts 는 무엇을 했는지:
 * 우리 둥지에서 둘 중 한 사람이 한 일만 상대에게 알린다(worker/live.ts). 이웃이 다녀가거나 치워 준 것,
 * 지운 것은 알리지 않는다.
 */
function notify(c: C, coupleId: string, what: "home" | "diary" | "guestbook", acts: Act[] = []) {
  const user = c.get("user");
  const own = user?.couple_id === coupleId;
  const body = {
    what,
    by: user?.id ?? "",
    ...(own && acts.length ? { couple: coupleId, acts, name: user.named ? user.name : UNNAMED } : {}),
  };
  c.executionCtx.waitUntil(
    liveStub(c.env, coupleId)
      .fetch("https://live/notify", { method: "POST", body: JSON.stringify(body) })
      .catch(() => undefined),
  );
}

/** 둥지의 두 사람: 돌봄 값과 행복도(배부름·깨끗함 - 몸과 방 청결도 roomClean - ·즐거움의 평균)를 지금 시각으로. fun 은 TV·음악이 켜진 때. */
async function members(db: D1Database, coupleId: string, online: string[], roomClean: number, fun: FunNow): Promise<Member[]> {
  const rows = await db
    .prepare("SELECT id, name, look, seen_at, full, clean, mood, care_t, created_at FROM users WHERE couple_id = ? ORDER BY created_at")
    .bind(coupleId)
    .all<{ id: string; name: string; look: string | null; seen_at: number } & CareRow>();
  const t = now();
  return rows.results.map((r, i) => {
    const care = careNow(r, t, fun);
    return { id: r.id, name: r.name, online: online.includes(r.id), look: readLook(r.look, i, r.id), seenAt: r.seen_at, ...care, happy: happyOf(care.full, care.clean, roomClean, care.mood) };
  });
}

/** 그 사람이 둥지에 들어온 차례(처음 모습을 고르는 데 쓴다) */
async function memberIndex(db: D1Database, user: UserRow) {
  const r = await db
    .prepare("SELECT COUNT(*) AS n FROM users WHERE couple_id = ? AND (created_at < ? OR (created_at = ? AND id < ?))")
    .bind(user.couple_id, user.created_at, user.created_at, user.id)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

/** 블라썸을 만든 뒤 이만큼은 첫 주 안내(처음 할 것)를 보낸다 */
const FIRST_WEEKS = 14 * 86_400_000;

/**
 * 첫 주 안내의 칸들: 물건을 들였나(꽃잎을 한 번이라도 썼나), 일기를 썼나, 둘 중 누가 이웃에 놀러 갔나.
 * 상대를 불렀는지는 화면이 사람 수로 안다. 만든 지 오래된 블라썸에는 보내지 않는다.
 */
async function firstsOf(db: D1Database, couple: CoupleRow, t: number): Promise<HomeView["firsts"]> {
  if (t - couple.created_at > FIRST_WEEKS) return undefined;
  const [spent, wrote, went] = await db.batch([
    db.prepare("SELECT 1 FROM ledger WHERE couple_id = ? AND delta < 0 LIMIT 1").bind(couple.id),
    db.prepare("SELECT 1 FROM diary WHERE couple_id = ? LIMIT 1").bind(couple.id),
    db.prepare("SELECT 1 FROM visits v JOIN users u ON u.id = v.visitor_id WHERE u.couple_id = ? AND v.home_id <> ? LIMIT 1").bind(couple.id, couple.id),
  ]);
  return { bought: spent.results.length > 0, diary: wrote.results.length > 0, visited: went.results.length > 0 };
}

/** 주인에게만 보내는 것: 보는 사람의 별, 둥지가 가진 것, 이달의 패스, 오늘의 날씨 장수, 둘의 생일, 첫 주 안내 */
async function ownerView(db: D1Database, couple: CoupleRow, user: UserRow, t: number) {
  const [[st, un, ps, bd, pn], firsts] = await Promise.all([
    db.batch([
      db.prepare("SELECT stars FROM users WHERE id = ?").bind(user.id),
      db.prepare("SELECT key FROM unlocks WHERE couple_id = ?").bind(couple.id),
      db.prepare("SELECT xp, premium_by, claimed FROM passes WHERE couple_id = ? AND season = ?").bind(couple.id, seasonKey(t)),
      db.prepare("SELECT id, birthday FROM users WHERE couple_id = ?").bind(couple.id),
      // 꽃잎 칩의 새 표시: 내가 꽃잎 내역을 본 뒤로 행복도로 받은 꽃잎
      db.prepare("SELECT COALESCE(SUM(petals), 0) AS n FROM happy_petals WHERE couple_id = ? AND at > (SELECT ledger_seen FROM users WHERE id = ?)").bind(couple.id, user.id),
    ]),
    firstsOf(db, couple, t),
  ]);
  const passRow = ps.results[0] as { xp: number; premium_by: string | null; claimed: string } | undefined;
  const pass: PassView = {
    season: seasonKey(t),
    xp: passRow?.xp ?? 0,
    level: Math.min(10, Math.floor((passRow?.xp ?? 0) / 100)),
    premium: Boolean(passRow?.premium_by),
    claimed: passRow ? (JSON.parse(passRow.claimed) as string[]) : [],
  };
  return {
    stars: (st.results[0] as { stars: number } | undefined)?.stars ?? 0,
    unlocks: (un.results as { key: string }[]).map((r) => r.key),
    pass,
    peddler: await peddlerOf(db, couple, t),
    birthdays: Object.fromEntries((bd.results as { id: string; birthday: string | null }[]).map((r) => [r.id, r.birthday])),
    petalNew: (pn.results[0] as { n: number } | undefined)?.n ?? 0,
    ...(firsts ? { firsts } : {}),
  };
}

/** 오늘 찾아온 날씨 장수: 창밖이 비나 눈이면. 그 겨울 처음 눈을 본 날은 첫눈이다(눈사람을 꼭 가져온다). */
async function peddlerOf(db: D1Database, couple: CoupleRow, t: number): Promise<PeddlerView | null> {
  const w = weatherOf(couple);
  if (!w || (w.sky !== "rain" && w.sky !== "storm" && w.sky !== "snow")) return null;
  const day = dayKey(t);
  let firstSnow = false;
  if (w.sky === "snow") {
    const key = `firstsnow:${winterOf(day)}`;
    await milestone(db, couple.id, key, t);
    const row = await db.prepare("SELECT at FROM milestones WHERE couple_id = ? AND key = ?").bind(couple.id, key).first<{ at: number }>();
    firstSnow = Boolean(row && dayKey(row.at) === day);
  }
  const stock = peddlerStock(day, couple.id, w.sky, firstSnow);
  return stock.length ? { stock, sky: w.sky === "snow" ? "snow" : "rain", firstSnow } : null;
}

/** 둥지를 지금 시각으로 맞춰 화면에 보낼 모양으로 답한다. */
async function respondHome(c: C, coupleId: string, rewards: Reward[] = [], added?: { id: string; place: "room" | "storage" }, more?: Record<string, unknown>) {
  const user = requireUser(c);
  const db = c.env.DB;
  const t = now();
  const couple = (await getCouple(db, { id: coupleId }))!;
  const owner = user.couple_id === couple.id;
  const day = dayKey(t);
  const [state, online, visitsToday, recent, mine] = await Promise.all([
    tick(db, couple, t),
    onlineOf(c.env, couple.id),
    db.prepare("SELECT COUNT(*) AS n FROM visits WHERE home_id = ? AND day = ?").bind(couple.id, day).first<{ n: number }>(),
    db
      .prepare(
        `SELECT u.name, c.name AS home, c.slug FROM visits v
         JOIN users u ON u.id = v.visitor_id JOIN couples c ON c.id = u.couple_id
         WHERE v.home_id = ? AND v.day = ? ORDER BY v.at DESC LIMIT 8`,
      )
      .bind(couple.id, day)
      .all<Visitor>(),
    owner
      ? Promise.resolve(null)
      : db
          .prepare("SELECT helped FROM visits WHERE home_id = ? AND visitor_id = ? AND day = ?")
          .bind(couple.id, user.id, day)
          .first<{ helped: number }>(),
  ]);
  const [traces, hearts, heartMine, photos, giftCount, presentRows, petRows] = await db.batch([
    db
      .prepare(
        `SELECT t.visitor_id AS id, t.x, t.y, t.kind, t.at, u.name, c.name AS home, c.slug FROM traces t
         JOIN users u ON u.id = t.visitor_id JOIN couples c ON c.id = u.couple_id
         WHERE t.home_id = ? AND t.day = ? AND c.id NOT IN (SELECT blocked_id FROM blocks WHERE couple_id = ?) ORDER BY t.at LIMIT 12`,
      )
      .bind(couple.id, day, couple.id),
    db.prepare("SELECT COUNT(*) AS n FROM hearts WHERE home_id = ? AND day = ?").bind(couple.id, day),
    db.prepare("SELECT 1 AS n FROM hearts WHERE home_id = ? AND giver_id = ? AND day = ?").bind(couple.id, user.id, day),
    db.prepare("SELECT item_id, at FROM photos WHERE couple_id = ?").bind(couple.id),
    db.prepare("SELECT COUNT(*) AS n FROM gifts WHERE to_couple = ? AND opened_at IS NULL").bind(couple.id),
    db
      .prepare(
        `SELECT p.id, p.x, p.y, p.to_id, p.occasion, u.name FROM presents p JOIN users u ON u.id = p.from_id
         WHERE p.couple_id = ? AND p.opened_at IS NULL ORDER BY p.at`,
      )
      .bind(couple.id),
    db.prepare("SELECT id, kind, name, wear FROM pets WHERE couple_id = ? ORDER BY at").bind(couple.id),
  ]);
  const presents: PresentView[] = (presentRows.results as { id: string; x: number; y: number; to_id: string; occasion: string | null; name: string }[]).map((p) => ({
    id: p.id,
    x: p.x,
    y: p.y,
    toMe: p.to_id === user.id,
    from: p.name,
    occasion: p.occasion,
  }));
  const pets = petRows.results as unknown as PetView[];
  // payments: 별을 충전할 수 있나(결제 대행사가 붙었거나 시험 결제를 켠 둥지). 아니면 별이 없는 사람에게 화면이 별 것을 감춘다.
  const ownerExtras = owner ? { ...(await ownerView(db, couple, user, t)), payments: payMode(c.env, couple.id) !== null } : {};
  const view = homeView(couple, state, t, {
    owner,
    members: await members(db, couple.id, online, cleanliness(state.dirt.length), funNow(couple)),
    visits: { today: visitsToday?.n ?? 0, recent: recent.results },
    helpLeft: owner ? undefined : Math.max(0, LIMIT.helpClean - (mine?.helped ?? 0)),
    traces: (traces.results as unknown as Trace[]).map((r) => ({ ...r, id: `${r.id}-${day}` })),
    hearts: { today: (hearts.results[0] as { n: number } | undefined)?.n ?? 0, mine: heartMine.results.length > 0 },
    photos: photos.results as unknown as { item_id: string; at: number }[],
    gifts: owner ? ((giftCount.results[0] as { n: number } | undefined)?.n ?? 0) : undefined,
    presents,
    pets,
    ...ownerExtras,
  });
  // 창밖 날씨: 오래됐으면 답한 뒤에 새로 받아 둔다(이번 답에는 지난 날씨).
  const w = weatherOf(couple);
  if (couple.place && (!w || t - w.at > WEATHER_EVERY)) c.executionCtx.waitUntil(refreshWeather(db, couple));
  if (owner) {
    // 화면이 '새 글' 점을 찍으려고 보는 마지막 때: 이웃의 방명록, 상대의 일기
    const [gb, diary] = await db.batch([
      db.prepare("SELECT MAX(created_at) AS at FROM guestbook WHERE home_id = ?").bind(couple.id),
      db.prepare("SELECT MAX(updated_at) AS at FROM diary WHERE couple_id = ? AND author_id <> ?").bind(couple.id, user.id),
    ]);
    view.news = {
      guestbook: (gb.results[0] as { at: number | null } | undefined)?.at ?? null,
      diary: (diary.results[0] as { at: number | null } | undefined)?.at ?? null,
    };
  }
  return c.json({ home: view, rewards, ...(added ? { added } : {}), ...(more ?? {}) });
}

/** 내 둥지와 그 안의 물건 하나(지금 시각으로 맞춘 뒤). */
async function myItem(c: C, id: string) {
  const { user, couple } = await myHome(c);
  const state = await tick(c.env.DB, couple, now());
  const item = state.items.find((i) => i.id === id);
  if (!item) fail(404, "no_item", "그 물건이 없어요.");
  return { user, couple, state, item };
}

function itemState(item: ItemRow, s: unknown, db: D1Database) {
  return db
    .prepare("UPDATE items SET state = ? WHERE id = ? AND state = ?")
    .bind(JSON.stringify(s), item.id, item.state);
}

/** 조건부 쓰기가 다른 요청에 밀렸으면(바뀐 줄 0) 다시 해 달라고 한다. */
function mustChange(result: D1Result | undefined) {
  if (!result || result.meta.changes === 0) fail(409, "busy", "동시에 다른 일이 있었어요. 한 번 더 눌러 주세요.");
}

// ── 로그인 ──────────────────────────────────────────────────────

/**
 * 새 둥지 한 채(처음 꽃잎, 먼지 시계, 초대 코드, 끼니 시각 - 정하지 않았으면 기본 시각). 그 다음에 사람과 처음 물건을 넣는다.
 * 처음 물건(STARTER)에 처음 가구가 다 들어 있어 kit 은 마지막 판(KIT_LEVEL)이다.
 */
function newHome(db: D1Database, coupleId: string, name: string, t: number, meals: MealTimes = DEFAULT_MEALS) {
  return db
    .prepare(
      `INSERT INTO couples (id, slug, name, coins, dirt_slot, invite_code, active_at, created_at, kit, meal_times, meal_t)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(coupleId, newId(8), name, START_COINS, dirtSlot(t), inviteCode(), t, t, KIT_LEVEL, JSON.stringify(meals), t);
}

/** 가입할 때 고른 끼니 시각(보내지 않았으면 기본 시각, 규칙에 맞지 않으면 다시 고르게 한다) */
function mealTimesOf(raw: unknown): MealTimes {
  if (raw === undefined || raw === null) return DEFAULT_MEALS;
  const bad = mealTimesError(raw);
  if (bad) fail(400, "bad_meals", bad);
  return raw as MealTimes;
}

/** 처음 둥지에 놓여 있는 물건들(그리고 연대기의 첫 줄, 도감의 첫 물건들) */
function starterItems(db: D1Database, coupleId: string, t: number) {
  return [
    chronicleStmt(db, coupleId, "home", "블라썸을 만들었어요", null, t),
    ...STARTER.map((s) => db.prepare("INSERT OR IGNORE INTO collected (couple_id, key, at) VALUES (?, ?, ?)").bind(coupleId, s.key, t)),
    ...starterRows(db, coupleId, t),
  ];
}

function starterRows(db: D1Database, coupleId: string, t: number) {
  return STARTER.map((s, i) => {
    const def = itemDef(s.key)!;
    const state = def.kind === "plant" ? newPlant(t, plantDef(s.key)!, 1) : def.kind === "tank" ? { clarity: 100, t } : null;
    return db
      .prepare(
        `INSERT INTO items (id, couple_id, key, place, x, y, flip, wall, state, created_at)
         VALUES (?, ?, ?, 'room', ?, ?, ?, ?, ?, ?)`,
      )
      .bind(newId(), coupleId, s.key, s.x, s.y, s.turn ?? 0, s.wall ?? null, state ? JSON.stringify(state) : null, t + i);
  });
}

/**
 * 새 사람 한 명을 넣는 쓰기들: 새 둥지를 짓거나(create) 초대 코드로 상대의 둥지에 들어간다(join).
 * 아이디·비밀번호로 가입할 때와 네이버·Google 로 처음 들어올 때(worker/oauth.ts) 같이 쓴다.
 */
async function memberStmts(
  db: D1Database,
  who: { userId: string; login: string; passHash: string; salt: string },
  b: Partial<{ name: string; mode: "create" | "join"; homeName: string; invite: string; meals: MealTimes }>,
  t: number,
) {
  const name = text(b.name, "이름", 1, 10);
  let coupleId: string;
  const insertUser = () =>
    db
      .prepare("INSERT INTO users (id, login, name, pass_hash, pass_salt, couple_id, created_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(who.userId, who.login, name, who.passHash, who.salt, coupleId, t, t);
  if (b.mode === "join") {
    const code = String(b.invite ?? "").trim().toUpperCase();
    const couple = code ? await db.prepare("SELECT * FROM couples WHERE invite_code = ?").bind(code).first<CoupleRow>() : null;
    if (!couple) fail(404, "bad_invite", "초대 코드를 찾지 못했어요. 상대에게 다시 받아 주세요.");
    coupleId = couple.id;
    return {
      coupleId,
      joined: true,
      stmts: [
        insertUser(),
        db.prepare("UPDATE couples SET invite_code = NULL, paired_at = ? WHERE id = ?").bind(t, coupleId),
        chronicleStmt(db, coupleId, "pair", "둘이 함께 살기 시작했어요", null, t),
      ],
    };
  }
  const homeName = text(b.homeName, "블라썸 이름", 1, 16);
  const meals = mealTimesOf(b.meals);
  coupleId = newId();
  return { coupleId, joined: false, stmts: [newHome(db, coupleId, homeName, t, meals), insertUser(), ...starterItems(db, coupleId, t)] };
}

/** 한 주소에서 하루 스무 번까지만 가입을 시도한다(초대 코드 맞히기, 계정 찍어내기 막기). */
async function guardSignup(c: C) {
  const ip = c.req.header("CF-Connecting-IP") ?? "local";
  if (!(await claim(c.env.DB, `ip:${ip}`, dayKey(now()), "signup", 20)))
    fail(429, "too_many", "오늘은 이 인터넷에서 가입을 너무 많이 시도했어요. 내일 다시 해 주세요.");
}

/**
 * 블라썸에는 네이버·Google(그리고 jarvis 입장권)로만 들어온다. 아이디·비밀번호 가입·로그인은 로컬 시험이 시험 계정을 만들고
 * 들어가는 데만 쓴다(.dev.vars 의 TEST_PASSWORD_AUTH=1). 운영에는 그 값이 없어 이 길이 닫혀 있다.
 */
function passwordAuth(c: C) {
  if ((c.env as { TEST_PASSWORD_AUTH?: string }).TEST_PASSWORD_AUTH !== "1") fail(404, "no_password", "블라썸에는 네이버나 Google 로 들어와요.");
}

app.post("/auth/signup", async (c) => {
  passwordAuth(c);
  const b = await body<{ login: string; name: string; pw: string; mode: "create" | "join"; homeName: string; invite: string; meals: MealTimes }>(c);
  const db = c.env.DB;
  await guardSignup(c);
  const login = String(b.login ?? "").trim().toLowerCase();
  if (!LOGIN_RE.test(login)) fail(400, "bad_login", "아이디는 영어 소문자, 숫자, 밑줄(_)로 3~20자예요.");
  if (autoLogin(login)) fail(400, "bad_login", "다른 아이디를 골라 주세요.");
  const pw = checkClientHash(b.pw);
  if (await db.prepare("SELECT 1 FROM users WHERE login = ?").bind(login).first())
    fail(409, "login_taken", "이미 누가 쓰는 아이디예요.");

  const t = now();
  const userId = newId();
  const salt = newId(16);
  const { coupleId, joined, stmts } = await memberStmts(db, { userId, login, passHash: await hashForStore(pw, salt), salt }, b, t);
  await write(db, stmts);
  await startSession(c, userId);
  if (joined) notify(c, coupleId, "home");
  return c.json({ me: await meOf(db, userId) });
});

app.post("/auth/login", async (c) => {
  passwordAuth(c);
  const b = await body<{ login: string; pw: string }>(c);
  const db = c.env.DB;
  const login = String(b.login ?? "").trim().toLowerCase();
  if (!LOGIN_RE.test(login)) fail(401, "bad_login", "아이디나 비밀번호가 맞지 않아요.");
  const pw = checkClientHash(b.pw);
  await guardLogin(db, login);
  const userId = await checkPassword(db, login, pw);
  if (!userId) {
    await noteFail(db, login);
    fail(401, "bad_login", "아이디나 비밀번호가 맞지 않아요.");
  }
  await db.prepare("DELETE FROM login_fails WHERE login = ?").bind(login).run();
  await startSession(c, userId);
  return c.json({ me: await meOf(db, userId) });
});

app.post("/auth/logout", async (c) => {
  await endSession(c);
  return c.json({ ok: true });
});

/**
 * inside: 이 로그인이 jarvis 입장권으로 생겼나(네이버·Google 로 밖에서 들어온 사람은 아니다).
 * 네이버·Google 을 잇지 않은 jarvis 계정은 입장권 말고는 들어올 길이 없으니, 쿠키에 표시가 없어도 안이다(ticketOnly).
 */
async function meOf(db: D1Database, userId: string, inside = false) {
  const me = await db
    .prepare(
      `SELECT u.id, u.login, u.name, u.named, u.couple_id, u.birthday, c.slug AS home,
              (SELECT group_concat(l.provider) FROM sso_links l WHERE l.user_id = u.id) AS links
       FROM users u JOIN couples c ON c.id = u.couple_id WHERE u.id = ?`,
    )
    .bind(userId)
    .first<{ id: string; login: string; name: string; named: number; couple_id: string; birthday: string | null; home: string; links: string | null }>();
  if (!me) return null;
  const partner = await db
    .prepare("SELECT id, name FROM users WHERE couple_id = ? AND id <> ?")
    .bind(me.couple_id, me.id)
    .first<{ id: string; name: string }>();
  const links = (me.links ?? "").split(",");
  const jarvis = links.includes("jarvis");
  const naver = links.includes("naver");
  const google = links.includes("google");
  const ticketOnly = jarvis && !naver && !google;
  return {
    id: me.id,
    login: me.login,
    name: me.name,
    home: me.home,
    partner: partner ?? null,
    named: Boolean(me.named),
    via: jarvis ? ("jarvis" as const) : null,
    birthday: me.birthday,
    inside: inside || ticketOnly,
    naver,
    google,
  };
}

// ── jarvis 에서 들어오기 ─────────────────────────────────────────
//
// jarvis 웹(jarvis.choigonyok.com)이 로그인한 사람의 자리(운영자 owner, 손님 guest)를
// JARVIS_SSO_SECRET 으로 서명한 1분짜리 입장권을 만들어 둥지 화면(iframe)을 이 주소로 연다.
//   v1.<who>.<만료 초>.<nonce>.<HMAC-SHA256("dungji:<who>:<만료>:<nonce>")>
// 처음 온 자리는 둥지 계정을 만들어 잇는다. 둘은 같은 둥지에 산다: 먼저 온 쪽이 둥지를 짓고,
// 나중에 온 쪽이 그 둥지로 들어간다. 이름은 처음 들어온 화면이 묻는다(named = 0).

function ssoPage(c: C, title: string, detail: string, status: 400 | 401 | 404) {
  return c.html(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>블라썸</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;font-family:system-ui,sans-serif;background:#e9efed;color:#26302d;text-align:center;padding:24px;box-sizing:border-box">
<div><p style="font-size:19px;font-weight:700;margin:0 0 6px">${title}</p><p style="margin:0;color:#5e6b67">${detail}</p></div></body>`,
    status,
  );
}

async function jarvisUser(db: D1Database, who: "owner" | "guest") {
  const link = await db
    .prepare("SELECT user_id FROM sso_links WHERE provider = 'jarvis' AND subject = ?")
    .bind(who)
    .first<{ user_id: string }>();
  if (link) return link.user_id;

  const other = await db
    .prepare(
      `SELECT u.couple_id, (SELECT COUNT(*) FROM users m WHERE m.couple_id = u.couple_id) AS members
       FROM sso_links l JOIN users u ON u.id = l.user_id WHERE l.provider = 'jarvis' AND l.subject = ?`,
    )
    .bind(who === "owner" ? "guest" : "owner")
    .first<{ couple_id: string; members: number }>();
  const t = now();
  const userId = newId();
  const salt = newId(16);
  // 비밀번호로는 들어올 수 없다: 아무도 모르는 값을 다져 둔다.
  const passHash = await hashForStore(newId(32), salt);
  const stmts: D1PreparedStatement[] = [];
  let coupleId = other && other.members < 2 ? other.couple_id : null;
  if (!coupleId) {
    coupleId = newId();
    stmts.push(newHome(db, coupleId, UNSET_HOME_NAMES[0], t));
  }
  stmts.push(
    db
      .prepare(
        "INSERT INTO users (id, login, name, pass_hash, pass_salt, couple_id, named, created_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)",
      )
      .bind(userId, `j_${who}_${newId(6)}`, who === "owner" ? "나" : "상대", passHash, salt, coupleId, t, t),
    db.prepare("INSERT INTO sso_links (provider, subject, user_id) VALUES ('jarvis', ?, ?)").bind(who, userId),
  );
  if (other && coupleId === other.couple_id)
    stmts.push(
      db.prepare("UPDATE couples SET invite_code = NULL, paired_at = ? WHERE id = ?").bind(t, coupleId),
      chronicleStmt(db, coupleId, "pair", "둘이 함께 살기 시작했어요", null, t),
    );
  else stmts.push(...starterItems(db, coupleId, t));
  await write(db, stmts);
  return userId;
}

app.get("/sso/jarvis", async (c) => {
  const secret = c.env.JARVIS_SSO_SECRET;
  if (!secret) return ssoPage(c, "jarvis 로 들어오기가 꺼져 있어요", "블라썸 Worker 에 JARVIS_SSO_SECRET 이 없어요.", 404);
  const parts = (c.req.query("ticket") ?? "").split(".");
  const [v, who, exp, nonce, sig] = parts;
  if (parts.length !== 5 || v !== "v1" || (who !== "owner" && who !== "guest") || !/^\d{9,12}$/.test(exp) || !/^[0-9a-f]{16,64}$/.test(nonce))
    return ssoPage(c, "입장권이 맞지 않아요", "jarvis 에서 블라썸을 다시 열어 주세요.", 400);
  if (Number(exp) * 1000 < now()) return ssoPage(c, "입장권이 만료됐어요", "jarvis 에서 블라썸을 다시 열어 주세요.", 401);
  if (!sameText(await hmacHex(secret, `dungji:${who}:${exp}:${nonce}`), sig ?? ""))
    return ssoPage(c, "입장권이 맞지 않아요", "jarvis 에서 블라썸을 다시 열어 주세요.", 401);
  const db = c.env.DB;
  const used = await db
    .prepare("INSERT OR IGNORE INTO sso_used (nonce, expires_at) VALUES (?, ?)")
    .bind(nonce, Number(exp) * 1000)
    .run();
  if (!used.meta.changes) return ssoPage(c, "이미 쓴 입장권이에요", "jarvis 에서 블라썸을 다시 열어 주세요.", 401);
  c.executionCtx.waitUntil(db.prepare("DELETE FROM sso_used WHERE expires_at < ?").bind(now() - 3_600_000).run());
  const userId = await jarvisUser(db, who);
  await startSession(c, userId, "jarvis");
  const me = (await meOf(db, userId))!;
  // 콘솔이 지금 쓰는 테마(밤·낮)와 홈 화면 앱으로 떠 있는지를 화면에 넘긴다(src/lib/theme.ts, src/lib/embed.ts).
  const theme = c.req.query("theme");
  const pass = new URLSearchParams();
  if (theme === "dark" || theme === "light") pass.set("theme", theme);
  if (c.req.query("app") === "1") pass.set("app", "1");
  return c.redirect(`/h/${me.home}${pass.size ? `?${pass}` : ""}`, 302);
});

app.get("/me", async (c) => {
  const user = c.get("user");
  // oauth: 현관에 단추를 세울 공급자(앱 정보가 있는 것)
  return c.json({ me: user ? await meOf(c.env.DB, user.id, insideJarvis(c)) : null, oauth: oauthOn(c.env) });
});

app.patch("/me", async (c) => {
  const user = requireUser(c);
  const b = await body<{ name: string }>(c);
  const name = text(b.name, "이름", 1, 10);
  await c.env.DB.prepare("UPDATE users SET name = ?, named = 1 WHERE id = ?").bind(name, user.id).run();
  notify(c, user.couple_id, "home");
  return c.json({ me: await meOf(c.env.DB, user.id, insideJarvis(c)) });
});

/**
 * 이 로그인이 jarvis 입장권으로 생겼나. 네이버·Google 을 잇지 않은 jarvis 계정은 입장권 말고는 들어올 길이 없어 쿠키에 표시가
 * 없어도 그렇다. 네이버·Google 을 이은 뒤로는 그걸로 밖에서 들어온 로그인일 수 있어 쿠키의 표시로만 안다.
 */
async function ticketed(c: C, user: UserRow) {
  if (insideJarvis(c)) return true;
  const links = await c.env.DB.prepare("SELECT provider FROM sso_links WHERE user_id = ?").bind(user.id).all<{ provider: string }>();
  const has = (p: string) => links.results.some((l) => l.provider === p);
  return has("jarvis") && !has("naver") && !has("google");
}

// ── 둥지 ────────────────────────────────────────────────────────

/** 한 번만 받는 것을 받는다(둥지마다). 처음이면 true. */
async function milestone(db: D1Database, coupleId: string, key: string, t: number) {
  const r = await db.prepare("INSERT OR IGNORE INTO milestones (couple_id, key, at) VALUES (?, ?, ?)").bind(coupleId, key, t).run();
  return r.meta.changes > 0;
}

/** 그때의 방(연대기) */
function snapshot(couple: CoupleRow, items: ItemRow[]): RoomSnapshot {
  return {
    size: couple.size,
    wallpaper: couple.wallpaper,
    floor: couple.floor,
    items: items
      .filter((i) => i.place === "room")
      .map((i) => {
        const engrave = readEngrave(i.engrave);
        return { key: i.key, x: i.x, y: i.y, turn: i.flip, wall: i.wall, ...(engrave ? { engrave } : {}) };
      }),
  };
}

function chronicleStmt(db: D1Database, coupleId: string, kind: string, title: string, room: RoomSnapshot | null, t: number) {
  return db
    .prepare("INSERT INTO chronicle (id, couple_id, kind, title, room, at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(newId(), coupleId, kind, title, room ? JSON.stringify(room) : null, t);
}

/** 이 사람이 그 둥지에 들어갈 수 있나. 못 들어가면 그 까닭. */
async function closedTo(db: D1Database, couple: CoupleRow, user: UserRow): Promise<HttpError | null> {
  if (user.couple_id === couple.id) return null;
  const blocked = await db
    .prepare("SELECT 1 FROM blocks WHERE (couple_id = ? AND blocked_id = ?) OR (couple_id = ? AND blocked_id = ?)")
    .bind(couple.id, user.couple_id, user.couple_id, couple.id)
    .first();
  if (blocked) return new HttpError(403, "blocked", "들어갈 수 없는 블라썸이에요.");
  if (couple.privacy === "none") return new HttpError(403, "closed", "지금은 둘만 지내는 블라썸이에요.");
  if (couple.privacy === "neighbors" && !(await isNeighbor(db, couple.id, user.couple_id)))
    return new HttpError(403, "neighbors", "이웃에게만 열린 블라썸이에요. 이 블라썸이 우리 블라썸에 먼저 놀러 와야 이웃이 돼요.");
  return null;
}

/** host 둥지의 누군가가 guest 둥지에 놀러 간 적이 있나(host 가 guest 를 이웃으로 안다) */
async function isNeighbor(db: D1Database, hostId: string, guestId: string) {
  const r = await db
    .prepare("SELECT 1 FROM visits v JOIN users u ON u.id = v.visitor_id WHERE v.home_id = ? AND u.couple_id = ? LIMIT 1")
    .bind(guestId, hostId)
    .first();
  return Boolean(r);
}

/** 그날 처음 들어온 주인에게: 하루 용돈(예쁨), 기념일 선물, 새로 다 모은 세트 */
/**
 * 처음 가구의 판. 1: 서랍장·옷걸이 스탠드(넣어 두기는 수납 가구로, 옷 갈아입기는 옷걸이로, shared/storage.ts).
 * 2: 식탁·작은 냉장고(끼니마다 식탁에 밥을 차리고 남은 밥은 냉장고에, shared/meals.ts). 새 둥지는 처음 물건(STARTER)으로 다 받는다.
 */
const KIT_LEVEL = 2;
const KITS: { level: number; keys: string[]; line: string; tell: string }[] = [
  {
    level: 1,
    keys: ["dresser", "coat_rack"],
    line: "서랍장과 옷걸이 스탠드가 들어왔어요",
    tell: "서랍장과 옷걸이 스탠드를 들였어요. 서랍장에 물건을 넣어 두고, 옷걸이에서 옷을 갈아입어요",
  },
  {
    level: 2,
    keys: ["table_dining", "fridge_mini"],
    line: "식탁과 작은 냉장고가 들어왔어요",
    tell: "식탁과 작은 냉장고를 들였어요. 끼니마다 식탁에 밥이 차려지고, 남은 밥은 냉장고에 들어가요",
  },
];

/**
 * 처음 가구를 아직 받지 않은 블라썸(그 가구가 생기기 전에 만든 블라썸)에 모자란 판의 가구를 방의 빈자리에 놓아 준다.
 * 1판: 어느 수납 가구에도 들지 않은 넣어 둔 물건은 그 서랍장에 담는다(칸보다 많아도 그대로 두고, 칸이 날 때까지 더 넣지만 못한다).
 * 2판: 방에 같은 종류(식탁, 냉장고)가 이미 있으면 들이지 않고, 넣어 둔 것이 있으면 그것을 방에 꺼내 놓는다.
 * 방에 빈자리가 없으면 그 가구는 넣어 둔 물건이 된다. 한 블라썸에 판마다 한 번(couples.kit).
 */
async function ensureKit(c: C, couple: CoupleRow, t: number): Promise<Reward[]> {
  if (couple.kit >= KIT_LEVEL) return [];
  const db = c.env.DB;
  const from = couple.kit;
  const mine = await db.prepare("UPDATE couples SET kit = ? WHERE id = ? AND kit = ?").bind(KIT_LEVEL, couple.id, from).run();
  if (!mine.meta.changes) return [];
  try {
    const state = await tick(db, couple, t);
    const room = placed(state.items);
    const stmts: D1PreparedStatement[] = [];
    const told: Reward[] = [];
    for (const kit of KITS) {
      if (kit.level <= from) continue;
      let dresser: string | null = null;
      let added = false;
      for (const key of kit.keys) {
        const def = itemDef(key)!;
        // 2판은 같은 종류(식탁끼리, 냉장고끼리)가 방에 있으면 들이지 않는다
        const kind = (k: string) => (MEAL_TABLES.includes(key) ? MEAL_TABLES.includes(k) : foodOf(key) > 0 ? foodOf(k) > 0 : k === key);
        if (kit.level === 2 && room.some((p) => kind(p.key))) continue;
        // 2판: 넣어 둔 같은 종류가 있으면 새로 들이지 않고 그것을 방에 꺼내 놓는다(자리가 없으면 그대로 둔다)
        const stored = kit.level === 2 ? state.items.find((i) => i.place === "storage" && kind(i.key)) : undefined;
        if (stored) {
          const at = findSpot(room, couple.size, itemDef(stored.key)!);
          if (!at) continue;
          room.push({ id: stored.id, key: stored.key, ...at });
          stmts.push(db.prepare("UPDATE items SET place = 'room', x = ?, y = ?, flip = ?, wall = ?, stored_at = NULL, inside = NULL WHERE id = ?").bind(at.x, at.y, at.turn, at.wall, stored.id));
          added = true;
          continue;
        }
        const spot = findSpot(room, couple.size, def);
        const id = newId();
        if (spot) room.push({ id, key, ...spot });
        if (key === "dresser" && spot) dresser = id;
        // 방에 자리가 없으면 넣어 둔 물건으로(빈 칸이 가장 많은 수납 가구에)
        const box = spot ? null : roomiest(state.items);
        stmts.push(
          db
            .prepare(
              `INSERT INTO items (id, couple_id, key, place, x, y, flip, wall, stored_at, inside, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(id, couple.id, key, spot ? "room" : "storage", spot?.x ?? 0, spot?.y ?? 0, spot?.turn ?? 0, spot?.wall ?? null, spot ? null : t, box?.id ?? null, t),
          db.prepare("INSERT OR IGNORE INTO collected (couple_id, key, at) VALUES (?, ?, ?)").bind(couple.id, key, t),
        );
        added = true;
      }
      if (dresser) stmts.push(db.prepare("UPDATE items SET inside = ? WHERE couple_id = ? AND place = 'storage' AND inside IS NULL").bind(dresser, couple.id));
      if (added) {
        stmts.push(chronicleStmt(db, couple.id, "home", kit.line, null, t));
        told.push({ delta: 0, reason: kit.tell });
      }
    }
    if (stmts.length) {
      await write(db, stmts);
      notify(c, couple.id, "home", [{ k: "decorate" }]);
    }
    return told;
  } catch (err) {
    await db.prepare("UPDATE couples SET kit = ? WHERE id = ?").bind(from, couple.id).run();
    throw err;
  }
}

async function homeRewards(c: C, couple: CoupleRow, user: UserRow, t: number): Promise<Reward[]> {
  const db = c.env.DB;
  const day = dayKey(t);
  const out: Reward[] = [];
  const state = await tick(db, couple, t);
  const room = state.items.filter((i) => i.place === "room");
  if (await milestone(db, couple.id, `allowance:${day}`, t)) {
    const view = homeView(couple, state, t, { owner: true, members: [], visits: { today: 0, recent: [] }, traces: [], hearts: { today: 0, mine: false }, photos: [], presents: [], pets: [] });
    const n = allowance(view.beauty);
    const reason = `오늘의 용돈(예쁨 ${view.beauty}점)`;
    await write(db, coinStmts(db, couple.id, n, reason, user.id, t));
    out.push({ delta: n, reason });
  }
  const anniv = anniversaryOn(couple.since, day);
  if (anniv && couple.paired_at && dayKey(couple.paired_at) <= day && (await milestone(db, couple.id, anniv.key, t))) {
    const key = anniversaryGift(anniv);
    await write(db, [
      db
        .prepare("INSERT INTO gifts (id, to_couple, from_couple, from_user, key, state, note, at) VALUES (?, ?, NULL, NULL, ?, NULL, ?, ?)")
        .bind(newId(), couple.id, key, `${anniv.label}을 축하해요`, t),
      chronicleStmt(db, couple.id, "anniv", `${anniv.label}을 맞았어요`, snapshot(couple, state.items), t),
    ]);
    out.push({ delta: 0, reason: `${anniv.label}이에요. 우편함에 선물이 왔어요` });
  }
  for (const set of completeSets(room.map((i) => i.key))) {
    if (!(await milestone(db, couple.id, `set:${set.key}`, t))) continue;
    await write(db, [
      ...coinStmts(db, couple.id, set.reward, `'${set.name}' 다 모으기`, user.id, t),
      chronicleStmt(db, couple.id, "set", `'${set.name}'을 다 모았어요`, snapshot(couple, state.items), t),
    ]);
    out.push({ delta: set.reward, reason: `'${set.name}' 세트를 다 모았어요` });
  }
  return out;
}

app.get("/homes/:slug", async (c) => {
  const user = requireUser(c);
  const db = c.env.DB;
  const couple = await homeBySlug(c, c.req.param("slug"));
  const closed = await closedTo(db, couple, user);
  if (closed) throw closed;
  const t = now();
  const day = dayKey(t);
  const rewards: Reward[] = [];
  if (user.couple_id === couple.id) {
    if (await claim(db, user.id, day, "attend", 1)) {
      await write(db, [...coinStmts(db, couple.id, REWARD.attend, "오늘 첫 방문", user.id, t), passXp(db, couple.id, PASS_XP.attend, t)]);
      rewards.push({ delta: REWARD.attend, reason: "오늘 첫 방문" });
    }
    rewards.push(...(await homeRewards(c, couple, user, t)));
    rewards.push(...(await ensureKit(c, couple, t)));
    if (t - couple.active_at > 5 * 60_000)
      await db.prepare("UPDATE couples SET active_at = ? WHERE id = ?").bind(t, couple.id).run();
    if (t - user.seen_at > 60_000) await db.prepare("UPDATE users SET seen_at = ? WHERE id = ?").bind(t, user.id).run();
  } else {
    const r = await db
      .prepare("INSERT OR IGNORE INTO visits (home_id, visitor_id, day, at) VALUES (?, ?, ?, ?)")
      .bind(couple.id, user.id, day, t)
      .run();
    if (r.meta.changes > 0) {
      await db.prepare("UPDATE couples SET visits_total = visits_total + 1 WHERE id = ?").bind(couple.id).run();
      notify(c, couple.id, "home");
    } else {
      await db.prepare("UPDATE visits SET at = ? WHERE home_id = ? AND visitor_id = ? AND day = ?").bind(t, couple.id, user.id, day).run();
    }
  }
  return respondHome(c, couple.id, rewards);
});

app.patch("/home", async (c) => {
  const { couple } = await myHome(c);
  const b = await body<{ name: string; intro: string; since: string | null; listed: boolean; privacy: Privacy; place: string | null; outlook: string | null }>(c);
  const next = {
    name: b.name !== undefined ? text(b.name, "블라썸 이름", 1, 16) : couple.name,
    intro: b.intro !== undefined ? text(b.intro, "한 줄 소개", 0, 60) : couple.intro,
    since: couple.since,
    listed: b.listed !== undefined ? (b.listed ? 1 : 0) : couple.listed,
    privacy: couple.privacy,
    place: couple.place,
    outlook: couple.outlook,
  };
  if (b.outlook !== undefined) {
    if (b.outlook !== null && b.outlook !== "" && !isOutlook(b.outlook)) fail(400, "bad_input", "창밖 풍경을 다시 골라 주세요.");
    next.outlook = b.outlook || null;
  }
  if (b.privacy !== undefined) {
    if (b.privacy !== "all" && b.privacy !== "neighbors" && b.privacy !== "none") fail(400, "bad_input", "누가 놀러 올 수 있는지 다시 골라 주세요.");
    next.privacy = b.privacy;
  }
  if (b.place !== undefined) {
    if (b.place !== null && b.place !== "" && !placeDef(b.place)) fail(400, "bad_input", "동네를 다시 골라 주세요.");
    next.place = b.place || null;
  }
  if (b.since !== undefined) {
    if (b.since !== null && b.since !== "" && (!isDay(b.since) || b.since > dayKey(now())))
      fail(400, "bad_input", "처음 만난 날을 다시 골라 주세요.");
    next.since = b.since || null;
  }
  await c.env.DB.prepare("UPDATE couples SET name = ?, intro = ?, since = ?, listed = ?, privacy = ?, place = ?, outlook = ? WHERE id = ?")
    .bind(next.name, next.intro, next.since, next.listed, next.privacy, next.place, next.outlook, couple.id)
    .run();
  if (next.place && next.place !== couple.place) c.executionCtx.waitUntil(refreshWeather(c.env.DB, { ...couple, place: next.place }));
  const acts: Act[] = [];
  if (next.name !== couple.name) acts.push({ k: "home", field: "name" });
  if (next.intro !== couple.intro) acts.push({ k: "home", field: "intro" });
  if (next.since && next.since !== couple.since) acts.push({ k: "home", field: "since" });
  if (next.outlook && next.outlook !== couple.outlook) acts.push({ k: "home", field: "outlook" });
  notify(c, couple.id, "home", acts);
  return respondHome(c, couple.id);
});

/**
 * 초대 코드가 어느 블라썸의 것인지: 초대 링크로 온 사람의 현관과 코드를 적는 칸이 '누가 어느 블라썸으로 불렀는지'를 보인다.
 * 로그인 없이 받으므로 블라썸 이름과 부른 사람의 이름만 알리고, 한 인터넷 주소에서 하루에 물을 수 있는 수를 센다.
 */
app.get("/invite/:code", async (c) => {
  const ip = c.req.header("CF-Connecting-IP") ?? "local";
  if (!(await claim(c.env.DB, `ip:${ip}`, dayKey(now()), "invite", 60))) fail(429, "too_many", "잠시 뒤에 다시 해 주세요.");
  const code = c.req.param("code").trim().toUpperCase();
  const row = /^[A-Z0-9]{6}$/.test(code)
    ? await c.env.DB.prepare(
        `SELECT c.name AS home, u.name AS by, u.named FROM couples c
         JOIN users u ON u.couple_id = c.id
         WHERE c.invite_code = ? ORDER BY u.created_at LIMIT 1`,
      )
        .bind(code)
        .first<{ home: string; by: string; named: number }>()
    : null;
  if (!row) fail(404, "bad_invite", "초대 코드를 찾지 못했어요. 상대에게 다시 받아 주세요.");
  return c.json({ invite: { home: row.home, by: row.named ? row.by : null } });
});

app.post("/home/invite", async (c) => {
  const { couple } = await myHome(c);
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE couple_id = ?").bind(couple.id).first<{ n: number }>();
  if ((count?.n ?? 0) >= 2) fail(409, "home_full", "이미 둘이 함께 살고 있어요.");
  await c.env.DB.prepare("UPDATE couples SET invite_code = ? WHERE id = ?").bind(inviteCode(), couple.id).run();
  return respondHome(c, couple.id);
});

/** 날짜별 평균 행복도(그래프): 둥지의 두 사람만. to(한국 날짜, 없으면 오늘)까지 days 일(7~63) */
app.get("/members/:id/happy", async (c) => {
  const { couple } = await myHome(c);
  const who = await c.env.DB.prepare("SELECT id FROM users WHERE id = ? AND couple_id = ?").bind(c.req.param("id"), couple.id).first<{ id: string }>();
  if (!who) fail(404, "no_member", "그 사람은 이 블라썸에 없어요.");
  const today = dayKey(now());
  const asked = c.req.query("to") ?? today;
  const to = isDay(asked) && asked <= today ? asked : today;
  const days = Math.max(7, Math.min(63, Number(c.req.query("days")) || 28));
  return c.json({ days: await happyDays(c.env.DB, who.id, to, days) });
});

/** 끼니 시각 바꾸기(shared/meals.ts 의 규칙). 이미 차린 접시는 그대로 두고 다음 끼니부터 새 시각으로 차린다. */
app.put("/home/meals", async (c) => {
  const { couple } = await myHome(c);
  const b = await body<{ times: MealTimes }>(c);
  const bad = mealTimesError(b.times);
  if (bad) fail(400, "bad_meals", bad);
  await c.env.DB.prepare("UPDATE couples SET meal_times = ? WHERE id = ?").bind(JSON.stringify(b.times), couple.id).run();
  notify(c, couple.id, "home");
  return respondHome(c, couple.id, [{ delta: 0, reason: "끼니 시각을 바꿨어요" }]);
});

app.get("/ledger", async (c) => {
  const { user, couple } = await myHome(c);
  const db = c.env.DB;
  const [rows] = await db.batch([
    db
      .prepare(
        `SELECT l.delta, l.reason, u.name AS by, l.at FROM ledger l LEFT JOIN users u ON u.id = l.by_id
         WHERE l.couple_id = ? ORDER BY l.at DESC, l.id DESC LIMIT 40`,
      )
      .bind(couple.id),
    // 내역을 봤다: 꽃잎 칩의 새 표시(행복도 꽃잎)를 지운다
    db.prepare("UPDATE users SET ledger_seen = ? WHERE id = ?").bind(now(), user.id),
  ]);
  return c.json({ rows: rows.results as unknown as LedgerRow[] });
});

// ── 방 꾸미기·넣어 두기 ──────────────────────────────────────────

/**
 * 요청의 돌린 정도(0~3, 위에서 보아 시계 반대 방향으로 90도씩). 좌우 뒤집기만 알던 화면은 flip 을 보낸다(참이면 1).
 * items.flip 칸에 그대로 둔다.
 */
function turnOf(b: { turn?: unknown; flip?: unknown }) {
  if (b.turn === undefined) return b.flip ? 1 : 0;
  const n = Number(b.turn);
  if (!Number.isInteger(n) || n < 0 || n > 3) fail(400, "bad_input", "돌린 방향을 다시 골라 주세요.");
  return n;
}

app.post("/items/:id/move", async (c) => {
  const { couple, state, item } = await myItem(c, c.req.param("id"));
  if (item.place !== "room") fail(409, "not_in_room", "넣어 둔 물건은 먼저 방에 꺼내 주세요.");
  const def = itemDef(item.key)!;
  const b = await body<{ x: number; y: number; turn: number; flip: boolean; wall: "left" | "right" }>(c);
  const x = Number(b.x);
  const y = Number(b.y ?? 0);
  const turn = turnOf(b);
  if (!Number.isInteger(x) || !Number.isInteger(y)) fail(400, "bad_input", "놓을 자리를 다시 골라 주세요.");
  const room = placed(state.items);
  if (def.kind === "wall") {
    const wall = b.wall === "left" ? "left" : "right";
    if (!fitsWall(room, couple.size, def, wall, x, item.id)) fail(409, "no_room", "그 자리에는 다른 장식이 있어요.");
    await c.env.DB.prepare("UPDATE items SET x = ?, y = 0, flip = 0, wall = ? WHERE id = ?").bind(x, wall, item.id).run();
  } else {
    if (!fitsFloor(room, couple.size, def, x, y, turn, item.id)) fail(409, "no_room", "그 자리에는 놓을 수 없어요.");
    // 가구를 옮기거나 돌리면 그 위에 올린 소품도 같은 칸에 붙어 따라간다(shared/rules.ts 의 carried)
    const me = room.find((p) => p.id === item.id);
    const along = me ? carried(room, me, { x, y, turn }) : [];
    await write(c.env.DB, [
      c.env.DB.prepare("UPDATE items SET x = ?, y = ?, flip = ? WHERE id = ?").bind(x, y, turn, item.id),
      ...along.map((a) => c.env.DB.prepare("UPDATE items SET x = ?, y = ?, flip = ? WHERE id = ? AND couple_id = ?").bind(a.x, a.y, a.turn, a.id, couple.id)),
    ]);
  }
  notify(c, couple.id, "home", [{ k: "decorate" }]);
  return respondHome(c, couple.id);
});

/**
 * 꾸민 것을 한 번에 저장한다: 화면은 꾸미는 동안 옮기기·돌리기·벽 바꾸기·넣어 두기를 모아 두었다가 '다 꾸몄어요'에서 보낸다
 * ('돌아가기'면 보내지 않는다). items 는 바꾼 물건마다 놓을 자리 {id, x, y, turn, wall} 이나 넣어 둘 수납 가구 {id, into}.
 * 다 맞아야 저장하고 하나라도 안 맞으면 아무것도 바꾸지 않는다. 넣어 두기는 /items/:id/store 와 같은 규칙을 차례로 보고,
 * 자리는 다 옮기고 넣어 둔 뒤의 방에서 본다(서로 자리를 바꾼 둘도 저장된다). 가구 위의 소품은 화면이 함께 옮겨 보낸다.
 */
app.post("/items/arrange", async (c) => {
  const { couple } = await myHome(c);
  const b = await body<{ items: unknown }>(c);
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 300) fail(400, "bad_input", "꾸민 것을 다시 저장해 주세요.");
  const t = now();
  const state = await tick(c.env.DB, couple, t);
  const items = state.items.map((i) => ({ ...i }));
  const byId = new Map(items.map((i) => [i.id, i]));
  const moved: ItemRow[] = [];
  const stored: ItemRow[] = [];
  const asks: { item: ItemRow; into: string }[] = [];
  const seen = new Set<string>();
  for (const raw of b.items as { id?: unknown; x?: unknown; y?: unknown; turn?: unknown; wall?: unknown; into?: unknown }[]) {
    const item = byId.get(String(raw?.id ?? ""));
    if (!item || seen.has(item.id)) fail(404, "no_item", "그 물건이 없어요. 다시 꾸며 주세요.");
    seen.add(item.id);
    if (item.place !== "room") fail(409, "not_in_room", "넣어 둔 물건은 먼저 방에 꺼내 주세요.");
    if (raw.into !== undefined) {
      asks.push({ item, into: String(raw.into) });
      continue;
    }
    const x = Number(raw.x);
    const y = Number(raw.y ?? 0);
    if (!Number.isInteger(x) || !Number.isInteger(y)) fail(400, "bad_input", "놓을 자리를 다시 골라 주세요.");
    if (itemDef(item.key)!.kind === "wall") Object.assign(item, { x, y: 0, flip: 0, wall: raw.wall === "left" ? "left" : "right" });
    else Object.assign(item, { x, y, flip: turnOf(raw), wall: null });
    moved.push(item);
  }
  // 넣어 두기: 하나씩 그때의 방(옮긴 자리, 앞서 넣은 것)으로 본다
  let closet: Closet | null = null;
  let freed = 0;
  for (const { item, into } of asks) {
    const last = lastEssential(items, item.id);
    if (last) fail(409, "essential", lastEssentialText(last));
    const box = boxesOf(items).find((x) => x.id === into);
    if (!box) fail(409, "no_box", "그 수납 가구가 방에 없어요.");
    const name = itemDef(box.key)!.name;
    if (box.id === item.id) fail(409, "self", `${josa(name, "은", "는")} 자기 안에 넣을 수 없어요.`);
    if (box.used >= box.holds) fail(409, "box_full", `${josa(name, "이", "가")} 꽉 찼어요(${box.holds}칸).`);
    if (holdsOf(item.key) > 0 && insideOf(items, item.id).length) fail(409, "not_empty", "안에 든 물건을 먼저 꺼내 주세요.");
    if ([...perches(placed(items)).values()].some((p) => p.on === item.id)) fail(409, "not_empty", ON_TOP_TEXT);
    if (isDressing(item.key)) {
      closet ??= await closetFor(c.env.DB, couple.id);
      freed += hangsOf(item.key);
      const left = closet.hangs - freed;
      if (closet.used > left)
        fail(409, "closet_in_use", `${josa(itemDef(item.key)!.name, "을", "를")} 치우면 옷 ${closet.used}벌을 걸 자리가 모자라요(남는 자리 ${left}벌). 다른 옷 가구를 먼저 들여 주세요.`);
    }
    Object.assign(item, { place: "storage", inside: box.id });
    stored.push(item);
  }
  const room = placed(items);
  for (const item of moved) {
    const def = itemDef(item.key)!;
    const fits = item.wall ? fitsWall(room, couple.size, def, item.wall, item.x, item.id) : fitsFloor(room, couple.size, def, item.x, item.y, item.flip, item.id);
    if (!fits) fail(409, "no_room", `${josa(def.name, "을", "를")} 둔 자리에 다른 물건이 있어요. 자리를 바꿔 다시 저장해 주세요.`);
  }
  const db = c.env.DB;
  await write(db, [
    ...moved.map((i) => db.prepare("UPDATE items SET x = ?, y = ?, flip = ?, wall = ? WHERE id = ? AND couple_id = ? AND place = 'room'").bind(i.x, i.y, i.flip, i.wall, i.id, couple.id)),
    ...stored.map((i) => db.prepare("UPDATE items SET place = 'storage', inside = ?, stored_at = ? WHERE id = ? AND couple_id = ? AND place = 'room'").bind(i.inside, t, i.id, couple.id)),
  ]);
  // 켜 둔 TV·음악을 넣어 두면 즐거움의 켜진 때도 맞춘다
  if (stored.some((i) => funOf(i.key))) await syncFun(db, couple.id, now());
  notify(c, couple.id, "home", [{ k: "decorate" }]);
  return respondHome(c, couple.id);
});

/**
 * 넣어 두기: 방에 놓인 수납 가구 하나(into) 안에 넣는다. 넣어 둔 물건을 다른 수납 가구로 옮길 때도 쓴다.
 * into 가 없으면 빈 칸이 가장 많은 수납 가구에. 수납 가구 자체는 안이 비어 있어야 넣어 둔다.
 */
app.post("/items/:id/store", async (c) => {
  const { couple, state, item } = await myItem(c, c.req.param("id"));
  const b = await body<{ into: string }>(c);
  // 필수 가구(식탁·냉장고·침대·수납 가구·옷 가구)는 그 종류의 마지막 하나를 방에서 뺄 수 없다(shared/essentials.ts)
  const last = lastEssential(state.items, item.id);
  if (last) fail(409, "essential", lastEssentialText(last));
  const boxes = boxesOf(state.items);
  if (!boxes.length) fail(409, "no_box", "방에 수납 가구가 없어요. 서랍장 같은 수납 가구를 들이면 넣어 둘 수 있어요.");
  const box = b.into ? boxes.find((x) => x.id === String(b.into)) : roomiest(state.items, item.id);
  if (!box) fail(409, b.into ? "no_box" : "box_full", b.into ? "그 수납 가구가 방에 없어요." : "수납 가구가 모두 꽉 찼어요. 물건을 팔거나 수납 가구를 들여 주세요.");
  const name = itemDef(box.key)!.name;
  if (box.id === item.id) fail(409, "self", `${josa(name, "은", "는")} 자기 안에 넣을 수 없어요.`);
  if (item.place === "storage" && item.inside === box.id) return respondHome(c, couple.id);
  if (box.used >= box.holds) fail(409, "box_full", `${josa(name, "이", "가")} 꽉 찼어요(${box.holds}칸).`);
  if (holdsOf(item.key) > 0 && insideOf(state.items, item.id).length) fail(409, "not_empty", "안에 든 물건을 먼저 꺼내 주세요.");
  if (item.place === "room" && [...perches(placed(state.items)).values()].some((p) => p.on === item.id)) fail(409, "not_empty", ON_TOP_TEXT);
  if (item.place === "room" && isDressing(item.key)) {
    const closet = await closetFor(c.env.DB, couple.id);
    const left = closet.hangs - hangsOf(item.key);
    if (closet.used > left)
      fail(409, "closet_in_use", `${josa(itemDef(item.key)!.name, "을", "를")} 치우면 옷 ${closet.used}벌을 걸 자리가 모자라요(남는 자리 ${left}벌). 다른 옷 가구를 먼저 들여 주세요.`);
  }
  await write(c.env.DB, [
    c.env.DB.prepare("UPDATE items SET place = 'storage', inside = ?, stored_at = ? WHERE id = ?").bind(box.id, item.place === "storage" ? item.stored_at : now(), item.id),
  ]);
  // 켜 둔 TV·음악을 넣어 두면 즐거움의 켜진 때도 맞춘다
  if (item.place === "room" && funOf(item.key)) await syncFun(c.env.DB, couple.id, now());
  notify(c, couple.id, "home", [{ k: "decorate" }]);
  return respondHome(c, couple.id, [{ delta: 0, reason: `${josa(itemDef(item.key)!.name, "을", "를")} ${name}에 넣었어요` }]);
});

app.post("/items/:id/place", async (c) => {
  const { couple, state, item } = await myItem(c, c.req.param("id"));
  if (item.place === "room") return respondHome(c, couple.id);
  const def = itemDef(item.key)!;
  const b = await body<{ x: number; y: number; turn: number; flip: boolean; wall: "left" | "right" }>(c);
  const room = placed(state.items);
  let spot = findSpot(room, couple.size, def);
  if (b.x !== undefined) {
    const x = Number(b.x);
    const y = Number(b.y ?? 0);
    const turn = turnOf(b);
    const wall = def.kind === "wall" ? (b.wall === "left" ? "left" : "right") : null;
    const ok = wall ? fitsWall(room, couple.size, def, wall, x) : fitsFloor(room, couple.size, def, x, y, turn);
    spot = ok ? { x, y, turn: wall ? 0 : turn, wall } : null;
  }
  if (!spot) fail(409, "no_room", "방에 빈 자리가 없어요. 다른 물건을 넣어 두고 꺼내 주세요.");
  const t = now();
  const stmts = [
    c.env.DB.prepare("UPDATE items SET place = 'room', x = ?, y = ?, flip = ?, wall = ?, stored_at = NULL, inside = NULL WHERE id = ?").bind(
      spot.x,
      spot.y,
      spot.turn,
      spot.wall,
      item.id,
    ),
  ];
  // 넣어 둔 동안은 시간이 멈춰 있었다: 꺼낸 때부터 다시 흐른다.
  if (item.state) {
    const s = parse<{ t: number }>(item.state);
    stmts.push(c.env.DB.prepare("UPDATE items SET state = ? WHERE id = ?").bind(JSON.stringify({ ...s, t }), item.id));
  }
  if (def.kind === "tank") stmts.push(c.env.DB.prepare("UPDATE fish SET t = ? WHERE tank_id = ?").bind(t, item.id));
  await write(c.env.DB, stmts);
  // 켜 둔 채 넣어 둔 TV·음악을 다시 꺼내 놓으면 즐거움의 켜진 때도 맞춘다
  if (funOf(item.key)) await syncFun(c.env.DB, couple.id, now());
  notify(c, couple.id, "home", [{ k: "decorate" }]);
  return respondHome(c, couple.id);
});

app.post("/items/:id/sell", async (c) => {
  const { user, couple, item } = await myItem(c, c.req.param("id"));
  if (item.place !== "storage") fail(409, "not_in_storage", "넣어 둔 물건만 팔 수 있어요.");
  const def = itemDef(item.key)!;
  const t = now();
  // 받은 물건은 꽃잎 없이 보낸다: 선물로 꽃잎을 옮기지 못하게.
  const price = item.gift ? 0 : sellPrice(def.price);
  await write(c.env.DB, [
    c.env.DB.prepare("DELETE FROM fish WHERE tank_id = ?").bind(item.id),
    c.env.DB.prepare("DELETE FROM photos WHERE item_id = ?").bind(item.id),
    c.env.DB.prepare("DELETE FROM items WHERE id = ?").bind(item.id),
    ...coinStmts(c.env.DB, couple.id, price, `${def.name} 팔기`, user.id, t),
  ]);
  notify(c, couple.id, "home", [{ k: "sell", name: def.name }]);
  return respondHome(c, couple.id, [{ delta: price, reason: `${def.name} 팔기` }]);
});

// ── 상점 ────────────────────────────────────────────────────────

app.post("/shop/item", async (c) => {
  const { user, couple } = await myHome(c);
  const b = await body<{ key: string; at: { x: number; y: number; turn: number; wall: "left" | "right" | null }; for: "me" | "partner"; note: string }>(c);
  const def = itemDef(String(b.key ?? ""));
  const t = now();
  if (!def || !onSale(def.key, t)) fail(404, "no_item", def?.season ? "시즌 물건은 그 달에만 팔아요." : "그런 물건은 팔지 않아요.");
  const db = c.env.DB;
  if (b.for === "partner") return giftItem(c, user, couple, { kind: "item", key: def.key, name: def.name, feathers: def.stars ? 0 : def.price, stars: def.stars ?? 0 }, b.note);
  await mustAfford(db, user, couple, def.price, def.stars);
  const state = await tick(db, couple, t);
  // 놓아 본 자리(at)가 비어 있으면 그 자리에, 아니면 방의 빈자리에, 방이 차면 수납 가구 안에(shared/storage.ts).
  const where = landing(state.items, couple.size, def, { at: b.at });
  if (!where) fail(409, "no_space", NO_SPACE);
  const newItemId = newId();
  const itemState =
    def.kind === "plant" ? newPlant(t, plantDef(def.key)!) : def.kind === "tank" ? ({ clarity: 100, t } satisfies TankState) : null;
  await write(db, [
    ...(def.stars ? starStmts(db, user.id, -def.stars, `${def.name} 사기`, t) : coinStmts(db, couple.id, -def.price, `${def.name} 사기`, user.id, t)),
    db
      .prepare(
        `INSERT INTO items (id, couple_id, key, place, x, y, flip, wall, state, stored_at, created_at, engrave, inside)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        newItemId,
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
        def.engrave ? JSON.stringify(firstEngrave(def.engrave, couple, t)) : null,
        where.place === "storage" ? where.inside : null,
      ),
    db.prepare("INSERT OR IGNORE INTO collected (couple_id, key, at) VALUES (?, ?, ?)").bind(couple.id, def.key, t),
  ]);
  notify(c, couple.id, "home", [{ k: "buy", name: def.name }]);
  const paid = def.stars ? { delta: 0, reason: `별 ${def.stars}개로 ${josa(def.name, "을", "를")} 샀어요` } : null;
  return respondHome(
    c,
    couple.id,
    [
      ...(paid ? [paid] : []),
      ...(def.stars ? [] : [{ delta: -def.price, reason: where.place === "room" ? `${josa(def.name, "을", "를")} 방에 놓았어요` : `방이 꽉 차서 ${josa(def.name, "을", "를")} ${where.box ?? "수납 가구"}에 넣었어요` }]),
    ],
    { id: newItemId, place: where.place },
  );
});

/** 각인 물건의 처음 글자·날짜: 글자 네온은 '우리 둘', 기념일 달력은 처음 만난 날(없으면 오늘) */
function firstEngrave(kind: "text" | "date", couple: CoupleRow, t: number) {
  return kind === "text" ? { text: "우리 둘" } : { date: couple.since ?? dayKey(t), label: couple.since ? "처음 만난 날" : "오늘" };
}

/** 꽃잎(둥지)이나 별(사는 사람)이 넉넉한가 */
async function mustAfford(db: D1Database, user: UserRow, couple: CoupleRow, feathers: number, stars: number | undefined) {
  if (stars) {
    const mine = (await db.prepare("SELECT stars FROM users WHERE id = ?").bind(user.id).first<{ stars: number }>())?.stars ?? 0;
    if (mine < stars) fail(409, "no_stars", `별이 ${stars - mine}개 모자라요.`);
  } else if (couple.coins < feathers) fail(409, "no_coins", `꽃잎이 ${feathers - couple.coins}개 모자라요.`);
}

/**
 * 상대에게 주는 선물: 값을 치르고 포장 상자를 방 바닥 빈칸에 놓는다(무엇인지는 상대가 풀어야 안다).
 * 그날이 둘의 기념일·상대의 생일·모두의 날이면 꼬리표에 그날이 붙는다.
 */
async function giftItem(
  c: C,
  user: UserRow,
  couple: CoupleRow,
  good: { kind: "item" | "wear" | "unlock"; key: string; name: string; feathers: number; stars: number },
  rawNote: unknown,
) {
  const db = c.env.DB;
  const partner = await db.prepare("SELECT id, birthday FROM users WHERE couple_id = ? AND id <> ?").bind(couple.id, user.id).first<{ id: string; birthday: string | null }>();
  if (!partner) fail(409, "alone", "선물할 상대가 아직 블라썸에 없어요.");
  const note = typeof rawNote === "string" ? rawNote.trim().slice(0, 40) : "";
  await mustAfford(db, user, couple, good.feathers, good.stars);
  const t = now();
  const box = await presentSpot(db, couple, t);
  const occasion = occasionOn(dayKey(t), couple.since, partner.birthday);
  const reason = `${good.name} 선물하기`;
  await write(db, [
    ...(good.stars ? starStmts(db, user.id, -good.stars, reason, t) : coinStmts(db, couple.id, -good.feathers, reason, user.id, t)),
    db
      .prepare("INSERT INTO presents (id, couple_id, from_id, to_id, kind, key, note, occasion, x, y, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(newId(), couple.id, user.id, partner.id, good.kind, good.key, note, occasion, box.x, box.y, t),
  ]);
  notify(c, couple.id, "home", [{ k: "present" }]);
  return respondHome(c, couple.id, [{ delta: good.stars ? 0 : -good.feathers, reason: "선물 상자를 방에 두었어요" }]);
}

/** 포장 상자를 둘 바닥 한 칸: 물건과 다른 상자가 없는 칸(없으면 방 한가운데에 겹쳐 둔다) */
async function presentSpot(db: D1Database, couple: CoupleRow, t: number) {
  const state = await tick(db, couple, t);
  const boxes = await db.prepare("SELECT id, x, y FROM presents WHERE couple_id = ? AND opened_at IS NULL").bind(couple.id).all<{ id: string; x: number; y: number }>();
  const room = [...placed(state.items), ...boxes.results.map((b) => ({ id: b.id, key: "gift_boxes", x: b.x, y: b.y, turn: 0, wall: null }))];
  const spot = findSpot(room, couple.size, itemDef("gift_boxes")!);
  return spot ? { x: spot.x, y: spot.y } : { x: Math.floor(couple.size / 2), y: Math.floor(couple.size / 2) };
}

app.post("/shop/fish", async (c) => {
  const { user, couple } = await myHome(c);
  const b = await body<{ species: string; tankId: string }>(c);
  const fdef = fishDef(String(b.species ?? ""));
  if (!fdef) fail(404, "no_fish", "그런 물고기는 없어요.");
  if (couple.coins < fdef.price) fail(409, "no_coins", `꽃잎이 ${fdef.price - couple.coins}개 모자라요.`);
  const t = now();
  const state = await tick(c.env.DB, couple, t);
  const tank = state.items.find((i) => i.id === b.tankId && i.place === "room" && itemDef(i.key)?.kind === "tank");
  if (!tank) fail(404, "no_tank", "방에 놓인 어항을 골라 주세요.");
  const cap = tankDef(tank.key)!.capacity;
  if (state.fish.filter((f) => f.tank_id === tank.id).length >= cap) fail(409, "tank_full", `이 어항에는 ${cap}마리까지 살 수 있어요.`);
  await write(c.env.DB, [
    ...coinStmts(c.env.DB, couple.id, -fdef.price, `${fdef.name} 들이기`, user.id, t),
    c.env.DB.prepare(
      "INSERT INTO fish (id, couple_id, tank_id, species, name, hunger, growth, hungry_at, t, created_at) VALUES (?, ?, ?, ?, ?, 100, 0, NULL, ?, ?)",
    ).bind(newId(), couple.id, tank.id, fdef.key, fdef.name, t, t),
  ]);
  notify(c, couple.id, "home", [{ k: "fish", name: fdef.name }]);
  return respondHome(c, couple.id, [{ delta: -fdef.price, reason: `${fdef.name} 들이기` }]);
});

app.post("/shop/theme", async (c) => {
  const { user, couple } = await myHome(c);
  const b = await body<{ key: string }>(c);
  const def = themeDef(String(b.key ?? ""));
  if (!def) fail(404, "no_theme", "그런 벽지나 바닥은 없어요.");
  const owned = JSON.parse(couple.themes) as string[];
  const column = def.kind === "wallpaper" ? "wallpaper" : "floor";
  const t = now();
  const rewards: Reward[] = [];
  const stmts: D1PreparedStatement[] = [];
  if (!owned.includes(def.key)) {
    if (couple.coins < def.price) fail(409, "no_coins", `꽃잎이 ${def.price - couple.coins}개 모자라요.`);
    stmts.push(
      ...coinStmts(c.env.DB, couple.id, -def.price, `${def.name} 사기`, user.id, t),
      c.env.DB.prepare("UPDATE couples SET themes = ? WHERE id = ?").bind(JSON.stringify([...owned, def.key]), couple.id),
    );
    rewards.push({ delta: -def.price, reason: `${def.name} 사기` });
  }
  stmts.push(c.env.DB.prepare(`UPDATE couples SET ${column} = ? WHERE id = ?`).bind(def.key, couple.id));
  await write(c.env.DB, stmts);
  const worn = def.kind === "wallpaper" ? couple.wallpaper : couple.floor;
  notify(c, couple.id, "home", worn === def.key ? [] : [{ k: "theme", part: def.kind, name: def.name }]);
  return respondHome(c, couple.id, rewards);
});

// ── 켜고 끄기 ───────────────────────────────────────────────────

/**
 * 방에 놓인 물건을 켜거나 끈다(TV, 스탠드, 레코드, 간식 상자 …, shared/toggles.ts). 화면은 켤지 끌지를 보내고(on),
 * 서버는 그대로 적는다(두 번 눌러도 같은 답). 들어와 있는 상대의 창은 다시 읽어 바로 보고, 알림 한 통으로는 가지 않는다.
 */
app.post("/items/:id/toggle", async (c) => {
  const { couple } = await myHome(c);
  const b = await body<{ on: boolean }>(c);
  if (typeof b.on !== "boolean") fail(400, "bad_on", "켤지 끌지 알려 주세요.");
  const item = await c.env.DB.prepare("SELECT id, key, place FROM items WHERE id = ? AND couple_id = ?")
    .bind(c.req.param("id"), couple.id)
    .first<{ id: string; key: string; place: string }>();
  if (!item) fail(404, "no_item", "그 물건이 없어요.");
  if (!toggleOf(item.key)) fail(409, "no_toggle", "켜고 끄는 물건이 아니에요.");
  if (item.place !== "room") fail(409, "not_room", "방에 놓인 물건만 켜고 꺼요.");
  await c.env.DB.prepare("UPDATE items SET onoff = ? WHERE id = ?").bind(b.on ? 1 : 0, item.id).run();
  // TV·음악이면 즐거움의 켜진 때를 맞춘다(shared/goods.ts 의 FUN)
  if (funOf(item.key)) await syncFun(c.env.DB, couple.id, now());
  notify(c, couple.id, "home");
  return respondHome(c, couple.id);
});

// ── 화분·어항 돌보기 ─────────────────────────────────────────────

app.post("/items/:id/water", async (c) => {
  const { user, couple, state, item } = await myItem(c, c.req.param("id"));
  const pdef = plantDef(item.key);
  if (!pdef || item.place !== "room") fail(409, "not_plant", "방에 놓인 화분에만 물을 줄 수 있어요.");
  const s = parse<PlantState>(item.state);
  if (s.water >= 70) fail(409, "wet", "아직 흙이 촉촉해요.");
  const t = now();
  const next: PlantState = { ...tickPlant(pdef, s, t, state.dirt.length >= MESSY_AT), water: 100, dryAt: null };
  const r = await write(c.env.DB, [
    itemState(item, next, c.env.DB),
    ...coinStmts(c.env.DB, couple.id, REWARD.water, "물 주기", user.id, t),
    passXp(c.env.DB, couple.id, PASS_XP.water, t),
  ]);
  mustChange(r[0]);
  notify(c, couple.id, "home", [{ k: "water", name: itemDef(item.key)!.name }]);
  return respondHome(c, couple.id, [{ delta: REWARD.water, reason: "물 주기" }]);
});

app.post("/items/:id/harvest", async (c) => {
  const { user, couple, item } = await myItem(c, c.req.param("id"));
  const pdef = plantDef(item.key);
  if (!pdef || item.place !== "room") fail(409, "not_plant", "방에 놓인 화분만 거둘 수 있어요.");
  const s = parse<PlantState>(item.state);
  if (!plantView(pdef, s, now()).ready) fail(409, "not_ready", "아직 덜 자랐어요.");
  const t = now();
  const reason = `${pdef.harvest} 거두기`;
  const r = await write(c.env.DB, [
    itemState(item, harvestPlant(pdef, s), c.env.DB),
    ...coinStmts(c.env.DB, couple.id, pdef.reward, reason, user.id, t),
  ]);
  mustChange(r[0]);
  notify(c, couple.id, "home", [{ k: "harvest", name: itemDef(item.key)!.name, what: pdef.harvest }]);
  return respondHome(c, couple.id, [{ delta: pdef.reward, reason }]);
});

app.post("/items/:id/feed", async (c) => {
  const { user, couple, state, item } = await myItem(c, c.req.param("id"));
  if (itemDef(item.key)?.kind !== "tank" || item.place !== "room") fail(409, "not_tank", "방에 놓인 어항을 골라 주세요.");
  const fish = state.fish.filter((f) => f.tank_id === item.id);
  if (!fish.length) fail(409, "no_fish", "어항에 물고기가 없어요. 상점에서 들여 주세요.");
  if (fish.every((f) => f.hunger >= 70)) fail(409, "full", "물고기들이 아직 배불러요.");
  const t = now();
  const stmts = fish.map((f) =>
    c.env.DB.prepare("UPDATE fish SET hunger = 100, hungry_at = NULL, t = ? WHERE id = ? AND t = ?").bind(t, f.id, f.t),
  );
  const r = await write(c.env.DB, [...stmts, ...coinStmts(c.env.DB, couple.id, REWARD.feed, "먹이 주기", user.id, t), passXp(c.env.DB, couple.id, PASS_XP.feed, t)]);
  mustChange(r[0]);
  notify(c, couple.id, "home", [{ k: "feed" }]);
  return respondHome(c, couple.id, [{ delta: REWARD.feed, reason: "먹이 주기" }]);
});

app.post("/items/:id/scrub", async (c) => {
  const { user, couple, item } = await myItem(c, c.req.param("id"));
  if (itemDef(item.key)?.kind !== "tank" || item.place !== "room") fail(409, "not_tank", "방에 놓인 어항을 골라 주세요.");
  const s = parse<TankState>(item.state);
  if (s.clarity >= 60) fail(409, "clear", "아직 물이 맑아요.");
  const t = now();
  const r = await write(c.env.DB, [
    itemState(item, { clarity: 100, t } satisfies TankState, c.env.DB),
    ...coinStmts(c.env.DB, couple.id, REWARD.scrub, "어항 물 갈기", user.id, t),
    passXp(c.env.DB, couple.id, PASS_XP.scrub, t),
  ]);
  mustChange(r[0]);
  notify(c, couple.id, "home", [{ k: "scrub" }]);
  return respondHome(c, couple.id, [{ delta: REWARD.scrub, reason: "어항 물 갈기" }]);
});

app.patch("/fish/:id", async (c) => {
  const { couple } = await myHome(c);
  const b = await body<{ name: string }>(c);
  const name = text(b.name, "이름", 1, 8);
  const r = await c.env.DB.prepare("UPDATE fish SET name = ? WHERE id = ? AND couple_id = ?").bind(name, c.req.param("id"), couple.id).run();
  if (!r.meta.changes) fail(404, "no_fish", "그 물고기가 없어요.");
  notify(c, couple.id, "home", [{ k: "naming" }]);
  return respondHome(c, couple.id);
});

app.delete("/fish/:id", async (c) => {
  const { couple } = await myHome(c);
  const gone = await c.env.DB.prepare("DELETE FROM fish WHERE id = ? AND couple_id = ? RETURNING name")
    .bind(c.req.param("id"), couple.id)
    .first<{ name: string }>();
  if (!gone) fail(404, "no_fish", "그 물고기가 없어요.");
  notify(c, couple.id, "home", [{ k: "release", name: gone.name }]);
  return respondHome(c, couple.id);
});

// ── 청소 ────────────────────────────────────────────────────────

app.post("/homes/:slug/dirt/:id/clean", async (c) => {
  const user = requireUser(c);
  const db = c.env.DB;
  const couple = await homeBySlug(c, c.req.param("slug"));
  const id = c.req.param("id");
  const t = now();
  const owner = user.couple_id === couple.id;
  const closed = await closedTo(db, couple, user);
  if (closed) throw closed;
  if (owner) {
    const r = await write(db, [
      db.prepare("DELETE FROM dirt WHERE id = ? AND couple_id = ?").bind(id, couple.id),
      ...coinStmts(db, couple.id, REWARD.clean, "청소", user.id, t),
      passXp(db, couple.id, PASS_XP.clean, t),
    ]);
    if (!r[0].meta.changes) fail(404, "gone", "이미 치워졌어요.");
    notify(c, couple.id, "home", [{ k: "clean" }]);
    return respondHome(c, couple.id, [{ delta: REWARD.clean, reason: "청소" }]);
  }
  // 이웃이 치워 주면: 하루에 그 방에서 세 개까지, 꽃잎은 치운 사람의 둥지로.
  const day = dayKey(t);
  await db.prepare("INSERT OR IGNORE INTO visits (home_id, visitor_id, day, at) VALUES (?, ?, ?, ?)").bind(couple.id, user.id, day, t).run();
  const counted = await db
    .prepare("UPDATE visits SET helped = helped + 1 WHERE home_id = ? AND visitor_id = ? AND day = ? AND helped < ?")
    .bind(couple.id, user.id, day, LIMIT.helpClean)
    .run();
  if (!counted.meta.changes) fail(409, "limit", `이웃 방은 하루에 ${LIMIT.helpClean}개까지 치워 줄 수 있어요.`);
  const gone = await db.prepare("DELETE FROM dirt WHERE id = ? AND couple_id = ?").bind(id, couple.id).run();
  if (!gone.meta.changes) {
    await db
      .prepare("UPDATE visits SET helped = helped - 1 WHERE home_id = ? AND visitor_id = ? AND day = ? AND helped > 0")
      .bind(couple.id, user.id, day)
      .run();
    fail(404, "gone", "이미 치워졌어요.");
  }
  await write(db, [...coinStmts(db, user.couple_id, REWARD.helpClean, `${couple.name} 청소 도와주기`, user.id, t), passXp(db, user.couple_id, PASS_XP.helpClean, t)]);
  notify(c, couple.id, "home");
  return respondHome(c, couple.id, [{ delta: REWARD.helpClean, reason: "이웃 방 청소" }]);
});

// ── 커플 일기 ────────────────────────────────────────────────────

app.get("/diary", async (c) => {
  const { couple } = await myHome(c);
  const month = c.req.query("month") ?? dayKey(now()).slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) fail(400, "bad_input", "달을 다시 골라 주세요.");
  const [entries, comments] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT day, author_id FROM diary WHERE couple_id = ? AND day LIKE ?").bind(couple.id, `${month}-%`),
    c.env.DB.prepare("SELECT day, COUNT(*) AS n FROM diary_comments WHERE couple_id = ? AND day LIKE ? GROUP BY day").bind(
      couple.id,
      `${month}-%`,
    ),
  ]);
  const days: DiaryMonth["days"] = {};
  for (const r of entries.results as { day: string; author_id: string }[]) {
    days[r.day] ??= { authors: [], comments: 0 };
    days[r.day].authors.push(r.author_id);
  }
  for (const r of comments.results as { day: string; n: number }[]) {
    days[r.day] ??= { authors: [], comments: 0 };
    days[r.day].comments = r.n;
  }
  return c.json({ month, days } satisfies DiaryMonth);
});

async function diaryDay(db: D1Database, coupleId: string, day: string): Promise<DiaryDay> {
  const [entries, comments] = await db.batch([
    db
      .prepare(
        `SELECT d.author_id AS authorId, u.name AS author, d.mood, d.body, d.updated_at AS updatedAt
         FROM diary d JOIN users u ON u.id = d.author_id WHERE d.couple_id = ? AND d.day = ? ORDER BY d.created_at`,
      )
      .bind(coupleId, day),
    db
      .prepare(
        `SELECT m.id, m.author_id AS authorId, u.name AS author, m.body, m.created_at AS at
         FROM diary_comments m JOIN users u ON u.id = m.author_id WHERE m.couple_id = ? AND m.day = ? ORDER BY m.created_at`,
      )
      .bind(coupleId, day),
  ]);
  return { day, entries: entries.results as unknown as DiaryEntry[], comments: comments.results as unknown as DiaryComment[] };
}

function checkDiaryDay(day: string) {
  if (!isDay(day) || day > dayKey(now())) fail(400, "bad_input", "오늘이나 지난 날의 일기만 쓸 수 있어요.");
}

app.get("/diary/:day", async (c) => {
  const { couple } = await myHome(c);
  const day = c.req.param("day");
  checkDiaryDay(day);
  return c.json(await diaryDay(c.env.DB, couple.id, day));
});

app.put("/diary/:day", async (c) => {
  const { user, couple } = await myHome(c);
  const day = c.req.param("day");
  checkDiaryDay(day);
  const b = await body<{ mood: string; body: string }>(c);
  const mood = MOODS.includes(b.mood as (typeof MOODS)[number]) ? (b.mood as string) : "sun";
  const content = text(b.body, "일기", 1, 2000);
  const t = now();
  // 처음 쓴 일기면 created_at 이 지금이다(고친 것이면 처음 쓴 때 그대로).
  const saved = await c.env.DB.prepare(
    `INSERT INTO diary (couple_id, day, author_id, mood, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (couple_id, day, author_id) DO UPDATE SET mood = excluded.mood, body = excluded.body, updated_at = excluded.updated_at
     RETURNING created_at`,
  )
    .bind(couple.id, day, user.id, mood, content, t, t)
    .first<{ created_at: number }>();
  const rewards: Reward[] = [];
  if (day === dayKey(t) && (await claim(c.env.DB, user.id, day, "diary", 1))) {
    await write(c.env.DB, [...coinStmts(c.env.DB, couple.id, REWARD.diary, "오늘 일기", user.id, t), passXp(c.env.DB, couple.id, PASS_XP.diary, t)]);
    rewards.push({ delta: REWARD.diary, reason: "오늘 일기" });
  }
  notify(c, couple.id, "diary", [{ k: "diary", day, first: saved?.created_at === t }]);
  return c.json({ ...(await diaryDay(c.env.DB, couple.id, day)), rewards });
});

app.delete("/diary/:day", async (c) => {
  const { user, couple } = await myHome(c);
  const day = c.req.param("day");
  checkDiaryDay(day);
  await c.env.DB.prepare("DELETE FROM diary WHERE couple_id = ? AND day = ? AND author_id = ?").bind(couple.id, day, user.id).run();
  notify(c, couple.id, "diary");
  return c.json(await diaryDay(c.env.DB, couple.id, day));
});

app.post("/diary/:day/comments", async (c) => {
  const { user, couple } = await myHome(c);
  const day = c.req.param("day");
  checkDiaryDay(day);
  const b = await body<{ body: string }>(c);
  const content = text(b.body, "댓글", 1, 300);
  await c.env.DB.prepare("INSERT INTO diary_comments (id, couple_id, day, author_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(newId(), couple.id, day, user.id, content, now())
    .run();
  notify(c, couple.id, "diary", [{ k: "comment" }]);
  return c.json(await diaryDay(c.env.DB, couple.id, day));
});

app.delete("/diary/comments/:id", async (c) => {
  const { user, couple } = await myHome(c);
  const row = await c.env.DB.prepare("SELECT day FROM diary_comments WHERE id = ? AND couple_id = ? AND author_id = ?")
    .bind(c.req.param("id"), couple.id, user.id)
    .first<{ day: string }>();
  if (!row) fail(404, "no_comment", "지울 댓글이 없어요.");
  await c.env.DB.prepare("DELETE FROM diary_comments WHERE id = ?").bind(c.req.param("id")).run();
  notify(c, couple.id, "diary");
  return c.json(await diaryDay(c.env.DB, couple.id, row.day));
});

// ── 방명록 ──────────────────────────────────────────────────────

async function guestPage(db: D1Database, home: CoupleRow, viewer: UserRow, before: number) {
  const rows = await db
    .prepare(
      `SELECT g.id, g.author_id, g.body, g.secret, g.reply, g.reply_at, g.created_at,
              u.name AS author, c.name AS home, c.slug
       FROM guestbook g JOIN users u ON u.id = g.author_id JOIN couples c ON c.id = u.couple_id
       WHERE g.home_id = ? AND g.created_at < ? AND c.id NOT IN (SELECT blocked_id FROM blocks WHERE couple_id = ?)
       ORDER BY g.created_at DESC LIMIT 20`,
    )
    .bind(home.id, before, home.id)
    .all<{
      id: string;
      author_id: string;
      body: string;
      secret: number;
      reply: string | null;
      reply_at: number | null;
      created_at: number;
      author: string;
      home: string;
      slug: string;
    }>();
  const owner = viewer.couple_id === home.id;
  return rows.results.map((r): GuestEntry => {
    const mine = r.author_id === viewer.id;
    const hidden = Boolean(r.secret) && !owner && !mine;
    return {
      id: r.id,
      author: r.author,
      authorId: r.author_id,
      home: r.home,
      slug: r.slug,
      body: hidden ? "" : r.body,
      secret: Boolean(r.secret),
      hidden,
      reply: hidden ? null : r.reply,
      replyAt: hidden ? null : r.reply_at,
      at: r.created_at,
      canDelete: owner || mine,
    };
  });
}

app.get("/homes/:slug/guestbook", async (c) => {
  const user = requireUser(c);
  const home = await homeBySlug(c, c.req.param("slug"));
  const closed = await closedTo(c.env.DB, home, user);
  if (closed) throw closed;
  const before = Number(c.req.query("before") ?? Number.MAX_SAFE_INTEGER) || Number.MAX_SAFE_INTEGER;
  return c.json({ entries: await guestPage(c.env.DB, home, user, before) });
});

app.post("/homes/:slug/guestbook", async (c) => {
  const user = requireUser(c);
  const home = await homeBySlug(c, c.req.param("slug"));
  if (user.couple_id === home.id) fail(409, "own_home", "우리 방명록에는 답글로 이야기해 주세요.");
  const closed = await closedTo(c.env.DB, home, user);
  if (closed) throw closed;
  const b = await body<{ body: string; secret: boolean }>(c);
  const content = text(b.body, "방명록", 1, 300);
  const t = now();
  if (!(await claim(c.env.DB, user.id, dayKey(t), "guestbook-post", 30)))
    fail(429, "too_many", "오늘은 방명록을 충분히 남겼어요. 내일 또 남겨 주세요.");
  await c.env.DB.prepare("INSERT INTO guestbook (id, home_id, author_id, body, secret, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(newId(), home.id, user.id, content, b.secret ? 1 : 0, t)
    .run();
  const rewards: Reward[] = [];
  if (await claim(c.env.DB, user.id, dayKey(t), "guestbook", LIMIT.guestbook)) {
    await write(c.env.DB, [...coinStmts(c.env.DB, user.couple_id, REWARD.guestbook, `${home.name} 방명록`, user.id, t), passXp(c.env.DB, user.couple_id, PASS_XP.guestbook, t)]);
    rewards.push({ delta: REWARD.guestbook, reason: "방명록 남기기" });
  }
  notify(c, home.id, "guestbook");
  return c.json({ entries: await guestPage(c.env.DB, home, user, Number.MAX_SAFE_INTEGER), rewards });
});

app.post("/guestbook/:id/reply", async (c) => {
  const user = requireUser(c);
  const entry = await c.env.DB.prepare("SELECT home_id FROM guestbook WHERE id = ?").bind(c.req.param("id")).first<{ home_id: string }>();
  if (!entry || entry.home_id !== user.couple_id) fail(404, "no_entry", "답글을 달 글이 없어요.");
  const b = await body<{ body: string }>(c);
  const content = text(b.body, "답글", 0, 300);
  await c.env.DB.prepare("UPDATE guestbook SET reply = ?, reply_by = ?, reply_at = ? WHERE id = ?")
    .bind(content || null, content ? user.id : null, content ? now() : null, c.req.param("id"))
    .run();
  const home = (await getCouple(c.env.DB, { id: user.couple_id }))!;
  notify(c, home.id, "guestbook", content ? [{ k: "reply" }] : []);
  return c.json({ entries: await guestPage(c.env.DB, home, user, Number.MAX_SAFE_INTEGER) });
});

app.delete("/guestbook/:id", async (c) => {
  const user = requireUser(c);
  const entry = await c.env.DB.prepare("SELECT home_id, author_id FROM guestbook WHERE id = ?")
    .bind(c.req.param("id"))
    .first<{ home_id: string; author_id: string }>();
  if (!entry || (entry.home_id !== user.couple_id && entry.author_id !== user.id)) fail(404, "no_entry", "지울 글이 없어요.");
  await c.env.DB.prepare("DELETE FROM guestbook WHERE id = ?").bind(c.req.param("id")).run();
  const home = (await getCouple(c.env.DB, { id: entry.home_id }))!;
  notify(c, home.id, "guestbook");
  return c.json({ entries: await guestPage(c.env.DB, home, user, Number.MAX_SAFE_INTEGER) });
});

// ── 이웃 ────────────────────────────────────────────────────────

app.get("/neighbors", async (c) => {
  const user = requireUser(c);
  const q = (c.req.query("q") ?? "").trim().slice(0, 20);
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  // 찾을 때는 최근에 들른 차례로, 그냥 볼 때는 '북적이는' 차례(이번 주 놀러 온 이웃, 그다음 최근에 지낸 것)로.
  // 혼자 막 만들고 아무것도 하지 않은 블라썸은 북적이는 목록에 올리지 않는다(찾으면 나온다).
  const t = now();
  const week = dayKey(t - 7 * 86_400_000);
  const rows = await c.env.DB.prepare(
    `SELECT c.id, c.slug, c.name, c.intro, c.visits_total, c.active_at, c.dirt_slot, c.size, c.wallpaper, c.floor,
            (SELECT COUNT(*) FROM dirt d WHERE d.couple_id = c.id) AS spots,
            (SELECT COUNT(*) FROM visits v WHERE v.home_id = c.id AND v.day >= ?5) AS lately,
            (SELECT group_concat(u.name, char(10)) FROM users u WHERE u.couple_id = c.id) AS members
     FROM couples c
     WHERE c.listed = 1 AND c.privacy = 'all' AND c.id <> ?1
       AND c.id NOT IN (SELECT blocked_id FROM blocks WHERE couple_id = ?1)
       AND c.id NOT IN (SELECT couple_id FROM blocks WHERE blocked_id = ?1)
       AND (?2 = '' OR c.name LIKE ?3 ESCAPE '\\' OR EXISTS (SELECT 1 FROM users u WHERE u.couple_id = c.id AND u.name LIKE ?4 ESCAPE '\\'))
       AND (?2 <> '' OR c.paired_at IS NOT NULL OR c.visits_total > 0 OR c.active_at - c.created_at > 86400000)
     ORDER BY CASE WHEN ?2 = '' THEN lately ELSE 0 END DESC, c.active_at DESC LIMIT 30`,
  )
    .bind(user.couple_id, q, like, like, week)
    .all<{
      id: string;
      slug: string;
      name: string;
      intro: string;
      visits_total: number;
      active_at: number;
      dirt_slot: number;
      size: number;
      wallpaper: string;
      floor: string;
      spots: number;
      lately: number;
      members: string | null;
    }>();
  // 목록의 작은 방 그림: 방에 놓인 물건만(넣어 둔 것은 보이지 않는다)
  const ids = rows.results.map((r) => r.id);
  const items = ids.length
    ? await c.env.DB.prepare(`SELECT * FROM items WHERE place = 'room' AND couple_id IN (${ids.map(() => "?").join(",")})`)
        .bind(...ids)
        .all<ItemRow>()
    : { results: [] as ItemRow[] };
  const list: Neighbor[] = rows.results.map((r) => ({
    slug: r.slug,
    name: r.name,
    intro: r.intro,
    members: (r.members ?? "").split("\n").filter(Boolean),
    cleanliness: estimateClean(r.spots, r.dirt_slot, t),
    visits: r.visits_total,
    activeAt: r.active_at,
    room: snapshot(
      { size: r.size, wallpaper: r.wallpaper, floor: r.floor } as CoupleRow,
      items.results.filter((i) => i.couple_id === r.id),
    ),
  }));
  return c.json({ neighbors: list });
});

app.get("/neighbors/random", async (c) => {
  const user = requireUser(c);
  const row = await c.env.DB.prepare(
    `SELECT slug FROM couples WHERE listed = 1 AND privacy = 'all' AND id <> ?1
       AND id NOT IN (SELECT blocked_id FROM blocks WHERE couple_id = ?1) AND id NOT IN (SELECT couple_id FROM blocks WHERE blocked_id = ?1)
     ORDER BY RANDOM() LIMIT 1`,
  )
    .bind(user.couple_id)
    .first<{ slug: string }>();
  if (!row) fail(404, "alone", "아직 놀러 갈 이웃 블라썸이 없어요.");
  return c.json({ slug: row.slug });
});

/** 최근 2주 동안 우리 둥지에 다녀간 이웃(둥지마다 한 번) */
app.get("/neighbors/visitors", async (c) => {
  const user = requireUser(c);
  const since = dayKey(now() - 14 * 86_400_000);
  const rows = await c.env.DB.prepare(
    `SELECT c.slug, c.name AS home, MAX(v.at) AS at, group_concat(DISTINCT u.name) AS names
     FROM visits v JOIN users u ON u.id = v.visitor_id JOIN couples c ON c.id = u.couple_id
     WHERE v.home_id = ? AND v.day >= ? GROUP BY c.id ORDER BY at DESC LIMIT 20`,
  )
    .bind(user.couple_id, since)
    .all<{ slug: string; home: string; at: number; names: string }>();
  return c.json({ visitors: rows.results.map((r) => ({ slug: r.slug, home: r.home, at: r.at, names: r.names.split(",") })) });
});

// ── 넓어지는 방 ──────────────────────────────────────────────────

app.post("/home/grow", async (c) => {
  const { user, couple } = await myHome(c);
  const step = nextRoom(couple.size);
  if (!step) fail(409, "max", "방은 이미 가장 넓어요.");
  const t = now();
  const days = togetherDays(couple.paired_at, t);
  if (days < step.days)
    fail(409, "too_soon", couple.paired_at ? `둘이 블라썸에서 함께 ${step.days}일째가 되면 넓힐 수 있어요(지금 ${days}일째).` : "둘이 함께 살기 시작하면 넓힐 수 있어요.");
  if (couple.coins < step.price) fail(409, "no_coins", `꽃잎이 ${step.price - couple.coins}개 모자라요.`);
  const db = c.env.DB;
  const state = await loadState(db, couple.id);
  const grown = { ...couple, size: step.size };
  const delta = step.size - couple.size;
  const reason = `방 ${step.size}칸으로 넓히기`;
  const room = snapshot(
    grown,
    state.items.map((i) => (i.wall === "left" && i.place === "room" ? { ...i, x: i.x + delta } : i)),
  );
  // 한 줄씩 앞 줄이 바뀌었을 때만: 다른 요청이 먼저 넓혔으면 꽃잎도, 장식도, 연대기도 그대로다.
  const r = await write(db, [
    db.prepare("UPDATE couples SET size = ?, coins = coins - ? WHERE id = ? AND size = ?").bind(step.size, step.price, couple.id, couple.size),
    db.prepare("INSERT INTO ledger (couple_id, delta, reason, by_id, at) SELECT ?, ?, ?, ?, ? WHERE changes() > 0").bind(couple.id, -step.price, reason, user.id, t),
    db
      .prepare("INSERT INTO chronicle (id, couple_id, kind, title, room, at) SELECT ?, ?, 'grow', ?, ?, ? WHERE changes() > 0")
      .bind(newId(), couple.id, `방이 ${step.size}칸으로 넓어졌어요`, JSON.stringify(room), t),
    // 왼쪽 벽은 먼 끝에서부터 센다: 벽이 길어진 만큼 밀어야 장식이 제자리에 있다.
    db.prepare("UPDATE items SET x = x + ? WHERE couple_id = ? AND place = 'room' AND wall = 'left' AND changes() > 0").bind(delta, couple.id),
  ]);
  mustChange(r[0]);
  notify(c, couple.id, "home", [{ k: "grow", size: step.size }]);
  return respondHome(c, couple.id, [{ delta: -step.price, reason: `방을 ${step.size}칸으로 넓혔어요` }]);
});

// ── 옷장 ────────────────────────────────────────────────────────

/**
 * 둥지의 옷 자리: 방에 놓인 옷 가구가 걸 수 있는 벌 수와 둘이 가진 옷(상대에게 가는 중인 상자 포함, 누구나 가진 것·캐릭터·색은 빼고).
 * 가는 중인 상자를 미리 세어서, 상자를 풀 때는 자리를 다시 묻지 않는다.
 */
async function closetFor(db: D1Database, coupleId: string): Promise<Closet> {
  const [room, worn] = await db.batch([
    db.prepare("SELECT key FROM items WHERE couple_id = ? AND place = 'room'").bind(coupleId),
    db
      .prepare(
        `SELECT w.key FROM wears w JOIN users u ON u.id = w.user_id WHERE u.couple_id = ?
         UNION ALL SELECT p.key FROM presents p WHERE p.couple_id = ? AND p.kind = 'wear' AND p.opened_at IS NULL`,
      )
      .bind(coupleId, coupleId),
  ]);
  return {
    hangs: closetOf((room.results as { key: string }[]).map((r) => ({ key: r.key, place: "room" as const }))),
    used: (worn.results as { key: string }[]).filter((r) => isGarment(r.key)).length,
  };
}

/** 옷을 걸 자리가 없다 */
function noCloset(closet: Closet): never {
  fail(
    409,
    "no_closet",
    closet.hangs
      ? `옷을 걸 자리가 없어요(옷 ${closet.used}벌, 걸 자리 ${closet.hangs}벌). 옷장·행거·옷걸이 스탠드를 더 들이면 걸 수 있어요.`
      : "옷을 걸 가구가 없어요. 옷장·행거·옷걸이 스탠드를 들이면 옷을 가질 수 있어요.",
  );
}

async function wardrobeOf(db: D1Database, user: UserRow): Promise<Wardrobe> {
  const rows = await db
    .prepare("SELECT w.key, w.from_id, u.name FROM wears w LEFT JOIN users u ON u.id = w.from_id WHERE w.user_id = ? ORDER BY w.at")
    .bind(user.id)
    .all<{ key: string; from_id: string | null; name: string | null }>();
  const gifts: Record<string, string> = {};
  for (const r of rows.results) if (r.from_id) gifts[r.key] = r.name ?? "상대";
  // 선물 단추를 가리는 데 쓴다: 상대의 옷장과, 상대에게 가는 중인 상자(풀면 옷장에 들어간다)
  const partner = await db
    .prepare(
      `SELECT w.key FROM wears w JOIN users u ON u.id = w.user_id WHERE u.couple_id = ? AND u.id <> ?
       UNION SELECT p.key FROM presents p JOIN users u ON u.id = p.to_id WHERE u.couple_id = ? AND u.id <> ? AND p.opened_at IS NULL`,
    )
    .bind(user.couple_id, user.id, user.couple_id, user.id)
    .all<{ key: string }>();
  return {
    owned: rows.results.map((r) => r.key).filter((k) => wearDef(k)),
    gifts,
    partnerHas: partner.results.map((r) => r.key).filter((k) => wearDef(k)),
    look: readLook(user.look, await memberIndex(db, user), user.id),
    closet: await closetFor(db, user.couple_id),
  };
}

app.get("/wardrobe", async (c) => {
  const user = requireUser(c);
  return c.json({ wardrobe: await wardrobeOf(c.env.DB, user) });
});

app.post("/shop/wear", async (c) => {
  const { user, couple } = await myHome(c);
  const b = await body<{ key: string; for: "me" | "partner"; note: string }>(c);
  const def = wearDef(String(b.key ?? ""));
  const t = now();
  if (!def || def.free || !onSale(def.key, t)) fail(404, "no_item", def?.season ? "시즌 옷은 그 달에만 팔아요." : "그런 옷은 팔지 않아요.");
  const db = c.env.DB;
  const partner = await db.prepare("SELECT id FROM users WHERE couple_id = ? AND id <> ?").bind(couple.id, user.id).first<{ id: string }>();
  const has = async (who: string, key: string) =>
    Boolean(
      (await db.prepare("SELECT 1 FROM wears WHERE user_id = ? AND key = ?").bind(who, key).first()) ||
        (await db.prepare("SELECT 1 FROM presents WHERE to_id = ? AND key = ? AND opened_at IS NULL").bind(who, key).first()),
    );
  const price = { feathers: def.stars ? 0 : def.price, stars: def.stars ?? 0 };
  if (b.for === "partner") {
    if (!partner) fail(409, "alone", "선물할 상대가 아직 블라썸에 없어요.");
    if (def.pair) fail(409, "pair", "짝 옷은 사면 둘이 한 벌씩 받아요.");
    if (await has(partner.id, def.key)) fail(409, "owned", "상대가 이미 가진 옷이에요.");
    if (isGarment(def.key)) {
      const closet = await closetFor(db, couple.id);
      if (!closetFits(closet)) noCloset(closet);
    }
    return giftItem(c, user, couple, { kind: "wear", key: def.key, name: def.name, ...price }, b.note);
  }
  if (await has(user.id, def.key)) fail(409, "owned", "이미 가진 옷이에요.");
  if (def.pair && !partner) fail(409, "alone", "짝 옷은 둘이 함께 사는 블라썸에서 살 수 있어요.");
  await mustAfford(db, user, couple, price.feathers, price.stars);
  const other = def.pair ? pairOther(def.key) : null;
  const giveOther = Boolean(other && partner && !(await has(partner.id, other)));
  // 옷 자리: 내 한 벌과(짝 옷이면) 상대에게 가는 반쪽
  const need = (isGarment(def.key) ? 1 : 0) + (giveOther && other && isGarment(other) ? 1 : 0);
  if (need) {
    const closet = await closetFor(db, couple.id);
    if (!closetFits(closet, need)) noCloset(closet);
  }
  const box = giveOther ? await presentSpot(db, couple, t) : null;
  await write(db, [
    ...(price.stars ? starStmts(db, user.id, -price.stars, `${def.name} 사기`, t) : coinStmts(db, couple.id, -price.feathers, `${def.name} 사기`, user.id, t)),
    db.prepare("INSERT INTO wears (user_id, key, from_id, at) VALUES (?, ?, NULL, ?)").bind(user.id, def.key, t),
    // 짝 옷의 다른 한 벌은 포장 상자로 상대에게
    ...(giveOther && box
      ? [
          db
            .prepare("INSERT INTO presents (id, couple_id, from_id, to_id, kind, key, note, occasion, x, y, at) VALUES (?, ?, ?, ?, 'wear', ?, ?, NULL, ?, ?, ?)")
            .bind(newId(), couple.id, user.id, partner!.id, other!, "짝 옷의 반쪽", box.x, box.y, t),
        ]
      : []),
  ]);
  if (giveOther) notify(c, couple.id, "home", [{ k: "present" }]);
  const stars = (await db.prepare("SELECT stars FROM users WHERE id = ?").bind(user.id).first<{ stars: number }>())?.stars ?? 0;
  return c.json({ wardrobe: await wardrobeOf(db, user), coins: couple.coins - price.feathers, stars });
});

app.put("/me/look", async (c) => {
  const user = requireUser(c);
  const b = await body<{ look: Partial<Look> }>(c);
  const look = b.look ?? {};
  const db = c.env.DB;
  const owned = new Set(
    (await db.prepare("SELECT key FROM wears WHERE user_id = ?").bind(user.id).all<{ key: string }>()).results.map((r) => r.key),
  );
  const problem = lookProblem(look, owned);
  if (problem) fail(409, "not_owned", problem);
  const room = (await db.prepare("SELECT id, key, place FROM items WHERE couple_id = ? AND place = 'room'").bind(user.couple_id).all<{ id: string; key: string; place: "room" }>()).results;
  if (!canDress(room)) fail(409, "no_dressing", "옷장이나 옷걸이가 방에 있어야 갈아입을 수 있어요.");
  // 캐릭터·상황복이 빠진 모습(그 칸이 없는 화면)은 지금 것을 그대로 둔다.
  const current = readLook(user.look, await memberIndex(db, user), user.id);
  const clean: Look = readLook(JSON.stringify({ ...current, ...look, char: look.char ?? current.char, outfits: look.outfits ?? current.outfits }), 0, user.id);
  await db.prepare("UPDATE users SET look = ? WHERE id = ?").bind(JSON.stringify(clean), user.id).run();
  notify(c, user.couple_id, "home", [{ k: "wear" }]);
  return c.json({ wardrobe: await wardrobeOf(db, { ...user, look: JSON.stringify(clean) }) });
});

// ── 콕 찌르기 ────────────────────────────────────────────────────

app.post("/poke", async (c) => {
  const { user, couple } = await myHome(c);
  const db = c.env.DB;
  const partner = await db.prepare("SELECT id FROM users WHERE couple_id = ? AND id <> ?").bind(couple.id, user.id).first<{ id: string }>();
  if (!partner) fail(409, "alone", "찌를 상대가 아직 블라썸에 없어요.");
  if (!(await claim(db, user.id, dayKey(now()), "poke", 30))) fail(429, "too_many", "오늘은 충분히 찔렀어요. 내일 또 찔러 주세요.");
  notify(c, couple.id, "home", [{ k: "poke" }]);
  return c.json({ ok: true });
});

// ── 이웃의 하트·꽃 ───────────────────────────────────────────────

/** 하트 하나에 주인이 받는 꽃잎, 하루에 꽃잎으로 바꿔 주는 하트 수 */
const HEART_COINS = 3;
const HEART_PAID = 20;

app.post("/homes/:slug/heart", async (c) => {
  const user = requireUser(c);
  const db = c.env.DB;
  const couple = await homeBySlug(c, c.req.param("slug"));
  if (couple.id === user.couple_id) fail(409, "own", "우리 블라썸에는 하트를 줄 수 없어요.");
  const closed = await closedTo(db, couple, user);
  if (closed) throw closed;
  const t = now();
  const day = dayKey(t);
  const r = await db.prepare("INSERT OR IGNORE INTO hearts (home_id, giver_id, day, at) VALUES (?, ?, ?, ?)").bind(couple.id, user.id, day, t).run();
  if (!r.meta.changes) fail(409, "given", "오늘은 이미 하트를 줬어요.");
  const n = (await db.prepare("SELECT COUNT(*) AS n FROM hearts WHERE home_id = ? AND day = ?").bind(couple.id, day).first<{ n: number }>())?.n ?? 0;
  if (n <= HEART_PAID) await write(db, coinStmts(db, couple.id, HEART_COINS, `${user.name}님의 하트`, user.id, t));
  notify(c, couple.id, "home");
  return respondHome(c, couple.id);
});

/** 이번 주(월요일부터, 한국 시각) 하트를 많이 받은 둥지 다섯 */
app.get("/neighbors/best", async (c) => {
  const user = requireUser(c);
  const t = now();
  const today = dayKey(t);
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = dayKey(t - weekday * 86_400_000);
  const rows = await c.env.DB.prepare(
    `SELECT c.slug, c.name, COUNT(*) AS hearts,
            (SELECT group_concat(u.name, char(10)) FROM users u WHERE u.couple_id = c.id) AS members
     FROM hearts h JOIN couples c ON c.id = h.home_id
     WHERE h.day >= ? AND c.listed = 1 AND c.privacy = 'all'
       AND c.id NOT IN (SELECT blocked_id FROM blocks WHERE couple_id = ?)
       AND c.id NOT IN (SELECT couple_id FROM blocks WHERE blocked_id = ?)
     GROUP BY c.id ORDER BY hearts DESC, MAX(h.at) ASC LIMIT 5`,
  )
    .bind(monday, user.couple_id, user.couple_id)
    .all<{ slug: string; name: string; hearts: number; members: string | null }>();
  const best: BestHome[] = rows.results.map((r) => ({ slug: r.slug, name: r.name, hearts: r.hearts, members: (r.members ?? "").split("\n").filter(Boolean) }));
  return c.json({ best, since: monday });
});

const TRACE_KINDS = ["daisy", "tulip", "clover"] as const;

app.post("/homes/:slug/trace", async (c) => {
  const user = requireUser(c);
  const db = c.env.DB;
  const couple = await homeBySlug(c, c.req.param("slug"));
  if (couple.id === user.couple_id) fail(409, "own", "꽃은 이웃 블라썸에 두고 와요.");
  const closed = await closedTo(db, couple, user);
  if (closed) throw closed;
  const b = await body<{ x: number; y: number; kind: string }>(c);
  const x = Number(b.x);
  const y = Number(b.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0.2 || y < 0.2 || x > couple.size - 0.2 || y > couple.size - 0.2)
    fail(400, "bad_input", "꽃을 둘 자리를 다시 골라 주세요.");
  const kind = TRACE_KINDS.includes(b.kind as (typeof TRACE_KINDS)[number]) ? String(b.kind) : TRACE_KINDS[Math.floor(Math.random() * TRACE_KINDS.length)];
  const t = now();
  const r = await db
    .prepare("INSERT OR IGNORE INTO traces (home_id, visitor_id, day, x, y, kind, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(couple.id, user.id, dayKey(t), Math.round(x * 100) / 100, Math.round(y * 100) / 100, kind, t)
    .run();
  if (!r.meta.changes) fail(409, "given", "오늘은 이미 꽃을 두고 갔어요.");
  notify(c, couple.id, "home");
  return respondHome(c, couple.id);
});

// ── 선물 ────────────────────────────────────────────────────────

app.post("/items/:id/gift", async (c) => {
  const { user, couple, item } = await myItem(c, c.req.param("id"));
  if (item.place !== "storage") fail(409, "not_in_storage", "넣어 둔 물건만 보낼 수 있어요.");
  const def = itemDef(item.key)!;
  if (def.kind === "tank") fail(409, "alive", "물고기가 사는 어항은 보낼 수 없어요.");
  const b = await body<{ to: string; note: string }>(c);
  const db = c.env.DB;
  const home = await getCouple(db, { slug: String(b.to ?? "") });
  if (!home || home.id === couple.id) fail(404, "no_home", "보낼 블라썸을 찾지 못했어요.");
  const closed = await closedTo(db, home, user);
  if (closed) fail(403, "closed", "선물을 받지 않는 블라썸이에요.");
  const note = text(b.note ?? "", "한마디", 0, 40);
  if (!(await claim(db, user.id, dayKey(now()), "gift", 5))) fail(429, "too_many", "선물은 하루 다섯 번까지 보낼 수 있어요.");
  const t = now();
  const r = await write(db, [
    db.prepare("DELETE FROM items WHERE id = ? AND place = 'storage'").bind(item.id),
    db
      .prepare("INSERT INTO gifts (id, to_couple, from_couple, from_user, key, state, note, at) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() > 0")
      .bind(newId(), home.id, couple.id, user.id, item.key, item.state, note, t),
    db.prepare("DELETE FROM photos WHERE item_id = ?").bind(item.id),
  ]);
  mustChange(r[0]);
  notify(c, couple.id, "home", [{ k: "gift", name: def.name, to: "home", home: home.name }]);
  notify(c, home.id, "home");
  return respondHome(c, couple.id, [{ delta: 0, reason: `${home.name}에 ${josa(def.name, "을", "를")} 보냈어요` }]);
});

async function giftList(db: D1Database, coupleId: string): Promise<GiftView[]> {
  const rows = await db
    .prepare(
      `SELECT g.id, g.key, g.note, g.at, u.name, c.name AS home, c.slug FROM gifts g
       LEFT JOIN users u ON u.id = g.from_user LEFT JOIN couples c ON c.id = g.from_couple
       WHERE g.to_couple = ? AND g.opened_at IS NULL ORDER BY g.at LIMIT 30`,
    )
    .bind(coupleId)
    .all<{ id: string; key: string; note: string; at: number; name: string | null; home: string | null; slug: string | null }>();
  return rows.results
    .filter((r) => itemDef(r.key))
    .map((r) => ({ id: r.id, key: r.key, note: r.note, at: r.at, from: r.slug ? { name: r.name ?? "이웃", home: r.home ?? "", slug: r.slug } : null }));
}

app.get("/gifts", async (c) => {
  const { couple } = await myHome(c);
  return c.json({ gifts: await giftList(c.env.DB, couple.id) });
});

app.post("/gifts/:id/open", async (c) => {
  const { couple } = await myHome(c);
  const db = c.env.DB;
  const gift = await db
    .prepare("SELECT * FROM gifts WHERE id = ? AND to_couple = ? AND opened_at IS NULL")
    .bind(c.req.param("id"), couple.id)
    .first<{ id: string; key: string; state: string | null; from_couple: string | null }>();
  if (!gift) fail(404, "no_gift", "그 선물이 없어요.");
  const def = itemDef(gift.key);
  if (!def) fail(404, "no_item", "알 수 없는 물건이에요.");
  const t = now();
  const state = await tick(db, couple, t);
  const where = landing(state.items, couple.size, def);
  if (!where) fail(409, "no_space", `${NO_SPACE} 선물은 선물함에 그대로 있어요.`);
  // 화분은 받은 날부터 다시 자란다(보낸 둥지의 시계를 이어받지 않는다).
  const itemState =
    def.kind === "plant" ? JSON.stringify({ ...parse<{ t: number }>(gift.state ?? JSON.stringify(newPlant(t, plantDef(def.key)!))), t }) : gift.state;
  const id = newId();
  const r = await write(db, [
    db.prepare("UPDATE gifts SET opened_at = ? WHERE id = ? AND opened_at IS NULL").bind(t, gift.id),
    db
      .prepare(
        `INSERT INTO items (id, couple_id, key, place, x, y, flip, wall, state, stored_at, created_at, gift, inside)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ? WHERE changes() > 0`,
      )
      .bind(id, couple.id, def.key, where.place, where.x, where.y, where.turn, where.wall, itemState, where.place === "storage" ? t : null, t, where.place === "storage" ? where.inside : null),
    db.prepare("INSERT OR IGNORE INTO collected (couple_id, key, at) VALUES (?, ?, ?)").bind(couple.id, def.key, t),
  ]);
  mustChange(r[0]);
  notify(c, couple.id, "home", [{ k: "open", name: def.name }]);
  return respondHome(
    c,
    couple.id,
    [{ delta: 0, reason: where.place === "room" ? `${josa(def.name, "을", "를")} 방에 놓았어요` : `${josa(def.name, "을", "를")} ${where.box ?? "수납 가구"}에 넣었어요` }],
    { id, place: where.place },
  );
});

// ── 도감·연대기 ──────────────────────────────────────────────────

app.get("/collection", async (c) => {
  const { couple } = await myHome(c);
  const db = c.env.DB;
  const [keys, claimed, room] = await db.batch([
    db.prepare("SELECT key FROM collected WHERE couple_id = ? ORDER BY at").bind(couple.id),
    db.prepare("SELECT key FROM milestones WHERE couple_id = ? AND key LIKE 'set:%'").bind(couple.id),
    db.prepare("SELECT key FROM items WHERE couple_id = ? AND place = 'room'").bind(couple.id),
  ]);
  const roomKeys = new Set((room.results as { key: string }[]).map((r) => r.key));
  const got = new Set((claimed.results as { key: string }[]).map((r) => r.key.slice(4)));
  const view: CollectionView = {
    keys: (keys.results as { key: string }[]).map((r) => r.key).filter((k) => itemDef(k)),
    sets: SETS.map((s) => ({ key: s.key, done: s.items.every((k) => roomKeys.has(k)), claimed: got.has(s.key) })),
  };
  return c.json({ collection: view, total: ITEMS.length });
});

app.get("/chronicle", async (c) => {
  const { couple } = await myHome(c);
  const rows = await c.env.DB.prepare("SELECT id, kind, title, room, at FROM chronicle WHERE couple_id = ? ORDER BY at DESC, id LIMIT 100")
    .bind(couple.id)
    .all<{ id: string; kind: string; title: string; room: string | null; at: number }>();
  const list: ChronicleEntry[] = rows.results.map((r) => ({ id: r.id, kind: r.kind, title: r.title, at: r.at, room: r.room ? (JSON.parse(r.room) as RoomSnapshot) : null }));
  return c.json({ chronicle: list });
});

/** 오늘의 방을 연대기에 남긴다(둥지에 하루 한 번). */
app.post("/chronicle", async (c) => {
  const { couple } = await myHome(c);
  const b = await body<{ title: string }>(c);
  const title = text(b.title, "남길 말", 1, 30);
  const db = c.env.DB;
  const t = now();
  if (!(await milestone(db, couple.id, `snapshot:${dayKey(t)}`, t))) fail(409, "given", "오늘의 방은 이미 남겼어요. 내일 또 남겨요.");
  const state = await loadState(db, couple.id);
  await db.batch([chronicleStmt(db, couple.id, "snapshot", title, snapshot(couple, state.items), t)]);
  notify(c, couple.id, "home", [{ k: "snapshot" }]);
  return c.json({ ok: true });
});

// ── 막기·신고 ────────────────────────────────────────────────────

app.get("/blocks", async (c) => {
  const { couple } = await myHome(c);
  const rows = await c.env.DB.prepare(
    "SELECT c.slug, c.name, b.at FROM blocks b JOIN couples c ON c.id = b.blocked_id WHERE b.couple_id = ? ORDER BY b.at DESC",
  )
    .bind(couple.id)
    .all<{ slug: string; name: string; at: number }>();
  return c.json({ blocks: rows.results });
});

app.post("/blocks", async (c) => {
  const { couple } = await myHome(c);
  const b = await body<{ slug: string }>(c);
  const other = await getCouple(c.env.DB, { slug: String(b.slug ?? "") });
  if (!other || other.id === couple.id) fail(404, "no_home", "그런 블라썸이 없어요.");
  await c.env.DB.prepare("INSERT OR IGNORE INTO blocks (couple_id, blocked_id, at) VALUES (?, ?, ?)").bind(couple.id, other.id, now()).run();
  // 그 둥지에서 들어와 있던 창은 끊는다.
  c.executionCtx.waitUntil(
    liveStub(c.env, couple.id)
      .fetch("https://live/kick", { method: "POST", body: JSON.stringify({ couple: other.id }) })
      .catch(() => undefined),
  );
  return c.json({ ok: true });
});

app.delete("/blocks/:slug", async (c) => {
  const { couple } = await myHome(c);
  const other = await getCouple(c.env.DB, { slug: c.req.param("slug") });
  if (other) await c.env.DB.prepare("DELETE FROM blocks WHERE couple_id = ? AND blocked_id = ?").bind(couple.id, other.id).run();
  return c.json({ ok: true });
});

app.post("/reports", async (c) => {
  const user = requireUser(c);
  const b = await body<{ kind: string; target: string; reason: string }>(c);
  const kind = b.kind === "guestbook" || b.kind === "home" || b.kind === "post" ? b.kind : fail(400, "bad_input", "무엇을 신고하는지 다시 골라 주세요.");
  const target = String(b.target ?? "").slice(0, 64);
  if (!target) fail(400, "bad_input", "무엇을 신고하는지 다시 골라 주세요.");
  const reason = text(b.reason, "까닭", 1, 200);
  const db = c.env.DB;
  if (!(await claim(db, user.id, dayKey(now()), "report", 10))) fail(429, "too_many", "오늘은 신고를 많이 했어요. 내일 다시 해 주세요.");
  await db.prepare("INSERT INTO reports (id, reporter_id, kind, target, reason, at) VALUES (?, ?, ?, ?, ?, ?)").bind(newId(), user.id, kind, target, reason, now()).run();
  return c.json({ ok: true });
});

// ── 액자 사진 ────────────────────────────────────────────────────

/** 사진 한 장의 크기 한도: 화면이 긴 변 640px 로 줄여 보낸다(보통 60~120KB). */
const PHOTO_MAX = 400_000;
const PHOTO_TYPES = new Set(["image/jpeg", "image/webp", "image/png"]);

app.put("/items/:id/photo", async (c) => {
  const { couple, item } = await myItem(c, c.req.param("id"));
  if (item.key !== "wall_photo") fail(409, "not_frame", "사진 액자에만 사진을 넣을 수 있어요.");
  const mime = (c.req.header("Content-Type") ?? "").split(";")[0].trim();
  if (!PHOTO_TYPES.has(mime)) fail(415, "bad_type", "사진(JPEG, WEBP, PNG)만 넣을 수 있어요.");
  const data = await c.req.arrayBuffer();
  if (data.byteLength < 100) fail(400, "bad_input", "사진을 읽지 못했어요.");
  if (data.byteLength > PHOTO_MAX) fail(413, "too_big", "사진이 너무 커요. 다시 골라 주세요.");
  const t = now();
  await c.env.DB.prepare(
    "INSERT INTO photos (item_id, couple_id, mime, data, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (item_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, at = excluded.at",
  )
    .bind(item.id, couple.id, mime, data, t)
    .run();
  notify(c, couple.id, "home", [{ k: "photo" }]);
  return respondHome(c, couple.id);
});

app.delete("/items/:id/photo", async (c) => {
  const { couple, item } = await myItem(c, c.req.param("id"));
  await c.env.DB.prepare("DELETE FROM photos WHERE item_id = ?").bind(item.id).run();
  notify(c, couple.id, "home");
  return respondHome(c, couple.id);
});

/** 액자 사진: 그 둥지의 둘만 받는다. */
app.get("/photos/:id", async (c) => {
  const user = requireUser(c);
  const row = await c.env.DB.prepare("SELECT couple_id, mime, data FROM photos WHERE item_id = ?")
    .bind(c.req.param("id"))
    .first<{ couple_id: string; mime: string; data: ArrayBuffer | number[] }>();
  if (!row || row.couple_id !== user.couple_id) fail(404, "no_photo", "사진이 없어요.");
  const bytes = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data);
  return new Response(bytes, { headers: { "Content-Type": row.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
});

// ── 둥지 떠나기 ──────────────────────────────────────────────────

/**
 * 둘 중 한 사람이 둥지를 떠난다. 둥지(방, 물건, 꽃잎, 연대기)는 남는 사람에게 그대로 있고, 떠나는 사람은 새 둥지에서
 * 다시 시작한다. 떠나는 사람이 쓴 일기는 고른 대로 남기거나 지운다. 남는 사람은 새 초대 코드로 다시 함께 살 수 있다.
 */
app.post("/me/leave", async (c) => {
  const { user, couple } = await myHome(c);
  const db = c.env.DB;
  const b = await body<{ diary: "keep" | "delete"; homeName: string }>(c);
  const others = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE couple_id = ? AND id <> ?").bind(couple.id, user.id).first<{ n: number }>();
  if (!others?.n) fail(409, "alone", "혼자 사는 블라썸은 떠날 수 없어요.");
  const t = now();
  const fresh = newId();
  const stmts: D1PreparedStatement[] = [
    newHome(db, fresh, text(b.homeName ?? "새 블라썸", "블라썸 이름", 1, 16), t),
    ...starterItems(db, fresh, t),
    db.prepare("UPDATE users SET couple_id = ? WHERE id = ?").bind(fresh, user.id),
    db.prepare("UPDATE couples SET invite_code = ?, paired_at = NULL WHERE id = ?").bind(inviteCode(), couple.id),
  ];
  if (b.diary === "delete")
    stmts.push(
      db.prepare("DELETE FROM diary WHERE couple_id = ? AND author_id = ?").bind(couple.id, user.id),
      db.prepare("DELETE FROM diary_comments WHERE couple_id = ? AND author_id = ?").bind(couple.id, user.id),
    );
  await write(db, stmts);
  c.executionCtx.waitUntil(
    liveStub(c.env, couple.id)
      .fetch("https://live/kick", { method: "POST", body: JSON.stringify({ user: user.id }) })
      .catch(() => undefined),
  );
  notify(c, couple.id, "home");
  return c.json({ me: await meOf(db, user.id, insideJarvis(c)) });
});

// ── 날씨 ────────────────────────────────────────────────────────

/** 그 둥지의 동네 날씨를 Open-Meteo 에서 받아 둔다(실패하면 지난 날씨 그대로). */
async function refreshWeather(db: D1Database, couple: CoupleRow) {
  const place = placeDef(couple.place);
  if (!place) return;
  try {
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,weather_code&timezone=Asia%2FSeoul`,
      { headers: { "User-Agent": "dungji-weather" } },
    );
    if (!r.ok) return;
    const j = (await r.json()) as { current?: { temperature_2m?: number; weather_code?: number } };
    if (typeof j.current?.weather_code !== "number") return;
    const w: Weather & { key: string } = { key: place.key, sky: skyOf(j.current.weather_code), temp: Math.round(j.current.temperature_2m ?? 0), at: now() };
    await db.prepare("UPDATE couples SET weather = ? WHERE id = ? AND place = ?").bind(JSON.stringify(w), couple.id, place.key).run();
  } catch {
    // 날씨는 없어도 된다.
  }
}

// ── 실시간 ──────────────────────────────────────────────────────

app.get("/live", async (c) => {
  const user = requireUser(c);
  if (c.req.header("Upgrade") !== "websocket") fail(426, "websocket", "웹소켓으로만 열 수 있어요.");
  const origin = c.req.header("Origin");
  if (origin && new URL(origin).host !== new URL(c.req.url).host) fail(403, "forbidden", "이 화면에서만 열 수 있어요.");
  const headers = new Headers(c.req.raw.headers);
  headers.set("x-user-id", user.id);
  headers.set("x-user-name", encodeURIComponent(user.name));
  const db = c.env.DB;
  headers.set("x-user-look", encodeURIComponent(JSON.stringify(readLook(user.look, await memberIndex(db, user), user.id))));
  // 이웃 둥지에 놀러 와 있는 창: 그 둥지의 통로에 손님으로 들어간다(움직임만 오가고 알림은 없다).
  let target = user.couple_id;
  const slug = c.req.query("home");
  if (slug) {
    const home = await homeBySlug(c, slug);
    if (home.id !== user.couple_id) {
      const closed = await closedTo(db, home, user);
      if (closed) throw closed;
      const mine = await getCouple(db, { id: user.couple_id });
      target = home.id;
      headers.set("x-role", "guest");
      headers.set("x-guest-couple", user.couple_id);
      headers.set("x-guest-home", encodeURIComponent(mine?.name ?? ""));
      headers.set("x-guest-slug", mine?.slug ?? "");
    }
  }
  return liveStub(c.env, target).fetch(new Request("https://live/connect", { headers }));
});

// ── 볼 사람·갖고 싶은 것·사는 길·남는 것(worker/more.ts) ──────

const H = {
  now,
  closetFor,
  noCloset,
  requireUser,
  body,
  myHome,
  myItem,
  write,
  claim,
  notify,
  respondHome,
  mustChange,
  coinStmts,
  passXp,
  chronicleStmt,
  snapshot,
  meOf,
  firstEngrave,
  mustAfford,
  giftItem,
  peddlerOf,
  onlineOf,
  memberStmts,
  guardSignup,
  ticketed,
};
export type Helpers = typeof H;
mountMore(app, H);
mountPay(app, H);
mountOauth(app, H);
mountPush(app, H);
mountPosts(app, H);

/**
 * 아침 9시(한국 시각): 오늘이나 내일이 기념일인 둥지의 둘에게 한 통씩. 이 기기로 알림 받기를 켠 사람은 웹 푸시로, 아니면
 * jarvis 에서 들어온 사람만 jarvis 알림으로 받는다(worker/push.ts 의 tellOne). 같은 날 같은 사람에게는 한 번이라
 * (jarvis 는 key, 기기는 같은 꼬리표의 알림을 한 장으로 바꾼다) 다시 돌아도 두 통이 되지 않는다.
 */
export async function tellAnniversaries(env: Env, t: number) {
  const rows = await env.DB.prepare(
    `SELECT c.id, c.name, c.since, c.slug, u.id AS uid, l.subject,
            EXISTS (SELECT 1 FROM push_subs s WHERE s.user_id = u.id) AS push
     FROM couples c JOIN users u ON u.couple_id = c.id
     LEFT JOIN sso_links l ON l.user_id = u.id AND l.provider = 'jarvis'
     WHERE c.since IS NOT NULL AND c.paired_at IS NOT NULL
       AND (l.subject IS NOT NULL OR EXISTS (SELECT 1 FROM push_subs s WHERE s.user_id = u.id))`,
  ).all<{ id: string; name: string; since: string; slug: string; uid: string; subject: string | null; push: number }>();
  const today = dayKey(t);
  const tomorrow = dayKey(t + 86_400_000);
  let sent = 0;
  for (const r of rows.results) {
    if (!channelOf(r)) continue;
    const now = anniversaryOn(r.since, today);
    const soon = now ? null : anniversaryOn(r.since, tomorrow);
    const a = now ?? soon;
    if (!a) continue;
    const title = now ? `오늘은 둘의 ${a.label}이에요` : `내일은 둘의 ${a.label}이에요`;
    const body = now ? `블라썸 · ${r.name}에 기념 선물이 와 있어요` : `블라썸 · ${r.name}`;
    const once = `anniv:${r.id}:${a.day}:${now ? "day" : "eve"}`;
    try {
      const res = await tellOne(env, { id: r.uid, subject: r.subject, push: r.push }, { title, body, key: `${once}:${r.subject}`, url: `/h/${r.slug}`, tag: once });
      if (res.sent) sent++;
    } catch (err) {
      console.warn("기념일 알림을 보내지 못했습니다", { err: String(err) });
    }
  }
  return sent;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return app.fetch(request, env, ctx);
    return env.ASSETS.fetch(request);
  },
  /**
   * 매시간 정각(wrangler.jsonc 의 crons): 행복도를 적고, 한국 시각 오전 10시에는 행복도 꽃잎을 준다(worker/happy.ts).
   * 하루 한 번 하는 일(기념일·찜 알림, 집들이 정산, 오래된 기록 정리)은 한국 시각 오전 9시(UTC 0시)에.
   * 로컬 시험은 /cdn-cgi/local/scheduled 의 cron 으로 고른다: "0 0 * * *" 는 하루 한 번 하는 일, "0 1 * * *" 는 꽃잎.
   */
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const t = Date.now();
    const at = event.scheduledTime || t;
    const hour = new Date(at + 9 * HOUR).getUTCHours();
    // 매시간 작업이면 시각으로 고르고, 시험이 부른 다른 cron 이면 그 cron 의 일만
    const hourly = event.cron === "0 * * * *";
    const daily = hourly ? hour === 9 : event.cron === "0 0 * * *";
    const petals = hourly ? hour === HAPPY_PETAL_HOUR : event.cron === "0 1 * * *";
    // 차례로: 하나가 실패해도 다음 일은 한다(꽃잎은 그 시각의 행복도를 적은 뒤에)
    const jobs: [string, () => Promise<unknown>][] = [["행복도 기록", () => logHappy(env.DB, at)]];
    if (petals) jobs.push(["행복도 꽃잎", () => happyPetalsDue(env, at)]);
    if (daily)
      jobs.push(
        ["기념일 알림", () => tellAnniversaries(env, t)],
        ["찜 알림", () => tellWishes(env, t)],
        ["집들이 정산", () => settleContests(env, t, H)],
        ["오래된 기록 정리", () => sweep(env.DB, t)],
      );
    ctx.waitUntil(
      (async () => {
        for (const [name, job] of jobs)
          try {
            await job();
          } catch (err) {
            console.error(`${name}을 하지 못했습니다`, { err: String(err) });
          }
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
