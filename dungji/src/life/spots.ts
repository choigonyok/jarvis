// 방 안에서 사람이 무엇을 할 수 있나: 물건마다 앉고, 눕고, 먹고, 읽고, 보는 자리. 그리고 걸을 수 있는 칸.
//
// 자리는 돌리지 않은 물건의 모형 좌표로 적는다(src/room/model.tsx: x 는 오른쪽 아래, y 는 왼쪽 아래, 물건의 앞은 +y).
// 방에 놓인 물건의 돌린 정도(turn)대로 방 좌표로 옮긴다. 자리 안(inside)은 물건 위(의자, 침대)라서, 옆 칸(from)까지
// 걸어가 한 걸음 들어가 앉는다. 자리 밖은 그 점까지 걸어가 그 자리에 선다(책장 앞, 창가).

import { itemDef } from "../../shared/catalog";
import { footprint, type Placed } from "../../shared/rules";
import type { Bounds } from "../room/model";
import { drawnLie } from "../room/drawn";
import { turnDir, turnPoint, asTurn } from "../room/model";
import type { Bubble, Pose } from "./char";
import { spotForHead } from "./lie";
import type { Pt, WalkGrid } from "./path";

export type Activity =
  | "sleep"
  | "sit"
  | "eat"
  | "read"
  | "play"
  | "watch"
  | "look"
  | "water"
  | "dress"
  | "dance"
  | "pet"
  | "snack"
  | "cook"
  | "admire"
  | "stretch";

/** 모형 좌표의 자리 하나 */
interface SpotDef {
  act: Activity;
  pose: Pose;
  at: [number, number];
  /** 앉는 판의 높이(바닥 0) */
  z?: number;
  /** 보는 쪽(모형 좌표의 방향) */
  face: [number, number];
  /** 들어가기 전에 서는 점들(모형 좌표). 처음으로 걸을 수 있는 것을 쓴다. 없으면 at 에 바로 선다. */
  from?: [number, number][];
  /** 물건 위의 자리(의자, 침대): 그 물건 그림 사이에 끼워 그린다 */
  inside?: boolean;
  /** 앉거나 누운 사람 위로 다시 그릴 도형(모형 상자): 이불 */
  cover?: (b: Bounds) => boolean;
  /** 이불 속 몸의 둔덕 색 */
  lump?: string;
  bubble?: Bubble;
  /** 같은 물건의 짝 자리(소파 두 자리, 침대 두 자리) */
  pair?: number;
  /** 바닥에 앉는다(방석, 책 읽기) */
  floor?: boolean;
}

const F: [number, number] = [0, 1];
const B: [number, number] = [0, -1];
const front = (x: number, d: number, act: Activity, pose: Pose, bubble?: Bubble, dist = 0.42): SpotDef => ({ act, pose, at: [x, d + dist], face: B, bubble });
const seat = (x: number, y: number, z: number, from: [number, number][], pair?: number, face: [number, number] = F): SpotDef => ({
  act: "sit",
  pose: "sit",
  at: [x, y],
  z,
  face,
  from,
  inside: true,
  pair,
});

