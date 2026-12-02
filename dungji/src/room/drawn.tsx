// 손으로 그린 가구: 사용자가 PSD 로 그린 그림(scripts/furniture-art.mjs 가 뽑은 public/furniture/<key>/)을 그대로 방에 놓는다.
// 그림은 캐릭터 그림과 같은 비율(그림 1px = SPRITE_PX)이라 누운·앉은 사람과 가구의 크기가 그린 그대로다.
// 앞모습(돌림 art.turn: 1 은 등이 왼쪽 위 벽 쪽 - 침대·의자·책상, 0 은 등이 오른쪽 위 벽 쪽 - 책장)과 뒷모습(그 + 2)을 그렸고,
// 나머지 두 돌림은 그 둘을 화면에서 좌우로 뒤집는다.
// 가구 격자 한 칸이 방 한 칸이라 침대·책상은 넓이(칸)를 꽉 채운다. 그린 바닥이 넓이보다 작으면(의자, 책장의 깊이) 너비는 가운데에
// 두고 깊이는 등 쪽 끝(모형 y = 0)에 붙인다(벽에 붙이면 머리판·책장 등이 벽에 닿는다). art.center 인 가구(의자·책상)는 깊이도 가운데에 둔다.
// 잠든 사람은 그림에 그려 둔 곰의 머리 가운데·각도 그대로 눕히고(src/life/spots.ts 가 자리를 drawnLie 에 맞춘다),
// 그 사람 몫의 이불 조각을 그 위에 덮는다. 의자에 앉은 사람 다음에는 뒷모습의 등받이 조각을 다시 그린다.
// 아무도 없으면 빈 가구만 그린다.

import type { ReactNode } from "react";
import { itemDef } from "../../shared/catalog";
import { CHAR_ART } from "../../shared/look";
import { SPRITE_PX } from "../life/sprite";
import bedWood from "./furniture/bed_wood";
import bookshelfLow from "./furniture/bookshelf_low";
import chairWood from "./furniture/chair_wood";
import desk from "./furniture/desk";
import { proj } from "./iso";
import { turnPoint, type Turn } from "./model";

/** PSD 상자 [x, y, 너비, 높이] */
type Box = [number, number, number, number];
type Pt = [number, number];
/** 그림에 그려 둔 누운 사람: 머리 가운데(PSD)와, 좌우로 뒤집은 누운 그림을 돌린 각도(도, 화면 시계 방향) */
interface Lying {
  head: Pt;
  rot: number;
}
interface View {
  /** 바닥 마름모의 위 꼭짓점(PSD): 그림을 놓는 기준점 */
  origin: Pt;
  /** 빈 가구 전체 */
  under: Box;
  /** 침대: 오른쪽 위(먼)·왼쪽 아래(가까운) 자리에 누운 사람을 덮는 조각 */
  r?: Box;
  l?: Box;
  /** 침대: 그 자리에 누운 사람이 이불을 들춰 드러나는 곳(시트). 그 사람이 누웠을 때만 그 사람 밑에 그린다 */
  underR?: Box;
  underL?: Box;
  /** 사람 다음에 그리는 조각(침대 뒷모습의 머리판 앞쪽, 의자 뒷모습의 등받이) */
  top?: Box;
  /** 침대: 그림에 그려 둔 두 사람의 누운 자리 */
  sleep?: { r: Lying; l: Lying };
  /** 누르는 윤곽(PSD) */
  outline: Pt[];
}
export interface DrawnArt {
  /** 그림 폴더(주소) */
  dir: string;
  /** 그린 바닥의 [너비, 깊이](칸, 모형 x·y) */
  size: [number, number];
  /** 앞모습 그림의 돌림(0·1). 뒷모습은 + 2 이고, 나머지 두 돌림은 화면에서 좌우로 뒤집는다. */
  turn: 0 | 1;
  /** 그린 바닥을 넓이의 가운데에 둔다(아니면 깊이는 등 쪽 모형 y = 0 에 붙인다) */
  center: boolean;
  front: View;
  back: View;
}

