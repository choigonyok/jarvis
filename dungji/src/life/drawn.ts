// 지금 화면의 사람 그림에 보이는 옷인가. 손으로 그린 캐릭터(기본)에는 캐릭터·색·상황복과, 그림이 있는 모자·망토·안경만 보인다.
// 보이지 않는 것은 옷장과 상점에 내놓지 않는다(사도 방에서 달라지는 것이 없다). 코드로 그린 사람(?chars=classic)에게는 다 보인다.

import { OUTFIT_FILLS, wearDef } from "../../shared/look";
import { DRAWN } from "./char";
import { hasWearArt } from "./sprite";

export function wearShown(key: string): boolean {
  if (!DRAWN) return true;
  const def = wearDef(key);
  if (!def) return false;
  if (def.slot === "char" || def.slot === "color") return true;
  if (def.slot === "outfit") return Boolean(OUTFIT_FILLS[key]);
  return hasWearArt(key);
}