const SPOTS: Record<string, SpotDef[]> = {
  // 손으로 그린 침대(src/room/drawn.tsx): 누운 자리와 자세는 그림에 그려 둔 곰에 맞춘다(buildWorld). 이불도 그림이 덮는다.
  bed_wood: [
    { act: "sleep", pose: "sleep", at: [0.59, 0.75], z: 0.71, face: F, from: [[-0.5, 1.3], [0.5, 2.5]], inside: true, bubble: "zz", pair: 1 },
    { act: "sleep", pose: "sleep", at: [1.41, 0.69], z: 0.71, face: F, from: [[2.5, 1.3], [1.5, 2.5]], inside: true, bubble: "zz", pair: 0 },
  ],
  bed_single: [{ act: "sleep", pose: "sleep", at: [0.5, 0.42], z: 0.46, face: F, from: [[-0.5, 1], [1.5, 1], [0.5, 2.5]], inside: true, cover: (b) => b[2] >= 0.28 && b[1] >= 0.7, lump: "#E7B74A", bubble: "zz" }],
  futon: [
    { act: "sleep", pose: "sleep", at: [0.56, 0.3], z: 0.14, face: F, from: [[-0.5, 1], [0.5, 2.5]], inside: true, cover: (b) => b[1] >= 0.8, lump: "#EBA39B", bubble: "zz", pair: 1 },
    { act: "sleep", pose: "sleep", at: [1.44, 0.3], z: 0.14, face: F, from: [[2.5, 1], [1.5, 2.5]], inside: true, cover: (b) => b[1] >= 0.8, lump: "#EBA39B", bubble: "zz", pair: 0 },
  ],
  sofa_two: [seat(0.6, 0.64, 0.44, [[0.6, 1.5]], 1), seat(1.4, 0.64, 0.44, [[1.4, 1.5]], 0)],
  sofa_corner: [seat(1.4, 0.64, 0.44, [[1.4, 1.5]], 1), seat(0.64, 1.4, 0.44, [[1.5, 1.4]], 0, [1, 0])],
  armchair: [seat(0.5, 0.62, 0.45, [[0.5, 1.5]])],
  beanbag: [{ ...seat(0.5, 0.56, 0.24, [[0.5, 1.5]]) }],
  rocking_chair: [seat(0.5, 0.52, 0.46, [[0.5, 1.5]])],
  stool: [seat(0.5, 0.5, 0.5, [[0.5, 1.5], [-0.5, 0.5], [1.5, 0.5], [0.5, -0.5]])],
  bench: [seat(0.6, 0.48, 0.49, [[0.6, 1.5]], 1), seat(1.45, 0.48, 0.56, [[1.45, 1.5]], 0)],
  gaming_chair: [seat(0.5, 0.6, 0.5, [[0.5, 1.5]])],
  swing_chair: [seat(0.5, 0.56, 0.46, [[0.5, 1.5]])],
  chair_wood: [seat(0.5, 0.58, 0.66, [[0.5, 1.5], [-0.5, 0.5], [1.5, 0.5]])],
  cushion: [{ act: "sit", pose: "floor", at: [0.5, 0.52], z: 0.12, face: F, from: [[0.5, 1.5], [-0.5, 0.5], [1.5, 0.5]], inside: true, floor: true }],
  warm_table: [
    { act: "snack", pose: "eat", at: [0.7, 2.25], face: B, floor: true, pair: 1 },
    { act: "snack", pose: "eat", at: [1.3, 2.25], face: B, floor: true, pair: 0 },
    { act: "snack", pose: "eat", at: [2.25, 1.0], face: [-1, 0], floor: true },
  ],
  table_floor: [
    { act: "eat", pose: "eat", at: [0.6, 1.32], face: B, floor: true, pair: 1 },
    { act: "eat", pose: "eat", at: [1.4, 1.32], face: B, floor: true, pair: 0 },
  ],
  shelf_book: [{ act: "read", pose: "read", at: [0.5, 1.45], face: F, floor: true }],
  bookcase_wide: [{ act: "read", pose: "read", at: [0.7, 1.45], face: F, floor: true }, { act: "read", pose: "read", at: [1.35, 1.45], face: F, floor: true }],
  bookshelf_low: [{ act: "read", pose: "read", at: [1.0, 1.45], face: F, floor: true }],
  book_stack: [{ act: "read", pose: "read", at: [0.5, 1.45], face: F, floor: true }],
  tv_stand: [
    { act: "watch", pose: "floor", at: [0.65, 2.45], face: B, floor: true, pair: 1 },
    { act: "watch", pose: "floor", at: [1.35, 2.45], face: B, floor: true, pair: 0 },
  ],
  fridge_mini: [front(0.5, 1, "snack", "eat", "yum")],
  fridge_big: [front(1.0, 1, "snack", "eat", "yum")],
  coffee_station: [front(0.5, 1, "snack", "eat", "yum")],
  kitchen_counter: [front(1.0, 1, "cook", "play")],
  stove: [front(0.5, 1, "cook", "play")],
  sink: [front(0.5, 1, "cook", "play")],
  microwave_cart: [front(0.5, 1, "snack", "eat", "yum")],
  island_bar: [front(0.6, 1, "snack", "eat", "yum"), front(1.4, 1, "snack", "eat", "yum")],
  cake_stand: [front(0.5, 1, "snack", "eat", "yum")],
  piano: [front(1.0, 1, "play", "play", "note")],
  keyboard_synth: [front(1.0, 1, "play", "play", "note")],
  guitar_stand: [front(0.5, 1, "play", "play", "note")],
  easel: [front(0.5, 1, "play", "play")],
  record_player: [{ act: "dance", pose: "dance", at: [0.5, 1.65], face: F, bubble: "note" }],
  wardrobe: [front(0.5, 2, "dress", "dress", "star")],
  dresser: [front(1.0, 1, "dress", "dress", "star")],
  hanger_rack: [front(1.0, 1, "dress", "dress", "star")],
  coat_rack: [front(0.5, 1, "dress", "dress", "star")],
  drawer_tall: [front(0.5, 1, "dress", "dress", "star")],
  vanity: [front(0.5, 1, "dress", "dress", "star")],
  cat_tower: [front(0.5, 1, "pet", "hug", "heart")],
  cat_bed: [front(0.5, 1, "pet", "hug", "heart")],
  dog_house: [front(0.5, 1, "pet", "hug", "heart")],
  teddy_big: [front(0.5, 1, "pet", "hug", "heart")],
  plush_pile: [front(0.5, 1, "pet", "hug", "heart")],
  telescope: [front(0.5, 1, "look", "look", "star")],
  globe: [front(0.5, 1, "look", "look")],
  punching_bag: [front(0.5, 1, "play", "five")],
  yoga_mat: [{ act: "stretch", pose: "happy", at: [0.5, 1.0], face: F }],
  tent: [{ act: "sit", pose: "floor", at: [1.0, 2.35], face: F, floor: true }],
  mailbox: [front(0.5, 1, "look", "look")],
  balloons: [front(0.5, 1, "admire", "happy", "heart")],
  memory_tree: [front(0.5, 1, "admire", "look", "heart")],
  xmas_tree: [front(0.5, 1, "admire", "happy", "star")],
  vase_pampas: [front(0.5, 1, "admire", "look")],
  tree_fig: [front(0.5, 1, "admire", "look")],
  bonsai: [front(0.5, 1, "admire", "look")],
  terrarium: [front(0.5, 1, "admire", "look")],
  gift_boxes: [front(0.5, 1, "admire", "happy", "heart")],
  tank_small: [front(0.5, 1, "look", "look", "heart")],
  tank_big: [front(1.0, 1, "look", "look", "heart")],
};

