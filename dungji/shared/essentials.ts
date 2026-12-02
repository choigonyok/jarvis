// 필수 가구: 둥지가 돌아가는 데 쓰는 가구는 방에 하나씩은 남아 있어야 한다. 그 종류의 마지막 하나는 넣어 둘 수 없다
// (넣어 둔 물건만 팔거나 보내므로 마지막 하나는 방을 떠나지 않는다). 서버(worker 의 넣어 두기)와 화면(꾸미기 줄)이 같이 쓴다.

import { foodOf } from "./meals";
import { hangsOf, holdsOf } from "./storage";

export type EssentialKind = "table" | "fridge" | "bed" | "box" | "closet";

export interface Essential {
  kind: EssentialKind;
  /** 말할 때 부르는 이름 */
  name: string;
  /** 무엇에 쓰나 */
  why: string;
  is: (key: string) => boolean;
}

/** 끼니를 차리는 식탁(돌봄의 밥그릇이 뜨는 곳과 같다, src/pages/care.tsx) */
export const MEAL_TABLES: readonly string[] = ["table_dining", "table_round", "table_floor"];
/** 누워 자는 자리가 있는 잠자리(src/life/spots.ts 의 sleep 자리) */
export const BEDS: readonly string[] = ["bed_wood", "bed_single", "futon"];

export const ESSENTIALS: readonly Essential[] = [
  { kind: "table", name: "식탁", why: "끼니마다 밥을 차려요", is: (k) => MEAL_TABLES.includes(k) },
  { kind: "fridge", name: "냉장고", why: "남은 밥과 도시락을 넣어 둬요", is: (k) => foodOf(k) > 0 },
  { kind: "bed", name: "침대", why: "둘이 잠을 자요", is: (k) => BEDS.includes(k) },
  { kind: "box", name: "수납 가구", why: "물건을 넣어 둬요", is: (k) => holdsOf(k) > 0 },
  { kind: "closet", name: "옷 가구", why: "옷을 걸어 둬요", is: (k) => hangsOf(k) > 0 },
];

/** 그 물건이 방에서 빠지면 방에 하나도 남지 않는 필수 가구의 종류(아니면 null) */
export function lastEssential(items: readonly { id: string; key: string; place: string }[], itemId: string): Essential | null {
  const item = items.find((i) => i.id === itemId);
  if (!item || item.place !== "room") return null;
  for (const e of ESSENTIALS) if (e.is(item.key) && !items.some((i) => i.id !== itemId && i.place === "room" && e.is(i.key))) return e;
  return null;
}

/** 받침이 있으면 '은', 없으면 '는' */
const topic = (w: string) => {
  const code = w.charCodeAt(w.length - 1);
  return w + (code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0 ? "은" : "는");
};

/** 마지막 하나를 넣어 두려 할 때의 말 */
export const lastEssentialText = (e: Essential) => `${topic(e.name)} 방에 하나는 있어야 해요. ${e.why}.`;