const ART: Record<string, DrawnArt> = { bed_wood: bedWood, bookshelf_low: bookshelfLow, chair_wood: chairWood, desk };

export const isDrawn = (key: string) => key in ART;
/** 손으로 그린 가구의 그림 자료(가구 윗면을 잴 때 - src/room/tops-measure.ts) */
export const drawnArtOf = (key: string): DrawnArt | undefined => ART[key];

/** 돌림마다: 쓰는 그림(앞·뒤), 좌우 뒤집기, 그림의 바닥 위 꼭짓점이 오는 화면 점(물건 원점 기준) */
function frame(key: string, turn: Turn) {
  const art = ART[key];
  const def = itemDef(key);
  if (!art || !def) return null;
  // 돌림 0·1 은 앞모습, 2·3 은 뒷모습(앞모습이 그 돌림의 반대 홀짝이면 좌우로 뒤집어 쓴다)
  const side = turn < 2 ? ("front" as const) : ("back" as const);
  const [aw, ad] = art.size;
  const ox = (def.w - aw) / 2;
  const oy = art.center ? (def.d - ad) / 2 : 0;
  const corners = [
    [ox, oy],
    [ox + aw, oy],
    [ox, oy + ad],
    [ox + aw, oy + ad],
  ].map(([x, y]) => turnPoint(turn, def.w, def.d, x, y));
  const [x0, y0] = [Math.min(...corners.map((c) => c[0])), Math.min(...corners.map((c) => c[1]))];
  const [x1, y1] = [Math.max(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[1]))];
  const at = proj(x0, y0);
  const flip = turn % 2 !== art.turn;
  const v = art[side];
  // 바닥 그림자: 코드로 그린 가구(src/room/model.tsx 의 Art.shadow)와 같은 색·같은 안쪽 들임
  const inset = 0.06;
  const shadow = [proj(x0 + inset, y0 + inset), proj(x1, y0 + inset), proj(x1, y1), proj(x0 + inset, y1)].map((p) => p.join(",")).join(" ");
  return {
    art,
    v,
    side,
    flip,
    shadow,
    /** PSD 점 → 화면 점(물건 원점 기준) */
    map: ([x, y]: Pt): Pt => [at[0] + (flip ? -1 : 1) * SPRITE_PX * (x - v.origin[0]), at[1] + SPRITE_PX * (y - v.origin[1])],
    transform: `translate(${at[0].toFixed(2)} ${at[1].toFixed(2)}) scale(${flip ? -SPRITE_PX : SPRITE_PX} ${SPRITE_PX}) translate(${-v.origin[0]} ${-v.origin[1]})`,
  };
}

/** 침대의 가까운 자리(화면 아래, 그림의 l): 돌림 1·2 는 모형의 왼쪽(x 가 작은 쪽), 돌림 0·3 은 오른쪽 */
const nearSide = (turn: Turn): 0 | 1 => (turn === 1 || turn === 2 ? 0 : 1);

function Layer({ dir, name, box }: { dir: string; name: string; box: Box }) {
  return <image href={`${dir}/${name}.webp?v=${CHAR_ART}`} x={box[0]} y={box[1]} width={box[2]} height={box[3]} pointerEvents="none" />;
}

type Frame = NonNullable<ReturnType<typeof frame>>;

/**
 * 빈 가구: 바닥 그림자, 누르는 윤곽(그림 화소가 아니라 이 윤곽을 누른다 - 그림 상자의 빈 곳이 뒤의 물건을 가리지 않게), 그림.
 * withTop 이면 앞 조각까지(아무도 눕지 않았을 때).
 */
function Empty({ f, withTop }: { f: Frame; withTop: boolean }) {
  return (
    <>
      <polygon points={f.shadow} fill="rgba(40,30,20,0.16)" pointerEvents="none" />
      <g transform={f.transform}>
        <polygon points={f.v.outline.map((p) => p.join(",")).join(" ")} fill="transparent" />
        <Layer dir={f.art.dir} name={`${f.side}-under`} box={f.v.under} />
        {withTop && f.v.top && <Layer dir={f.art.dir} name={`${f.side}-top`} box={f.v.top} />}
      </g>
    </>
  );
}