/** 화분은 앞에서 물을 준다(앞이 막혔으면 옆에서) */
const PLANT_SPOT: SpotDef = { act: "water", pose: "water", at: [0.5, 1.38], face: B, from: [[0.5, 1.5], [-0.5, 0.5], [1.5, 0.5]] };

/** 벽 장식 앞의 자리: 벽에서 d 만큼 떨어져, 장식을 따라 u(0~1) 쯤 */
interface WallSpotDef {
  act: Activity;
  pose: Pose;
  d: number;
  u: number[];
  bubble?: Bubble;
  floor?: boolean;
}

const WALL_SPOTS: Record<string, WallSpotDef> = {
  wall_window: { act: "look", pose: "look", d: 0.62, u: [0.3, 0.7] },
  wall_round_window: { act: "look", pose: "look", d: 0.62, u: [0.5] },
  wall_window_tall: { act: "look", pose: "look", d: 0.62, u: [0.2, 0.5, 0.8] },
  wall_window_wide: { act: "look", pose: "look", d: 0.62, u: [0.14, 0.38, 0.62, 0.86] },
  wall_photo: { act: "admire", pose: "look", d: 0.62, u: [0.5], bubble: "heart" },
  wall_frames: { act: "admire", pose: "look", d: 0.62, u: [0.5], bubble: "heart" },
  wall_frame: { act: "admire", pose: "look", d: 0.62, u: [0.5] },
  wall_polaroid: { act: "admire", pose: "look", d: 0.62, u: [0.5], bubble: "heart" },
  wall_mirror: { act: "admire", pose: "happy", d: 0.62, u: [0.5], bubble: "star" },
  wall_tv: { act: "watch", pose: "floor", d: 2.4, u: [0.32, 0.68], floor: true },
  wall_dartboard: { act: "play", pose: "five", d: 1.5, u: [0.5] },
  wall_map: { act: "look", pose: "look", d: 0.62, u: [0.5] },
  wall_corkboard: { act: "look", pose: "look", d: 0.62, u: [0.5] },
  wall_calendar: { act: "look", pose: "look", d: 0.62, u: [0.5] },
};

