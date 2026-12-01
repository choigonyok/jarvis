import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { itemDef, plantDef, themeDef } from "../../shared/catalog";
import type { HomeResponse, HomeView, ItemView, Me, Member, Reward } from "../../shared/api";
import { liveLine, UNNAMED } from "../../shared/news";
import { findSpot, fitsFloor, fitsWall, nextTurn, type Placed } from "../../shared/rules";
import { MOTIONS, PETS, tagLine } from "../../shared/goods";
import { outfitNow } from "../../shared/look";
import type { Emote, WidgetView } from "../../shared/api";
import { api, ApiError, get } from "../lib/api";
import { useCall } from "../lib/call";
import { EMBEDDED, tellParent } from "../lib/embed";
import { useLive } from "../lib/live";
import { go, goBackTo, linkTo, useLocation } from "../lib/router";
import { daysSince, phaseOf, todayKey } from "../lib/time";
import { useToast } from "../lib/toast";
import { josa } from "../lib/josa";
import { Room, SKY, type MoveTo } from "../room/Room";
import { proj, roomBox } from "../room/iso";
import { RoomZoom } from "../room/zoom";
import { useLife } from "../life/useLife";
import { SKY_NAME } from "../../shared/places";
import { ActorMenu, NestPanel, VisitActions, type MenuAction } from "./life";
import { ChronicleSheet, CollectionSheet, GiftsSheet, LeaveSheet, PhotoSheet, SendGiftSheet, WardrobeSheet } from "./nest-sheets";
import { Feathers, Icon, Stars as StarCount } from "../ui/icons";
import { setRoomSky, situationNow } from "../life/sprite";
import { uploadRoomImage } from "../lib/snap";
import { BoothSheet } from "./booth";
import { ContestSheet } from "./contest";
import { InspectSheet, OpenedSheet, PassSheet, PeddlerSheet, PetsSheet, RoomSetsSheet, StarsSheet, UnlockSheet, WidgetSheet, WishSheet, type Opened } from "./more";
import { afterSheets } from "../ui/sheet";
import { DiaryPanel } from "./Diary";
import { GuestbookPanel } from "./Guestbook";
import { NeighborsPanel } from "./Neighbors";
import { CareSheet, ItemSheet, LedgerSheet, NameSheet, SettingsSheet, ShopSheet, StorageSheet, type ShopTab } from "./sheets";
import { FirstWeek, InviteCard, JoinedSheet, joinedToCelebrate } from "./invite";
import { MoreSheet, moreBadge } from "./more-menu";
import { starsShown } from "../lib/stars";

type Tab = "room" | "diary" | "guestbook" | "neighbors";

type SheetState =
  | null
  | { kind: "shop"; tab?: ShopTab; tankId?: string }
  | { kind: "storage" }
  | { kind: "care"; id: string }
  | { kind: "item"; id: string }
  | { kind: "settings" }
  | { kind: "ledger" }
  | { kind: "wardrobe" }
  | { kind: "gifts" }
  | { kind: "photo"; id: string }
  | { kind: "collection" }
  | { kind: "chronicle" }
  | { kind: "sendGift"; id: string }
  | { kind: "leave" }
  | { kind: "unlock"; key: string }
  | { kind: "stars" }
  | { kind: "wishes" }
  | { kind: "pass" }
  | { kind: "roomsets" }
  | { kind: "peddler" }
  | { kind: "pets"; focus?: string }
  | { kind: "widget" }
  | { kind: "booth" }
  | { kind: "contest" }
  | { kind: "inspect"; keys: string[]; title: string; tag?: string | null }
  | { kind: "opened"; opened: Opened }
  | { kind: "more" }
  | { kind: "joined" };

