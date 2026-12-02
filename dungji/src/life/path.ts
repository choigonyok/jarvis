// 방 안의 길 찾기: 바닥 칸(마름모)을 따라서만 걷는다. 칸 격자 위의 네 방향 A*(같은 길이면 덜 꺾는 길)로 칸 가운데를 잇고,
// 처음과 끝은 그 점과 칸 가운데 사이를 칸의 두 축을 따라 ㄱ자로 잇는다(일어난 자리, 물건 앞에 서는 점).

export interface Pt {
  x: number;
  y: number;
}

export interface WalkGrid {
  readonly size: number;
  walkable(x: number, y: number): boolean;
}

/** 칸의 두 축(화면에서는 마름모의 네 변 방향): +x, −x, +y, −y */
const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
/** 꺾을 때마다 더하는 아주 작은 값: 길이가 같은 길 가운데 꺾는 수가 적은 길(계단처럼 지그재그로 걷지 않게) */
const TURN = 0.001;
/** 시작(아직 한 걸음도 걷지 않음)의 방향 칸 */
const NONE = 4;
/** 옮긴 가구에 둘러싸여 이만큼(칸) 안에 갇힌 사람은 가구를 넘어 빠져나온다 */
const TRAPPED = 3;
/** 빠져나올 때 가구 칸 하나를 넘는 값(가장 적게 넘는 길) */
const CLIMB = 8;

class MinHeap {
  private readonly items: number[] = [];
  private readonly prio: number[] = [];

  get size() {
    return this.items.length;
  }

  push(item: number, p: number) {
    this.items.push(item);
    this.prio.push(p);
    let i = this.items.length - 1;
    while (i > 0) {
      const q = (i - 1) >> 1;
      if (this.prio[q] <= this.prio[i]) break;
      this.swap(i, q);
      i = q;
    }
  }

