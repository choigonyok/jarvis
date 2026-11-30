// 웹 푸시 한 통을 만든다: 받는 기기의 열쇠로 본문을 암호화하고(RFC 8291, aes128gcm), 이 서버가 보냈다는 서명(VAPID,
// RFC 8292, ES256 JWT)을 붙인다. WebCrypto 만 쓰고 Env·D1 을 모른다: Worker(worker/push.ts)와 시험(tests/push.test.ts)이 같이 읽는다.

/** 브라우저가 준 구독 하나(PushSubscription 의 endpoint 와 keys, 열쇠는 base64url) */
export interface PushTarget {
  endpoint: string;
  /** 기기의 공개 열쇠: 압축하지 않은 P-256 점(65바이트) */
  p256dh: string;
  /** 기기와 나눠 가진 인증 비밀(16바이트) */
  auth: string;
}

/** 기기에 뜨는 알림 한 장 */
export interface PushMessage {
  title: string;
  body: string;
  /** 누르면 여는 주소(이 사이트 안의 경로). 없으면 첫 화면 */
  url?: string;
  /** 같은 꼬리표의 알림은 기기에서 한 장으로 바뀐다. */
  tag?: string;
  /** 같은 꼬리표로 바뀌어도 다시 울린다. */
  renotify?: boolean;
  /** 서둘러 보낸다(콕 찌르기): 기기가 절전 중이어도 바로 깨운다. */
  urgent?: boolean;
}

/** 서버 열쇠(VAPID): publicKey 는 압축하지 않은 P-256 점(65바이트), privateKey 는 비밀 수 d(32바이트), 둘 다 base64url */
export interface Vapid {
  publicKey: string;
  privateKey: string;
  /** 푸시 서비스가 문제를 알릴 곳(https: 나 mailto:) */
  subject: string;
}

/** 푸시 서비스의 답 하나: 받았다, 그 구독은 끝났다(지운다), 받지 못했다(잠깐 막혔거나 거절) */
export type Verdict = "ok" | "gone" | "fail";
/** 한 사람의 기기들에 보낸 결과: 한 곳이라도 받았다, 보낼 구독이 없다(없거나 모두 끝났다), 받은 곳 없이 막혔다 */
export type PushOutcome = "sent" | "none" | "failed";

/** 알림을 받을 사람: 웹 푸시 구독이 있나(push), jarvis 에서 들어왔으면 그 자리(subject: owner·guest) */
export interface Recipient {
  id: string;
  subject: string | null;
  push: number | boolean;
}

export const DEFAULT_SUBJECT = "https://blossome.choigonyok.com";
/** 기기가 꺼져 있으면 푸시 서비스가 이만큼(초) 들고 있다가 버린다. */
export const TTL = 86_400;
/** 서명(JWT)이 유효한 시간(초). RFC 8292 는 24시간을 넘지 말라고 한다. */
export const JWT_SECONDS = 12 * 3600;
/** 화면이 보내는 알림 주소의 길이 한도 */
export const MAX_ENDPOINT = 1024;
/** RFC 8188 의 레코드 크기: 한 통은 레코드 하나에 다 들어간다. */
const RECORD_SIZE = 4096;
/** 한 통에 담는 본문의 한도: 4096 에서 머리(86바이트), 끝 표시(1), 인증 태그(16)를 뺀 것 */
export const MAX_PLAIN = 3993;

const enc = new TextEncoder();
const ONE = new Uint8Array([1]);
/** 마지막 레코드의 끝 표시(RFC 8188) */
const LAST = new Uint8Array([2]);

