// 블라썸의 배경 음악: 블라썸 안(로그인한 뒤)에서 재즈 한 곡(1분)을 되풀이해 조용히 튼다. 현관에서는 틀지 않는다.
// 브라우저는 사람이 화면을 만지기 전에는 소리를 내지 못하게 하니, 첫 손짓(누르기·키)에 시작한다.
// 웹 오디오로 튼다: 이음새 없이 되풀이되고, 아이폰에서도 크기를 바꿀 수 있다(오디오 태그의 volume 은 아이폰에서 늘 1).
// 흐르는 동안만 아이폰의 소리 종류를 '음악 재생'으로 바꿔 무음 모드에서도 들린다(./audio-session).
// 화면이 안 보이거나(콘솔의 다른 칸에 가 있을 때도) 통화가 울리거나 이어져 있으면 멈춘다.
// 켜고 끄기와 크기는 이 기기에 남는다(설정의 '이 기기'). 처음에는 켜져 있다.

import { useEffect, useSyncExternalStore } from "react";
import { audioSession } from "./audio-session";
import { useCall } from "./call";
import { inSight, onSight } from "./embed";

const SRC = "/bgm/jazz-classical.m4a";
const ON_KEY = "dungji:bgm";
const LEVEL_KEY = "dungji:bgm-level";
/** 처음 크기(0~1). 실제 소리 크기는 이 값의 제곱이라 귀에 고르게 커진다. */
const LEVEL_DEFAULT = 0.5;
const FADE_IN = 1.2;
const FADE_OUT = 0.3;

export type BgmPrefs = { on: boolean; level: number };

