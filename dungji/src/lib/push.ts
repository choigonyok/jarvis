// 이 기기로 알림 받기(웹 푸시). 서비스 워커(public/sw.js)가 서버(worker/push.ts)가 보낸 알림을 띄우고, 누르면 블라썸을 연다.
// jarvis 안(프레임)에서는 쓰지 않는다: 그 사람에게는 jarvis 가 알린다. 아이폰·아이패드는 홈 화면에 추가해 연 블라썸에서만
// 알림을 받을 수 있다(iOS 16.4 부터).

import { api, post } from "./api";
import { EMBEDDED } from "./embed";
import { go } from "./router";

/** ok 켤 수 있다, ios-needs-home-screen 홈 화면에 추가해 열어야 한다, unsupported 이 브라우저는 못 받는다, denied 브라우저가 막았다 */
export type PushSupport = "ok" | "ios-needs-home-screen" | "unsupported" | "denied";

const SW = "/sw.js";
/** 서비스 워커가 켜지기를 기다리는 시간 */
const READY_MS = 10_000;

function fromB64url(text: string): Uint8Array<ArrayBuffer> {
  const clean = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(clean + "=".repeat((4 - (clean.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 아이폰·아이패드(데스크톱 모습으로 여는 아이패드 포함) */
function appleTouch() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** 아이폰이면 '아이폰', 아이패드면 '아이패드' */
export function appleName() {
  return /iPhone|iPod/.test(navigator.userAgent) ? "아이폰" : "아이패드";
}

/** 홈 화면에 추가한 앱으로 열려 있나 */
function standalone() {
  return matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

const pushable = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export function pushSupport(): PushSupport {
  if (EMBEDDED || typeof window === "undefined") return "unsupported";
  if (appleTouch() && !standalone()) return "ios-needs-home-screen";
  if (!pushable()) return "unsupported";
  return Notification.permission === "denied" ? "denied" : "ok";
}

/** 이 기기의 구독이 지금 서버 열쇠로 만든 것인가(서버 열쇠를 바꾸면 옛 구독으로는 받지 못한다) */
function sameKey(sub: PushSubscription, key: string) {
  const had = sub.options?.applicationServerKey;
  if (!had) return true;
  const a = new Uint8Array(had);
  const b = fromB64url(key);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function subscription() {
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** 알림을 눌러 열린 블라썸에 온 말(public/sw.js): 그 주소로 옮겨 간다. */
function onMessage(e: MessageEvent) {
  const d = e.data as { type?: unknown; url?: unknown } | null;
  if (d?.type !== "dungji:open" || typeof d.url !== "string" || !d.url.startsWith("/") || d.url.startsWith("//")) return;
  go(d.url);
}

let started = false;

/**
 * 서비스 워커를 올린다(화면이 다 뜬 뒤에). 알림을 누르면 열린 블라썸이 그 주소로 옮겨 가게 귀를 열고, 이 기기가 알림을 켜 둔
 * 기기면 지금 로그인에 다시 묶는다(로그인 기간이 끝나 다시 들어온 기기도 나가면 알림이 함께 꺼진다).
 */
export function initPush() {
  if (started || EMBEDDED || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  started = true;
  navigator.serviceWorker.addEventListener("message", onMessage);
  navigator.serviceWorker.startMessages?.();
  const start = () => {
    navigator.serviceWorker
      .register(SW)
      .then(async () => {
        if (!pushable() || Notification.permission !== "granted") return;
        const sub = await subscription();
        if (sub) await post("/push/check", { endpoint: sub.endpoint });
      })
      .catch(() => undefined);
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}

/** 이 기기가 이 사람의 알림을 받고 있나: 브라우저의 구독이 있고, 서버가 그 구독을 이 사람의 것으로 갖고 있다. */
export async function pushState(key: string): Promise<boolean> {
  if (!pushable() || Notification.permission !== "granted") return false;
  const sub = await subscription();
  if (!sub || !sameKey(sub, key)) return false;
  return (await post<{ on: boolean }>("/push/check", { endpoint: sub.endpoint })).on;
}

async function worker(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register(SW);
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("service worker not ready")), READY_MS)),
  ]);
}

/**
 * 알림을 켠다: 허락을 묻고, 브라우저에 구독을 만들어(있으면 그대로) 서버에 맡긴다. 서버가 확인 알림을 한 통 보낸다.
 * on 켰다, denied 막았다(브라우저 설정에서만 풀린다), dismissed 허락하지 않고 닫았다.
 */
export async function enablePush(key: string): Promise<"on" | "denied" | "dismissed"> {
  // 허락은 누른 그 자리에서 가장 먼저 묻는다: 사파리는 손으로 누른 바로 그때만 묻게 한다.
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "dismissed";
  const reg = await worker();
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe().catch(() => false);
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(key) });
  await post("/push", { endpoint: sub.endpoint, keys: sub.toJSON().keys, hello: true });
  return "on";
}

/** 이 기기로는 알림을 받지 않는다: 서버에서 지우고 브라우저의 구독도 끝낸다. */
export async function disablePush(): Promise<void> {
  const sub = await subscription();
  if (!sub) return;
  await api("DELETE", "/push", { endpoint: sub.endpoint });
  await sub.unsubscribe().catch(() => false);
}
