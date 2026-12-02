// 물건 뒤에 간 사람·동물의 실루엣: 방은 뒤에 있는 것부터 그려서, 그리는 차례에서 사람보다 뒤에 오는 물건이
// 그 사람을 가린다. 그 물건들의 그림 모양만큼만(mask) 사람의 몸을 옅은 실루엣으로 한 번 더 그리면, 가려진 몸만
// 물건 너머로 비치고 보이는 몸에는 겹치지 않는다(src/room/Room.tsx 의 실루엣 층).

import { CHAR_Z } from "../life/sprite";
import { proj, UH } from "./iso";

/** 화면 좌표의 범위: 왼쪽, 위, 오른쪽, 아래 */
export type Box = [number, number, number, number];
/** 화면 좌표의 점 */
export type Pt = [number, number];

/** 바닥 (x, y) 에서 넓이 (w, d), 높이 h 인 상자가 화면에서 차지하는 범위. z 는 상자 바닥의 높이(가구 위에 올린 소품). */
export function screenBox(x: number, y: number, w: number, d: number, h: number, pad = 0, z = 0): Box {
  const corners = [proj(x, y, z), proj(x + w, y, z), proj(x, y + d, z), proj(x + w, y + d, z)];
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  return [Math.min(...xs) - pad, Math.min(...ys) - h * UH - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
}

/** 같은 상자의 화면 윤곽(볼록한 육각형): 네모 범위의 빈 모서리까지 겹친다고 보지 않게 */
export function screenHull(x: number, y: number, w: number, d: number, h: number, z0 = 0): Pt[] {
  const pts: Pt[] = [];
  for (const [gx, gy] of [
    [x, y],
    [x + w, y],
    [x + w, y + d],
    [x, y + d],
  ])
    for (const z of [z0, z0 + h]) pts.push(proj(gx, gy, z));
  // 볼록 껍질(단조 사슬)
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

export const meets = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** 화면 범위(네모)가 볼록 다각형과 겹치나(분리축) */
export function touches(b: Box, poly: Pt[]): boolean {
  const rect: Pt[] = [
    [b[0], b[1]],
    [b[2], b[1]],
    [b[2], b[3]],
    [b[0], b[3]],
  ];
  const apart = (nx: number, ny: number) => {
    let p0 = Infinity;
    let p1 = -Infinity;
    let r0 = Infinity;
    let r1 = -Infinity;
    for (const [x, y] of poly) {
      const t = x * nx + y * ny;
      p0 = Math.min(p0, t);
      p1 = Math.max(p1, t);
    }
    for (const [x, y] of rect) {
      const t = x * nx + y * ny;
      r0 = Math.min(r0, t);
      r1 = Math.max(r1, t);
    }
    return p1 < r0 || r1 < p0;
  };
  if (apart(1, 0) || apart(0, 1)) return false;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    if (apart(by - ay, ax - bx)) return false;
  }
  return true;
}

/**
 * 사람이 서 있을 수 있는 화면 범위. 방은 사람이 반 칸을 넘어갈 때만 다시 그리니(src/life/stage.ts 의 layout)
 * 그 사이에 움직인 만큼 넉넉히 잡는다. 넉넉해서 더 든 물건은 프레임마다 다시 보고(bodyBox) 겹칠 때만 그린다.
 */
export const actorBox = (x: number, y: number): Box => {
  const r = 0.5 + 0.22 * CHAR_Z;
  return screenBox(x - r, y - r, r * 2, r * 2, 1.4 * CHAR_Z);
};

/**
 * 지금 몸이 차지하는 화면 범위(프레임마다): 서 있으면 키만큼, 누우면 몸이 눕는 만큼, 둘레에 그림이 물건의 상자 밖으로
 * 조금 나오는 만큼(열린 문, 잎) 더. 실루엣은 이 범위가 가린 물건의 윤곽과 겹칠 때만 그린다(느린 폰에서 헛된 층을 두지 않는다).
 */
export function bodyBox(v: { x: number; y: number; z: number; pose: string }): Box {
  const lying = v.pose === "sleep" || v.pose === "lie";
  const r = (lying ? 0.55 : 0.3) * CHAR_Z;
  return screenBox(v.x - r, v.y - r, r * 2, r * 2, v.z + (lying ? 0.66 : 1.29) * CHAR_Z, 8);
}

/** mask 를 칠하는 한 칸: 가린 물건의 그림 묶음(art, 남긴다) 또는 사람의 몸(actor, 뺀다) */
export type Paint = { art: string } | { actor: string };

/** 그리는 차례의 한 겹: 물건(그 그림 묶음의 id 들), 그 안에 끼워 그리는 앉은 사람, 또는 바닥에 선 사람 */
export interface Layer {
  /** 물건 그림 묶음의 id(앉은 사람 사이로 나뉜 물건은 조각마다) */
  ids: string[];
  box: Box;
  /** 화면 윤곽(볼록 다각형) */
  hull: Pt[];
  /** 바닥에 선 사람 */
  actor?: string;
  /** 이 물건 그림 사이에 앉거나 누운 사람 */
  sitters?: string[];
  /** 앉은 사람 사이로 나뉜 물건을 그리는 차례: 조각과 그 사이에 끼운 사람(없으면 ids 차례대로) */
  seq?: Paint[];
}

/**
 * 실루엣 하나: 누구(id)를, 어느 물건 그림(occ, 그 물건의 묶음 id 들)의 모양 안에서. hull 은 그 물건의 화면 윤곽.
 * paint 는 mask 를 칠하는 차례: 가린 물건 그림은 남기고, 그 조각 사이에 앉은 사람의 보이는 몸과 이 사람보다 앞에 그린
 * 사람의 몸은 뺀다 - 캐릭터끼리 겹친 곳에서 뒤 캐릭터의 실루엣이 앞 캐릭터 위로 비치지 않게.
 */
export interface Ghost {
  id: string;
  occ: string[];
  hull: Pt[];
  paint: Paint[];
}

/** 그 겹에서 그리는 사람들(그리는 차례대로) */
const drawnIn = (l: Layer): string[] => (l.actor ? [l.actor] : l.seq ? l.seq.flatMap((p) => ("actor" in p ? [p.actor] : [])) : (l.sitters ?? []));

/**
 * 겹마다 그 바로 다음에 그릴 실루엣: 그 겹(물건)보다 먼저 그린 사람 중 화면에서 겹칠 수 있는 사람들. 실루엣을 가린 물건
 * 바로 다음에 그려야 그보다 앞에 선 것(다른 물건, 사람)이 실루엣도 덮는다. 사람은 다른 사람을 가리지 않는다(실루엣을
 * 만들지 않는다). 다만 그 사람보다 나중에(앞에) 그리고 가린 물건보다는 먼저 그린 사람은, 그 몸이 있는 곳을 실루엣에서
 * 뺀다: 그 사람도 같은 물건에 가려 실루엣이 생기거나(옅은 실루엣 너머로 뒷사람이 비치면 안 된다), 그 물건 그림 사이에
 * 앉아 몸이 보인다.
 */
export function planGhosts(layers: Layer[], boxOf: (id: string) => Box | null): Ghost[][] {
  const after: Ghost[][] = layers.map(() => []);
  const order = layers.flatMap((l, at) => drawnIn(l).map((id) => ({ id, at })));
  order.forEach((me, n) => {
    const box = boxOf(me.id);
    if (!box) return;
    for (let j = me.at + 1; j < layers.length; j++) {
      const l = layers[j];
      if (l.actor || !l.ids.length || !meets(l.box, box)) continue;
      const front = order
        .slice(n + 1)
        .filter((o) => o.at < j)
        .filter((o) => {
          const b = boxOf(o.id);
          return b !== null && meets(b, box);
        })
        .map((o): Paint => ({ actor: o.id }));
      after[j].push({ id: me.id, occ: l.ids, hull: l.hull, paint: [...(l.seq ?? l.ids.map((art): Paint => ({ art }))), ...front] });
    }
  });
  return after;
}