function read(): BgmPrefs {
  try {
    const raw = localStorage.getItem(LEVEL_KEY);
    const n = Number(raw);
    return { on: localStorage.getItem(ON_KEY) !== "off", level: raw !== null && Number.isFinite(n) ? clamp(n) : LEVEL_DEFAULT };
  } catch {
    return { on: true, level: LEVEL_DEFAULT };
  }
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

let prefs: BgmPrefs = typeof window === "undefined" ? { on: true, level: LEVEL_DEFAULT } : read();
const prefListeners = new Set<() => void>();

function savePrefs(next: BgmPrefs) {
  prefs = next;
  try {
    if (next.on) localStorage.removeItem(ON_KEY);
    else localStorage.setItem(ON_KEY, "off");
    localStorage.setItem(LEVEL_KEY, String(next.level));
  } catch {
    // 저장소를 못 쓰면 이번 화면에만 맞는다
  }
  prefListeners.forEach((fn) => fn());
  sync();
}

/** 설정의 단추가 부른다: 누른 손짓 안이라 켜면 바로 흐른다. */
export function setBgmOn(on: boolean) {
  savePrefs({ ...prefs, on });
  if (on) wake();
}

export function setBgmLevel(level: number) {
  savePrefs({ ...prefs, level: clamp(level) });
}

/** 설정 화면이 읽는 지금 값 */
export function useBgmPrefs(): BgmPrefs {
  return useSyncExternalStore(
    (fn) => {
      prefListeners.add(fn);
      return () => prefListeners.delete(fn);
    },
    () => prefs,
  );
}

// ── 재생 ──

/** 블라썸 안이 떠 있는 수(StrictMode 의 두 번 붙이기도 센다) */
let mounted = 0;
/** 음악을 잠시 멈추게 하는 까닭들(통화) */
const holds = new Set<string>();

let ctx: AudioContext | null = null;
let gain: GainNode | null = null;
let source: AudioBufferSourceNode | null = null;
let bytes: Promise<ArrayBuffer> | null = null;
let buffer: Promise<AudioBuffer> | null = null;
let quiet: ReturnType<typeof setTimeout> | undefined;
let armed = false;

const want = () => prefs.on && mounted > 0 && holds.size === 0 && inSight();
const volume = () => prefs.level * prefs.level;

/** 파일은 미리 받아 둔다(1MB). 풀기(디코딩)는 손짓으로 소리 판이 생긴 뒤에 한다. */
function fetchBytes() {
  bytes ??= fetch(SRC).then((r) => {
    if (!r.ok) throw new Error(`bgm ${r.status}`);
    return r.arrayBuffer();
  });
  bytes.catch(() => (bytes = null));
  return bytes;
}

function decode(c: AudioContext) {
  buffer ??= fetchBytes().then((b) => c.decodeAudioData(b.slice(0)));
  buffer.catch(() => (buffer = null));
  return buffer;
}

// 브라우저가 소리를 허락하는 손짓(HTML 의 사용자 활성화): 키, 손가락을 뗄 때, 마우스 누를 때.
const GESTURES = ["pointerdown", "pointerup", "touchend", "keydown", "click"] as const;

function arm() {
  if (armed) return;
  armed = true;
  for (const t of GESTURES) window.addEventListener(t, unlock, { capture: true, passive: true });
}

function disarm() {
  if (!armed) return;
  armed = false;
  for (const t of GESTURES) window.removeEventListener(t, unlock, { capture: true });
}

function unlock(e: Event) {
  if (e instanceof KeyboardEvent && e.key === "Escape") return;
  wake();
}

/** 손짓 안에서 소리 판을 만들고 깨운다(아이폰은 손짓 안에서 불러야 풀린다). */
function wake() {
  if (!want()) return disarm();
  audioSession("playback");
  try {
    if (!ctx || ctx.state === "closed") {
      ctx = new AudioContext();
      gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(ctx.destination);
      source = null;
    }
    void ctx.resume().then(sync, () => undefined);
  } catch {
    return disarm();
  }
}

/** 지금 틀어야 하는지 보고 맞춘다. 무엇이 바뀌든 이것만 부른다. */
function sync() {
  if (typeof window === "undefined") return;
  if (!want()) {
    disarm();
    fadeOut();
    return;
  }
  if (!ctx || !gain || ctx.state === "closed") return arm();
  clearTimeout(quiet);
  audioSession("playback");
  if (ctx.state !== "running") {
    // 다른 앱으로 갔다 오거나 전화가 끼어들면(아이폰의 interrupted) 다시 손짓이 있어야 깨어날 수 있다
    arm();
    void ctx.resume().then(
      () => ctx?.state === "running" && sync(),
      () => undefined,
    );
    return;
  }
  disarm();
  const c = ctx;
  const g = gain;
  const now = c.currentTime;
  g.gain.cancelScheduledValues(now);
  g.gain.setValueAtTime(g.gain.value, now);
  g.gain.linearRampToValueAtTime(volume(), now + (source ? FADE_OUT : FADE_IN));
  if (source) return;
  decode(c).then(
    (buf) => {
      if (source || ctx !== c || !gain) return;
      const s = c.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.connect(gain);
      s.start();
      source = s;
      // 받는 동안 줄인 크기가 있으면 처음부터 서서히 올린다
      const t = c.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(0, t);
      if (want()) gain.gain.linearRampToValueAtTime(volume(), t + FADE_IN);
      else fadeOut();
    },
    () => undefined,
  );
}

/** 서서히 줄이고 소리 판을 재운다(재우면 곡의 자리가 그대로 남아 다시 켜면 이어서 흐른다). 소리 종류도 기본으로 돌린다. */
function fadeOut() {
  if (!ctx || !gain || ctx.state !== "running") return audioSession("auto");
  const c = ctx;
  const g = gain;
  const now = c.currentTime;
  g.gain.cancelScheduledValues(now);
  g.gain.setValueAtTime(g.gain.value, now);
  g.gain.linearRampToValueAtTime(0, now + FADE_OUT);
  clearTimeout(quiet);
  quiet = setTimeout(
    () => {
      if (!want() && ctx === c && c.state === "running")
        void c.suspend().then(
          () => !want() && audioSession("auto"),
          () => undefined,
        );
    },
    FADE_OUT * 1000 + 80,
  );
}

/** 블라썸 안에 붙인다: 붙어 있는 동안 음악이 흐른다(꺼 두지 않았으면). */
function mount() {
  mounted++;
  const off = onSight(sync);
  sync();
  // 첫 화면의 그림을 받는 동안은 비켜 있다가 파일을 받아 둔다: 첫 손짓에 바로 흐르게
  const early = setTimeout(() => want() && void fetchBytes().catch(() => undefined), 2500);
  return () => {
    mounted--;
    clearTimeout(early);
    off();
    sync();
  };
}

/** 까닭이 이어지는 동안 음악을 멈춘다(통화). */
function hold(why: string, on: boolean) {
  if (on) holds.add(why);
  else holds.delete(why);
  sync();
}

/** 블라썸 안(App 의 로그인한 갈래, CallProvider 안쪽)에 하나 둔다. 통화가 울리거나 이어져 있으면 멈춘다. */
export function Bgm() {
  const busy = useCall().state.s !== "idle";
  useEffect(mount, []);
  useEffect(() => {
    hold("call", busy);
    return () => hold("call", false);
  }, [busy]);
  return null;
}