/** 앞에 탁자가 있는 의자는 밥을 먹는 자리, 책상 앞이면 책을 읽는 자리다. */
const TABLES: Record<string, Activity> = {
  table_dining: "eat",
  table_low: "eat",
  table_round: "eat",
  table_coffee: "eat",
  table_side: "eat",
  table_floor: "eat",
  island_bar: "eat",
  warm_table: "eat",
  desk: "read",
  desk_computer: "play",
  chess_table: "play",
};

/** 방 좌표의 자리 하나 */
export interface Spot {
  item: string;
  key: string;
  index: number;
  act: Activity;
  pose: Pose;
  at: Pt;
  z: number;
  /** 보는 방향(바닥 위 각도) */
  face: number;
  /** 들어가기 전에 서는 점(자리 밖이면 at) */
  from: Pt;
  inside: boolean;
  floor: boolean;
  bubble?: Bubble;
  pair?: number;
  /** 물건의 돌린 정도와 모형 좌표의 자리·덮개(그림을 나눌 때) */
  turn: number;
  model: { at: [number, number]; z: number; sleep: boolean };
  cover?: (b: Bounds) => boolean;
  lump?: string;
  /** 누운 그림의 기울기(도, src/life/sprite.tsx 의 LIE_TILT 와 같은 뜻): 손으로 그린 침대가 그림대로 정한 자세 */
  tilt?: number;
}

export interface World extends WalkGrid {
  size: number;
  items: Placed[];
  spots: Spot[];
  /** 그 칸을 덮은 물건(걸을 수 없는 칸) */
  owner: (x: number, y: number) => string | null;
}

