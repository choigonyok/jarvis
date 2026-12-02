// 밤·낮 테마. 콘솔(jarvis) 안에서는 콘솔 머리글의 테마 버튼이 고른 것을 따른다:
// 처음 열 때는 입장권 주소의 ?theme= 로, 그 뒤 바뀌면 콘솔이 보내는 말(postMessage)로.
// 혼자 열면 블라썸 설정에서 고른 것(자동·낮·밤, 이 기기에 남는다)을 따르고, 자동이면 기기의 설정을 따른다.
// 콘솔 안에서 고른 적 없으면 밤이다(콘솔과 같다). 첫 그림 전의 색은 index.html 의 짧은 스크립트가 같은 규칙으로 정한다.
// 우리 방 화면은 테마와 따로 시각의 판을 쓴다(data-phase: 새벽·낮·노을·밤, styles.css '우리 방의 하루 바탕'). 혼자 연 화면에서
// 낮·밤을 직접 고르면 방 화면도 그 테마를 따른다.

import { EMBEDDED, PARENTS } from "./embed";
import { phaseOf } from "./time";

type Theme = "dark" | "light";
const KEY = "dungji:theme";
/** 혼자 연 화면에서 고른 테마(이 기기). 없으면 자동. index.html 의 스크립트도 이 이름을 읽는다. */
const CHOICE = "dungji:theme-choice";
export type ThemeChoice = "auto" | Theme;

export function themeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(CHOICE);
    return isTheme(v) ? v : "auto";
  } catch {
    return "auto";
  }
}

let pickStandalone: (() => void) | null = null;

/** 혼자 연 화면의 테마를 고른다(바로 바뀐다). */
export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === "auto") localStorage.removeItem(CHOICE);
    else localStorage.setItem(CHOICE, choice);
  } catch {
    // 저장소를 못 쓰면 이번 화면에만 맞는다
  }
  pickStandalone?.();
  applyPhase();
}

/** 우리 방 화면의 시각(src/lib/time.ts 의 phaseOf). 테마를 직접 고른 혼자 연 화면에서는 두지 않는다. */
function applyPhase() {
  const root = document.documentElement;
  if (!EMBEDDED && themeChoice() !== "auto") delete root.dataset.phase;
  else root.dataset.phase = phaseOf(new Date());
}

type Bar = Record<Theme, string>;
const BAR: Bar = { dark: "#1f1814", light: "#f6e6da" };
/** 화면이 제 색을 가질 때(현관)의 주소창 색. 없으면 앱의 바탕색. */
let barOver: Bar | null = null;

function paintBar() {
  const theme: Theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", (barOver ?? BAR)[theme]));
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  paintBar();
}

/** 주소창(브라우저 위쪽 띠)의 색을 이 화면의 색으로 바꾼다. null 이면 앱의 바탕색으로 돌아간다. */
export function setBar(over: Bar | null) {
  barOver = over;
  paintBar();
}

function isTheme(v: unknown): v is Theme {
  return v === "dark" || v === "light";
}

function remember(theme: Theme) {
  try {
    sessionStorage.setItem(KEY, theme);
  } catch {
    // 저장소를 못 써도 이번 화면에는 맞는다
  }
}

export function initTheme() {
  const embedded = EMBEDDED;
  const params = new URLSearchParams(location.search);
  const given = params.get("theme");
  if (isTheme(given)) {
    remember(given);
    params.delete("theme");
    const rest = params.toString();
    history.replaceState(null, "", location.pathname + (rest ? `?${rest}` : "") + location.hash);
  }
  let saved: string | null = null;
  try {
    saved = sessionStorage.getItem(KEY);
  } catch {
    saved = null;
  }

  if (embedded) apply(isTheme(saved) ? saved : "dark");
  else {
    const light = matchMedia("(prefers-color-scheme: light)");
    pickStandalone = () => {
      const c = themeChoice();
      apply(c === "auto" ? (light.matches ? "light" : "dark") : c);
    };
    pickStandalone();
    light.addEventListener("change", () => pickStandalone?.());
  }

  applyPhase();
  // 시각이 바뀌는 때(5·7·17·19시)를 놓치지 않게 1분마다, 다시 볼 때마다
  setInterval(applyPhase, 60_000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") applyPhase();
  });

  window.addEventListener("message", (e) => {
    if (!PARENTS.test(e.origin)) return;
    const data = e.data as { type?: string; theme?: unknown } | null;
    if (data?.type === "dungji:theme" && isTheme(data.theme)) {
      remember(data.theme);
      apply(data.theme);
    }
  });
}
