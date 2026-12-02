import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { itemDef, plantDef, themeDef } from "../../shared/catalog";
import type { HomeResponse, HomeView, ItemView, Me, Member, Reward } from "../../shared/api";
import { liveLine, UNNAMED } from "../../shared/news";
import { carried, findSpot, fitsFloor, fitsWall, nextTurn, perches, type Placed } from "../../shared/rules";
import { MOTIONS, PETS, tagLine, type CareAct } from "../../shared/goods";
import { isOn, toggleOf } from "../../shared/toggles";
import { outfitNow } from "../../shared/look";
import type { Emote, WidgetView } from "../../shared/api";
import { api, ApiError, get } from "../lib/api";
import { EMBEDDED, tellParent } from "../lib/embed";
import { useLive } from "../lib/live";
import { go, goBackTo, linkTo, useLocation } from "../lib/router";
import { clockWord, phaseOf, spanWord, todayKey } from "../lib/time";
import { useToast } from "../lib/toast";
import { josa } from "../lib/josa";
import { Room, type MoveTo } from "../room/Room";
import { proj, roomBox } from "../room/iso";
import { RoomZoom } from "../room/zoom";
import { useLife, type Busy } from "../life/useLife";
import type { Pt } from "../life/path";
import { SKY_NAME } from "../../shared/places";
import { ActorMenu, VisitActions, type MenuAction } from "./life";
import { ChronicleSheet, LeaveSheet, PhotoSheet, SendGiftSheet, WardrobeSheet } from "./nest-sheets";
import { EventsPanel } from "./events";
import { Petals, Icon, Stars as StarCount } from "../ui/icons";
import { CHAR_Z, setRoomSky, situationNow } from "../life/sprite";
import { uploadRoomImage } from "../lib/snap";
import { BoothSheet } from "./booth";
import { ContestSheet } from "./contest";
import { InspectSheet, OpenedSheet, PassSheet, PeddlerSheet, PetsSheet, UnlockSheet, WidgetSheet, type Opened } from "./more";
import { DiaryPanel } from "./Diary";
import { GuestbookPanel } from "./Guestbook";
import { NeighborsTab, type NeighborsView } from "./Neighbors";
import { BoxSheet, CareSheet, ItemSheet, LedgerSheet, NameSheet, PutSheet, SettingsSheet, ShopSheet, type ShopTab, type ShopView } from "./sheets";
import { boxesOf, canDress, holdsOf, isDressing } from "../../shared/storage";
import { JoinedSheet, joinedToCelebrate } from "./invite";
import { Faces, GuideButton, InviteLead, InviteSheet, NestSheet, PANEL_TABS, SHEET_TABS, StatChips, subLine, TAB_NAMES, TabNav, TabPanel, useLastSeen, useWidth, type Tab } from "./home-parts";
import { MoreSheet, passReady } from "./more-menu";
import { careNeedy, carePinsOf, carePlace, fridgeNeedy, fridgePlace, nextMealText, plateToEat, type CarePinAct } from "./care";
import { lastEssential, lastEssentialText, MEAL_TABLES } from "../../shared/essentials";
import { ON_TOP_TEXT } from "../../shared/tops";
import { foodOf, nextMeal, type Food } from "../../shared/meals";
import { FridgeSheet } from "./fridge";
import { onStarsChanged, starsShown } from "../lib/stars";

type SheetState =
  | null
  | { kind: "shop"; tab?: ShopTab; tankId?: string; view?: ShopView }
  | { kind: "box"; id: string }
  | { kind: "fridge"; id: string }
  | { kind: "put"; id: string }
  | { kind: "care"; id: string }
  | { kind: "item"; id: string }
  | { kind: "settings" }
  | { kind: "ledger" }
  | { kind: "wardrobe" }
  | { kind: "photo"; id: string }
  | { kind: "chronicle" }
  | { kind: "sendGift"; id: string }
  | { kind: "leave" }
  | { kind: "unlock"; key: string }
  | { kind: "pass" }
  | { kind: "peddler" }
  | { kind: "pets"; focus?: string }
  | { kind: "widget" }
  | { kind: "booth" }
  | { kind: "contest" }
  | { kind: "inspect"; keys: string[]; title: string; tag?: string | null }
  | { kind: "opened"; opened: Opened }
  | { kind: "more" }
  | { kind: "joined" }
  | { kind: "invite" }
  | { kind: "nest" };

export interface HomeActions {
  /** 서버에 쓰고 돌아온 둥지로 화면을 바꾼다. 실패하면 이유를 알리고 null. */
  act: (path: string, body?: unknown, method?: "POST" | "PATCH" | "DELETE") => Promise<HomeResponse | null>;
  openSheet: (s: SheetState) => void;
  /** 방에 놓인 물건 하나를 고른 채 꾸미기로 들어간다(산 물건, 수납 가구에서 꺼낸 물건, '옮기기'). */
  arrange: (itemId: string) => void;
  /**
   * 넣어 두기: 빈 칸이 있는 수납 가구가 하나면 바로 넣고(true), 둘 넘으면 어디에 넣을지 묻는다("pick").
   * 수납 가구가 없거나 다 찼으면 그렇다고 말한다(false).
   */
  putAway: (itemId: string) => Promise<boolean | "pick">;
  /**
   * 넣어 두기(어느 수납 가구에 넣을지 정한 뒤): 꾸미는 중이면 화면에만 넣어 두고('다 꾸몄어요'에서 저장, '돌아가기'면 그대로),
   * 아니면 바로 넣는다. 되면 true.
   */
  store: (itemId: string, into: string) => Promise<boolean>;
  /** 둥지를 서버에서 다시 읽는다 */
  reload: () => Promise<void>;
  /** 화면 아래 한 줄 알림 */
  say: (message: string) => void;
  /** 안 산 물건을 방에 놓아 본다(꾸미기에서 옮겨 보고, 마음에 들면 그 자리에 산다) */
  tryItem: (key: string) => void;
  /** 벽지·바닥을 바르기 전에 방에 대 본다(방 아래 줄에서 바르거나 그만 본다) */
  previewTheme: (key: string) => void;
  /**
   * 캐릭터를 돌본다(밥·씻기기·놀기, 나도 상대도): 서버가 받으면 그 몸짓을 한다(상대를 돌보면 내 사람이 곁에 간다, 상대 화면에도).
   * 밥은 냉장고에서 꺼낸다(body.food 로 고른 음식, 없으면 먼저 넣은 것). 되면 true.
   */
  care: (personId: string, what: CareAct, body?: { food: Food }) => Promise<boolean>;
}

/** 둥지를 읽기 전(마지막 접속 훅이 늘 같은 빈 목록을 받게) */
const NO_MEMBERS: Member[] = [];

/** 놓아 보는 물건(아직 사지 않았다) */
type Trial = { key: string; x: number; y: number; turn: number; wall: "left" | "right" | null };

/** 대 보는 벽지·바닥을 입힌 방 */
function withTheme(home: HomeView, key: string): HomeView {
  const def = themeDef(key);
  if (!def) return home;
  return def.kind === "wallpaper" ? { ...home, wallpaper: key } : { ...home, floor: key };
}

/** 방에 놓인 물건들(자리 검사용) */
function placedIn(home: HomeView): Placed[] {
  return home.items.filter((i) => i.place === "room").map((i) => ({ id: i.id, key: i.key, x: i.x, y: i.y, turn: i.turn, wall: i.wall }));
}

/**
 * 꾸미는 동안 화면에만 둔 것: 물건마다 놓을 자리나 넣어 둘 수납 가구. '다 꾸몄어요'에서 한 번에 저장하고(/items/arrange),
 * '돌아가기'면 버린다. 다른 일을 서버에 쓰기 전에도 먼저 저장한다(act).
 */
type Edit = { x: number; y: number; turn: number; wall: "left" | "right" | null } | { into: string };
type Edits = Record<string, Edit>;
const NO_EDITS: Edits = {};
const ARRANGE = "/items/arrange";

/** 꾸민 것을 입힌 방: 옮긴 물건은 그 자리에, 넣어 둘 물건은 그 수납 가구 안에(지금 방에 있는 물건만) */
function withEdits(home: HomeView, edits: Edits): HomeView {
  if (edits === NO_EDITS) return home;
  return {
    ...home,
    items: home.items.map((i): ItemView => {
      const e = edits[i.id];
      if (!e || i.place !== "room") return i;
      return "into" in e ? { ...i, place: "storage", inside: e.into } : { ...i, x: e.x, y: e.y, turn: e.turn, wall: e.wall };
    }),
  };
}

/** 저장할 것: 지금 방에 있는 물건 가운데 자리가 바뀐 것과 넣어 둘 것. 비었으면 꾸민 것이 없다. */
function editList(home: HomeView | null, edits: Edits) {
  const out: ({ id: string } & Edit)[] = [];
  if (!home || edits === NO_EDITS) return out;
  for (const i of home.items) {
    const e = edits[i.id];
    if (!e || i.place !== "room") continue;
    if ("into" in e || e.x !== i.x || e.y !== i.y || e.turn !== i.turn || e.wall !== (i.wall ?? null)) out.push({ id: i.id, ...e });
  }
  return out;
}

/** 이 기기에서 그 칸(방명록·일기)을 마지막으로 본 때 */
function seenAt(homeId: string, what: string) {
  try {
    return Number(localStorage.getItem(`dungji:seen:${homeId}:${what}`) ?? 0);
  } catch {
    return 0;
  }
}
function markSeen(homeId: string, what: string) {
  try {
    localStorage.setItem(`dungji:seen:${homeId}:${what}`, String(Date.now()));
  } catch {
    // 저장소를 못 쓰면 점이 남을 뿐
  }
}

