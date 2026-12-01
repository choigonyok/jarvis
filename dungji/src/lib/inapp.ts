// 앱 안 브라우저(카카오톡·네이버 앱·인스타그램 같은 앱이 링크를 그 안에서 여는 화면)를 알아본다. 그 안에서는 Google 이 로그인을
// 막고(웹뷰 로그인 금지), 네이버로 들어가도 로그인이 그 앱 안에만 남는다. 현관은 바깥 브라우저로 넘기거나 그렇게 하라고 알린다.

export type InApp = { app: "kakaotalk" | "naver" | "other"; android: boolean };

/** 사용자 에이전트로 앱 안 브라우저인지 본다(아니면 null) */
export function inAppBrowser(ua: string): InApp | null {
  const android = /Android/i.test(ua);
  if (/KAKAOTALK/i.test(ua)) return { app: "kakaotalk", android };
  if (/NAVER\(inapp/i.test(ua)) return { app: "naver", android };
  if (/Instagram|FBAN|FBAV|FB_IAB|\bLine\/|DaumApps|everytimeApp|; wv\)/i.test(ua)) return { app: "other", android };
  return null;
}

/** 카카오톡이 그 주소를 기본 브라우저로 넘겨 여는 주소 */
export const kakaoOutside = (url: string) => `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;

/** 알림에 쓰는 앱 이름 */
export const inAppName = (a: InApp) => (a.app === "kakaotalk" ? "카카오톡" : a.app === "naver" ? "네이버 앱" : "이 앱");
