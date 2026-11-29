// 방이 얼마나 예쁜가(예쁨, 0~100)와 그것으로 정하는 하루 용돈, 함께 놓으면 완성되는 세트.
// 서버가 용돈을 줄 때와 화면이 점수를 보여 줄 때 같은 계산을 쓴다.

import { itemDef } from "./catalog";
import { cleanliness, footprint } from "./rules";

export interface SetDef {
  key: string;
  name: string;
  items: string[];
  /** 처음 다 모아 방에 놓았을 때 한 번 받는 깃털 */
  reward: number;
}

export const SETS: SetDef[] = [
  { key: "set_bedroom", name: "원목 침실", items: ["bed_wood", "lamp_floor", "shelf_book", "rug_round"], reward: 80 },
  { key: "set_dining", name: "둘의 식탁", items: ["table_dining", "chair_wood", "fridge_mini", "vase_pampas"], reward: 80 },
  { key: "set_cafe", name: "카페 구석", items: ["coffee_station", "table_round", "stool", "wall_shelf"], reward: 80 },
  { key: "set_movie", name: "영화 보는 밤", items: ["tv_stand", "sofa_two", "table_coffee", "rug_stripe"], reward: 100 },
  { key: "set_green", name: "초록 정원", items: ["plant_monstera", "tree_fig", "bonsai", "wall_ivy", "terrarium"], reward: 100 },
  { key: "set_music", name: "음악실", items: ["piano", "guitar_stand", "record_player", "wall_records"], reward: 120 },
  { key: "set_camp", name: "방 안 캠핑", items: ["tent", "lantern", "firefly_jar"], reward: 80 },
  { key: "set_winter", name: "겨울 이불", items: ["warm_table", "heater", "snack_box", "cushion"], reward: 80 },
  { key: "set_pets", name: "동물 친구", items: ["cat_tower", "cat_bed", "dog_house"], reward: 80 },
  { key: "set_stars", name: "별 보는 방", items: ["telescope", "globe", "wall_map", "lamp_moon"], reward: 100 },
];

const SET_MAP = new Map(SETS.map((s) => [s.key, s]));
export const setDef = (key: string) => SET_MAP.get(key);

/** 방에 놓인 물건으로 다 모인 세트들 */
export function completeSets(keys: Iterable<string>): SetDef[] {
  const have = new Set(keys);
  return SETS.filter((s) => s.items.every((k) => have.has(k)));
}

export interface BeautyItem {
  key: string;
  x: number;
  y: number;
  turn: number;
  wall: "left" | "right" | null;
  plant?: { water: number; wilted: boolean };
}

export interface Beauty {
  score: number;
  /** 무엇으로 몇 점을 받았나(화면이 풀어서 보여 준다) */
  parts: { label: string; got: number; max: number }[];
}

/**
 * 예쁨: 여러 가지 물건(30), 알맞게 찬 바닥(15), 벽 장식(10), 러그(5), 싱싱한 화분(9), 불빛(6), 세트(15), 깨끗함(10).
 * 방이 넓으면 바닥을 채우기 어렵지만 놓을 자리도 많다: 찬 몫으로 견준다.
 */
export function beauty(items: BeautyItem[], size: number, dirt: number): Beauty {
  const kinds = new Set<string>();
  let covered = 0;
  let walls = 0;
  let rugs = 0;
  let plants = 0;
  let lights = 0;
  for (const i of items) {
    const def = itemDef(i.key);
    if (!def) continue;
    kinds.add(i.key);
    if (def.kind === "wall") walls++;
    else if (def.under) rugs++;
    else {
      const { w, d } = footprint(def, i.turn);
      covered += w * d;
    }
    if (def.kind === "plant" && i.plant && !i.plant.wilted && i.plant.water >= 30) plants++;
    if (def.glow) lights++;
  }
  const share = covered / (size * size);
  // 바닥의 30~55% 가 찼을 때 가장 좋다. 너무 비거나 꽉 차면 덜 받는다.
  const fill = share <= 0.3 ? share / 0.3 : share <= 0.55 ? 1 : Math.max(0, 1 - (share - 0.55) / 0.35);
  const sets = completeSets(kinds).length;
  const parts = [
    { label: "여러 가지 물건", got: Math.min(30, Math.round(kinds.size * 1.5)), max: 30 },
    { label: "알맞게 찬 바닥", got: Math.round(15 * fill), max: 15 },
    { label: "벽 장식", got: Math.min(10, Math.round(walls * 2.5)), max: 10 },
    { label: "러그", got: rugs ? 5 : 0, max: 5 },
    { label: "싱싱한 화분", got: Math.min(9, plants * 3), max: 9 },
    { label: "불빛", got: Math.min(6, lights * 3), max: 6 },
    { label: "다 모은 세트", got: Math.min(15, sets * 5), max: 15 },
    { label: "깨끗함", got: Math.round(cleanliness(dirt) / 10), max: 10 },
  ];
  return { score: parts.reduce((s, p) => s + p.got, 0), parts };
}

/** 하루 용돈: 그날 처음 둥지에 들어온 사람이 받는다(둥지에 하루 한 번). */
export const allowance = (score: number) => 10 + Math.floor(Math.max(0, Math.min(100, score)) / 4);