export function HomePage({ slug, me, onMe }: { slug: string; me: Me; onMe: (m: Me | null) => void }) {
  const loc = useLocation();
  const live = useLive();
  const toast = useToast();
  const [home, setHome] = useState<HomeView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  /** 꾸미는 동안 화면에만 둔 것(Edits)과, 그것을 저장하는 중인지 */
  const [edits, setEdits] = useState<Edits>(NO_EDITS);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [poofs, setPoofs] = useState<{ key: string; x: number; y: number }[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [stamps, setStamps] = useState({ diary: 0, guestbook: 0 });
  /** 방에 대 보는 벽지·바닥(아직 바르지 않았다) */
  const [preview, setPreview] = useState<string | null>(null);
  /** 오늘 내 일기를 썼나(돌볼 것의 한 줄, 넓은 화면 독의 '돌볼 것' 수) */
  const [, setSeenTick] = useState(0);
  const busy = useRef(false);
  // 꾸미기의 지금 값(서버에 쓰는 콜백들이 그린 때가 아니라 지금 것을 읽게). 바꾸는 곳은 바로 고쳐 둔다.
  const editsRef = useRef(edits);
  editsRef.current = edits;
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const savingRef = useRef(false);
  // 걸어간 뒤에 하는 일(돌봄)과 꾸미기가 그때의 둥지를 읽게
  const homeRef = useRef(home);
  homeRef.current = home;
  const told = useRef(false);
  const roomRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  /** 판을 연 때 센 잠든 상대의 잠(판이 열려 있는 동안 다시 세지 않는다) */
  const sleepMemo = useRef<{ menu: unknown; span: { from: number; to: number } | null } | null>(null);
  const [trial, setTrial] = useState<Trial | null>(null);
  const trialRef = useRef(trial);
  trialRef.current = trial;
  /** 배율 단추를 둘 자리(폰은 방 아래 카드 위, 패드는 오른쪽 아래, 넓은 화면은 방 판 왼쪽 아래) */
  const [zoomSlot, setZoomSlot] = useState<HTMLDivElement | null>(null);
  const width = useWidth();
  const life = useLife(home, me);

  // "stars" 는 지난 주소(별 칸)라 상점의 별로 옮긴다
  const tabParam = loc.query.get("tab") as Tab | "stars" | null;
  const owner = home?.owner ?? slug === me.home;
  // 우리 블라썸: 우리 방·일기·이웃(이웃 글·놀러 가기·방명록)·상점·이벤트·더 보기. 상점·더 보기는 칸이 아니라 시트를 연다.
  const tabs: Tab[] = owner ? ["room", "diary", "neighbors", "shop", "events", "more"] : ["room", "guestbook"];
  const tab: Tab = tabParam && tabParam !== "stars" && tabs.includes(tabParam) && !SHEET_TABS.includes(tabParam) ? tabParam : "room";
  // 패드부터 일기·이웃·이벤트는 방 위 오른쪽에 뜬 판이다(상점 서랍처럼 방이 그대로 보이고 눌린다). 꾸미기·대 보기 동안은 숨는다.
  const panelTab: Tab | null = owner && width !== "phone" && PANEL_TABS.includes(tab) ? tab : null;
  const panelRef = useRef(panelTab);
  panelRef.current = panelTab;
  /** 방이 보이는 칸: 우리 방, 또는 패드부터 오른쪽 판을 띄운 칸(그 밖의 칸은 머리 줄 아래로 글이 흐른다) */
  const roomShown = tab === "room" || panelTab !== null;
  /** 이웃 칸 안의 작은 칸(?view=), 알림으로 연 이웃 글(?post=) */
  const nview: NeighborsView = (["feed", "find", "guestbook"] as const).find((v) => v === loc.query.get("view")) ?? "feed";
  const postParam = loc.query.get("post");

  const showRewards = useCallback(
    (rewards: Reward[]) => rewards.forEach((r) => (r.delta ? toast.feathers(r.delta, r.reason) : toast.show(r.reason))),
    [toast],
  );

  const load = useCallback(async () => {
    try {
      const r = await get<HomeResponse>(`/homes/${encodeURIComponent(slug)}`);
      setHome(r.home);
      setError(null);
      showRewards(r.rewards);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "블라썸을 불러오지 못했어요.");
    }
  }, [slug, showRewards]);

  useEffect(() => {
    void load();
  }, [load]);

  // 콘솔이 '여는 중'을 이때 걷는다(빈 화면이 보이지 않게).
  useEffect(() => {
    if ((home || error) && !told.current) {
      told.current = true;
      tellParent({ type: "dungji:ready" });
    }
  }, [home, error]);

  // 시계·하늘은 1분마다
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  // 끼니(shared/meals.ts): 차릴 때와 접시를 치울 때(올린 지 한 시간) 다시 읽는다 - 서버는 읽을 때 끼니를 흘린다
  const mealTimes = home?.mealTimes;
  const platesUntil = Array.isArray(home?.plates) && home.plates.length ? Math.min(...home.plates.map((p) => p.until)) : undefined;
  useEffect(() => {
    if (!mealTimes) return;
    const t = Date.now();
    const at = Math.min(nextMeal(mealTimes, t).at, platesUntil && platesUntil > t ? platesUntil : Infinity);
    const timer = setTimeout(() => void load(), Math.min(at - t + 2_000, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [mealTimes, platesUntil, load]);

  // 상대가 바꾼 것은 바로 다시 읽고, 무엇을 했는지 한 줄로 띄운다(우리 둥지만 실시간 통로가 있다).
  // 보고 있는 동안 한 일은 이것으로 알고, 상대의 jarvis 알림으로는 가지 않는다(worker/live.ts).
  useEffect(() => {
    if (!owner) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = live.on((m) => {
      if (m.type !== "changed" || m.by === me.id) return;
      const line = m.acts?.length ? liveLine(m.name ?? UNNAMED, m.acts, todayKey()) : null;
      if (line) toast.show(line);
      if (m.what === "home") {
        // 내가 쓰는 중이면 끝난 뒤에 읽는다. 꾸미는 중 화면에만 둔 것은 다시 읽어도 그 위에 그대로 입힌다(withEdits).
        const reload = () => (busy.current ? (timer = setTimeout(reload, 400)) : void load());
        clearTimeout(timer);
        timer = setTimeout(reload, 250);
      } else {
        setStamps((s) => ({ ...s, [m.what]: Date.now() }));
        void load();
      }
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [owner, live, me.id, load, toast]);

  // 별을 충전하면 칩의 별을 다시 읽는다(src/pages/pay.tsx).
  useEffect(() => (owner ? onStarsChanged(() => void load()) : undefined), [owner, load]);

  // 다시 화면으로 돌아오면 그사이 쌓인 먼지·마른 화분을 본다.
  useEffect(() => {
    const on = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [load]);

  // 둘이 함께 살기 시작한 날: 이 기기에서 한 번 축하한다(다른 시트와 이름 묻기가 먼저다).
  useEffect(() => {
    if (home && !sheet && me.named && joinedToCelebrate(home)) setSheet({ kind: "joined" });
  }, [home, sheet, me.named]);

  // 방명록(이웃 칸의 방명록)·일기 칸을 열면 그 칸의 새 글 점이 꺼진다.
  const seenWhat = tab === "diary" ? "diary" : tab === "guestbook" || (tab === "neighbors" && nview === "guestbook") ? "guestbook" : null;
  useEffect(() => {
    if (!home?.owner || !seenWhat) return;
    markSeen(home.id, seenWhat);
    setSeenTick((n) => n + 1);
  }, [seenWhat, home?.owner, home?.id, home?.news]);

  const act = useCallback<HomeActions["act"]>(
    async (path, body, method = "POST") => {
      if (busy.current) return null;
      busy.current = true;
      try {
        // 꾸미는 중 화면에만 둔 것이 있으면 먼저 저장한다: 산 물건·꺼낸 물건이 저장된 방의 빈자리에 놓이게(서버는 저장된 방으로
        // 자리를 본다). 글자 새기기는 자리와 상관없어 그대로 둔다('돌아가기'로 되돌릴 수 있게).
        const sent = editsRef.current;
        const pending = path === ARRANGE || (method === "PATCH" && path.endsWith("/engrave")) ? [] : editList(homeRef.current, sent);
        if (pending.length) {
          const saved = await api<HomeResponse>("POST", ARRANGE, { items: pending });
          homeRef.current = saved.home;
          setHome(saved.home);
          if (editsRef.current === sent) {
            editsRef.current = NO_EDITS;
            setEdits(NO_EDITS);
          }
        }
        const r = await api<HomeResponse>(method, path, method === "DELETE" ? undefined : (body ?? {}));
        homeRef.current = r.home;
        setHome(r.home);
        showRewards(r.rewards);
        return r;
      } catch (e) {
        toast.show(e instanceof ApiError ? e.message : "잠깐 문제가 생겼어요.");
        if (e instanceof ApiError && e.code === "busy") void load();
        return null;
      } finally {
        busy.current = false;
      }
    },
    [load, showRewards, toast],
  );

  /** 오른쪽 판(패드부터 일기·이웃·이벤트)을 띄운 채 꾸미기·대 보기에 들어왔으면, 마친 뒤엔 판을 닫고 우리 방이다 */
  const leavePanel = useCallback(() => {
    if (panelRef.current) go(`/h/${slug}`, { replace: true });
  }, [slug]);

  /**
   * 꾸미기를 마친다. save 면 화면에만 둔 것을 한 번에 저장하고(못 하면 꾸미기에 그대로 남아 false), 아니면 버리고 꾸미기 전으로.
   * 놓아 보던 물건은 어느 쪽이든 사라진다.
   */
  const finish = useCallback(
    async (save: boolean) => {
      if (savingRef.current) return false;
      const list = editList(homeRef.current, editsRef.current);
      if (save && list.length) {
        savingRef.current = true;
        setSaving(true);
        const r = await act(ARRANGE, { items: list });
        savingRef.current = false;
        setSaving(false);
        if (!r) return false;
        toast.show("꾸민 방을 저장했어요");
      } else if (list.length) toast.show("꾸미기 전으로 되돌렸어요");
      editsRef.current = NO_EDITS;
      setEdits(NO_EDITS);
      setEditing(false);
      setSelected(null);
      setTrial(null);
      leavePanel();
      return true;
    },
    [act, toast, leavePanel],
  );

  /**
   * 물건을 옮긴다. 꾸미는 동안은 화면에만 둔다('다 꾸몄어요'에서 한 번에 저장). 가구를 옮기면 그 위에 올린 소품(놓아 보는 것도)이
   * 같은 칸에 붙어 따라간다(shared/rules.ts 의 carried - 서버는 따라간 자리까지 받아 같은 규칙으로 본다).
   */
  const move = useCallback((item: ItemView, to: MoveTo) => {
    if (item.id === "trial") {
      setTrial((t) => t && { ...t, x: to.x, y: to.y, turn: to.turn, wall: to.wall });
      return;
    }
    const h = homeRef.current;
    if (!h) return;
    const cur = editsRef.current;
    const t = trialRef.current;
    const room = placedIn(withEdits(h, cur));
    if (t) room.push({ id: "trial", key: t.key, x: t.x, y: t.y, turn: t.turn, wall: t.wall });
    const from = room.find((p) => p.id === item.id);
    const next: Edits = { ...cur, [item.id]: { x: to.x, y: to.y, turn: to.turn, wall: to.wall } };
    for (const c of from && !to.wall ? carried(room, from, to) : []) {
      if (c.id === "trial") setTrial((tr) => tr && { ...tr, x: c.x, y: c.y, turn: c.turn });
      else next[c.id] = { x: c.x, y: c.y, turn: c.turn, wall: null };
    }
    editsRef.current = next;
    setEdits(next);
  }, []);

  const arrange = useCallback((itemId: string) => {
    setSheet(null);
    setEditing(true);
    setSelected(itemId);
  }, []);

  const store = useCallback<HomeActions["store"]>(
    async (itemId, into) => {
      if (!editingRef.current) return Boolean(await act(`/items/${itemId}/store`, { into }));
      const h = homeRef.current;
      const item = h?.items.find((i) => i.id === itemId);
      const box = h?.items.find((i) => i.id === into);
      if (!item || !box) return false;
      const next: Edits = { ...editsRef.current, [itemId]: { into } };
      editsRef.current = next;
      setEdits(next);
      toast.show(`${josa(itemDef(item.key)?.name ?? "물건", "을", "를")} ${itemDef(box.key)?.name ?? "수납 가구"}에 넣었어요`);
      return true;
    },
    [act, toast],
  );

  const putAway = useCallback(
    async (itemId: string): Promise<boolean | "pick"> => {
      // 꾸미는 중이면 화면에 둔 방으로 본다
      const h = homeRef.current && withEdits(homeRef.current, editsRef.current);
      if (!h) return false;
      // 필수 가구의 마지막 하나는 방에 남는다(shared/essentials.ts)
      const last = lastEssential(h.items, itemId);
      if (last) {
        toast.show(lastEssentialText(last));
        return false;
      }
      // 위에 소품을 올린 가구는 소품을 먼저 내려야 넣어 둔다(서버도 같은 규칙)
      if ([...perches(placedIn(h)).values()].some((p) => p.on === itemId)) {
        toast.show(ON_TOP_TEXT);
        return false;
      }
      const boxes = boxesOf(h.items).filter((b) => b.id !== itemId);
      if (!boxes.length) {
        toast.show("방에 수납 가구가 없어요. 서랍장 같은 수납 가구를 들이면 넣어 둘 수 있어요");
        return false;
      }
      const open = boxes.filter((b) => b.used < b.holds);
      if (!open.length) {
        toast.show("수납 가구가 모두 꽉 찼어요. 물건을 팔거나 수납 가구를 들여 주세요");
        return false;
      }
      if (open.length === 1) return store(itemId, open[0].id);
      setSheet({ kind: "put", id: itemId });
      return "pick";
    },
    [store, toast],
  );

  const tryItem = useCallback(
    (key: string) => {
      const def = itemDef(key);
      const h = homeRef.current;
      if (!h || !def) return;
      // 꾸미는 중이면 화면에 둔 방에서 빈자리를 찾는다
      const spot = findSpot(placedIn(withEdits(h, editsRef.current)), h.size, def);
      if (!spot) {
        toast.show("방에 빈자리가 없어 놓아 볼 수 없어요");
        return;
      }
      setTrial({ key, x: spot.x, y: spot.y, turn: spot.turn, wall: spot.wall });
      setSheet(null);
      setEditing(true);
      setSelected("trial");
      toast.show(`${josa(def.name, "을", "를")} 놓아 봤어요. 옮겨 보고 마음에 들면 사요`);
    },
    [toast],
  );

  const previewTheme = useCallback(
    (key: string) => {
      const show = () => {
        setSheet(null);
        setEditing(false);
        setSelected(null);
        setTrial(null);
        setPreview(key);
      };
      // 꾸미는 중이었으면 꾸민 것을 먼저 저장한다(벽지·바닥을 대 보는 동안은 꾸미기가 아니다)
      if (editingRef.current) void finish(true).then((ok) => ok && show());
      else show();
    },
    [finish],
  );

  const lifeRef = useRef(life);
  lifeRef.current = life;
  const care = useCallback<HomeActions["care"]>(
    async (personId, what, body) => {
      const r = await act(`/members/${personId}/${what}`, body);
      if (r) lifeRef.current?.emote(what, personId === me.id ? undefined : personId);
      return Boolean(r);
    },
    [act, me.id],
  );

  const actions: HomeActions = useMemo(
    () => ({ act, openSheet: setSheet, arrange, putAway, store, reload: load, say: (m: string) => toast.show(m), tryItem, previewTheme, care }),
    [act, arrange, putAway, store, load, toast, tryItem, previewTheme, care],
  );

  /** 칸을 바꾼다. 꾸미는 중이면 꾸민 것을 먼저 저장하고 바꾼다(못 하면 꾸미기에 남는다) - 꾸민 것을 버리는 것은 '돌아가기'뿐이다. */
  const setTab = (t: Tab) => {
    if (editingRef.current) {
      void finish(true).then((ok) => ok && showTab(t));
      return;
    }
    showTab(t);
  };
  const showTab = (t: Tab) => {
    setEditing(false);
    setSelected(null);
    setPreview(null);
    setTrial(null);
    go(t === "room" ? `/h/${slug}` : `/h/${slug}?tab=${t}`, { replace: true });
    window.scrollTo({ top: 0 });
  };
  /** 이웃 칸 안의 작은 칸으로 */
  const setNView = (v: NeighborsView) => go(`/h/${slug}?tab=neighbors${v === "feed" ? "" : `&view=${v}`}`, { replace: true });
  /**
   * 탭 바: 상점은 방을 보며 고르는 시트라 우리 방 칸 위에 열고(꾸미는 중이면 꾸미기를 이어 간다 - 놓아 보고 사는 것도 꾸미기다),
   * 더 보기는 지금 칸 위에 연다.
   */
  const pickTab = (t: Tab) => {
    if (t === "shop") {
      if (tab !== "room") {
        if (editingRef.current) go(`/h/${slug}`, { replace: true });
        else setTab("room");
      }
      setSheet({ kind: "shop" });
    } else if (t === "more") setSheet({ kind: "more" });
    else setTab(t);
  };

  // 지난 주소: 별 칸(결제에서 돌아오는 길)은 상점의 별, 우리 방명록 칸은 이웃 칸의 방명록으로 연다.
  useEffect(() => {
    if (!home?.owner) return;
    if (tabParam === "stars") {
      go(`/h/${slug}`, { replace: true });
      setSheet({ kind: "shop", view: "stars" });
    } else if (tabParam === "guestbook") go(`/h/${slug}?tab=neighbors&view=guestbook`, { replace: true });
  }, [tabParam, home?.owner, slug]);

  // 상황복: 방의 창밖 날씨(비·눈)로 옷을 고른다
  const sky = home?.weather?.sky ?? null;
  useEffect(() => setRoomSky(sky), [sky]);

  // 머리 줄은 바탕이 투명하다. 우리 방에서는 방 그림 층이 머리 줄 높이(--head-h)만큼 위로 늘어 머리 줄 뒤까지 보인다.
  // 넘기는 칸(일기·방명록…)은 글이 머리 줄 밑을 지나갈 때만 번진 유리를 깐다(data-stuck).
  const headRef = useRef<HTMLElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  const loaded = Boolean(home);
  useEffect(() => {
    const head = headRef.current;
    const root = rootRef.current;
    if (!head || !root) return;
    const set = () => root.style.setProperty("--head-h", `${head.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(head);
    return () => ro.disconnect();
  }, [loaded]);
  useEffect(() => {
    if (roomShown) {
      setStuck(false);
      return;
    }
    const on = () => setStuck(window.scrollY > 4);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [roomShown]);

  // 위젯: 위젯 주소를 만든 둥지면 한 시간에 한 번 우리 방을 그려 올린다
  const homeId = home?.id;
  const isOwner = Boolean(home?.owner);
  const uploadRoom = useCallback(async () => {
    const svg = roomRef.current?.querySelector<SVGSVGElement>("svg.room-svg");
    return svg ? uploadRoomImage(svg, "#CFE6EF") : false;
  }, []);
  useEffect(() => {
    if (!homeId || !isOwner || !roomShown) return;
    const key = `dungji:widget-up:${homeId}`;
    let last = 0;
    try {
      last = Number(localStorage.getItem(key) ?? 0);
    } catch {
      last = 0;
    }
    if (Date.now() - last < 60 * 60_000) return;
    const timer = setTimeout(async () => {
      const w = await get<{ widget: WidgetView }>("/widget").catch(() => null);
      if (!w?.widget.token) return;
      if (await uploadRoom())
        try {
          localStorage.setItem(key, String(Date.now()));
        } catch {
          // 저장소를 못 쓰면 다음에 또 올린다
        }
    }, 5000);
    return () => clearTimeout(timer);
  }, [homeId, isOwner, roomShown, uploadRoom]);

  // 둘의 마지막 접속(머리 줄 얼굴의 작은 판): 보는 동안 나간 것도 바로 셈한다
  const lastSeen = useLastSeen(home?.members ?? NO_MEMBERS, live.online);

  if (error)
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <p className="text-heading font-semibold">{error}</p>
          <a className="btn btn-approve mt-4" {...linkTo(`/h/${me.home}`)}>
            우리 블라썸으로
          </a>
        </div>
      </div>
    );
  if (!home) return <HomeSkeleton />;

  const phase = phaseOf(now);
  const onlineIds = owner ? live.online : home.members.filter((m) => m.online).map((m) => m.id);
  const partner = owner ? home.members.find((m) => m.id !== me.id) : undefined;
  // 별로만 파는 날씨 장수는 별을 얻을 길이 있는 사람에게만 찾아온다(수레와 알림)
  const starsOk = !owner || starsShown(home);
  // 꾸미는 중 화면에만 둔 것(옮긴 자리·넣어 둘 것)을 입힌 방: 방 그림과 꾸미기·넣어 두기 시트가 이것을 본다
  const drafted: HomeView = withEdits(home, edits);
  const base: HomeView = starsOk || !home.peddler ? drafted : { ...drafted, peddler: null };
  const shown: HomeView = preview ? withTheme(base, preview) : base;
  const view: HomeView = trial ? { ...shown, items: [...shown.items, { id: "trial", key: trial.key, place: "room", x: trial.x, y: trial.y, turn: trial.turn, wall: trial.wall }] } : shown;
  const solo = owner && home.members.length < 2;
  // 고른 물건은 방에 있는 것만(꾸미는 중 넣어 둔 물건이 골라진 채로 남아 화살표로 다시 꺼내지지 않게)
  const selectedItem = view.items.find((i) => i.id === selected && i.place === "room");
  const fresh = (what: "guestbook" | "diary") => Boolean(home.news?.[what] && home.news[what]! > seenAt(home.id, what));

  async function clean(id: string) {
    if (!home) return;
    if (!owner && (home.helpLeft ?? 0) <= 0) {
      toast.show("오늘은 이 방을 충분히 도와줬어요. 내일 또 와 주세요.");
      return;
    }
    const spot = home.dirt.find((d) => d.id === id);
    if (!spot) return;
    const slug = home.slug;
    // 내 사람이 그 칸까지 걸어간 뒤에 치운다(갈 수 없는 칸이면 바로)
    const sweep = () => {
      const key = `${id}-${Date.now()}`;
      setPoofs((p) => [...p, { key, x: spot.x, y: spot.y }]);
      setTimeout(() => setPoofs((p) => p.filter((x) => x.key !== key)), 700);
      setHome((h) => h && { ...h, dirt: h.dirt.filter((d) => d.id !== id) });
      void act(`/homes/${encodeURIComponent(slug)}/dirt/${id}/clean`);
    };
    // 그 칸에 다른 사람이 서 있으면(겹쳐 서지 않는다) 그 자리에서 치운다
    if (life?.walk(spot.x + 0.5, spot.y + 0.5, sweep) !== true) sweep();
  }

  /**
   * 다른 사람이 쓰거나 가는 곳이라 못 갈 때의 말: '바다가 누워 있는 자리예요', '바다가 앉아 있는 자리예요',
   * '바다가 서 있는 곳이에요', '바다가 가고 있는 자리예요'
   */
  function busyLine(b: Busy) {
    const who = josa(life?.stage.specOf(b.busy)?.name || "상대", "이", "가");
    const where = b.spot ? "자리" : "곳";
    if (!b.arrived) return `${who} 가고 있는 ${where}예요`;
    const seat = b.spot ? life?.stage.seatOf(b.busy) : null;
    if (b.spot && seat && seat.item === b.spot.item && seat.index === b.spot.index) return `${who} ${seat.act === "sleep" ? "누워" : "앉아"} 있는 자리예요`;
    return b.spot ? `${who} 쓰고 있는 자리예요` : `${who} 서 있는 곳이에요`;
  }

  /**
   * 내 사람이 그 물건 앞까지 걸어간 뒤에 한다(use 면 그 물건에 쓰는 빈자리로, at 은 누른 곳 - 누른 쪽 자리와 칸부터).
   * 갈 길이 없거나, 다른 사람이 그 앞을 다 차지하고 있으면 알린다.
   */
  function goTo(item: ItemView, then: () => void, use = false, at?: Pt) {
    if (!life) return then();
    const r = life.go(item.id, then, use, at);
    if (r === true) return;
    toast.show(r ? busyLine(r) : `${josa(itemDef(item.key)?.name ?? "물건", "이", "가")} 있는 곳까지 갈 길이 없어요`);
  }

  /** 식탁의 그 사람 접시를 먹는다(나면 먹고, 상대면 먹인다 - 내 사람이 상대 곁에 간다) */
  async function eatPlate(who: string) {
    const r = await act("/meals/eat", { who });
    if (r) lifeRef.current?.emote("feed", who === me.id ? undefined : who);
  }

  /** 식탁에 닿았다: 접시에 음식이 있으면 먹는다(내 접시가 먼저, 없으면 상대 접시를 상대에게 먹인다 - 배가 불러도). 없으면 다음 끼니를 말한다. */
  function atTable() {
    const h = homeRef.current ?? home;
    if (!h) return;
    const plate = plateToEat(h, me.id);
    if (plate) {
      void eatPlate(plate.who);
      return;
    }
    const next = nextMealText(h.mealTimes);
    toast.show(next ? `접시가 비어 있어요. 다음 끼니는 ${next}에 차려져요. 냉장고의 음식도 접시에 차릴 수 있어요` : "접시가 비어 있어요");
  }

  /** 켜고 끄기(shared/toggles.ts): 바로 그림을 바꾸고 서버에 적는다. 다른 일을 서버에 쓰는 중이면 기다린다. */
  function toggleItem(id: string, next: boolean) {
    if (busy.current) return;
    setHome((h) => h && { ...h, items: h.items.map((i) => (i.id === id ? { ...i, on: next ? 1 : 0 } : i)) });
    void act(`/items/${id}/toggle`, { on: next }).then((r) => {
      if (!r) void load();
    });
  }

  /** 방의 물건을 눌렀다(at: 누른 곳의 방 좌표 - src/room/iso.tsx 의 tapPoint, 키보드면 없다) */
  function tapItem(item: ItemView, at?: Pt) {
    const def = itemDef(item.key);
    if (!def || !home) return;
    // 우편함: 선물이 와 있으면 선물함, 아니면 방명록(앞까지 걸어간 뒤에)
    if (item.key === "mailbox") {
      goTo(
        item,
        () => {
          if (owner && (home.gifts ?? 0) > 0) setSheet({ kind: "shop", view: "gifts" });
          else if (owner) setNView("guestbook");
          else setTab("guestbook");
        },
        true,
        at,
      );
      return;
    }
    if (item.key === "wall_photo" && owner) {
      goTo(item, () => setSheet({ kind: "photo", id: item.id }), true, at);
      return;
    }
    if (owner && (def.kind === "plant" || def.kind === "tank")) {
      goTo(item, () => setSheet({ kind: "care", id: item.id }), true, at);
      return;
    }
    // 끼니를 차리는 식탁: 내 접시가 있으면 가서 먹는다(shared/meals.ts)
    if (owner && MEAL_TABLES.includes(item.key)) {
      goTo(item, atTable, false, at);
      return;
    }
    // 수납 가구: 그 안에 넣어 둔 물건. 옷장·옷걸이: 옷 갈아입기. 내 사람이 그 앞까지 간 뒤에 연다.
    if (owner && holdsOf(item.key) > 0) {
      goTo(item, () => setSheet({ kind: "box", id: item.id }), true, at);
      return;
    }
    if (owner && isDressing(item.key)) {
      goTo(item, () => setSheet({ kind: "wardrobe" }), true, at);
      return;
    }
    // 냉장고: 그 앞에 서서 문을 열고 안에 든 음식(남은 끼니·도시락)을 본다. 시트가 떠 있는 동안 문이 열려 있다(src/pages/fridge.tsx).
    if (owner && foodOf(item.key) > 0) {
      goTo(item, () => setSheet({ kind: "fridge", id: item.id }), false, at);
      return;
    }
    // 켜고 끄는 물건(TV, 스탠드, 레코드, 간식 상자 …, shared/toggles.ts): 내 사람이 그 앞까지 걸어간 뒤에 켜거나 끈다.
    // 켤 때는 그 물건에 쓰는 자리가 있으면 그 자리로 가서 켠다(TV 보기, 책 읽기 - 누른 쪽 자리부터, 다른 사람이 쓰는 자리는 건너뛰고).
    if (owner && toggleOf(item.key)) {
      const next = !isOn(item.key, item.on, phaseOf(now) === "night");
      goTo(item, () => toggleItem(item.id, next), next, at);
      return;
    }
    // 창: 창가까지 가서 창밖 날씨를 말한다
    if (item.key.includes("window") && home.weather && life?.stage.world.spots.some((s) => s.item === item.id)) {
      const w = home.weather;
      goTo(item, () => toast.show(`${w.place} ${w.temp}° ${SKY_NAME[w.sky]}`), true, at);
      return;
    }
    // 사람이 쓸 수 있는 물건(앉기, 눕기…)이면 내 사람이 누른 쪽 자리로 간다. 그 자리를 다른 사람이 쓰고 있으면 알린다.
    // 이웃 방이면 그 물건의 카드도 띄운다.
    const spot = life?.use(item.id, at);
    if (spot && "busy" in spot) {
      toast.show(busyLine(spot));
      return;
    }
    if (spot) {
      if (!owner) inspectItem(item);
      return;
    }
    // 쓰는 자리는 있는데 그 자리(누른 쪽)까지 갈 길이 없다
    if (owner && life?.stage.world.spots.some((s) => s.item === item.id)) {
      toast.show(`${josa(def.name, "이", "가")} 있는 곳까지 갈 길이 없어요`);
      return;
    }
    if (owner) {
      setSheet({ kind: "item", id: item.id });
      return;
    }
    if (item.plant) {
      const p = plantDef(item.key)!;
      toast.show(item.plant.ready ? `${def.name}에서 ${josa(p.harvest, "을", "를")} 거둘 때예요` : `${def.name}: ${stageName(item.key, item.plant.stage)}`);
    } else if (item.tank) toast.show(`${def.name}: 물고기 ${item.tank.fish.length}마리`);
    else inspectItem(item);
  }

  /** 이웃 방의 물건: 이름·값·찜(받은 물건이면 꼬리표도) */
  function inspectItem(item: ItemView) {
    const def = itemDef(item.key);
    if (!def || !home) return;
    setSheet({ kind: "inspect", keys: [item.key], title: `${home.name}의 ${def.name}`, tag: item.tag ? tagLine(item.tag.from, item.tag.occasion) : null });
  }

  /** 방 바닥의 포장 상자: 받는 사람이면 풀고, 아니면 누구의 선물인지 알린다 */
  async function openPresent(id: string) {
    const p = home?.presents.find((q) => q.id === id);
    if (!p) return;
    if (!p.toMe) {
      toast.show(owner ? `${p.from}님이 둔 선물이에요. 받는 사람이 풀어요` : `${p.from}님이 둔 선물 상자예요`);
      return;
    }
    const r = (await act(`/presents/${id}/open`)) as (HomeResponse & { opened?: Opened }) | null;
    if (r?.opened) setSheet({ kind: "opened", opened: r.opened });
  }

  /** 사람이 입은 것: 캐릭터, 색, 지금 상황의 옷 */
  function lookKeys(look: Member["look"]) {
    return [look.char, look.color, outfitNow(look, situationNow())].filter(Boolean) as string[];
  }

  /** 상대를 콕 찌른다: 방 안의 몸짓과 상대의 jarvis 알림(보고 있지 않으면) */
  async function poke(id: string) {
    life?.emote("poke", id);
    try {
      await api("POST", "/poke", {});
      toast.show("콕 찔렀어요");
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "찌르지 못했어요.");
    }
  }

  /** 방 안 사람을 눌렀을 때의 판 */
  function actorMenu(id: string): { title: string; detail?: ReactNode; actions: MenuAction[] } | null {
    if (!home || !life) return null;
    if (id.startsWith("pet-")) {
      const pet = home.pets.find((p) => `pet-${p.id}` === id);
      if (!pet) return null;
      const def = PETS.find((d) => d.kind === pet.kind);
      return {
        title: pet.name,
        detail: `${def?.name ?? "동물"} · ${home.name}`,
        actions: [
          { label: "쓰다듬기", icon: "heart", onClick: () => life.emote("heart", id), primary: true },
          ...(owner ? [{ label: "이름·옷", icon: "paw", onClick: () => setSheet({ kind: "pets", focus: pet.id }) }] : []),
        ],
      };
    }
    const member = home.members.find((m) => m.id === id);
    const guest = life.guests.find((g) => g.id === id);
    const mine = id === me.id;
    // 사람을 누른 판은 동작 단추만: 행복도와 돌봄 수치는 칩 줄의 행복도 칩에서, 돌봄은 방의 가구 위 아이콘으로 한다
    if (mine) {
      const acts: MenuAction[] = [
        { label: "손 흔들기", icon: "hand", onClick: () => life.emote("wave"), primary: true },
        { label: "춤추기", icon: "party", onClick: () => life.emote("dance") },
      ];
      if (owner)
        acts.push({
          label: "옷 갈아입기",
          icon: "shirt",
          onClick: () => (canDress(home.items) ? setSheet({ kind: "wardrobe" }) : toast.show("옷장이나 옷걸이 스탠드가 방에 있어야 갈아입을 수 있어요. 상점의 가구 칸에 있어요")),
        });
      return { title: `${member?.name ?? guest?.name ?? "나"}(나)`, actions: acts };
    }
    if (member && owner) {
      const online = life.online.includes(id);
      const away = Math.floor((Date.now() - member.seenAt) / 86_400_000);
      // 잠든 상대: 언제부터 자는지(나간 때보다 앞서지 않는다), 몇 시간째인지, 몇 시쯤 깨는지(10분 단위).
      // 스스로 지내기의 칸을 몇천 개 훑으니 판을 열 때 한 번만 센다.
      if (sleepMemo.current?.menu !== menu) sleepMemo.current = { menu, span: online ? null : life.stage.sleepSpan(id, Math.max(member.seenAt, life.leftAt(id) ?? 0)) };
      const sleep = sleepMemo.current.span;
      const detail: ReactNode = sleep ? (
        <>
          <span className="block">{clockWord(sleep.from)}부터 자고 있어요</span>
          <span className="block">
            {spanWord(life.stage.now() - sleep.from)}째 · {clockWord(Math.round(sleep.to / 600_000) * 600_000)}쯤 깨요
          </span>
        </>
      ) : online ? (
        "블라썸에 들어와 있어요"
      ) : away >= 3 ? (
        `${away}일째 기다리고 있어요`
      ) : (
        "나가 있어요. 혼자 지내는 중이에요"
      );
      return {
        title: member.name,
        detail,
        actions: [
          { label: "콕 찌르기", icon: "poke", onClick: () => void poke(id), primary: true },
          { label: "안아 주기", icon: "hug", onClick: () => life.emote("hug", id) },
          { label: "하이파이브", icon: "hand", onClick: () => life.emote("five", id) },
          // 커플 몸짓: 산 블라썸은 바로, 아니면 사는 판(별을 얻을 길이 없으면 사는 판은 감춘다)
          ...MOTIONS.filter((m) => home.unlocks?.includes(m.key) || starsShown(home)).map((m) =>
            home.unlocks?.includes(m.key)
              ? { label: m.name, icon: m.key === "motion_hands" ? "steps" : "together", onClick: () => life.emote(m.key.replace("motion_", "") as Emote, id) }
              : { label: `${m.name} · 별 ${m.stars}`, icon: "lock", onClick: () => setSheet({ kind: "unlock", key: m.key }) },
          ),
        ],
      };
    }
    if (member)
      return {
        title: member.name,
        detail: home.name,
        actions: [
          { label: "손 흔들기", icon: "hand", onClick: () => life.emote("wave", id), primary: true },
          { label: "입은 것 보기", icon: "shirt", onClick: () => setSheet({ kind: "inspect", keys: lookKeys(member.look), title: `${member.name}님이 입은 것` }) },
        ],
      };
    if (guest)
      return {
        title: guest.name,
        detail: `${guest.home}에서 놀러 왔어요`,
        actions: [
          { label: "손 흔들기", icon: "hand", onClick: () => life.emote("wave", id), primary: true },
          { label: "입은 것 보기", icon: "shirt", onClick: () => setSheet({ kind: "inspect", keys: lookKeys(guest.look), title: `${guest.name}님이 입은 것` }) },
          ...(guest.slug && guest.slug !== slug ? [{ label: `${guest.home} 가 보기`, icon: "door", onClick: () => go(`/h/${guest.slug}`) }] : []),
        ],
      };
    return null;
  }

  /** 꾸미기의 화살표: 바닥은 칸 하나, 벽 장식은 벽을 따라 하나 */
  function nudge(dx: number, dy: number) {
    if (!home || !selectedItem) return;
    const def = itemDef(selectedItem.key)!;
    const room = placedIn(view);
    if (def.kind === "wall") {
      const pos = selectedItem.x + dx;
      if (!fitsWall(room, home.size, def, selectedItem.wall ?? "right", pos, selectedItem.id)) return toast.show("그쪽은 막혀 있어요");
      move(selectedItem, { x: pos, y: 0, turn: 0, wall: selectedItem.wall });
      return;
    }
    const x = selectedItem.x + dx;
    const y = selectedItem.y + dy;
    if (!fitsFloor(room, home.size, def, x, y, selectedItem.turn, selectedItem.id)) return toast.show("그쪽은 막혀 있어요");
    move(selectedItem, { x, y, turn: selectedItem.turn, wall: null });
  }

  /**
   * 꾸미기의 돌리기: 그 자리에서 90도(dir 1 은 ↺, -1 은 ↻). 네 방향을 다 볼 수 있다(오른쪽 위·왼쪽 위는 뒷모습).
   * 가로·세로가 바뀌어 다른 물건과 겹치면 반 바퀴를 돌린다.
   */
  function turn(dir: 1 | -1) {
    if (!home || !selectedItem) return;
    const def = itemDef(selectedItem.key)!;
    const room = placedIn(view);
    const next = nextTurn(room, home.size, def, room.find((p) => p.id === selectedItem.id)!, dir);
    if (next.half) toast.show("옆으로 돌릴 자리가 없어 반 바퀴 돌렸어요");
    move(selectedItem, { x: selectedItem.x, y: selectedItem.y, turn: next.turn, wall: null });
  }

  function switchWall() {
    if (!home || !selectedItem) return;
    const def = itemDef(selectedItem.key)!;
    const wall = selectedItem.wall === "left" ? "right" : "left";
    const room = placedIn(view);
    for (let pos = 0; pos + def.w <= home.size; pos++)
      if (fitsWall(room, home.size, def, wall, pos, selectedItem.id)) return move(selectedItem, { x: pos, y: 0, turn: 0, wall });
    toast.show("저쪽 벽에는 자리가 없어요");
  }

  const startEditing = () => setEditing(true);

  const visitorsLine =
    home.visits.today > 0 ? `오늘 이웃 ${home.visits.today}명이 다녀갔어요` : "오늘은 아직 다녀간 이웃이 없어요";

  // 탭의 점: 일기·이웃(방명록)의 새 글, 이벤트에서 받을 것, 상점의 열지 않은 선물
  const dot = (t: Tab) =>
    owner && tab !== t && (t === "diary" ? fresh("diary") : t === "neighbors" ? fresh("guestbook") : t === "events" ? passReady(home) > 0 : t === "shop" ? (home.gifts ?? 0) > 0 : false);
  // 오른쪽 판은 꾸미기·대 보기 동안 숨는다(방을 다 보며 하고, 마치면 우리 방이다)
  const panelShown = panelTab !== null && !editing && !preview;
  /** 탭 바에서 켜 보일 칸: 상점·더 보기 시트가 떠 있으면 그 칸, 판을 숨기고 꾸미는 동안은 우리 방 */
  const navTab: Tab = sheet?.kind === "shop" ? "shop" : sheet?.kind === "more" ? "more" : panelTab && !panelShown ? "room" : tab;
  // 우리 블라썸의 상대: 머리 위에 흰 알약 이름표(이름만 - 콕 찌르기는 상대를 눌러 뜨는 판에서)
  const people =
    owner && partner && life?.people
      ? { ...life.people, [partner.id]: { label: life.people[partner.id]?.label ?? partner.name, tag: partner.name, light: true } }
      : life?.people;
  // 폰에서 방 아래 카드: 혼자인 블라썸만 함께 살 사람 부르기(할 일은 방의 가구 위 아이콘과 ⓘ 안내로 알린다)
  const invite = solo ? (
    <section className="today float-card" aria-label="함께 살 사람 부르기">
      <InviteLead home={home} onOpen={() => setSheet({ kind: "invite" })} />
    </section>
  ) : null;
  const visitCard = (
    <section className="visit float-card" aria-label="놀러 와서 할 것">
      <VisitActions home={home} life={life} me={me.id} onHome={setHome} />
      <div className="mt-2 flex items-center gap-2 pl-1">
        <p className="min-w-0 flex-1 text-aside text-dim">
          {(home.helpLeft ?? 0) > 0 && home.dirt.length > 0
            ? `먼지를 누르면 청소를 도와줄 수 있어요. 오늘 ${home.helpLeft}개 더 치워 줄 수 있어요.`
            : home.dirt.length === 0
              ? "깨끗한 방이에요. 방명록에 한마디 남겨 보세요."
              : "오늘은 충분히 도와줬어요. 방명록에 한마디 남겨 보세요."}
        </p>
        <button type="button" className="btn btn-pill h-11 shrink-0 px-3.5 text-ui" onClick={() => setTab("guestbook")}>
          <Icon name="chat" className="size-4" />
          한마디 남기기
        </button>
      </div>
    </section>
  );
  const bar = editing ? (
    <EditBar
      item={selectedItem}
      trial={selectedItem?.id === "trial" ? { coins: home.coins ?? 0, stars: home.stars ?? 0 } : undefined}
      onNudge={nudge}
      onSwitchWall={switchWall}
      onTurn={turn}
      onStore={async () => {
        if (!selectedItem) return;
        if (selectedItem.id === "trial") {
          setTrial(null);
          setSelected(null);
          return;
        }
        if ((await putAway(selectedItem.id)) === true) setSelected(null);
      }}
      onEngrave={() => selectedItem && setSheet({ kind: "item", id: selectedItem.id })}
      onBuy={async () => {
        if (!trial) return;
        const r = await act("/shop/item", { key: trial.key, at: { x: trial.x, y: trial.y, turn: trial.turn, wall: trial.wall } });
        if (r) {
          setTrial(null);
          setSelected(r.added?.place === "room" ? r.added.id : null);
        }
      }}
      saving={saving}
      onDone={() => void finish(true)}
      onCancel={() => void finish(false)}
    />
  ) : preview ? (
    <PreviewBar
      home={home}
      themeKey={preview}
      onCancel={() => {
        setPreview(null);
        leavePanel();
      }}
      onApply={async () => {
        const r = await act("/shop/theme", { key: preview });
        if (r) {
          setPreview(null);
          leavePanel();
        }
      }}
    />
  ) : null;
  // 방 아래쪽에 뜨는 것: 꾸미기·대 보기 줄, 폰은 접힌 할 일 카드(놀러 간 방은 할 것). 패드부터 우리 방은 카드 없이 방만, 놀러 간 방은 오른쪽에 뜬 칸에 할 것.
  const big = width !== "phone";
  const bottom = bar ?? (big ? null : owner ? invite : visitCard);
  const calm = owner && !editing && !preview;
  // 방의 돌봄 아이콘(src/pages/care.tsx): 식탁 위 밥그릇(차려진 내 끼니), 냉장고 위 도시락, 욕조 위 거품, 너무 오래 켜 둔 TV·음악 위 끄기.
  // 우리 블라썸에서, 꾸미기·대 보기 밖에서만.
  const carePins = calm ? carePinsOf(home, me.id, now.getTime()) : [];
  /**
   * 돌봄 아이콘을 눌렀다: 내 사람이 그 가구 앞까지 걸어간 뒤에 돌본다. 밥그릇은 차려진 내 끼니를 먹고, 도시락은 냉장고에서 꺼내
   * 접시 없이 배고픈 사람을 급한 차례로 먹이고, 거품은 씻을 사람을 다 씻긴다. 끄기는 그 TV·음악(item)을 끈다.
   */
  const careAt = (what: CarePinAct, item: string) => {
    if (what === "off") {
      const it = home.items.find((i) => i.id === item);
      if (it) goTo(it, () => toggleItem(it.id, false));
      return;
    }
    const place = what === "fridge" ? fridgePlace(home) : carePlace(home, what);
    if (!place) return;
    const run = async () => {
      const h = homeRef.current ?? home;
      if (what === "feed") return void atTable();
      if (what === "fridge") {
        for (const m of fridgeNeedy(h)) await care(m.id, "feed");
        return;
      }
      for (const m of careNeedy(h.members, what)) await care(m.id, what);
    };
    goTo(place, () => void run());
  };

  // 칸의 내용: 폰은 머리 줄 아래로 흐르고(.home-page), 패드부터 일기·이웃·이벤트는 방 위 오른쪽 판(TabPanel) 안에 든다
  const tabBody = (
    <>
      {tab === "diary" && owner && <DiaryPanel me={me} home={home} stamp={stamps.diary} onRewards={showRewards} />}
      {tab === "guestbook" && <GuestbookPanel home={home} me={me} stamp={stamps.guestbook} />}
      {tab === "neighbors" && owner && (
        <NeighborsTab
          home={home}
          me={me}
          view={nview}
          onView={setNView}
          guestStamp={stamps.guestbook}
          guestNew={fresh("guestbook")}
          post={postParam}
          onPostClosed={() => postParam && setNView("feed")}
        />
      )}
      {tab === "events" && owner && (
        <EventsPanel
          home={home}
          onPass={() => setSheet({ kind: "pass" })}
          onSeason={() => setSheet({ kind: "shop", tab: "season" })}
          onContest={() => setSheet({ kind: "contest" })}
          onPeddler={() => setSheet({ kind: "peddler" })}
        />
      )}
    </>
  );

  return (
    <div ref={rootRef} className={`home ${roomShown ? "is-room" : "is-page"}`} data-embedded={EMBEDDED ? "" : undefined}>
      {/* 머리 줄: 블라썸 이름(누르면 우리 블라썸 시트)과 둘의 이름·함께한 날, 둘의 얼굴, 설정. 놀러 간 방은 앞에 돌아가는 길.
          탭은 넓은 화면과 jarvis 안에서 이 줄에, 그 밖에는 화면 아래 유리 막대에 선다. 바탕은 투명하다. */}
      <header ref={headRef} className="home-head" data-stuck={stuck ? "" : undefined}>
        <div className="home-head-row">
          {!owner ? (
            <a
              className="home-back focus-ring"
              href={`/h/${me.home}`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                goBackTo(`/h/${me.home}`);
              }}
            >
              <Icon name="back" className="size-4" />
              우리 블라썸
            </a>
          ) : (
            !EMBEDDED && (
              <a className="home-mark focus-ring" {...linkTo(`/h/${me.home}`)} aria-label="블라썸 - 우리 방">
                <img src="/favicon.svg" alt="" width={30} height={30} />
              </a>
            )
          )}
          <div className="home-title">
            <h1>
              {owner ? (
                <button type="button" className="home-name focus-ring" onClick={() => setSheet({ kind: "nest" })}>
                  {home.name}
                </button>
              ) : (
                <span className="home-name">{home.name}</span>
              )}
            </h1>
            <p className="home-sub">{subLine(home, owner)}</p>
          </div>
          <TabNav place="top" tabs={tabs} tab={navTab} owner={owner} dot={dot} onTab={pickTab} />
          <div className="home-tools">
            <Faces members={home.members} onlineIds={onlineIds} meId={me.id} lastSeen={owner ? lastSeen : undefined} />
            {owner && (
              <button type="button" className="icon-btn home-gear focus-ring" onClick={() => setSheet({ kind: "settings" })} aria-label="블라썸 설정">
                <Icon name="gear" className="size-5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {roomShown ? (
        <main className="home-stage">
          {/* 방: 머리 줄 아래를 다 채운다. 칩·안내 단추·카드(폰)·오른쪽 칸(패드부터 놀러 간 방)·오른쪽 판(패드부터 일기·이웃·이벤트)은
              그 위에 뜬다. */}
          <section className={`home-room${owner ? "" : " has-side"}${panelShown ? " has-panel" : ""}`} aria-label="방">
            <a href="#after-room" className="skip-link">
              방 건너뛰기
            </a>
            <div ref={roomRef} className="sky home-sky">
              <RoomZoom
                box={roomBox(home.size)}
                focus={proj(home.size / 2, home.size / 2, 0.8)}
                onMove={() => setMenu(null)}
                fill
                controls={zoomSlot}
                onHold={calm ? startEditing : undefined}
                // 카메라 고정: 내 캐릭터의 몸 가운데(누우면 낮게)를 틀 가운데에. 꾸미는 동안은 따라가지 않는다(물건을 끌어 가장자리로 넘긴다).
                follow={
                  !editing && life?.mine
                    ? () => {
                        const v = life.mine ? life.stage.view(life.mine) : null;
                        return v ? proj(v.x, v.y, v.z + (v.pose === "sleep" ? 0.22 : 0.52) * CHAR_Z) : null;
                      }
                    : undefined
                }
                onCamera={(m) => toast.show(m === "fixed" ? "카메라를 고정했어요. 내 캐릭터가 가운데에 와요" : "카메라를 풀었어요. 방을 손으로 넘겨 봐요")}
              >
                <Room
                  home={view}
                  phase={phase}
                  now={now}
                  view={view.outlook ?? undefined}
                  editing={editing}
                  selected={selected}
                  onSelect={setSelected}
                  onMove={move}
                  onDirt={clean}
                  onItem={tapItem}
                  onBlocked={() => toast.show("다른 물건이 있는 자리라 놓지 못했어요")}
                  onLift={
                    owner
                      ? (id) => {
                          setEditing(true);
                          setSelected(id);
                        }
                      : undefined
                  }
                  poofs={poofs}
                  showNeeds={owner}
                  label={`${home.name}의 방. 청결 ${home.cleanliness}퍼센트, 먼지 ${home.dirt.length}개`}
                  stage={life?.stage}
                  people={people}
                  onActor={(id, at) => setMenu({ id, ...at })}
                  onFloor={(x, y) => {
                    const r = life?.walk(x, y);
                    if (r && r !== true) toast.show(busyLine(r));
                  }}
                  mailFlag={owner && ((home.gifts ?? 0) > 0 || fresh("guestbook"))}
                  onTrace={(id) => {
                    const tr = home.traces.find((t) => t.id === id);
                    if (tr) toast.show(`${tr.home}의 ${tr.name}님이 두고 간 꽃이에요`);
                  }}
                  onPresent={(id) => void openPresent(id)}
                  onPeddler={owner ? () => setSheet({ kind: "peddler" }) : undefined}
                  care={carePins}
                  onCare={(what, item) => void careAt(what, item)}
                  open={sheet?.kind === "fridge" ? sheet.id : null}
                />
              </RoomZoom>
              {menu &&
                (() => {
                  const m = actorMenu(menu.id);
                  return m ? <ActorMenu at={menu} title={m.title} detail={m.detail} actions={m.actions} onClose={() => setMenu(null)} /> : null;
                })()}
            </div>
            <StatChips
              home={shown}
              owner={owner}
              starsOn={starsShown(home)}
              mine={owner ? home.members.find((m) => m.id === me.id) : undefined}
              onLedger={() => setSheet({ kind: "ledger" })}
              onStars={() => setSheet({ kind: "shop", view: "stars" })}
              onPeddler={() => setSheet({ kind: "peddler" })}
            />
            {calm && <GuideButton home={home} onDecorate={startEditing} />}
            <div className="home-bottom">
              {!big && <div className="home-zoom" ref={setZoomSlot} />}
              <span id="after-room" tabIndex={-1} className="sr-only">
                방 아래
              </span>
              {bottom}
            </div>
            {big && <div className="home-zoom" ref={setZoomSlot} />}
            {/* 패드부터 놀러 간 방: 방 위 오른쪽에 뜬 칸에 할 것. 꾸미는 동안은 비킨다. */}
            {big && !owner && !editing && !preview && (
              <aside className="home-side" aria-label="놀러 와서 할 것">
                {visitCard}
              </aside>
            )}
          </section>
          {panelShown && panelTab && (
            <TabPanel tab={panelTab} title={TAB_NAMES[panelTab](owner)} onClose={() => setTab("room")}>
              {tabBody}
            </TabPanel>
          )}
        </main>
      ) : (
        <main className="home-page">
          <h2 className="sr-only">{TAB_NAMES[tab](owner)}</h2>
          {tabBody}
        </main>
      )}

      {!EMBEDDED && <TabNav place="bottom" tabs={tabs} tab={navTab} owner={owner} dot={dot} onTab={pickTab} />}

      {sheet?.kind === "invite" && (
        <InviteSheet
          home={home}
          me={me}
          onShop={() => setSheet({ kind: "shop" })}
          onDiary={() => setTab("diary")}
          onNeighbors={() => setTab("neighbors")}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "nest" && <NestSheet home={home} visitors={<VisitorsToday home={home} line={visitorsLine} />} onGrow={() => void act("/home/grow")} onMeals={() => void act("/meals")} onClose={() => setSheet(null)} />}
      {sheet?.kind === "shop" && <ShopSheet home={home} actions={actions} initialTab={sheet.tab} initialView={sheet.view} tankId={sheet.tankId} onClose={() => setSheet(null)} />}
      {sheet?.kind === "box" && <BoxSheet home={home} boxId={sheet.id} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "fridge" && (
        <FridgeSheet
          home={home}
          fridgeId={sheet.id}
          meId={me.id}
          onServe={async (personId, food) => {
            // 차리면 시트를 닫아 식탁의 접시와 그 위 밥그릇을 보인다
            const r = await act("/meals/serve", { who: personId, food });
            if (r) setSheet(null);
            return Boolean(r);
          }}
          onBuy={() => act("/meals")}
          onArrange={arrange}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "put" && <PutSheet home={drafted} itemId={sheet.id} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "care" && <CareSheet home={home} itemId={sheet.id} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "item" && <ItemSheet home={drafted} itemId={sheet.id} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "settings" && <SettingsSheet home={home} me={me} actions={actions} onHome={setHome} onMe={onMe} onClose={() => setSheet(null)} />}
      {sheet?.kind === "ledger" && <LedgerSheet onClose={() => setSheet(null)} />}
      {sheet?.kind === "wardrobe" && (
        <WardrobeSheet
          home={home}
          me={me}
          onShop={() => setSheet({ kind: "shop", tab: "wear" })}
          onClose={() => setSheet(null)}
          onSaved={() => {
            void load();
            // 옷장·행거·화장대가 있으면 그 앞에 가서 한 바퀴 돈다. 없으면 그 자리에서 기뻐한다.
            const dress = life?.stage.world.spots.find((s) => s.act === "dress");
            const went = dress ? life?.use(dress.item) : null;
            if (!went || "busy" in went) life?.emote("heart");
          }}
        />
      )}
      {sheet?.kind === "sendGift" && <SendGiftSheet itemId={sheet.id} home={home} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "photo" && <PhotoSheet home={home} itemId={sheet.id} actions={actions} onHome={setHome} onClose={() => setSheet(null)} />}
      {sheet?.kind === "chronicle" && <ChronicleSheet home={home} onClose={() => setSheet(null)} />}
      {sheet?.kind === "leave" && <LeaveSheet home={home} me={me} onMe={onMe} onClose={() => setSheet(null)} />}
      {sheet?.kind === "unlock" && <UnlockSheet k={sheet.key} home={home} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "pass" && <PassSheet home={home} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "peddler" && <PeddlerSheet home={home} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "pets" && <PetsSheet home={home} actions={actions} focus={sheet.focus} onClose={() => setSheet(null)} />}
      {sheet?.kind === "widget" && <WidgetSheet onUpload={uploadRoom} onClose={() => setSheet(null)} />}
      {sheet?.kind === "booth" && <BoothSheet home={home} me={me} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "contest" && <ContestSheet home={home} onClose={() => setSheet(null)} />}
      {sheet?.kind === "inspect" && <InspectSheet keys={sheet.keys} title={sheet.title} tag={sheet.tag} onClose={() => setSheet(null)} />}
      {sheet?.kind === "opened" && <OpenedSheet opened={sheet.opened} onClose={() => setSheet(null)} />}
      {sheet?.kind === "more" && <MoreSheet onOpen={(kind) => setSheet({ kind } as SheetState)} onClose={() => setSheet(null)} />}
      {sheet?.kind === "joined" && (
        <JoinedSheet
          home={home}
          me={me}
          onClose={() => {
            setSheet(null);
            // 둘이 방에 있으면 안아 주고, 아니면 손을 흔든다
            if (partner && life?.online.includes(partner.id)) life.emote("hug", partner.id);
            else life?.emote("wave");
          }}
        />
      )}
      {owner && !me.named && <NameSheet home={home} onSaved={() => void load()} onMe={onMe} />}
    </div>
  );
}

/** 처음 열 때 올 것의 자리(움직이지 않는다): 머리 줄과 방이 설 자리 */
function HomeSkeleton() {
  return (
    <div className="home is-room" aria-busy="true" aria-label="블라썸을 여는 중">
      <header className="home-head">
        <div className="home-head-row">
          <div className="home-title">
            <div className="h-7 w-40 rounded-lg bg-glass-raised" />
            <div className="mt-1.5 h-3.5 w-52 rounded bg-glass-raised" />
          </div>
        </div>
      </header>
      <div className="home-stage">
        <div className="home-room">
          <div className="home-sky bg-glass-raised" />
        </div>
      </div>
    </div>
  );
}

export function stageName(key: string, stage: number) {
  const bloom = plantDef(key)?.harvest === "열매" ? "열매가 익었어요" : key === "plant_monstera" ? "새 잎이 났어요" : "꽃이 폈어요";
  return ["씨앗에서 싹이 났어요", "새싹이 자라요", "잎이 무성해요", key === "plant_monstera" ? "잎이 커지고 있어요" : "봉오리가 맺혔어요", bloom][stage] ?? "";
}

/**
 * 꾸미기 줄: 고른 물건을 옮기고 돌리는 단추, 그 물건에 할 것(넣어 두기·새기기, 놓아 보는 것은 빼기·사기), 꾸미기를 마치는 둘
 * ('돌아가기'는 저장하지 않고 꾸미기 전으로, '다 꾸몄어요'는 꾸민 것을 한 번에 저장).
 */
function EditBar({
  item,
  trial,
  saving,
  onNudge,
  onSwitchWall,
  onTurn,
  onStore,
  onBuy,
  onEngrave,
  onDone,
  onCancel,
}: {
  item?: ItemView;
  /** 고른 것이 놓아 보는 물건이면: 지갑(사기 단추가 값과 함께) */
  trial?: { coins: number; stars: number };
  /** 꾸민 것을 저장하는 중(마치는 단추 둘을 잠근다) */
  saving: boolean;
  onNudge: (dx: number, dy: number) => void;
  onSwitchWall: () => void;
  onTurn: (dir: 1 | -1) => void;
  onStore: () => void;
  onBuy: () => void;
  /** 글자·날을 새기는 물건이면 새기는 시트(물건 시트)를 연다: 누르면 켜고 끄니 여기서 연다 */
  onEngrave: () => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const def = item ? itemDef(item.key) : undefined;
  const wall = def?.kind === "wall";
  const engrave = Boolean(def?.engrave && !trial);
  // 고른 물건의 설명(ⓘ): 다른 물건을 고르면 접는다
  const [infoOf, setInfoOf] = useState<string | null>(null);
  const showInfo = Boolean(item && def && infoOf === item.id);
  // 화면에서 칸이 늘어선 방향: ↖ 은 x 를 하나 줄이고, ↗ 은 y 를 하나 줄인다(방이 비스듬해서).
  const arrows: [string, string, number, number][] = wall
    ? [
        // 두 벽 모두 벽 좌표가 화면 오른쪽으로 늘어난다(src/room/iso.tsx 의 벽 틀)
        ["back", "벽을 따라 왼쪽으로", -1, 0],
        ["forward", "벽을 따라 오른쪽으로", 1, 0],
      ]
    : [
        ["upLeft", "왼쪽 위로", -1, 0],
        ["upRight", "오른쪽 위로", 0, -1],
        ["downLeft", "왼쪽 아래로", 0, 1],
        ["downRight", "오른쪽 아래로", 1, 0],
      ];
  return (
    <div className="edit-bar float-card">
      <div className="flex items-start gap-1">
        <p className="min-w-0 flex-1 px-1 pt-0.5 text-ui text-dim">
          {def ? (
            <>
              <b className="font-medium text-ink">{josa(def.name, "을", "를")}</b> 끌거나 화살표로 옮겨요.{wall ? "" : " 돌리면 뒷모습도 보여요."}
            </>
          ) : (
            "물건을 끌어서 옮기거나, 눌러 고른 뒤 화살표로 옮겨요."
          )}
        </p>
        {item && def && (
          <button
            type="button"
            className={`edit-info focus-ring${showInfo ? " is-on" : ""}`}
            aria-label={`${def.name} 설명`}
            aria-expanded={showInfo}
            aria-controls="edit-info"
            onClick={() => setInfoOf(showInfo ? null : item.id)}
          >
            <Icon name="info" className="size-[18px]" />
          </button>
        )}
      </div>
      {showInfo && def && (
        <div id="edit-info" className="edit-info-box" role="note">
          <b className="font-medium text-ink">{def.name}</b>
          <p className="mt-0.5">{def.blurb}</p>
          {(def.holds || def.hangs) && <p className="mt-1">{def.holds ? `물건을 ${def.holds}개까지 넣어 둬요.` : `옷을 ${def.hangs}벌까지 걸어 둬요.`}</p>}
        </div>
      )}
      {def && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div className="flex gap-1.5" role="group" aria-label="한 칸씩 옮기기">
            {arrows.map(([icon, label, dx, dy]) => (
              <button key={label} type="button" className="btn btn-raised size-11 min-h-0 px-0" onClick={() => onNudge(dx, dy)} aria-label={label}>
                <Icon name={icon} className="size-[18px]" />
              </button>
            ))}
          </div>
          {wall ? (
            <button type="button" className="btn btn-raised h-11 flex-1 px-3 text-ui" onClick={onSwitchWall}>
              다른 벽으로
            </button>
          ) : (
            <div className="ml-auto flex gap-1.5" role="group" aria-label="돌리기">
              <button type="button" className="btn btn-raised size-11 min-h-0 px-0" onClick={() => onTurn(1)} aria-label="시계 반대 방향으로 돌리기">
                <Icon name="turnLeft" className="size-[18px]" />
              </button>
              <button type="button" className="btn btn-raised size-11 min-h-0 px-0" onClick={() => onTurn(-1)} aria-label="시계 방향으로 돌리기">
                <Icon name="turnRight" className="size-[18px]" />
              </button>
            </div>
          )}
        </div>
      )}
      {trial && def && <p className="mt-2 px-1 text-aside text-dim">아직 사지 않은 물건이에요. 꾸미기를 마치면 사라져요.</p>}
      <div className="edit-actions">
        {def && (
          <div className="edit-actions-item" data-n={trial || engrave ? 2 : 1}>
            {trial ? (
              <>
                <button type="button" className="btn btn-raised h-11 px-2 text-ui" onClick={onStore}>
                  <Icon name="x" className="size-[18px]" />
                  빼기
                </button>
                <button type="button" className="btn btn-approve h-11 px-2 text-ui" disabled={def.stars ? trial.stars < def.stars : trial.coins < def.price} onClick={onBuy}>
                  이 자리에 사기 · {def.stars ? <StarCount n={def.stars} /> : <Petals n={def.price} />}
                </button>
              </>
            ) : (
              <>
                {engrave && (
                  <button type="button" className="btn btn-raised h-11 px-2 text-ui" onClick={onEngrave}>
                    <Icon name="pencil" className="size-[18px]" />
                    새기기
                  </button>
                )}
                <button type="button" className="btn btn-raised h-11 px-2 text-ui" onClick={onStore}>
                  <Icon name="box" className="size-[18px]" />
                  넣어 두기
                </button>
              </>
            )}
          </div>
        )}
        <div className="edit-actions-end" role="group" aria-label="꾸미기 마치기">
          <button type="button" className="btn btn-raised h-11 px-2 text-ui" disabled={saving} onClick={onCancel} aria-label="저장하지 않고 돌아가기">
            <Icon name="undo" className="size-[18px]" />
            돌아가기
          </button>
          <button type="button" className="btn btn-approve h-11 px-2 text-ui" disabled={saving} onClick={onDone}>
            <Icon name="check" className="size-[18px]" />
            {saving ? "저장하는 중" : "다 꾸몄어요"}
          </button>
        </div>
      </div>
    </div>
  );
}


/** 벽지·바닥을 방에 대 보는 동안 방 아래 줄: 그만 보거나 바른다(없으면 사서) */
function PreviewBar({ home, themeKey, onApply, onCancel }: { home: HomeView; themeKey: string; onApply: () => void; onCancel: () => void }) {
  const def = themeDef(themeKey);
  if (!def) return null;
  const mine = home.themes?.includes(themeKey);
  const short = !mine && (home.coins ?? 0) < def.price;
  return (
    <div className="edit-bar float-card">
      <p className="px-1 text-ui text-dim">
        <b className="font-medium text-ink">{def.name}</b> {def.kind === "wallpaper" ? "벽지를" : "바닥을"} 방에 대 봤어요. 아직 바르지 않았어요.
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-raised h-11 px-2 text-ui" onClick={onCancel}>
          <Icon name="x" className="size-[18px]" />
          그만 보기
        </button>
        <button type="button" className="btn btn-approve h-11 px-2 text-ui" disabled={short} onClick={onApply}>
          {mine ? (
            "바르기"
          ) : short ? (
            "꽃잎이 모자라요"
          ) : (
            <>
              사서 바르기 · <Petals n={def.price} />
            </>
          )}
        </button>
      </div>
    </div>
  );
}

function VisitorsToday({ home, line }: { home: HomeView; line: string }) {
  return (
    <div>
      <h2 className="mb-2 text-title font-semibold">오늘 놀러 온 이웃</h2>
      <div className="rounded-xl bg-glass px-4 py-3">
        <p className="text-body text-dim">
          {line}. 지금까지 {home.visits.total.toLocaleString("ko-KR")}명이 놀러 왔어요.
        </p>
        {home.visits.recent.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {home.visits.recent.map((v, i) => (
              <li key={`${v.slug}-${i}`}>
                <a className="focus-ring inline-flex h-11 items-center gap-1 rounded-full bg-glass px-3.5 text-ui" {...linkTo(`/h/${v.slug}`)}>
                  <b>{v.name}</b>
                  <span className="text-dim">{v.home}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
