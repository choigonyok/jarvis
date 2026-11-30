// 켜져 있는 다른 계정 로그인(네이버, Google): 서버에 그 앱 정보가 있는 것. 첫 /api/me 가 알려 준다(app.tsx).

import type { Provider } from "../../shared/oauth";

let ready: readonly Provider[] = [];

export const oauthReady = () => ready;
export const setOauthReady = (list: readonly Provider[]) => {
  ready = list;
};

/** 서버가 돌아오며 주소에 붙인 표시(oauth=까닭, via=공급자)를 읽고 지운다. */
export function takeOauthMark(): { why: string; via: Provider | null } {
  const q = new URLSearchParams(location.search);
  const why = q.get("oauth") ?? "";
  const via = q.get("via");
  if (why) {
    q.delete("oauth");
    q.delete("via");
    history.replaceState(history.state, "", location.pathname + (q.size ? `?${q}` : ""));
  }
  return { why, via: via === "naver" || via === "google" ? via : null };
}
