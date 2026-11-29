// 방 안의 길 찾기: 칸 격자 위의 8방향 A*(모서리 끼어들기 없음)와, 몸이 지나갈 수 있으면 중간 점을 건너뛰는 펴기.

export interface Pt {
  x: number;
  y: number;
}

export interface WalkGrid {
  readonly size: number;
  walkable(x: number, y: number): boolean;
}

const SQRT2 = Math.SQRT2;
const NEIGHBORS: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
];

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

const octile = (dx: number, dy: number) => {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  return Math.max(ax, ay) + (SQRT2 - 1) * Math.min(ax, ay);
};

/** 칸 a 에서 칸 b 까지의 칸 경로. 시작 칸은 막혀 있어도 된다(가구에서 내려올 때). 길이 없으면 null. */
export function findCells(grid: WalkGrid, a: Pt, b: Pt): Pt[] | null {
  const n = grid.size;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n;
  if (!inside(a.x, a.y) || !inside(b.x, b.y) || !grid.walkable(b.x, b.y)) return null;
  const si = a.y * n + a.x;
  const gi = b.y * n + b.x;
  if (si === gi) return [{ x: a.x, y: a.y }];
  const g = new Float64Array(n * n).fill(Infinity);
  const from = new Int32Array(n * n).fill(-1);
  const closed = new Uint8Array(n * n);
  const open = new MinHeap();
  g[si] = 0;
  open.push(si, octile(b.x - a.x, b.y - a.y));
  while (open.size) {
    const cur = open.pop();
    if (cur === gi) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % n;
    const cy = (cur - cx) / n;
    for (const [dx, dy, cost] of NEIGHBORS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inside(nx, ny) || !grid.walkable(nx, ny)) continue;
      if (dx && dy && (!grid.walkable(cx + dx, cy) || !grid.walkable(cx, cy + dy))) continue;
      const ni = ny * n + nx;
      if (closed[ni]) continue;
      const ng = g[cur] + cost;
      if (ng >= g[ni]) continue;
      g[ni] = ng;
      from[ni] = cur;
      open.push(ni, ng + octile(b.x - nx, b.y - ny) * 1.001);
    }
  }
  if (from[gi] < 0) return null;
  const out: Pt[] = [];
  for (let i = gi; i !== -1; i = from[i]) {
    out.push({ x: i % n, y: Math.floor(i / n) });
    if (i === si) break;
  }
  return out.reverse();
}

/** 몸(반지름 r 칸)이 a 에서 b 까지 곧게 가도 걸을 수 있는 칸만 지나나 */
export function clear(grid: WalkGrid, a: Pt, b: Pt, r = 0.22) {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.1));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    for (const [ox, oy] of [
      [-r, -r],
      [r, -r],
      [-r, r],
      [r, r],
    ])
      if (!grid.walkable(Math.floor(x + ox), Math.floor(y + oy))) return false;
  }
  return true;
}

/**
 * 점 from 에서 점 to 까지 걷는 길(점들). from 칸에서 to 칸까지 칸 경로를 찾고, 칸 가운데를 이은 뒤 펴고,
 * 마지막에 to 그 자리로 간다. 길이 없으면 null.
 */
export function route(grid: WalkGrid, from: Pt, to: Pt): Pt[] | null {
  const a = { x: Math.floor(from.x), y: Math.floor(from.y) };
  const b = { x: Math.floor(to.x), y: Math.floor(to.y) };
  const cells = findCells(grid, a, b);
  if (!cells) return null;
  const pts: Pt[] = [from, ...cells.slice(1, -1).map((c) => ({ x: c.x + 0.5, y: c.y + 0.5 })), to];
  // 펴기: 지금 점에서 몸이 곧게 갈 수 있는 가장 먼 점으로
  const out: Pt[] = [from];
  let i = 0;
  while (i < pts.length - 1) {
    let far = i + 1;
    for (let j = pts.length - 1; j > i + 1; j--)
      if (clear(grid, pts[i], pts[j])) {
        far = j;
        break;
      }
    out.push(pts[far]);
    i = far;
  }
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
