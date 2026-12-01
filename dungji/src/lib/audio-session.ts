// 아이폰·아이패드·맥 사파리(16.4+)의 소리 종류(navigator.audioSession). 다른 브라우저에는 없어 아무것도 하지 않는다.
// 웹 오디오는 그냥 두면 '곁들이는 소리'(ambient)라 무음 모드에서 들리지 않는다. 배경 음악이 흐르는 동안만
// '음악 재생'(playback)으로 바꿔 무음 모드에서도 들리게 한다(src/lib/bgm.ts). 웹에는 무음 모드를 넘으면서 다른 앱의
// 음악과 섞이는 종류가 없어서, 블라썸 음악이 흐르면 다른 앱의 음악은 멈춘다.
// 음악 재생 종류로는 마이크를 함께 열 수 없으니, 통화는 마이크를 열기 직전에 기본(auto)으로 돌린다(src/lib/call.tsx).

type SessionNavigator = Navigator & { audioSession?: { type: string } };

export function audioSession(type: "playback" | "auto") {
  const s = typeof navigator === "undefined" ? undefined : (navigator as SessionNavigator).audioSession;
  if (!s || s.type === type) return;
  try {
    s.type = type;
  } catch {
    // 고를 수 없는 종류면 브라우저의 기본대로 둔다
  }
}