/** 방의 물건들로 걸을 수 있는 칸과 자리들을 만든다. */
export function buildWorld(size: number, items: Placed[]): World {
  const cell = new Array<string | null>(size * size).fill(null);
  for (const p of items) {
    const def = itemDef(p.key);
    if (!def || def.kind === "wall" || def.under) continue;
    const { w, d } = footprint(def, p.turn);
    for (let i = 0; i < w; i++)
      for (let j = 0; j < d; j++) {
        const x = p.x + i;
        const y = p.y + j;
        if (x >= 0 && y >= 0 && x < size && y < size) cell[y * size + x] = p.id;
      }
  }
  const owner = (x: number, y: number) => (x >= 0 && y >= 0 && x < size && y < size ? cell[y * size + x] : "wall");
  const walkable = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size && cell[y * size + x] === null;
  const inRoom = (p: Pt) => p.x > 0.15 && p.y > 0.15 && p.x < size - 0.15 && p.y < size - 0.15;
  const standable = (p: Pt) => inRoom(p) && walkable(Math.floor(p.x), Math.floor(p.y));

  const spots: Spot[] = [];
  for (const p of items) {
    const def = itemDef(p.key);
    if (!def) continue;
    if (def.kind === "wall") {
      const ws = WALL_SPOTS[p.key];
      if (!ws) continue;
      ws.u.forEach((u, k) => {
        const along = p.x + def.w * u;
        // 오른쪽 벽(y = 0)은 x 를 따라, 왼쪽 벽(x = 0)은 먼 끝(y = size)에서 안쪽으로
        const at = p.wall === "left" ? { x: ws.d, y: size - along } : { x: along, y: ws.d };
        if (!standable(at)) return;
        spots.push({
          item: p.id,
          key: p.key,
          index: k,
          act: ws.act,
          pose: ws.pose,
          at,
          z: 0,
          face: p.wall === "left" ? (ws.floor ? 0 : Math.PI) : ws.floor ? Math.PI / 2 : -Math.PI / 2,
          from: at,
          inside: false,
          floor: Boolean(ws.floor),
          bubble: ws.bubble,
          pair: ws.u.length === 2 ? 1 - k : undefined,
          turn: 0,
          model: { at: [0, 0], z: 0, sleep: false },
        });
      });
      // 벽걸이 TV 는 등을 벽에 두고 앉지 않는다: 벽을 본다.
      if (p.key === "wall_tv")
        for (const s of spots) if (s.item === p.id) s.face = p.wall === "left" ? Math.PI : -Math.PI / 2;
      continue;
    }
    const defs = def.kind === "plant" ? [PLANT_SPOT] : (SPOTS[p.key] ?? []);
    const turn = asTurn(p.turn);
    const toRoom = (m: [number, number]): Pt => {
      const [x, y] = turnPoint(turn, def.w, def.d, m[0], m[1]);
      return { x: p.x + x, y: p.y + y };
    };
    defs.forEach((sd, k) => {
      const [fx, fy] = turnDir(turn, sd.face[0], sd.face[1]);
      let face = Math.atan2(fy, fx);
      // 손으로 그린 침대: 머리 가운데가 그림에 그려 둔 곰의 머리에 오는 자리에, 그 곰의 자세로 눕는다(모형 x 로 어느 쪽 자리인지 가린다)
      const lie = sd.pose === "sleep" ? drawnLie(p.key, turn, sd.at[0] < def.w / 2 ? 0 : 1) : null;
      const fit = lie ? spotForHead(lie.head[0], lie.head[1], sd.z ?? 0, face) : null;
      const at = fit ? { x: p.x + fit.x, y: p.y + fit.y } : toRoom(sd.at);
      let act = sd.act;
      let pose = sd.pose;
      let from: Pt | null = null;
      if (sd.inside) {
        for (const m of sd.from ?? []) {
          const q = toRoom(m);
          if (standable(q)) {
            from = q;
            break;
          }
        }
        // 정한 쪽이 다 막혔으면 물건 둘레의 빈 칸 가운데 그 자리에 가장 가까운 곳에서 들어간다(좁은 방).
        if (!from) {
          const { w, d } = footprint(def, p.turn);
          let best: { q: Pt; dist: number } | null = null;
          for (let x = p.x - 1; x <= p.x + w; x++)
            for (let y = p.y - 1; y <= p.y + d; y++) {
              const ring = x === p.x - 1 || y === p.y - 1 || x === p.x + w || y === p.y + d;
              if (!ring || !walkable(x, y)) continue;
              const q = { x: x + 0.5, y: y + 0.5 };
              const dist = Math.hypot(q.x - at.x, q.y - at.y);
              if (!best || dist < best.dist) best = { q, dist };
            }
          from = best?.q ?? null;
        }
        if (!from) return;
        // 앞에 탁자가 있는 자리: 밥 먹기·책 읽기
        if (act === "sit") {
          const ahead = owner(Math.floor(at.x + fx * 0.95), Math.floor(at.y + fy * 0.95));
          const table = ahead ? items.find((i) => i.id === ahead) : undefined;
          const use = table ? TABLES[table.key] : undefined;
          if (use) {
            act = use;
            pose = use === "eat" ? "eat" : use === "read" ? "read" : "play";
          }
        }
      } else if (def.kind === "plant") {
        // 화분: 앞·옆 가운데 설 수 있는 곳에서 화분을 본다.
        for (const m of sd.from ?? []) {
          const q = toRoom(m);
          if (standable(q)) {
            from = { x: Math.floor(q.x) + 0.5, y: Math.floor(q.y) + 0.5 };
            const c = toRoom([0.5, 0.5]);
            const dx = c.x - from.x;
            const dy = c.y - from.y;
            const len = Math.hypot(dx, dy) || 1;
            from = { x: c.x - (dx / len) * 0.78, y: c.y - (dy / len) * 0.78 };
            face = Math.atan2(dy, dx);
            break;
          }
        }
        if (!from) return;
      } else {
        if (!standable(at)) return;
        from = at;
      }
      const stand = sd.inside ? at : from;
      spots.push({
        item: p.id,
        key: p.key,
        index: k,
        act,
        pose,
        at: stand,
        z: sd.z ?? 0,
        face,
        from,
        inside: Boolean(sd.inside),
        floor: Boolean(sd.floor),
        bubble: sd.bubble,
        pair: sd.pair,
        turn,
        model: { at: sd.at, z: sd.z ?? 0, sleep: sd.pose === "sleep" },
        cover: sd.cover,
        lump: sd.lump,
        ...(lie ? { tilt: lie.tilt } : {}),
      });
    });
  }
  return { size, items, spots, owner, walkable };
}

