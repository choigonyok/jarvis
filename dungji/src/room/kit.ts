// 물건 그림을 만드는 데 같이 쓰는 것: 색, 그리는 때의 사정(DrawCtx), 그림의 모양(Build, WallDraw).
// 바닥 물건은 Build 로 모형 좌표에 도형을 쌓고(src/room/model.tsx), 벽 장식은 WallDraw 로 벽 좌표에 그린다.

import type { Phase } from "../lib/time";
import type { ViewKind } from "./views";
import type { Engrave } from "../../shared/api";
import type { ReactNode } from "react";
import type { FishItem } from "../../shared/api";
import type { Sky } from "../../shared/places";
import type { PlantView } from "../../shared/rules";
import type { Art } from "./model";

export { Art, type P3 } from "./model";
export { mixHex, proj, shade } from "./iso";

export const C = {
  wood: "#C99A6B",
  woodLight: "#DDB98F",
  woodDark: "#93633F",
  linen: "#F3EFE7",
  white: "#FBFBF8",
  egg: "#8CCFC6",
  eggDeep: "#4FA79C",
  blush: "#EFA49B",
  straw: "#E7B74A",
  slate: "#5B6770",
  ink: "#2E3438",
  leaf: "#6E9E58",
  leafDark: "#4C7A3C",
  soil: "#6B4A33",
  sky: "#BFE0EE",
};

export interface DrawCtx {
  /** 그림 안의 clipPath 이름을 겹치지 않게 하는 물건 id */
  id: string;
  night: boolean;
  /** 불이 켜졌다: 밤이거나, 밤이 아니어도 불을 켠 장면(현관 그림) */
  lit?: boolean;
  now: Date;
  plant?: PlantView;
  tank?: { clarity: number; fish: FishItem[] };
  sky: string;
  /** 창밖 풍경(src/room/views.tsx)과 그 시각: 있으면 창유리에 하늘 대신 풍경을 그린다 */
  view?: ViewKind;
  phase?: Phase;
  /** 벽 장식이 걸린 벽(창밖 풍경을 화면에 똑바로 세울 때 벽의 기울기 방향) */
  wall?: "left" | "right";
  /** 창밖 날씨(둥지의 동네를 정했을 때) */
  weather?: Sky;
  /** 우편함: 새 방명록이나 선물이 와 있다 */
  flag?: boolean;
  /** 사진 액자: 넣은 사진의 주소(둘에게만). blur 면 사진이 있지만 손님이라 흐리게 가린다. */
  photo?: string;
  blur?: boolean;
  /** 기념일: 방이 잔치 차림이다 */
  party?: boolean;
  /** 새긴 글자·날짜(글자 네온, 기념일 달력, 트로피) */
  engrave?: Engrave;
  /**
   * 누르면 켜고 끄는 물건이 켜져 있다(shared/toggles.ts): 불이 켜지고, 화면이 밝고, 레코드가 돌고, 뚜껑이 열린다.
   * 불빛은 누른 적 없으면 밤에 켜져 있다. 상점 그림·꾸미기의 놓아 보기는 늘 꺼진 모습이다.
   */
  on?: boolean;
  /** 끼니를 차린 식탁(shared/meals.ts): 접시 k 에 음식이 있으면 k 번째 비트(둥지에 들어온 차례로 첫 사람 1, 둘째 사람 2) */
  meal?: number;
  /** 그 가운데 도시락이 오른 접시의 비트(냉장고에서 꺼내 차린 도시락: 밥공기 대신 도시락을 그린다) */
  box?: number;
}

/** 바닥 물건 하나의 그림: 돌리지 않은 방향의 모형 좌표에 도형을 쌓는다. */
export type Build = (a: Art, ctx: DrawCtx) => void;

/** 네 다리: (x0, y0)·(x1, y0)·(x0, y1)·(x1, y1) 에 굵기 t 의 기둥 */
export function legs(a: Art, x0: number, y0: number, x1: number, y1: number, h: number, c: string, t = 0.07) {
  for (const [x, y] of [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ])
    a.box({ x, y, w: t, d: t, h, c });
}

/**
 * 벽 장식 하나의 그림: 벽 좌표에서 u 는 벽을 따라(물건의 왼쪽 끝이 u), 세로는 벽 꼭대기 0 에서 아래로 3.4 까지.
 * 바닥에서 사람 눈높이쯤이 1.0~1.6 이다.
 */
export type WallDraw = (u: number, ctx: DrawCtx) => ReactNode;