export function b64url(data: Uint8Array | ArrayBuffer): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** base64url(끝의 = 는 있어도 없어도)을 바이트로. 다른 글자가 섞였으면 던진다. */
export function unb64url(text: string): Uint8Array<ArrayBuffer> {
  const clean = text.replace(/=+$/, "");
  if (!/^[A-Za-z0-9_-]*$/.test(clean)) throw new Error("base64url 이 아닙니다");
  const bin = atob(clean.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (clean.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hmac(key: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

/** 압축하지 않은 P-256 점(65바이트, 0x04 로 시작) */
const isPoint = (b: Uint8Array) => b.length === 65 && b[0] === 4;

/**
 * 본문을 받는 기기만 풀 수 있게 암호화한다(RFC 8291). 한 번 쓰고 버리는 서버 열쇠와 기기의 공개 열쇠로 ECDH 를 맞추고,
 * 인증 비밀과 salt 를 섞어(HKDF-SHA-256) 내용 열쇠와 nonce 를 얻어 AES-128-GCM 레코드 하나로 싼다.
 * 결과: salt(16) · 레코드 크기(4) · 열쇠 길이(1) · 서버 공개 열쇠(65) · 암호문. fixed 는 시험이 RFC 의 예를 그대로 재현할 때만.
 */
export async function encrypt(
  plain: Uint8Array,
  target: Pick<PushTarget, "p256dh" | "auth">,
  fixed?: { salt: Uint8Array<ArrayBuffer>; privateKey: CryptoKey; publicKey: Uint8Array<ArrayBuffer> },
): Promise<Uint8Array<ArrayBuffer>> {
  if (plain.length > MAX_PLAIN) throw new Error("알림 본문이 너무 깁니다");
  const ua = unb64url(target.p256dh);
  const auth = unb64url(target.auth);
  if (!isPoint(ua) || auth.length !== 16) throw new Error("구독 열쇠가 맞지 않습니다");
  let salt: Uint8Array<ArrayBuffer>;
  let privateKey: CryptoKey;
  let asPublic: Uint8Array<ArrayBuffer>;
  if (fixed) ({ salt, privateKey, publicKey: asPublic } = fixed);
  else {
    salt = crypto.getRandomValues(new Uint8Array(16));
    const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    privateKey = pair.privateKey;
    asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  }
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  // ECDH 의 상대 열쇠 칸 이름은 public 이다(Worker 타입은 $public 으로 적는다): 글자 그대로의 객체로 넘기지 않는다.
  const ecdh = { name: "ECDH", public: uaKey };
  const secret = new Uint8Array(await crypto.subtle.deriveBits(ecdh, privateKey, 256));
  // HKDF(salt=인증 비밀, IKM=ECDH 비밀, info="WebPush: info"·0·기기 열쇠·서버 열쇠): 32바이트라 HMAC 한 번이 한 블록이다.
  const ikm = await hmac(await hmac(auth, secret), concat(enc.encode("WebPush: info\0"), ua, asPublic, ONE));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode("Content-Encoding: aes128gcm\0"), ONE))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode("Content-Encoding: nonce\0"), ONE))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(plain, LAST)));
  const head = new Uint8Array(21);
  head.set(salt);
  new DataView(head.buffer).setUint32(16, RECORD_SIZE);
  head[20] = asPublic.length;
  return concat(head, asPublic, sealed);
}

/** 서명 열쇠는 Worker 하나가 살아 있는 동안 한 번만 읽는다. */
let signer: { id: string; key: Promise<CryptoKey> } | null = null;

function signingKey(v: Vapid): Promise<CryptoKey> {
  const id = `${v.publicKey}.${v.privateKey}`;
  if (signer?.id !== id) {
    const pub = unb64url(v.publicKey);
    const jwk: JsonWebKey = { kty: "EC", crv: "P-256", x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33, 65)), d: v.privateKey, ext: false };
    const key = crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    key.catch(() => {
      if (signer?.id === id) signer = null;
    });
    signer = { id, key };
  }
  return signer.key;
}

/** VAPID 머리글(RFC 8292): 그 푸시 서비스(aud)에만, JWT_SECONDS 동안 쓰는 ES256 JWT 와 서버의 공개 열쇠 */
export async function vapidAuth(endpoint: string, v: Vapid, now = Date.now()): Promise<string> {
  const head = b64url(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64url(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + JWT_SECONDS, sub: v.subject })));
  const unsigned = `${head}.${claims}`;
  // WebCrypto 의 ECDSA 서명은 r·s 를 이어 붙인 64바이트라 JWS(ES256) 모양 그대로다.
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await signingKey(v), enc.encode(unsigned));
  return `vapid t=${unsigned}.${b64url(sig)}, k=${v.publicKey}`;
}

/** 글자 수(코드 포인트)로 자른다. */
const cut = (s: string, n: number) => [...s].slice(0, n).join("");