/** 물건 앞에 서는 칸 하나: 칸 가운데, 그 물건을 보는 쪽, 물건의 앞쪽 칸인가 */
export interface Approach {
  at: Pt;
  face: number;
  front: boolean;
}

/**
 * 물건 앞에 설 수 있는 칸들(물건을 누르면 내 사람이 여기까지 걸어간 뒤에 켜고 끄거나 돌본다): 바닥 물건은 물건에 한 변이
 * 닿은 빈 칸들(앞쪽 칸은 front), 벽 장식은 그 장식 앞의 바닥 칸들. 어느 칸이 가까운지는 부르는 쪽이 길을 재서 고른다.
 */
export function approachCells(world: World, itemId: string): Approach[] {
  const p = world.items.find((i) => i.id === itemId);
  const def = p ? itemDef(p.key) : undefined;
  if (!p || !def) return [];
  const n = world.size;
  const out: Approach[] = [];
  if (def.kind === "wall") {
    // 오른쪽 벽(y = 0)은 x 를 따라, 왼쪽 벽(x = 0)은 먼 끝(y = n)에서 안쪽으로(buildWorld 의 벽 자리와 같은 좌표)
    for (let i = 0; i < def.w; i++) {
      const c = p.wall === "left" ? { x: 0, y: n - p.x - 1 - i } : { x: p.x + i, y: 0 };
      if (world.walkable(c.x, c.y)) out.push({ at: { x: c.x + 0.5, y: c.y + 0.5 }, face: p.wall === "left" ? Math.PI : -Math.PI / 2, front: true });
    }
    return out;
  }
  const { w, d } = footprint(def, p.turn);
  const [fx, fy] = turnDir(asTurn(p.turn), 0, 1);
  for (let x = p.x - 1; x <= p.x + w; x++)
    for (let y = p.y - 1; y <= p.y + d; y++) {
      const inX = x >= p.x && x < p.x + w;
      const inY = y >= p.y && y < p.y + d;
      // 물건 칸이나 모서리 칸은 아니다: 한 변이 물건에 닿은 칸만
      if (inX === inY || !world.walkable(x, y)) continue;
      const face = !inX ? (x < p.x ? 0 : Math.PI) : y < p.y ? Math.PI / 2 : -Math.PI / 2;
      const front = (fx > 0.5 && x === p.x + w) || (fx < -0.5 && x === p.x - 1) || (fy > 0.5 && y === p.y + d) || (fy < -0.5 && y === p.y - 1);
      out.push({ at: { x: x + 0.5, y: y + 0.5 }, face, front });
    }
  return out;
}

/** 자리에 앉거나 누운 사람의 모형 상자(그 물건 그림을 나눌 때) */
export function occupantBounds(s: Spot): Bounds {
  const [x, y] = s.model.at;
  const z = s.model.z;
  if (s.model.sleep) return [x - 0.3, y - 0.3, z, x + 0.3, y + 1.4, z + 0.3];
  return [x - 0.2, y - 0.2, z, x + 0.2, y + 0.2, z + 0.95];
}

export const spotKey = (s: { item: string; index: number }) => `${s.item}:${s.index}`;
