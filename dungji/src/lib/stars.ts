// 별(돈으로 사는 재화)로 사는 것을 화면에 보일지.

import type { HomeView } from "../../shared/api";

/**
 * 별을 살 수 있거나(결제가 붙었다) 이미 별을 가진 사람에게만 별 값의 것을 보인다.
 * 둘 다 아니면 그 사람은 별을 얻을 길이 없어서, 별 지갑·별 물건·패스의 별 줄을 감춘다.
 */
export const starsShown = (home: Pick<HomeView, "payments" | "stars">) => Boolean(home.payments) || (home.stars ?? 0) > 0;

/** 내 별이 바뀌었다(충전을 마쳤다): 별을 그리는 곳(둥지의 별 칩, 별 판)이 다시 읽는다. */
const STARS_CHANGED = "dungji:stars";
export const starsChanged = () => window.dispatchEvent(new Event(STARS_CHANGED));
export function onStarsChanged(fn: () => void) {
  window.addEventListener(STARS_CHANGED, fn);
  return () => window.removeEventListener(STARS_CHANGED, fn);
}
