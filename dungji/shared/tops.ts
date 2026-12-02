// 가구 위에 올리는 소품. 윗면이 있는 가구(SURFACE_KEYS)의 칸마다 작은 소품(PROP_KEYS) 하나를 올린다.
// 윗면의 높이·넓이와 소품의 받침 크기는 그림에서 잰 값이다(shared/tops-data.ts, src/room/tops-measure.ts 가 잰다).
// 어느 소품이 어느 가구 위에 있는지는 따로 적지 않는다: 소품의 칸이 윗면 가구의 넓이 안에 있으면 그 위다
// (바닥 물건끼리는 겹치지 않으니 가구 넓이 안의 소품은 늘 그 가구 위에 있다). 그래서 지난 방 그림(집들이·연대기)도 그대로 그려진다.

/** 모형 바닥의 사각형 [x0, y0, x1, y1] */
export type Rect = [number, number, number, number];

/** 가구 윗면의 한 칸(돌리지 않은 가구 모형의 칸) */
export interface TopCell {
  x: number;
  y: number;
  /** 윗면 높이 */
  z: number;
  /** 그 칸에서 윗면이 덮은 사각형(가구 모형 좌표) */
  rect: Rect;
}

export interface Top {
  cells: TopCell[];
  /** 윗면 위에 그려 둔 큰 것(TV·모니터·거울·화분)의 바닥: 그 자리에는 소품을 두지 않는다 */
  busy?: Rect[];
  /** 윗면 위에 그려 둔 작은 장식(컵·귤·리모컨·책)의 바닥: 소품이 그 위에 오면 치운다(그리지 않는다) */
  loose?: Rect[];
}

/**
 * 윗면에 소품을 올리는 가구. 앉고 눕는 가구, 둘이 밥 먹는 식탁, 판이 장식으로 덮인 가구(체스 탁자·이불 덮은 탁자),
 * 물·불을 쓰는 가구(개수대·가스레인지), 동물 집은 뺀다. 끼니를 차리기도 하는 작은 원탁·좌식 밥상은 접시 자리를 비워 둔다.
 */
export const SURFACE_KEYS = [
  "desk",
  "bookshelf_low",
  "table_low",
  "table_round",
  "table_coffee",
  "table_side",
  "table_floor",
  "dresser",
  "cabinet_low",
  "drawer_tall",
  "shoe_rack",
  "vanity",
  "shelf_book",
  "bookcase_wide",
  "tv_stand",
  "desk_computer",
  "kitchen_counter",
  "island_bar",
  "microwave_cart",
  "fridge_mini",
  "fridge_big",
  "washer",
  "washer_dryer",
  "piano",
  "fireplace",
] as const;

/** 가구 위에 올리는 작은 소품(1×1). 돌봐야 하는 화분·어항과 큰 인형·동물 방석은 바닥에만 둔다. */
export const PROP_KEYS = [
  "candles",
  "lamp_mushroom",
  "lamp_moon",
  "lantern",
  "firefly_jar",
  "globe",
  "book_stack",
  "record_player",
  "snack_box",
  "plush_pile",
  "bonsai",
  "terrarium",
  "trophy",
  "pumpkin",
  "humidifier",
  "choco_fountain",
  "cake_stand",
  "vase_pampas",
  "gift_boxes",
] as const;

/** 위에 소품을 올린 가구를 넣어 두려 할 때(화면과 서버가 같은 말) */
export const ON_TOP_TEXT = "위에 올린 소품을 먼저 내려 주세요.";

/** 올린 소품의 꼭대기는 이 높이를 넘지 않는다(벽 높이 3.4 보다 조금 아래) */
export const CEILING = 3.2;
/** 소품의 받침이 윗면 가장자리를 이만큼까지는 넘어도 된다 */
export const EDGE_SLACK = 0.04;

export { TOPS, BASES } from "./tops-data";