/** 서비스 워커(public/sw.js)가 읽는 본문 */
export function payloadOf(msg: PushMessage) {
  return {
    title: cut(msg.title, 120),
    body: cut(msg.body, 400),
    url: msg.url ?? "/",
    ...(msg.tag ? { tag: cut(msg.tag, 120), renotify: Boolean(msg.renotify) } : {}),
  };
}

/** 기기 하나로 보낼 요청: 받는 곳, 머리글, 암호화한 본문 */
export async function pushRequest(target: PushTarget, msg: PushMessage, v: Vapid, now = Date.now()) {
  return {
    endpoint: target.endpoint,
    headers: {
      Authorization: await vapidAuth(target.endpoint, v, now),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(TTL),
      Urgency: msg.urgent ? "high" : "normal",
    },
    body: await encrypt(enc.encode(JSON.stringify(payloadOf(msg))), target),
  };
}

/** 푸시 서비스의 상태 코드: 2xx 받았다, 404·410 그 구독은 끝났다, 나머지는 받지 못했다. */
export function verdict(status: number): Verdict {
  if (status >= 200 && status < 300) return "ok";
  if (status === 404 || status === 410) return "gone";
  return "fail";
}

/** 기기들의 답을 하나로 */
export function outcome(verdicts: Verdict[]): PushOutcome {
  if (verdicts.includes("ok")) return "sent";
  return verdicts.includes("fail") ? "failed" : "none";
}

/** jarvis 의 자리: 운영자(owner)나 손님(guest)만 jarvis 알림을 받는다. */
export function jarvisSeat(subject: string | null): "owner" | "guest" | null {
  return subject === "owner" || subject === "guest" ? subject : null;
}

/**
 * 알림이 가는 길: 이 기기로 알림 받기를 켠 사람(구독이 하나라도 있다)은 웹 푸시, 아니면 jarvis 에서 들어온 사람만 jarvis.
 * 둘 다 아니면 보낼 곳이 없다(null). 웹 푸시를 켠 사람에게는 jarvis 로 같은 알림을 또 보내지 않는다.
 */
export function channelOf(to: Pick<Recipient, "subject" | "push">): "push" | "jarvis" | null {
  if (to.push) return "push";
  return jarvisSeat(to.subject) ? "jarvis" : null;
}

/** Worker 비밀에서 VAPID 열쇠를 읽는다. 없거나 꼴이 맞지 않으면 null(이 기능이 꺼져 있다). */
export function vapidOf(env: { VAPID_PUBLIC?: string; VAPID_PRIVATE?: string; VAPID_SUBJECT?: string }): Vapid | null {
  const publicKey = env.VAPID_PUBLIC?.trim() ?? "";
  const privateKey = env.VAPID_PRIVATE?.trim() ?? "";
  try {
    if (!isPoint(unb64url(publicKey)) || unb64url(privateKey).length !== 32) return null;
  } catch {
    return null;
  }
  return { publicKey, privateKey, subject: env.VAPID_SUBJECT?.trim() || DEFAULT_SUBJECT };
}

/**
 * 화면이 맡긴 구독을 읽는다: https 알림 주소(MAX_ENDPOINT 자까지, 사용자 정보 없이), P-256 곡선 위의 공개 열쇠,
 * 16바이트 인증 비밀. 아니면 null.
 */
export async function readTarget(v: unknown): Promise<PushTarget | null> {
  const o = (v && typeof v === "object" ? v : {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } | null };
  const endpoint = typeof o.endpoint === "string" ? o.endpoint : "";
  if (!endpoint || endpoint.length > MAX_ENDPOINT) return null;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const p256dh = typeof o.keys?.p256dh === "string" ? o.keys.p256dh.replace(/=+$/, "") : "";
  const auth = typeof o.keys?.auth === "string" ? o.keys.auth.replace(/=+$/, "") : "";
  try {
    const point = unb64url(p256dh);
    if (!isPoint(point) || unb64url(auth).length !== 16) return null;
    // 곡선 위의 점이 아니면 여기서 던진다: 보낼 때마다 실패할 구독은 받지 않는다.
    await crypto.subtle.importKey("raw", point, { name: "ECDH", namedCurve: "P-256" }, false, []);
  } catch {
    return null;
  }
  return { endpoint, p256dh, auth };
}