/** 바닥 물건 하나(아무도 눕지 않았을 때). 손으로 그린 가구가 아니면 null. */
export function drawnItem(key: string, turn: Turn): ReactNode | null {
  const f = frame(key, turn);
  return f ? <Empty f={f} withTop /> : null;
}

/**
 * 사람이 누운·앉은 가구: 빈 가구 → 먼 사람 → 그 이불 → 가까운 사람 → 그 이불 → 앞 조각(src/room/model.tsx 의 paintSplit 과 같은
 * 모양: order[k] 번째 사람을 parts[k] 다음에 그린다). 그 사람이 들춰 드러나는 조각(underR·underL)은 그 사람 바로 앞에.
 * 이불 조각이 없는 가구(의자)는 사람들 다음에 앞 조각(뒷모습의 등받이)만.
 * sides 는 사람마다 자리의 모형 x 쪽(0: 왼쪽, 1: 오른쪽).
 */
export function drawnSplit(key: string, turn: Turn, sides: (0 | 1)[]): { parts: ReactNode[][]; order: number[] } | null {
  const f = frame(key, turn);
  if (!f) return null;
  const { r, l, top } = f.v;
  const near = nearSide(turn);
  const order = r && l ? sides.map((_, i) => i).sort((a, b) => Number(sides[a] === near) - Number(sides[b] === near)) : sides.map((_, i) => i);
  const g = (k: string, node: ReactNode) => (
    <g key={k} transform={f.transform}>
      {node}
    </g>
  );
  const parts: ReactNode[][] = [[<Empty key="under" f={f} withTop={false} />]];
  order.forEach((i, k) => {
    const part: ReactNode[] = [];
    if (r && l) {
      const slot = sides[i] === near ? "l" : "r";
      const below = slot === "l" ? f.v.underL : f.v.underR;
      if (below) parts[k].push(g(`under-${slot}`, <Layer dir={f.art.dir} name={`${f.side}-under-${slot}`} box={below} />));
      part.push(g(slot, <Layer dir={f.art.dir} name={`${f.side}-${slot}`} box={slot === "l" ? l : r} />));
    }
    if (k === order.length - 1 && top) part.push(g("top", <Layer dir={f.art.dir} name={`${f.side}-top`} box={top} />));
    parts.push(part);
  });
  return { parts, order };
}

/**
 * 그 자리에 누운 사람의 머리 가운데(물건 원점 기준 화면 점)와 누운 그림 기울기(src/life/sprite.tsx 의 LIE_TILT 와 같은 뜻).
 * 그림의 곰은 뒤집은 누운 그림을 rot 만큼 돌린 것이라 기울기는 -rot 이다(좌우로 뒤집은 돌림에서는 그림도 뒤집혀 같은 값).
 */
export function drawnLie(key: string, turn: Turn, side: 0 | 1): { head: Pt; tilt: number } | null {
  const f = frame(key, turn);
  const lying = f?.v.sleep?.[side === nearSide(turn) ? "l" : "r"];
  if (!f || !lying) return null;
  return { head: f.map(lying.head), tilt: -lying.rot };
}

/** 그림이 차지하는 화면 상자 [x, y, 너비, 높이](물건 원점 기준): 작은 그림(src/room/Thumb.tsx)의 틀 */
export function drawnBounds(key: string, turn: Turn): [number, number, number, number] | null {
  const f = frame(key, turn);
  if (!f) return null;
  const boxes = [f.v.under, ...(f.v.top ? [f.v.top] : [])];
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y, w, h] of boxes)
    for (const p of [f.map([x, y]), f.map([x + w, y + h])]) {
      xs.push(p[0]);
      ys.push(p[1]);
    }
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0];
}

