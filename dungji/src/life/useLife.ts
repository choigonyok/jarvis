// 둥지 화면과 방 안 사람들을 잇는다: 방이 바뀌면 걸을 칸과 자리를 새로 만들고, 실시간 통로로 오가는 계획·몸짓을
// 움직임(Stage)에 넣고, 이 창의 사람에게 시킨 것을 통로로 보낸다.
//
// 우리 둥지에서는 앱의 통로(src/lib/live.tsx)를 같이 쓰고, 이웃 둥지에 놀러 가면 그 둥지의 통로에 손님으로 따로
// 잇는다(worker/index.ts 의 /api/live?home=). 놀러 간 동안 내 사람은 그 방에 나타난다.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Emote, Guest, HomeView, LiveMessage, Me, Member, Plan } from "../../shared/api";
import { FEED_BELOW, WASH_BELOW } from "../../shared/goods";
import { useLive } from "../lib/live";
import { DEFAULT_LOOKS, DEFAULT_OUTFITS } from "../../shared/look";
import { approachCells, buildWorld, spotsNear, type Spot } from "./spots";
import { CARE_EMOTES, EMOTE_MS, Stage, type ActorSpec } from "./stage";
import type { CareCond } from "./char";
import { route, lengthOf, type Pt } from "./path";

/** 이만큼 둥지에 오지 않은 사람은 창가에서 기다린다 */
const WAIT_AFTER = 3 * 86_400_000;

/** 방에 그릴 캐릭터의 돌봄 상태: 배고픔·꼬질꼬질 두 단계, 시무룩 */
export function careCond(m: Pick<Member, "full" | "clean" | "mood">): CareCond {
  return {
    hungry: m.full < 30 ? 2 : m.full < FEED_BELOW ? 1 : 0,
    dirt: m.clean < 25 ? 2 : m.clean < WASH_BELOW ? 1 : 0,
    sad: m.mood < 30,
  };
}