export interface HomeActions {
  /** 서버에 쓰고 돌아온 둥지로 화면을 바꾼다. 실패하면 이유를 알리고 null. */
  act: (path: string, body?: unknown, method?: "POST" | "PATCH" | "DELETE") => Promise<HomeResponse | null>;
  openSheet: (s: SheetState) => void;
  /** 방에 놓인 물건 하나를 고른 채 꾸미기로 들어간다(산 물건, 창고에서 꺼낸 물건, '옮기기'). */
  arrange: (itemId: string) => void;
  /** 둥지를 서버에서 다시 읽는다 */
  reload: () => Promise<void>;
  /** 화면 아래 한 줄 알림 */
  say: (message: string) => void;
  /** 안 산 물건을 방에 놓아 본다(꾸미기에서 옮겨 보고, 마음에 들면 그 자리에 산다) */
  tryItem: (key: string) => void;
  /** 벽지·바닥을 바르기 전에 방에 대 본다(방 아래 줄에서 바르거나 그만 본다) */
  previewTheme: (key: string) => void;
}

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
  const call = useCall();
  const toast = useToast();
  const [home, setHome] = useState<HomeView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [poofs, setPoofs] = useState<{ key: string; x: number; y: number }[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [stamps, setStamps] = useState({ diary: 0, guestbook: 0 });
  /** 방에 대 보는 벽지·바닥(아직 바르지 않았다) */
  const [preview, setPreview] = useState<string | null>(null);
  /** 오늘 내 일기를 썼나(돌볼 것의 한 줄, 넓은 화면 독의 '돌볼 것' 수) */
  const [wroteToday, setWroteToday] = useState<boolean | null>(null);
  const [, setSeenTick] = useState(0);
  const busy = useRef(false);
  // 옮기기는 화면에서 먼저 옮기고 서버에는 차례로 보낸다: 그 줄, 보낸 수, 마지막 것의 번호, 실패했는지
  const moves = useRef<Promise<void>>(Promise.resolve());
  const moving = useRef(0);
  const moveSeq = useRef(0);
  const moveFailed = useRef(false);
  const told = useRef(false);
  const roomRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [framing, setFraming] = useState(0);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [trial, setTrial] = useState<Trial | null>(null);
  const life = useLife(home, me);

  // 꾸미기를 시작하면 방과 그 아래 옮기기 줄이 한 화면에 들어오게 옮긴다(이미 보이면 그대로).
  // 둘 다 들어가지 않는 작은 화면이면 방 위쪽을 메뉴 줄 바로 아래에 맞추고, 줄은 내려서 본다.
  useEffect(() => {
    if (!framing) return;
    afterSheets(() => {
      const room = roomRef.current?.getBoundingClientRect();
      if (!room) return;
      const top = (navRef.current?.getBoundingClientRect().bottom ?? 0) + 8;
      const bottom = (barRef.current?.getBoundingClientRect().bottom ?? room.bottom) + 12;
      const need = bottom - window.innerHeight;
      const most = room.top - top;
      const dy = need > most ? most : Math.min(Math.max(0, need), most);
      if (Math.abs(dy) > 1) window.scrollBy({ top: dy, behavior: "smooth" });
    });
  }, [framing]);

  const tabParam = loc.query.get("tab") as Tab | null;
  const owner = home?.owner ?? slug === me.home;
  const tabs: Tab[] = owner ? ["room", "diary", "guestbook", "neighbors"] : ["room", "guestbook"];
  const tab: Tab = tabParam && tabs.includes(tabParam) ? tabParam : "room";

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
        // 내가 쓰는 중이면 끝난 뒤에 읽는다(그사이 화면에 먼저 옮긴 물건이 되돌아가 보이지 않게)
        const reload = () => (busy.current || moving.current ? (timer = setTimeout(reload, 400)) : void load());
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

  // 다시 화면으로 돌아오면 그사이 쌓인 먼지·마른 화분을 본다.
  useEffect(() => {
    const on = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [load]);

  // 상대가 새로 들어왔으면 통화 상대를 알기 위해 내 정보를 다시 읽는다.
  useEffect(() => {
    if (home?.owner && home.members.length === 2 && !me.partner)
      void get<{ me: Me | null }>("/me").then((r) => r.me && onMe(r.me));
  }, [home, me.partner, onMe]);

  // 둘이 함께 살기 시작한 날: 이 기기에서 한 번 축하한다(다른 시트와 이름 묻기가 먼저다).
  useEffect(() => {
    if (home && !sheet && me.named && joinedToCelebrate(home)) setSheet({ kind: "joined" });
  }, [home, sheet, me.named]);

  // 오늘 내 일기를 썼나: 우리 블라썸에서만, 일기 칸을 다녀오면 다시 본다.
  const homeKey = home?.owner ? home.id : null;
  useEffect(() => {
    if (!homeKey || tab !== "room") return;
    get<{ entries: { authorId: string }[] }>(`/diary/${todayKey()}`)
      .then((r) => setWroteToday(r.entries.some((e) => e.authorId === me.id)))
      .catch(() => setWroteToday(null));
  }, [homeKey, tab, me.id]);

  // 방명록·일기 칸을 열면 그 칸의 새 글 점이 꺼진다.
  useEffect(() => {
    if (!home?.owner) return;
    if (tab === "guestbook" || tab === "diary") {
      markSeen(home.id, tab);
      setSeenTick((n) => n + 1);
    }
  }, [tab, home?.owner, home?.id, home?.news]);

  const act = useCallback<HomeActions["act"]>(
    async (path, body, method = "POST") => {
      if (busy.current) return null;
      busy.current = true;
      try {
        await moves.current; // 먼저 놓은 물건이 서버에 닿은 뒤에
        const r = await api<HomeResponse>(method, path, method === "DELETE" ? undefined : (body ?? {}));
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

  /** 물건을 옮긴다: 화면은 바로 바뀌고(놓자마자 제자리로 튀지 않게), 서버에는 놓은 차례대로 간다. */
  const move = useCallback(
    (item: ItemView, to: MoveTo) => {
      // 놓아 보는 물건은 화면에서만 옮긴다
      if (item.id === "trial") {
        setTrial((t) => t && { ...t, x: to.x, y: to.y, turn: to.turn, wall: to.wall });
        return;
      }
      setHome((h) => h && { ...h, items: h.items.map((i) => (i.id === item.id ? { ...i, x: to.x, y: to.y, turn: to.turn, wall: to.wall } : i)) });
      const seq = ++moveSeq.current;
      moving.current++;
      moves.current = moves.current.then(async () => {
        try {
          const r = await api<HomeResponse>("POST", `/items/${item.id}/move`, to);
          // 그사이 또 옮겼으면 마지막 답만 쓴다(중간 답으로 잠깐 되돌아가 보이지 않게)
          if (seq === moveSeq.current) setHome(r.home);
        } catch (e) {
          moveFailed.current = true;
          toast.show(e instanceof ApiError ? e.message : "옮기지 못했어요.");
        } finally {
          moving.current--;
          if (!moving.current && moveFailed.current) {
            moveFailed.current = false;
            void load();
          }
        }
      });
    },
    [load, toast],
  );

  const arrange = useCallback((itemId: string) => {
    setSheet(null);
    setEditing(true);
    setSelected(itemId);
    setFraming((n) => n + 1);
  }, []);

  const tryItem = useCallback(
    (key: string) => {
      const def = itemDef(key);
      if (!home || !def) return;
      const spot = findSpot(placedIn(home), home.size, def);
      if (!spot) {
        toast.show("방에 빈자리가 없어 놓아 볼 수 없어요");
        return;
      }
      setTrial({ key, x: spot.x, y: spot.y, turn: spot.turn, wall: spot.wall });
      setSheet(null);
      setEditing(true);
      setSelected("trial");
      setFraming((n) => n + 1);
      toast.show(`${josa(def.name, "을", "를")} 놓아 봤어요. 옮겨 보고 마음에 들면 사요`);
    },
    [home, toast],
  );

  const previewTheme = useCallback((key: string) => {
    setSheet(null);
    setEditing(false);
    setSelected(null);
    setPreview(key);
    setFraming((n) => n + 1);
  }, []);

  const actions: HomeActions = useMemo(
    () => ({ act, openSheet: setSheet, arrange, reload: load, say: (m: string) => toast.show(m), tryItem, previewTheme }),
    [act, arrange, load, toast, tryItem, previewTheme],
  );

  const setTab = (t: Tab) => {
    setEditing(false);
    setSelected(null);
    setPreview(null);
    go(t === "room" ? `/h/${slug}` : `/h/${slug}?tab=${t}`, { replace: true });
    window.scrollTo({ top: 0 });
  };

  // 상황복: 방의 창밖 날씨(비·눈)로 옷을 고른다
  const sky = home?.weather?.sky ?? null;
  useEffect(() => setRoomSky(sky), [sky]);

  // 위젯: 위젯 주소를 만든 둥지면 한 시간에 한 번 우리 방을 그려 올린다
  const homeId = home?.id;
  const isOwner = Boolean(home?.owner);
  const uploadRoom = useCallback(async () => {
    const svg = roomRef.current?.querySelector<SVGSVGElement>("svg.room-svg");
    return svg ? uploadRoomImage(svg, "#CFE6EF") : false;
  }, []);
  useEffect(() => {
    if (!homeId || !isOwner || tab !== "room") return;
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
  }, [homeId, isOwner, tab, uploadRoom]);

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
  const partnerOnline = Boolean(partner && onlineIds.includes(partner.id));
  const storageUsed = home.items.filter((i) => i.place === "storage").length;
  // 별로만 파는 날씨 장수는 별을 얻을 길이 있는 사람에게만 찾아온다(수레와 알림)
  const starsOk = !owner || starsShown(home);
  const base: HomeView = starsOk || !home.peddler ? home : { ...home, peddler: null };
  const shown: HomeView = preview ? withTheme(base, preview) : base;
  const view: HomeView = trial ? { ...shown, items: [...shown.items, { id: "trial", key: trial.key, place: "room", x: trial.x, y: trial.y, turn: trial.turn, wall: trial.wall }] } : shown;
  const solo = owner && home.members.length < 2;
  const showRoom = () => roomRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  const care = owner ? careTasks({ home, wroteToday, actions, onDiary: () => setTab("diary"), onRoom: showRoom }) : [];
  const selectedItem = view.items.find((i) => i.id === selected);
  const fresh = (what: "guestbook" | "diary") => Boolean(home.news?.[what] && home.news[what]! > seenAt(home.id, what));

  async function clean(id: string) {
    if (!home) return;
    if (!owner && (home.helpLeft ?? 0) <= 0) {
      toast.show("오늘은 이 방을 충분히 도와줬어요. 내일 또 와 주세요.");
      return;
    }
    const spot = home.dirt.find((d) => d.id === id);
    if (spot) {
      life?.walk(spot.x + 0.5, spot.y + 0.5);
      const key = `${id}-${Date.now()}`;
      setPoofs((p) => [...p, { key, x: spot.x, y: spot.y }]);
      setTimeout(() => setPoofs((p) => p.filter((x) => x.key !== key)), 700);
      setHome({ ...home, dirt: home.dirt.filter((d) => d.id !== id) });
    }
    await act(`/homes/${encodeURIComponent(home.slug)}/dirt/${id}/clean`);
  }

  function tapItem(item: ItemView) {
    const def = itemDef(item.key);
    if (!def || !home) return;
    // 우편함: 선물이 와 있으면 선물함, 아니면 방명록
    if (item.key === "mailbox") {
      life?.use(item.id);
      if (owner && (home.gifts ?? 0) > 0) setSheet({ kind: "gifts" });
      else setTab("guestbook");
      return;
    }
    if (item.key === "wall_photo" && owner) {
      life?.use(item.id);
      setSheet({ kind: "photo", id: item.id });
      return;
    }
    if (owner && (def.kind === "plant" || def.kind === "tank")) {
      life?.use(item.id);
      setSheet({ kind: "care", id: item.id });
      return;
    }
    // 사람이 쓸 수 있는 물건(앉기, 눕기, 창밖 보기…)이면 내 사람이 그리로 간다. 이웃 방이면 그 물건의 카드도 띄운다.
    const spot = life?.use(item.id);
    if (spot) {
      if (spot.act === "look" && item.key.includes("window") && home.weather)
        toast.show(`${home.weather.place} ${home.weather.temp}° ${SKY_NAME[home.weather.sky]}`);
      else if (!owner) inspectItem(item);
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
  function actorMenu(id: string): { title: string; detail?: string; actions: MenuAction[] } | null {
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
    if (mine) {
      const acts: MenuAction[] = [
        { label: "손 흔들기", icon: "hand", onClick: () => life.emote("wave"), primary: true },
        { label: "춤추기", icon: "party", onClick: () => life.emote("dance") },
      ];
      if (owner) acts.push({ label: "옷 갈아입기", icon: "shirt", onClick: () => setSheet({ kind: "wardrobe" }) });
      return { title: `${member?.name ?? guest?.name ?? "나"}(나)`, actions: acts };
    }
    if (member && owner) {
      const online = life.online.includes(id);
      const away = Math.floor((Date.now() - member.seenAt) / 86_400_000);
      const detail = online ? "블라썸에 들어와 있어요" : away >= 3 ? `${away}일째 기다리고 있어요` : "나가 있어요. 혼자 지내는 중이에요";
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

  const startEditing = () => {
    setEditing(true);
    setFraming((n) => n + 1);
  };

  /** 상대가 들어와 있으면 통화, 아니면 부르는 길(방에서 콕 찌르기)을 알린다 */
  const callPartner = () => {
    if (!partner) return;
    if (partnerOnline) call.start();
    else toast.show(`${partner.name}님이 들어오면 통화할 수 있어요. 방에서 ${partner.name}님을 눌러 콕 찔러 불러 보세요`);
  };

  /** 초대 카드로 내려가 '초대 보내기'에 손이 가게 */
  const showInvite = () => {
    const card = document.getElementById("invite-card");
    card?.scrollIntoView({ behavior: "smooth", block: "center" });
    card?.querySelector<HTMLButtonElement>(".btn-approve")?.focus({ preventScroll: true });
  };

  /** 넓은 화면의 '돌볼 것': 방 아래의 목록으로 */
  const showCare = () => document.getElementById("care")?.scrollIntoView({ behavior: "smooth", block: "start" });

  const visitorsLine =
    home.visits.today > 0 ? `오늘 이웃 ${home.visits.today}명이 다녀갔어요` : "오늘은 아직 다녀간 이웃이 없어요";

  const tools = owner ? (
    <div className="flex shrink-0 items-center gap-1">
      {home.coins !== undefined && (
        <button
          type="button"
          onClick={() => setSheet({ kind: "ledger" })}
          className="focus-ring flex h-11 items-center rounded-full bg-glass px-3.5 text-ui font-medium"
          aria-label={`깃털 ${home.coins}개, 내역 보기`}
        >
          <Feathers n={home.coins} />
        </button>
      )}
      {home.stars !== undefined && starsShown(home) && (
        <button type="button" onClick={() => setSheet({ kind: "stars" })} className="focus-ring flex h-11 items-center rounded-full bg-glass px-3.5 text-ui font-medium" aria-label={`별 ${home.stars}개, 별 보기`}>
          <StarCount n={home.stars} />
        </button>
      )}
      <button type="button" className="icon-btn" onClick={() => setSheet({ kind: "settings" })} aria-label="블라썸 설정">
        <Icon name="gear" />
      </button>
    </div>
  ) : null;

  return (
    <div className="min-h-dvh pb-10">
      {/* 맨 위 낱말 줄: 이 둥지의 칸들(콘솔 머리글처럼 지금 칸은 굵게). 손님은 앞에 '우리 둥지'로 돌아가는 길. */}
      <nav
        ref={navRef}
        className="sticky top-0 z-30 border-b border-edge-soft bg-background pt-[env(safe-area-inset-top)]"
        aria-label="블라썸 메뉴"
      >
        <div className="mx-auto flex h-12 max-w-page-wide items-center gap-1 px-2 lg:px-6">
          {!EMBEDDED && owner && (
            <a className="focus-ring mr-0.5 inline-grid size-11 shrink-0 place-items-center rounded-lg" {...linkTo(`/h/${me.home}`)} aria-label="블라썸 - 우리 방">
              <img src="/favicon.svg" alt="" width={28} height={28} />
            </a>
          )}
          {!owner && (
            <a
              className="focus-ring inline-flex h-11 items-center gap-0.5 rounded-lg pr-2 pl-1 text-title text-dim"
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
          )}
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              aria-current={tab === t ? "page" : undefined}
              className={`focus-ring relative h-11 min-w-11 rounded-lg px-2.5 text-title ${tab === t ? "font-semibold text-foreground" : "text-dim"}`}
            >
              {TAB_NAMES[t](owner)}
              {tab === t && <span className="absolute inset-x-2.5 bottom-1 h-[2px] rounded-full bg-foreground" aria-hidden />}
              {(t === "guestbook" || t === "diary") && owner && tab !== t && fresh(t) && (
                <span className="absolute top-2.5 right-0.5 size-[6px] rounded-full bg-partner" aria-label="새 글" />
              )}
            </button>
          ))}
        </div>
      </nav>

      <main className={`mx-auto max-w-page-wide px-4 pt-4 ${tab === "room" ? "lg:max-w-none lg:px-0 lg:pt-0" : "lg:max-w-[46rem] lg:px-8 lg:pt-8"}`}>
        {/* 방: 폰·패드는 이름판·방·그 아래 단추가 차례로. 넓은 화면은 칸을 나누지 않고 방이 머리 줄 아래 화면을 다 채우며,
            이름판·단추는 그 위에 뜬다(위: 이름판과 지갑, 아래 가운데: 독, 오른쪽: 세로 줄). */}
        <section className={tab === "room" ? "relative" : "hidden"} aria-label="방">
          <div className="lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-0 lg:z-20">
            <div className="lg:mx-auto lg:flex lg:max-w-page-wide lg:items-start lg:justify-between lg:gap-4 lg:px-6 lg:pt-4">
              <div className="hud-lg lg:pointer-events-auto lg:max-w-[30rem] lg:px-5 lg:py-3.5">
                <Nameplate home={home} onlineIds={onlineIds} meId={me.id} tools={tools && <div className="lg:hidden">{tools}</div>} onInvite={solo ? showInvite : undefined} />
              </div>
              {tools && <div className="hud-lg hidden lg:pointer-events-auto lg:block lg:p-1.5">{tools}</div>}
            </div>
          </div>
          <a href="#after-room" className="skip-link">
            방 건너뛰기
          </a>
          <div
            ref={roomRef}
            className="sky relative mt-4 overflow-hidden rounded-2xl px-2 pt-5 pb-3 lg:mt-0 lg:h-[max(720px,calc(100dvh-3rem))] lg:rounded-none lg:px-32 lg:pt-40 lg:pb-32"
            style={{ background: SKY[phase] }}
          >
            {phase === "night" && <Stars />}
            <RoomZoom box={roomBox(home.size)} focus={proj(home.size / 2, home.size / 2, 0.8)} onMove={() => setMenu(null)}>
              <Room
                home={view}
                phase={phase}
                now={now}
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
                people={life?.people}
                onActor={(id, at) => setMenu({ id, ...at })}
                onFloor={(x, y) => void life?.walk(x, y)}
                mailFlag={owner && ((home.gifts ?? 0) > 0 || fresh("guestbook"))}
                onTrace={(id) => {
                  const tr = home.traces.find((t) => t.id === id);
                  if (tr) toast.show(`${tr.home}의 ${tr.name}님이 두고 간 꽃이에요`);
                }}
                onPresent={(id) => void openPresent(id)}
                onPeddler={owner ? () => setSheet({ kind: "peddler" }) : undefined}
              />
            </RoomZoom>
            {menu &&
              (() => {
                const m = actorMenu(menu.id);
                return m ? <ActorMenu at={menu} title={m.title} detail={m.detail} actions={m.actions} onClose={() => setMenu(null)} /> : null;
              })()}
          </div>

          {/* 방 아래 */}
          <span id="after-room" tabIndex={-1} className="sr-only">
            방 아래
          </span>
          {editing ? (
            <div ref={barRef} className="hud-lg lg:absolute lg:bottom-5 lg:left-1/2 lg:z-20 lg:w-[min(36rem,calc(100%-2rem))] lg:-translate-x-1/2 lg:p-1">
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
                  const r = await act(`/items/${selectedItem.id}/store`);
                  if (r) setSelected(null);
                }}
                onBuy={async () => {
                  if (!trial) return;
                  const r = await act("/shop/item", { key: trial.key, at: { x: trial.x, y: trial.y, turn: trial.turn, wall: trial.wall } });
                  if (r) {
                    setTrial(null);
                    setSelected(r.added?.place === "room" ? r.added.id : null);
                  }
                }}
                onDone={() => {
                  setEditing(false);
                  setSelected(null);
                  setTrial(null);
                }}
              />
            </div>
          ) : preview ? (
            <div ref={barRef} className="hud-lg lg:absolute lg:bottom-5 lg:left-1/2 lg:z-20 lg:w-[min(34rem,calc(100%-2rem))] lg:-translate-x-1/2 lg:p-1">
              <PreviewBar
                home={home}
                themeKey={preview}
                onCancel={() => setPreview(null)}
                onApply={async () => {
                  const r = await act("/shop/theme", { key: preview });
                  if (r) setPreview(null);
                }}
              />
            </div>
          ) : (
            <>
              {/* 폰·패드: 청결과 통화, 그 아래 한 줄의 독 */}
              <div className="mt-3 space-y-3 lg:hidden">
                <div className="flex items-center gap-3 rounded-xl bg-glass px-4 py-3">
                  <CleanMeter value={home.cleanliness} spots={home.dirt.length} />
                  {owner && partner && (
                    <button
                      type="button"
                      onClick={callPartner}
                      aria-disabled={!partnerOnline || call.state.s !== "idle"}
                      className={`btn h-11 shrink-0 px-3.5 ${partnerOnline ? "btn-approve" : "btn-soft"}`}
                      aria-label={partnerOnline ? `${partner.name}님과 통화하기` : `통화: ${partner.name}님이 나가 있어요`}
                    >
                      <Icon name="phone" className="size-[18px]" />
                      통화
                    </button>
                  )}
                </div>
                {owner ? (
                  <Dock storage={storageUsed} badge={moreBadge(home)} onDecorate={startEditing} onOpen={(kind) => setSheet({ kind })} />
                ) : (
                  <VisitActions home={home} life={life} me={me.id} onHome={setHome} />
                )}
                {owner && shown.peddler && (
                  <button type="button" onClick={() => setSheet({ kind: "peddler" })} className="flex w-full items-center gap-3 rounded-xl bg-glass px-4 py-3 text-left">
                    <Icon name={shown.peddler.sky === "snow" ? "snow" : "umbrella"} className="size-5 shrink-0" />
                    <span className="min-w-0 flex-1 text-body">
                      {shown.peddler.firstSnow ? "첫눈이에요! " : ""}
                      {shown.peddler.sky === "snow" ? "눈 오는 날의 장수" : "비 오는 날의 장수"}가 왔어요. 오늘만 파는 물건을 보세요.
                    </span>
                    <Icon name="forward" className="size-4 shrink-0 text-dim" />
                  </button>
                )}
                {!owner && (
                  <p className="rounded-xl bg-glass px-4 py-3 text-body text-dim">
                    {(home.helpLeft ?? 0) > 0 && home.dirt.length > 0
                      ? `먼지를 누르면 청소를 도와줄 수 있어요. 오늘 ${home.helpLeft}개 더 치워 줄 수 있어요.`
                      : home.dirt.length === 0
                        ? "깨끗한 방이에요. 아래 방명록에 한마디 남겨 보세요."
                        : "오늘은 충분히 도와줬어요. 아래 방명록에 한마디 남겨 보세요."}
                  </p>
                )}
              </div>

              {/* 넓은 화면: 방 위 아래 가운데에 뜨는 독 하나(나머지 칸은 '더 보기') */}
              <div className="hidden lg:block">
                {owner && shown.peddler && (
                  <button
                    type="button"
                    onClick={() => setSheet({ kind: "peddler" })}
                    className="hud-lg focus-ring absolute bottom-[7.25rem] left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 px-4 py-2.5 text-ui"
                  >
                    <Icon name={shown.peddler.sky === "snow" ? "snow" : "umbrella"} className="size-[18px]" />
                    {shown.peddler.firstSnow ? "첫눈이에요! " : ""}
                    {shown.peddler.sky === "snow" ? "눈 오는 날의 장수" : "비 오는 날의 장수"}가 왔어요
                    <Icon name="forward" className="size-4 text-dim" />
                  </button>
                )}
                {/* 1280px 아래에서는 왼쪽 아래 배율 단추와 닿지 않게 독을 줄인다('돌볼 것'은 아래 목록으로만) */}
                <div className="hud-lg absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 px-3 py-2.5 xl:gap-3">
                  <div className="w-32 pl-1.5 xl:w-52">
                    <CleanMeter value={home.cleanliness} spots={home.dirt.length} />
                  </div>
                  {owner ? (
                    <>
                      {care.length > 0 && (
                        <button type="button" className="btn btn-soft hidden h-14 w-[4.75rem] shrink-0 flex-col gap-0.5 px-1 text-ui xl:flex" onClick={showCare}>
                          <Icon name="sparkle" className="size-[18px]" />
                          <span className="tnum">돌볼 것 {care.length}</span>
                        </button>
                      )}
                      {partner && (
                        <button
                          type="button"
                          onClick={callPartner}
                          aria-disabled={!partnerOnline || call.state.s !== "idle"}
                          className={`btn h-14 w-14 shrink-0 flex-col gap-0.5 px-1 text-ui xl:w-16 ${partnerOnline ? "btn-approve" : "btn-soft"}`}
                          aria-label={partnerOnline ? `${partner.name}님과 통화하기` : `통화: ${partner.name}님이 나가 있어요`}
                        >
                          <Icon name="phone" className="size-[18px]" />
                          통화
                        </button>
                      )}
                      <span className="h-10 w-px shrink-0 bg-edge" aria-hidden />
                      <Dock wide storage={storageUsed} badge={moreBadge(home)} onDecorate={startEditing} onOpen={(kind) => setSheet({ kind })} />
                    </>
                  ) : (
                    <div className="w-[24rem]">
                      <VisitActions home={home} life={life} me={me.id} onHome={setHome} />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        {tab !== "room" && (
          <h1 className="sr-only">
            {home.name} {TAB_NAMES[tab](owner)}
          </h1>
        )}
        {/* 넓은 화면의 다른 칸: 맨 위에 지금 방의 그림 띠(누르면 방으로). 칸이 검은 바탕의 글만 되지 않게. */}
        {tab !== "room" && (
          <a
            className="focus-ring mb-6 hidden overflow-hidden rounded-2xl lg:block"
            style={{ background: SKY[phase] }}
            {...linkTo(`/h/${slug}`)}
            aria-label={`${home.name}의 방 보기`}
          >
            <div className="pointer-events-none mx-auto w-[22rem] py-3" inert>
              <Room home={view} phase={phase} now={now} label={`${home.name}의 방`} />
            </div>
          </a>
        )}
        {/* 칸의 내용 */}
        <section className={`${tab === "room" ? "mt-6 lg:mx-auto lg:mt-10 lg:max-w-[46rem] lg:px-8" : ""} space-y-6`}>
          {tab === "room" && (
            <>
              {solo && <InviteCard home={home} me={me} />}
              {owner && (
                <FirstWeek home={home} onInvite={showInvite} onShop={() => setSheet({ kind: "shop" })} onDiary={() => setTab("diary")} onNeighbors={() => setTab("neighbors")} />
              )}
              {owner && (
                // 매일 하는 일(돌볼 것)이 먼저, 그다음 블라썸의 형편. 패드는 둘을 나란히 둔다.
                <div className="space-y-6 md:grid md:grid-cols-2 md:items-start md:gap-5 md:space-y-0 lg:block lg:space-y-6">
                  <CarePanel tasks={care} onNeighbors={() => setTab("neighbors")} />
                  <NestPanel home={home} onGrow={() => void act("/home/grow")} />
                </div>
              )}
              {!owner && <GuestbookPanel home={home} me={me} stamp={stamps.guestbook} compact />}
              <VisitorsToday home={home} line={visitorsLine} />
            </>
          )}
          {tab === "diary" && owner && <DiaryPanel me={me} home={home} stamp={stamps.diary} onRewards={showRewards} />}
          {tab === "guestbook" && <GuestbookPanel home={home} me={me} stamp={stamps.guestbook} />}
          {tab === "neighbors" && owner && <NeighborsPanel home={home} />}
        </section>
      </main>

      {sheet?.kind === "shop" && <ShopSheet home={home} actions={actions} initialTab={sheet.tab} tankId={sheet.tankId} onClose={() => setSheet(null)} />}
      {sheet?.kind === "storage" && <StorageSheet home={home} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "care" && <CareSheet home={home} itemId={sheet.id} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "item" && <ItemSheet home={home} itemId={sheet.id} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "settings" && <SettingsSheet home={home} me={me} actions={actions} onHome={setHome} onMe={onMe} onClose={() => setSheet(null)} />}
      {sheet?.kind === "ledger" && <LedgerSheet onClose={() => setSheet(null)} />}
      {sheet?.kind === "wardrobe" && (
        <WardrobeSheet
          home={home}
          me={me}
          onClose={() => setSheet(null)}
          onSaved={() => {
            void load();
            // 옷장·행거·화장대가 있으면 그 앞에 가서 한 바퀴 돈다. 없으면 그 자리에서 기뻐한다.
            const dress = life?.stage.world.spots.find((s) => s.act === "dress");
            if (!dress || !life?.use(dress.item)) life?.emote("heart");
          }}
        />
      )}
      {sheet?.kind === "gifts" && <GiftsSheet actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "sendGift" && <SendGiftSheet itemId={sheet.id} home={home} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "photo" && <PhotoSheet home={home} itemId={sheet.id} actions={actions} onHome={setHome} onClose={() => setSheet(null)} />}
      {sheet?.kind === "collection" && <CollectionSheet onClose={() => setSheet(null)} />}
      {sheet?.kind === "chronicle" && <ChronicleSheet home={home} onClose={() => setSheet(null)} />}
      {sheet?.kind === "leave" && <LeaveSheet home={home} me={me} onMe={onMe} onClose={() => setSheet(null)} />}
      {sheet?.kind === "unlock" && <UnlockSheet k={sheet.key} home={home} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "stars" && <StarsSheet onClose={() => setSheet(null)} />}
      {sheet?.kind === "wishes" && <WishSheet home={home} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "pass" && <PassSheet home={home} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "roomsets" && <RoomSetsSheet home={home} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "peddler" && <PeddlerSheet home={home} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "pets" && <PetsSheet home={home} actions={actions} focus={sheet.focus} onClose={() => setSheet(null)} />}
      {sheet?.kind === "widget" && <WidgetSheet onUpload={uploadRoom} onClose={() => setSheet(null)} />}
      {sheet?.kind === "booth" && <BoothSheet home={home} me={me} actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "contest" && <ContestSheet home={home} onClose={() => setSheet(null)} />}
      {sheet?.kind === "inspect" && <InspectSheet keys={sheet.keys} title={sheet.title} tag={sheet.tag} onClose={() => setSheet(null)} />}
      {sheet?.kind === "opened" && <OpenedSheet opened={sheet.opened} onClose={() => setSheet(null)} />}
      {sheet?.kind === "more" && <MoreSheet home={home} onOpen={(kind) => setSheet({ kind } as SheetState)} onClose={() => setSheet(null)} />}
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

/** 처음 열 때 올 것의 자리(움직이지 않는다): 낱말 줄, 이름, 방, 청결 줄, 독 */
function HomeSkeleton() {
  return (
    <div className="min-h-dvh" aria-busy="true" aria-label="블라썸을 여는 중">
      <div className="h-12 border-b border-edge-soft" />
      <div className="mx-auto max-w-page-wide px-4 pt-5">
        <div className="h-8 w-44 rounded-lg bg-glass-raised" />
        <div className="mt-3 flex gap-2">
          <div className="h-8 w-20 rounded-full bg-glass" />
          <div className="h-8 w-20 rounded-full bg-glass" />
        </div>
        <div className="mt-5 aspect-[420/340] rounded-2xl bg-glass" />
        <div className="mt-3 h-16 rounded-xl bg-glass" />
        <div className="mt-3 grid grid-cols-5 gap-2">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-14 rounded-lg bg-glass" />
          ))}
        </div>
      </div>
    </div>
  );
}

const TAB_NAMES: Record<Tab, (owner: boolean) => string> = {
  room: (owner) => (owner ? "우리 방" : "방"),
  diary: () => "일기",
  guestbook: () => "방명록",
  neighbors: () => "이웃",
};

export function stageName(key: string, stage: number) {
  const bloom = plantDef(key)?.harvest === "열매" ? "열매가 익었어요" : key === "plant_monstera" ? "새 잎이 났어요" : "꽃이 폈어요";
  return ["씨앗에서 싹이 났어요", "새싹이 자라요", "잎이 무성해요", key === "plant_monstera" ? "잎이 커지고 있어요" : "봉오리가 맺혔어요", bloom][stage] ?? "";
}

/**
 * 첫 줄은 블라썸 이름과 지갑. 이름은 자르지 않는다: 좁은 폰에서 둘이 한 줄에 안 들어가면 지갑이 아랫줄로 내려간다.
 * 혼자인 블라썸이면 두 사람 이름표 자리에 '함께 살 사람' 칩이 서서 초대 카드로 데려간다.
 */
function Nameplate({ home, onlineIds, meId, tools, onInvite }: { home: HomeView; onlineIds: string[]; meId: string; tools: ReactNode; onInvite?: () => void }) {
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1.5">
        <h1 className="max-w-full min-w-0 text-display leading-tight font-semibold tracking-tight break-keep">{home.name}</h1>
        {tools}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {home.members.map((m) => {
          const on = onlineIds.includes(m.id);
          return (
            <span key={m.id} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-glass px-3 text-ui" title={on ? "들어와 있어요" : "나가 있어요"}>
              <span className={`size-[7px] rounded-full ${on ? "bg-online" : "bg-faint/50"}`} />
              <span className="font-medium">{m.name}</span>
              {m.id === meId && <span className="text-dim">나</span>}
              <span className="sr-only">{on ? "들어와 있음" : "나가 있음"}</span>
            </span>
          );
        })}
        {onInvite && (
          <button
            type="button"
            onClick={onInvite}
            className="focus-ring relative inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-edge px-3 text-ui text-dim before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']"
          >
            <Icon name="invite" className="size-4" />
            함께 살 사람
          </button>
        )}
        {home.since && <span className="tnum px-1.5 text-ui text-dim">함께한 지 {daysSince(home.since).toLocaleString("ko-KR")}일</span>}
        {home.anniversary && (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-glass px-3 text-ui font-medium">
            <Icon name="party" className="size-4" />
            오늘은 {home.anniversary}
          </span>
        )}
        {home.weather && (
          <span className="tnum inline-flex h-8 items-center gap-1.5 px-1.5 text-ui text-dim">
            <Icon name="weather" className="size-4" />
            {home.weather.place} {home.weather.temp}° {SKY_NAME[home.weather.sky]}
          </span>
        )}
      </div>
      {home.intro && <p className="mt-2 text-body text-ink">{home.intro}</p>}
    </div>
  );
}

function CleanMeter({ value, spots }: { value: number; spots: number }) {
  // 막대의 채움은 무채색, 치울 때가 가까우면 '곧'의 색(caution). 빨강은 반려·실패의 색이라 쓰지 않는다.
  const tone = value >= 60 ? "bg-foreground/70" : "bg-caution";
  const word = value >= 85 ? "반짝반짝" : value >= 60 ? "괜찮아요" : value >= 35 ? "먼지가 보여요" : "치울 때가 됐어요";
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-2 text-ui">
        <span className="tnum shrink-0 font-medium whitespace-nowrap">청결 {value}%</span>
        <span className="min-w-0 truncate text-dim">
          {spots > 0 ? (
            <>
              <span className="max-[380px]:hidden">{word}, </span>먼지 {spots}개
            </>
          ) : (
            word
          )}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-glass-raised" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label="청결도">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(4, value)}%` }} />
      </div>
    </div>
  );
}

function EditBar({
  item,
  trial,
  onNudge,
  onSwitchWall,
  onTurn,
  onStore,
  onBuy,
  onDone,
}: {
  item?: ItemView;
  /** 고른 것이 놓아 보는 물건이면: 지갑(사기 단추가 값과 함께) */
  trial?: { coins: number; stars: number };
  onNudge: (dx: number, dy: number) => void;
  onSwitchWall: () => void;
  onTurn: (dir: 1 | -1) => void;
  onStore: () => void;
  onBuy: () => void;
  onDone: () => void;
}) {
  const def = item ? itemDef(item.key) : undefined;
  const wall = def?.kind === "wall";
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
    <div className="edit-bar mt-3 rounded-xl bg-glass p-3">
      <p className="px-1 text-ui text-dim">
        {def ? (
          <>
            <b className="font-medium text-ink">{josa(def.name, "을", "를")}</b> 끌거나 화살표로 옮겨요.{wall ? "" : " 돌리면 뒷모습도 보여요."}
          </>
        ) : (
          "물건을 끌어서 옮기거나, 눌러 고른 뒤 화살표로 옮겨요."
        )}
      </p>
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
      {trial && def && (
        <p className="mt-2 px-1 text-aside text-dim">아직 사지 않은 물건이에요. 꾸미기를 마치면 사라져요.</p>
      )}
      <div className="mt-2 grid grid-cols-2 gap-2">
        {trial && def ? (
          <>
            <button type="button" className="btn btn-raised h-11 px-2 text-ui" onClick={onStore}>
              <Icon name="x" className="size-[18px]" />
              빼기
            </button>
            <button type="button" className="btn btn-approve h-11 px-2 text-ui" disabled={def.stars ? trial.stars < def.stars : trial.coins < def.price} onClick={onBuy}>
              이 자리에 사기 · {def.stars ? <StarCount n={def.stars} /> : <Feathers n={def.price} />}
            </button>
          </>
        ) : def ? (
          <button type="button" className="btn btn-raised h-11 px-2 text-ui" onClick={onStore}>
            <Icon name="box" className="size-[18px]" />
            창고에 넣기
          </button>
        ) : (
          <span />
        )}
        <button type="button" className="btn btn-approve h-11 px-2 text-ui" onClick={onDone}>
          <Icon name="check" className="size-[18px]" />
          다 꾸몄어요
        </button>
      </div>
    </div>
  );
}

type Task = { key: string; icon: string; text: string; action?: { label: string; run: () => void } };

/** 오늘 돌볼 것: 거둘 꽃·열매, 목마른 화분, 배고픈 물고기, 탁한 어항, 빈 어항, 먼지, 오늘의 일기 */
function careTasks({ home, wroteToday, actions, onDiary, onRoom }: { home: HomeView; wroteToday: boolean | null; actions: HomeActions; onDiary: () => void; onRoom: () => void }): Task[] {
  const tasks: Task[] = [];
  for (const i of home.items) {
    if (i.place !== "room") continue;
    const def = itemDef(i.key);
    if (!def) continue;
    if (i.plant?.ready) {
      const p = plantDef(i.key)!;
      tasks.push({ key: `h-${i.id}`, icon: "sparkle", text: `${def.name}에서 ${josa(p.harvest, "을", "를")} 거둘 수 있어요`, action: { label: "거두기", run: () => void actions.act(`/items/${i.id}/harvest`) } });
    }
    if (i.plant && i.plant.thirsty)
      tasks.push({
        key: `w-${i.id}`,
        icon: "drop",
        text: i.plant.wilted ? `${josa(def.name, "이", "가")} 시들었어요` : i.plant.water < 30 ? `${josa(def.name, "이", "가")} 목말라요` : `${def.name} 흙이 말라 가요`,
        action: { label: "물 주기", run: () => void actions.act(`/items/${i.id}/water`) },
      });
    if (i.tank) {
      if (i.tank.fish.some((f) => f.hunger < 70))
        tasks.push({ key: `f-${i.id}`, icon: "fish", text: `${def.name}의 물고기들이 배고파해요`, action: { label: "먹이 주기", run: () => void actions.act(`/items/${i.id}/feed`) } });
      if (i.tank.clarity < 60)
        tasks.push({ key: `s-${i.id}`, icon: "drop", text: `${def.name} 물이 탁해졌어요`, action: { label: "물 갈기", run: () => void actions.act(`/items/${i.id}/scrub`) } });
      if (!i.tank.fish.length)
        tasks.push({ key: `e-${i.id}`, icon: "fish", text: `${josa(def.name, "이", "가")} 비어 있어요`, action: { label: "물고기 들이기", run: () => actions.openSheet({ kind: "shop", tab: "fish", tankId: i.id }) } });
    }
  }
  if (home.dirt.length) tasks.push({ key: "dirt", icon: "broom", text: `방에 먼지 ${home.dirt.length}개`, action: { label: "치우러 가기", run: onRoom } });
  if (wroteToday === false) tasks.push({ key: "diary", icon: "book", text: "오늘 일기를 아직 안 썼어요", action: { label: "쓰러 가기", run: onDiary } });
  return tasks;
}

function CarePanel({ tasks, onNeighbors }: { tasks: Task[]; onNeighbors: () => void }) {
  return (
    <section id="care" aria-labelledby="care-title" className="scroll-mt-16">
      <h2 id="care-title" className="mb-2 text-title font-semibold">
        오늘 돌볼 것{tasks.length > 0 && <span className="tnum ml-1.5 font-normal text-dim">{tasks.length}</span>}
      </h2>
      {tasks.length === 0 ? (
        <div className="flex items-center gap-3 rounded-xl bg-glass px-4 py-3">
          <p className="min-w-0 flex-1 text-body text-dim">다 돌봤어요. 이웃 블라썸에 놀러 가 볼까요?</p>
          <button type="button" className="btn btn-pill h-11 shrink-0 px-3.5 text-ui" onClick={onNeighbors}>
            이웃 보기
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-edge-soft overflow-hidden rounded-xl bg-glass">
          {tasks.map((t) => (
            <li key={t.key} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5">
              <Icon name={t.icon} className="size-5 shrink-0 text-dim" />
              <span className="min-w-0 flex-1 text-body">{t.text}</span>
              {t.action && (
                <button type="button" onClick={t.action.run} className="btn btn-pill h-11 shrink-0 px-3.5 text-ui">
                  {t.action.label}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** 방 아래 독: 매일 쓰는 넷(꾸미기·상점·옷장·창고)과 '더 보기'. 넓은 화면에서는 떠 있는 판 안의 한 줄이다. */
function Dock({ storage, badge, onDecorate, onOpen, wide = false }: { storage: number; badge: number; onDecorate: () => void; onOpen: (kind: "shop" | "wardrobe" | "storage" | "more") => void; wide?: boolean }) {
  const items: [string, string, () => void][] = [
    ["decorate", "꾸미기", onDecorate],
    ["bag", "상점", () => onOpen("shop")],
    ["shirt", "옷장", () => onOpen("wardrobe")],
    ["box", storage ? `창고 ${storage}` : "창고", () => onOpen("storage")],
  ];
  const size = wide ? "h-14 w-16 shrink-0 px-1 xl:w-[4.75rem]" : "h-14 min-w-0 px-0.5";
  return (
    <div className={wide ? "flex items-center gap-2" : "grid grid-cols-5 gap-2"} role="group" aria-label="블라썸에서 할 것">
      {items.map(([icon, label, run]) => (
        <button key={icon} type="button" className={`btn btn-raised flex-col gap-0.5 text-ui ${size}`} onClick={run}>
          <Icon name={icon} className="size-[18px]" />
          <span className="tnum max-w-full truncate">{label}</span>
        </button>
      ))}
      <button type="button" className={`btn btn-soft relative flex-col gap-0.5 text-ui ${size}`} onClick={() => onOpen("more")} aria-label={badge > 0 ? `더 보기, 받을 것 ${badge}개` : undefined}>
        <Icon name="more" className="size-[18px]" />
        <span className="max-w-full truncate">더 보기</span>
        {badge > 0 && (
          <span className="tnum absolute top-1 right-1 min-w-[18px] rounded-full bg-partner px-1 text-tiny leading-[18px] font-semibold text-background" aria-hidden>
            {badge}
          </span>
        )}
      </button>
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
    <div className="edit-bar mt-3 rounded-xl bg-glass p-3">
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
            "깃털이 모자라요"
          ) : (
            <>
              사서 바르기 · <Feathers n={def.price} />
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

function Stars() {
  const stars = useMemo(
    () => Array.from({ length: 18 }, (_, i) => ({ x: (i * 53) % 100, y: (i * 29) % 38, r: i % 3 === 0 ? 1.6 : 1 })),
    [],
  );
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
      {stars.map((s, i) => (
        <circle key={i} cx={`${s.x}%`} cy={`${s.y}%`} r={s.r} fill="#F5EBC4" opacity={0.8} />
      ))}
    </svg>
  );
}
