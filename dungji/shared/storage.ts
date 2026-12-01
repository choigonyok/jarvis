// 넣어 두기와 옷 갈아입기는 방의 가구로 한다. 서버(worker)와 화면이 같은 규칙을 쓴다.
//  - 수납 가구(catalog 의 holds)는 칸 수만큼 물건을 안에 넣어 둔다. 넣어 둔 물건은 place = "storage" 이고 inside 가 그 가구다.
//  - 수납 가구 자체를 넣어 두거나 치우려면 안이 비어 있어야 한다.
//  - 옷은 옷장·옷걸이 스탠드·행거가 방에 있어야 갈아입는다.

import { itemDef } from "./catalog";

export interface Holdable {
  id: string;
  key: string;
  place: "room" | "storage";
  inside?: string | null;
}

/** 수납 가구의 칸 수(수납 가구가 아니면 0) */
export const holdsOf = (key: string) => itemDef(key)?.holds ?? 0;

/** 옷을 갈아입게 하는 가구 */
export const DRESSING: readonly string[] = ["wardrobe", "coat_rack", "hanger_rack"];
export const isDressing = (key: string) => DRESSING.includes(key);

/** 방에 옷을 갈아입을 가구가 있는가 */
export const canDress = (items: readonly Holdable[]) => items.some((i) => i.place === "room" && isDressing(i.key));

export interface Box {
  id: string;
  key: string;
  holds: number;
  used: number;
}

/** 방에 놓인 수납 가구마다 칸 수와 넣은 수(놓인 차례대로) */
export function boxesOf(items: readonly Holdable[]): Box[] {
  const used = new Map<string, number>();
  for (const i of items) if (i.place === "storage" && i.inside) used.set(i.inside, (used.get(i.inside) ?? 0) + 1);
  return items.filter((i) => i.place === "room" && holdsOf(i.key) > 0).map((i) => ({ id: i.id, key: i.key, holds: holdsOf(i.key), used: used.get(i.id) ?? 0 }));
}

/** 새로 들어오는 물건이 들어갈 수납 가구: 빈 칸이 가장 많은 것(빈 칸이 없으면 null) */
export function roomiest(items: readonly Holdable[], skip?: string): Box | null {
  let best: Box | null = null;
  for (const b of boxesOf(items)) if (b.id !== skip && b.used < b.holds && (!best || b.holds - b.used > best.holds - best.used)) best = b;
  return best;
}

/** 이 가구 안에 넣어 둔 물건 */
export const insideOf = <T extends Holdable>(items: readonly T[], boxId: string) => items.filter((i) => i.place === "storage" && i.inside === boxId);

/** 어느 수납 가구에도 들지 않은 넣어 둔 물건(가구가 방에서 빠졌을 때 남는 것) */
export function loose<T extends Holdable>(items: readonly T[]): T[] {
  const inRoom = new Set(items.filter((i) => i.place === "room").map((i) => i.id));
  return items.filter((i) => i.place === "storage" && !(i.inside && inRoom.has(i.inside)));
}