/** 이웃 둥지의 통로(손님으로) */
function useVisit(slug: string, enabled: boolean, onMsg: (m: LiveMessage) => void) {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [online, setOnline] = useState<string[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const handler = useRef(onMsg);
  handler.current = onMsg;
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let retry = 0;
    let ping: ReturnType<typeof setInterval> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${location.host}/api/live?home=${encodeURIComponent(slug)}`);
      wsRef.current = ws;
      ws.onopen = () => {
        retry = 0;
        ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send("ping"), 25_000);
      };
      ws.onmessage = (e) => {
        if (e.data === "pong") return;
        let m: LiveMessage;
        try {
          m = JSON.parse(e.data as string) as LiveMessage;
        } catch {
          return;
        }
        if (m.type === "presence") {
          setGuests(m.guests ?? []);
          setOnline(m.online);
        }
        handler.current(m);
      };
      ws.onclose = (e) => {
        clearInterval(ping);
        if (wsRef.current === ws) wsRef.current = null;
        // 막혔거나 닫힌 둥지(4003)면 다시 잇지 않는다.
        if (stopped || e.code === 4003) return;
        retry = Math.min(retry + 1, 6);
        timer = setTimeout(connect, 800 * 2 ** retry);
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(ping);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [slug, enabled]);
  const send = useCallback((m: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(m));
    return true;
  }, []);
  return { guests, online, send };
}

/** 이웃(손님)은 남의 방에서 잠·옷장·물 주기·요리·간식을 하지 않는다(brain.ts 의 GUEST_SKIP) */
const GUEST_SKIP = ["sleep", "dress", "water", "cook", "snack"];

/** 다른 사람이 쓰거나 가는 곳이라 못 간다: 그 사람과, 자리면 그 자리(바닥이면 null), 그 사람이 벌써 닿았나 */
export interface Busy {
  busy: string;
  spot: Spot | null;
  arrived: boolean;
}

export interface Life {
  stage: Stage;
  /** 방이 그리는 사람들의 이름 */
  people: Record<string, { label: string; tag?: string }>;
  /** 지금 방에 있는 이 창의 사람(우리 둥지면 나, 이웃 둥지면 손님인 나) */
  mine: string | null;
  /**
   * 바닥의 점이 든 칸 가운데로(then 이 있으면 닿은 뒤에 한다). 갈 수 없으면 false, 다른 사람이 서 있거나 그리 가는 칸이면 Busy.
   */
  walk: (x: number, y: number, then?: () => void) => true | false | Busy;
  /**
   * 물건의 자리로 가서 그 일을(앉기, 눕기 …). at(누른 곳, 방 좌표)이 있으면 그 곳에 가장 가까운 자리 - 둘이 쓰는 소파·침대는
   * 누른 쪽 자리. 그 자리를 다른 사람이 쓰거나 그리 가고 있으면 Busy(다른 자리로 바꾸지 않는다), 자리가 없거나 갈 수 없으면 null.
   * at 이 없으면(키보드) 빈자리부터.
   */
  use: (itemId: string, at?: Pt) => Spot | Busy | null;
  /**
   * 물건 앞까지 걸어가서, 닿으면 then(켜고 끄기, 돌보기, 시트 열기). use 면 그 물건에 쓰는 자리 가운데 누른 곳(at)에 가까운 빈자리로
   * 간다(다른 사람이 쓰는 자리는 건너뛴다). 자리가 없으면 물건에 닿은 빈 칸으로: 앞쪽 칸을 먼저, 그다음 누른 곳에 가까운 칸,
   * 그다음 가까운 길. 다른 사람이 선 칸은 빼고, 그런 칸밖에 없으면 Busy. 이미 앞에 있으면 바로 한다. 그 사이에 다른 곳을 누르면
   * (계획이 바뀌면) then 은 하지 않는다. 갈 수 없으면 false.
   */
  go: (itemId: string, then?: () => void, use?: boolean, at?: Pt) => true | false | Busy;
  /** 몸짓: to 가 있으면 그 사람에게 다가가서 */
  emote: (e: Emote, to?: string) => void;
  /** 놀러 온 이웃들(우리 둥지) 또는 함께 놀러 와 있는 사람들(이웃 둥지) */
  guests: Guest[];
  /** 둘 중 지금 둥지에 들어와 있는 사람 */
  online: string[];
  /** 이 창이 열려 있는 동안 그 사람이 둥지를 나간 때(서버 시각). 보지 못했으면 null */
  leftAt: (id: string) => number | null;
}

export function useLife(home: HomeView | null, me: Me): Life | null {
  const live = useLive();
  const owner = Boolean(home?.owner);
  const stageRef = useRef<Stage | null>(null);
  const homeId = home?.id ?? "";

  const onMsg = useCallback((m: LiveMessage) => {
    const stage = stageRef.current;
    if (!stage) return;
    if (m.type === "hello" && typeof m.now === "number") {
      stage.offset = m.now - Date.now();
      for (const p of m.plans ?? []) stage.applyPlan(p);
    }
    if (m.type === "plan") stage.applyPlan(m.plan);
    if (m.type === "emote") stage.applyEmote(m);
  }, []);

  const visit = useVisit(home?.slug ?? "", Boolean(home) && !owner, onMsg);
  const send = owner ? live.send : visit.send;
  const guests = owner ? live.guests : visit.guests;
  const online = owner ? live.online : visit.online;

  // 방의 칸과 자리: 물건이 놓인 모양이 바뀔 때만 새로
  const roomSig = home ? JSON.stringify([home.size, home.items.filter((i) => i.place === "room").map((i) => [i.id, i.key, i.x, i.y, i.turn, i.wall])]) : "";
  const world = useMemo(() => {
    if (!home) return null;
    const placed = home.items.filter((i) => i.place === "room").map((i) => ({ id: i.id, key: i.key, x: i.x, y: i.y, turn: i.turn, wall: i.wall }));
    return buildWorld(home.size, placed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomSig]);
  const thirsty = useMemo(() => new Set((home?.items ?? []).filter((i) => i.plant?.thirsty).map((i) => i.id)), [home?.items]);

  if (home && world && (!stageRef.current || stageRef.current.homeId !== homeId)) {
    stageRef.current?.stop();
    stageRef.current = new Stage(homeId, world, thirsty);
  }
  const stage = stageRef.current;

  useEffect(() => {
    if (stage && world) stage.setWorld(world, thirsty);
  }, [stage, world, thirsty]);

  // 우리 둥지의 통로: 시계, 이어질 때 받은 계획, 오가는 계획·몸짓
  useEffect(() => {
    if (!stage || !owner) return;
    stage.offset = live.offset;
    for (const p of live.plans) stage.applyPlan(p);
    return live.on(onMsg);
  }, [stage, owner, live, onMsg]);

  // 방에 있는 사람들
  const now = Date.now();
  const specs = useMemo<ActorSpec[]>(() => {
    if (!home) return [];
    const list: ActorSpec[] = home.members.map((m) => ({
      id: m.id,
      name: m.name,
      look: m.look,
      guest: false,
      waiting: !online.includes(m.id) && now - m.seenAt > WAIT_AFTER,
      awake: online.includes(m.id),
      cond: careCond(m),
    }));
    for (const g of guests) {
      if (list.some((a) => a.id === g.id)) continue;
      list.push({ id: g.id, name: g.name, look: g.look, guest: true, waiting: false, home: g.home, slug: g.slug });
    }
    for (const p of home.pets ?? []) list.push({ id: `pet-${p.id}`, name: p.name, look: DEFAULT_LOOKS[0], guest: false, waiting: false, pet: { kind: p.kind, wear: p.wear } });
    return list;
    // 날마다 한 번이면 충분한 waiting 계산: now 는 일부러 뺐다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home?.members, home?.pets, guests, online]);

  useEffect(() => {
    if (!stage) return;
    stage.party = Boolean(home?.anniversary);
    stage.setActors(specs);
  }, [stage, specs, home?.anniversary]);

  useEffect(() => {
    if (!stage) return;
    stage.start();
    // 개발 화면에서만: 시험이 움직임을 들여다본다(e2e/life.mjs)
    if (import.meta.env.DEV) (window as unknown as { __stage?: Stage }).__stage = stage;
    return () => stage.stop();
  }, [stage]);

  const mine = stage && specs.some((s) => s.id === me.id) ? me.id : null;

  const sendPlan = useCallback((p: Plan | null) => {
    if (!p) return false;
    send({ type: "plan", plan: p });
    return true;
  }, [send]);

  // 걸어가는 중인 물건 일(닿으면 한다): 새로 시키면(바닥, 다른 물건) 앞의 것은 버린다
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(pending.current), []);

  /** 시킨 계획이 그대로이면 닿은 뒤에 then */
  const after = useCallback(
    (plan: Plan, then?: () => void) => {
      if (!stage || !mine || !then) return;
      const arrive = stage.arrivalOf(mine) ?? stage.now();
      pending.current = setTimeout(() => {
        if (stage.planAt(mine) === plan.at) then();
      }, Math.max(0, arrive - stage.now()) + 150);
    },
    [stage, mine],
  );

  /** 그 자리나 바닥 점을 다른 사람이 쓰거나 그리 가고 있으면 Busy */
  const busyAt = useCallback(
    (to: Spot | Pt): Busy | null => {
      if (!stage || !mine) return null;
      const who = stage.holder(to, mine);
      return who ? { busy: who, spot: "item" in to ? to : null, arrived: stage.arrived(who) } : null;
    },
    [stage, mine],
  );

  const walk = useCallback(
    (x: number, y: number, then?: () => void): true | false | Busy => {
      clearTimeout(pending.current);
      if (!stage || !mine) return false;
      // 바닥 칸(마름모)의 가운데로: 걷는 길도 칸을 따라서만 간다(src/life/path.ts)
      const n = stage.world.size;
      const gx = Math.min(n - 1, Math.max(0, Math.floor(x)));
      const gy = Math.min(n - 1, Math.max(0, Math.floor(y)));
      if (!stage.world.walkable(gx, gy)) return false;
      const to = { x: gx + 0.5, y: gy + 0.5 };
      const busy = busyAt(to);
      if (busy) return busy;
      const plan = stage.command(mine, to);
      if (!plan) return false;
      sendPlan(plan);
      after(plan, then);
      return true;
    },
    [stage, mine, sendPlan, after, busyAt],
  );

  /** 그 물건에서 이 창의 사람이 쓸 수 있는 자리들(누른 곳이 있으면 가까운 차례) */
  const spotsOf = useCallback(
    (itemId: string, at?: Pt) => {
      if (!stage) return [];
      const spots = stage.world.spots.filter((s) => s.item === itemId && (owner || !GUEST_SKIP.includes(s.act)));
      return at ? spotsNear(spots, at) : spots;
    },
    [stage, owner],
  );

  const use = useCallback(
    (itemId: string, at?: Pt): Spot | Busy | null => {
      clearTimeout(pending.current);
      if (!stage || !mine) return null;
      const spots = spotsOf(itemId, at);
      if (!spots.length) return null;
      // 누른 곳의 자리(누른 곳을 모르면 빈자리부터). 이미 그 자리에 있으면 그대로.
      const spot = at ? spots[0] : (spots.find((s) => !stage.holder(s, mine)) ?? spots[0]);
      // 이미 그 자리에 있으면 그대로 - 스스로 앉은 자리라도 이제 손으로 시킨 것으로(곧 다른 데로 가지 않게)
      const seat = stage.seatOf(mine);
      if (seat && seat.item === spot.item && seat.index === spot.index) {
        sendPlan(stage.command(mine, seat));
        return seat;
      }
      const busy = busyAt(spot);
      if (busy) return busy;
      return sendPlan(stage.command(mine, spot)) ? spot : null;
    },
    [stage, mine, sendPlan, spotsOf, busyAt],
  );

  const go = useCallback(
    (itemId: string, then?: () => void, useSpot = false, at?: Pt): true | false | Busy => {
      clearTimeout(pending.current);
      if (!stage || !mine) {
        then?.();
        return true;
      }
      let plan: Plan | null = null;
      if (useSpot) {
        const spots = spotsOf(itemId, at);
        // 이미 그 물건의 자리(누른 곳이 있으면 누른 쪽 자리)에 있으면 바로 한다
        const seat = stage.seatOf(mine);
        if (seat && seat.item === itemId && (!at || (spots[0] && spots[0].index === seat.index))) {
          then?.();
          return true;
        }
        const spot = spots.find((s) => !stage.holder(s, mine));
        if (spot) plan = stage.command(mine, spot);
      }
      if (!plan) {
        // 물건에 한 변이 닿은 빈 칸: 다른 사람이 선 칸은 빼고, 앞쪽 칸을 먼저, 그다음 누른 곳에 가까운 칸, 그다음 가까운 길
        const start = stage.walkStart(mine);
        const cells = approachCells(stage.world, itemId);
        const open = cells.filter((c) => !stage.holder(c.at, mine));
        if (cells.length && !open.length) return busyAt(cells[0].at) ?? false;
        const near = (c: { at: Pt }) => (at ? Math.round(Math.hypot(c.at.x - at.x, c.at.y - at.y) * 4) : 0);
        const best = open
          .map((c) => ({ c, path: route(stage.world, start, c.at) }))
          .filter((x): x is { c: (typeof x)["c"]; path: NonNullable<(typeof x)["path"]> } => x.path !== null)
          .sort((a, b) => Number(b.c.front) - Number(a.c.front) || near(a.c) - near(b.c) || lengthOf(a.path) - lengthOf(b.path))[0];
        if (!best) return false;
        plan = stage.command(mine, { x: best.c.at.x, y: best.c.at.y, face: best.c.face });
      }
      if (!plan) return false;
      sendPlan(plan);
      after(plan, then);
      return true;
    },
    [stage, mine, sendPlan, after, spotsOf, busyAt],
  );

  const emote = useCallback(
    (e: Emote, to?: string) => {
      if (!stage || !mine) return;
      const fire = () => {
        const at = stage.now();
        stage.applyEmote({ from: mine, e, to, at });
        send({ type: "emote", e, ...(to ? { to } : {}) });
      };
      // 안기·하이파이브·상대 돌보기는 다가가서: 도착할 즈음 상대가 있을 자리 옆의 빈 곳으로
      if (to && (e === "hug" || e === "five" || CARE_EMOTES.has(e))) {
        const here = stage.positionOf(mine);
        const now = stage.now();
        const first = stage.futureOf(to, now);
        if (here && first) {
          const walkMs = (from: { x: number; y: number }, at: { x: number; y: number }) => {
            const path = route(stage.world, from, at);
            return path ? (lengthOf(path) / 1.5) * 1000 : null;
          };
          const guess = walkMs(here, first) ?? 0;
          const there = stage.futureOf(to, now + guess + 450) ?? first;
          if (Math.hypot(there.x - here.x, there.y - here.y) > 0.8) {
            // 상대 둘레의 네 방향(바닥 칸의 축) 가운데 걸을 수 있고 나에게 가까운 곳
            const around = Array.from({ length: 4 }, (_, k) => {
              const ang = (k * Math.PI) / 2;
              return { x: there.x + Math.cos(ang) * 0.62, y: there.y + Math.sin(ang) * 0.62 };
            })
              .filter((p) => p.x > 0.2 && p.y > 0.2 && p.x < stage.world.size - 0.2 && p.y < stage.world.size - 0.2 && stage.world.walkable(Math.floor(p.x), Math.floor(p.y)))
              .map((p) => ({ p, ms: walkMs(here, p) }))
              .filter((c): c is { p: { x: number; y: number }; ms: number } => c.ms !== null)
              .sort((a, b) => a.ms - b.ms);
            const best = around[0];
            const plan = best ? stage.command(mine, best.p, 30_000) : null;
            if (plan && best) {
              sendPlan(plan);
              const arrive = stage.arrivalOf(mine);
              setTimeout(fire, Math.max(0, (arrive ?? now + best.ms + 450) - stage.now()) + 120);
              return;
            }
          }
        }
      }
      fire();
    },
    [stage, mine, send, sendPlan],
  );

  const people = useMemo(() => {
    const out: Record<string, { label: string; tag?: string }> = {};
    for (const s of specs) {
      if (s.pet) out[s.id] = { label: `${s.name}(${s.pet.kind === "cat" ? "고양이" : "강아지"})` };
      else if (s.guest) out[s.id] = { label: `${s.name}(${s.home ?? "이웃"})`, tag: s.id === me.id ? "나" : s.name };
      else out[s.id] = { label: s.id === me.id ? `${s.name}(나)` : s.name };
    }
    return out;
  }, [specs, me.id]);

  // 둘 중 한 사람이 둥지를 나가는 것을 이 창에서 봤으면 그때를 적어 둔다(잠든 상대가 언제부터 자는지의 바닥).
  const leftRef = useRef(new Map<string, number>());
  const wasOnline = useRef<string[]>([]);
  useEffect(() => {
    const t = stageRef.current?.now() ?? Date.now();
    for (const id of wasOnline.current) if (!online.includes(id)) leftRef.current.set(id, t);
    for (const id of online) leftRef.current.delete(id);
    wasOnline.current = online;
  }, [online]);
  const leftAt = useCallback((id: string) => leftRef.current.get(id) ?? null, []);

  if (!stage) return null;
  return { stage, people, mine, walk, use, go, emote, guests, online, leftAt };
}

export { EMOTE_MS };

/** 견본 방(점검 화면 roomsheet.html): 통로 없이 둘이 스스로 지낸다. */
export function useDemoLife(home: HomeView) {
  const stage = useMemo(() => {
    const placed = home.items.filter((i) => i.place === "room").map((i) => ({ id: i.id, key: i.key, x: i.x, y: i.y, turn: i.turn, wall: i.wall }));
    const s = new Stage(home.id, buildWorld(home.size, placed), new Set());
    s.setActors([
      { id: "demo-a", name: "하늘", look: { char: "char_bear", hood: "hood_bear", color: "color_cream", hat: null, glasses: null, outfits: { ...DEFAULT_OUTFITS } }, guest: false, waiting: false },
      { id: "demo-b", name: "바다", look: { char: "char_rabbit", hood: "hood_cat", color: "color_mint", hat: "hat_beret", glasses: null, outfits: { ...DEFAULT_OUTFITS } }, guest: false, waiting: false },
    ]);
    return s;
  }, [home]);
  useEffect(() => {
    stage.start();
    return () => stage.stop();
  }, [stage]);
  return { stage, people: { "demo-a": { label: "견본 사람 하늘" }, "demo-b": { label: "견본 사람 바다" } } };
}