  pop() {
    const top = this.items[0];
    const li = this.items.pop()!;
    const lp = this.prio.pop()!;
    if (this.items.length) {
      this.items[0] = li;
      this.prio[0] = lp;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.items.length && this.prio[l] < this.prio[m]) m = l;
        if (r < this.items.length && this.prio[r] < this.prio[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }

  private swap(a: number, b: number) {
    [this.items[a], this.items[b]] = [this.items[b], this.items[a]];
    [this.prio[a], this.prio[b]] = [this.prio[b], this.prio[a]];
  }
}

/** 칸 a 에서 걸어서 닿는 빈 칸 수(cap 까지만 센다): 가구에 갇혔는지 볼 때 */
function reach(grid: WalkGrid, a: Pt, cap: number) {
  const n = grid.size;
  const seen = new Set<number>([a.y * n + a.x]);
  const queue = [a];
  let count = 0;
  while (queue.length && count < cap) {
    const c = queue.shift()!;
    count++;
    for (const [dx, dy] of DIRS) {
      const x = c.x + dx;
      const y = c.y + dy;
      if (x < 0 || y < 0 || x >= n || y >= n || seen.has(y * n + x) || !grid.walkable(x, y)) continue;
      seen.add(y * n + x);
      queue.push({ x, y });
    }
  }
  return count;
}

/**
 * 칸 a 에서 칸 b 까지의 칸 경로(네 방향). 시작 칸은 막혀 있어도 된다(가구에서 내려올 때). 길이 없으면 null.
 * climb 이면 가구 칸도 지나가되 하나에 CLIMB 만큼 들어 가장 적게 넘는 길을 고른다(갇힌 사람이 빠져나올 때).
 */
export function findCells(grid: WalkGrid, a: Pt, b: Pt, climb = false): Pt[] | null {
  const n = grid.size;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n;
  if (!inside(a.x, a.y) || !inside(b.x, b.y) || !grid.walkable(b.x, b.y)) return null;
  const si = a.y * n + a.x;
  const gi = b.y * n + b.x;
  if (si === gi) return [{ x: a.x, y: a.y }];
  // 상태 = 칸 × 들어온 방향(꺾는 값을 세려고)
  const g = new Float64Array(n * n * 5).fill(Infinity);
  const from = new Int32Array(n * n * 5).fill(-1);
  const closed = new Uint8Array(n * n * 5);
  const open = new MinHeap();
  const start = si * 5 + NONE;
  const h = (x: number, y: number) => Math.abs(b.x - x) + Math.abs(b.y - y);
  g[start] = 0;
  open.push(start, h(a.x, a.y));
  let goal = -1;
  while (open.size) {
    const cur = open.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cell = Math.floor(cur / 5);
    const dir = cur % 5;
    if (cell === gi) {
      goal = cur;
      break;
    }
    const cx = cell % n;
    const cy = (cell - cx) / n;
    DIRS.forEach(([dx, dy], d) => {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inside(nx, ny)) return;
      const open1 = grid.walkable(nx, ny);
      if (!open1 && !climb) return;
      const ns = (ny * n + nx) * 5 + d;
      if (closed[ns]) return;
      const ng = g[cur] + 1 + (open1 ? 0 : CLIMB) + (dir !== NONE && dir !== d ? TURN : 0);
      if (ng >= g[ns]) return;
      g[ns] = ng;
      from[ns] = cur;
      open.push(ns, ng + h(nx, ny));
    });
  }
  if (goal < 0) return null;
  const out: Pt[] = [];
  for (let st = goal; st !== -1; st = from[st]) {
    const cell = Math.floor(st / 5);
    out.push({ x: cell % n, y: Math.floor(cell / n) });
  }
  return out.reverse();
}

/**
 * 점 from 에서 점 to 까지 걷는 길(점들): 바닥 칸을 따라서만, 칸의 두 축으로만 걷는다. from 칸에서 to 칸까지 네 방향 칸 경로를
 * 찾고, from 에서 첫 걸음의 줄로 들어가 칸 가운데를 따라가다, 마지막 걸음의 줄에서 to 로 ㄱ자로 들어간다. 길이 없으면 null.
 */
export function route(grid: WalkGrid, from: Pt, to: Pt): Pt[] | null {
  const a = { x: Math.floor(from.x), y: Math.floor(from.y) };
  const b = { x: Math.floor(to.x), y: Math.floor(to.y) };
  let cells = findCells(grid, a, b);
  // 옮긴 가구에 둘러싸여 갇힌 사람(몇 칸 안에서만 걸을 수 있다)은 가구를 가장 적게 넘어 빠져나온다. 갇히지 않았는데 길이
  // 없으면(가려는 곳이 가구에 막혔다) 없는 것이다.
  if (!cells && a.x >= 0 && a.y >= 0 && a.x < grid.size && a.y < grid.size && reach(grid, a, TRAPPED + 1) <= TRAPPED) cells = findCells(grid, a, b, true);
  if (!cells) return null;
  const out: Pt[] = [from];
  const add = (p: Pt) => {
    const last = out[out.length - 1];
    if (Math.abs(last.x - p.x) < 1e-9 && Math.abs(last.y - p.y) < 1e-9) return;
    // 같은 줄을 이어 가면 가운데 점은 뺀다
    const prev = out[out.length - 2];
    if (prev && ((Math.abs(prev.x - last.x) < 1e-9 && Math.abs(last.x - p.x) < 1e-9) || (Math.abs(prev.y - last.y) < 1e-9 && Math.abs(last.y - p.y) < 1e-9))) out[out.length - 1] = p;
    else out.push(p);
  };
  const mid = (c: Pt) => ({ x: c.x + 0.5, y: c.y + 0.5 });
  if (cells.length === 1) {
    add({ x: to.x, y: from.y });
    add(to);
    return out;
  }
  // 첫 걸음의 줄로(그 걸음이 x 쪽이면 칸 가운데의 y 로 먼저, y 쪽이면 x 로 먼저)
  const [c0, c1] = [mid(cells[0]), mid(cells[1])];
  add(c1.x !== c0.x ? { x: from.x, y: c0.y } : { x: c0.x, y: from.y });
  for (let i = 1; i < cells.length - 1; i++) add(mid(cells[i]));
  // 마지막 걸음의 줄을 따라 to 의 높이까지 가서, 다른 축으로 to 에
  const [cp, cb] = [mid(cells[cells.length - 2]), mid(cells[cells.length - 1])];
  add(cb.x !== cp.x ? { x: to.x, y: cb.y } : { x: cb.x, y: to.y });
  add(to);
  return out;
}

export const lengthOf = (pts: Pt[]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);

/** 길 위에서 d 만큼 간 자리와 그 방향(라디안) */
export function along(pts: Pt[], d: number): { p: Pt; dir: number; done: boolean } {
  let left = Math.max(0, d);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= seg || i === pts.length - 1) {
      const k = seg ? Math.min(1, left / seg) : 1;
      return { p: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, dir: Math.atan2(b.y - a.y, b.x - a.x), done: left >= seg && i === pts.length - 1 };
    }
    left -= seg;
  }
  const last = pts[pts.length - 1];
  return { p: last, dir: 0, done: true };
}
