// 웹 푸시 한 통(worker/webpush.ts): RFC 8291 의 예를 글자 그대로 재현하는지, 받는 쪽을 따로 짠 풀이(HKDF 는 WebCrypto 의 것)로
// 풀리는지, VAPID 서명(RFC 8292)이 공개 열쇠로 검증되고 aud·exp·sub 가 맞는지, 누구에게 웹 푸시·jarvis 로 가는지를 본다.

import { describe, expect, it } from "vitest";
import {
  b64url,
  channelOf,
  DEFAULT_SUBJECT,
  encrypt,
  jarvisSeat,
  JWT_SECONDS,
  MAX_ENDPOINT,
  MAX_PLAIN,
  outcome,
  payloadOf,
  pushRequest,
  readTarget,
  unb64url,
  vapidAuth,
  vapidOf,
  verdict,
  type Vapid,
} from "../worker/webpush";

const utf8 = (s: string) => new TextEncoder().encode(s);

function join(...parts: (Uint8Array | number[])[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** 받는 기기 쪽 풀이(RFC 8291 3·4절): HKDF 는 WebCrypto 의 HKDF 로 따로 짠다. */
async function decrypt(body: Uint8Array<ArrayBuffer>, uaPrivate: CryptoKey, uaPublic: Uint8Array, authSecret: Uint8Array<ArrayBuffer>) {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const sealed = body.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, uaPrivate, 256));
  const hkdf = async (s: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, len: number) => {
    const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: s, info }, key, len * 8));
  };
  const ikm = await hkdf(authSecret, ecdh, join(utf8("WebPush: info"), [0], uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, join(utf8("Content-Encoding: aes128gcm"), [0]), 16);
  const nonce = await hkdf(salt, ikm, join(utf8("Content-Encoding: nonce"), [0]), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const padded = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, aes, sealed));
  // 끝의 0 은 덧댄 것, 그 앞의 2 는 마지막 레코드의 표시(RFC 8188)
  let end = padded.length - 1;
  while (end > 0 && padded[end] === 0) end--;
  return { plain: new TextDecoder().decode(padded.slice(0, end)), delimiter: padded[end], rs, idlen, asPublic, sealedLength: sealed.length };
}

/** 받는 기기 하나: P-256 열쇠 한 쌍과 16바이트 인증 비밀 */
async function subscriber() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { privateKey: pair.privateKey, publicKey, auth, target: { endpoint: "https://fcm.googleapis.com/fcm/send/abc:def", p256dh: b64url(publicKey), auth: b64url(auth) } };
}

/** scripts/vapid-keys.mjs 와 같은 꼴의 서버 열쇠 */
async function vapidPair(subject = DEFAULT_SUBJECT): Promise<Vapid> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return { publicKey: b64url(raw), privateKey: jwk.d!, subject };
}

/** JWT 의 서명을 공개 열쇠로 검증하고 머리·내용을 꺼낸다. */
async function readJwt(header: string, publicKey: string) {
  const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
  if (!m) throw new Error(`VAPID 머리글 꼴이 아니다: ${header}`);
  const [, head, claims, sig, k] = m;
  const key = await crypto.subtle.importKey("raw", unb64url(publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, unb64url(sig), utf8(`${head}.${claims}`));
  const json = (s: string) => JSON.parse(new TextDecoder().decode(unb64url(s))) as Record<string, unknown>;
  return { valid, k, sigLength: unb64url(sig).length, head: json(head), claims: json(claims) };
}

// RFC 8291 5절과 부록 A 의 예
const RFC = {
  plaintext: "When I grow up, I want to be a watermelon",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  uaPrivate: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  body:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

/** 압축하지 않은 점과 d 로 ECDH 비밀 열쇠를 읽는다(WebCrypto 는 날 비밀 열쇠를 받지 않아 JWK 로) */
function ecdhPrivate(point: string, d: string) {
  const p = unb64url(point);
  return crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: b64url(p.slice(1, 33)), y: b64url(p.slice(33, 65)), d }, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
}

describe("본문 암호화(RFC 8291, aes128gcm)", () => {
  it("RFC 8291 의 예를 바이트까지 그대로 만든다", async () => {
    const body = await encrypt(utf8(RFC.plaintext), { p256dh: RFC.uaPublic, auth: RFC.auth }, {
      salt: unb64url(RFC.salt),
      privateKey: await ecdhPrivate(RFC.asPublic, RFC.asPrivate),
      publicKey: unb64url(RFC.asPublic),
    });
    expect(b64url(body)).toBe(RFC.body);
  });

  it("RFC 의 받는 쪽 열쇠로 따로 짠 풀이가 RFC 의 본문을 푼다", async () => {
    const r = await decrypt(unb64url(RFC.body), await ecdhPrivate(RFC.uaPublic, RFC.uaPrivate), unb64url(RFC.uaPublic), unb64url(RFC.auth));
    expect(r.plain).toBe(RFC.plaintext);
  });

  it("새 기기 열쇠로 암호화한 것을 받는 쪽이 풀면 그대로 돌아온다(머리: 레코드 4096, 열쇠 65바이트)", async () => {
    const s = await subscriber();
    const text = JSON.stringify({ title: "하늘이 콕 찔렀어요", body: "블라썸 · 일기에 댓글을 달았어요", url: "/h/sky" });
    const body = await encrypt(utf8(text), s.target);
    const r = await decrypt(body, s.privateKey, s.publicKey, s.auth);
    expect(r.plain).toBe(text);
    expect(r.delimiter).toBe(2);
    expect(r.rs).toBe(4096);
    expect(r.idlen).toBe(65);
    expect(r.asPublic[0]).toBe(4);
    expect(r.sealedLength).toBe(utf8(text).length + 1 + 16);
    expect(body.length).toBe(86 + utf8(text).length + 1 + 16);
  });

  it("한 통마다 salt 와 서버 열쇠를 새로 만든다", async () => {
    const s = await subscriber();
    const [a, b] = await Promise.all([encrypt(utf8("같은 말"), s.target), encrypt(utf8("같은 말"), s.target)]);
    expect(b64url(a.slice(0, 16))).not.toBe(b64url(b.slice(0, 16)));
    expect(b64url(a.slice(21, 86))).not.toBe(b64url(b.slice(21, 86)));
    expect((await decrypt(b, s.privateKey, s.publicKey, s.auth)).plain).toBe("같은 말");
  });

  it("다른 인증 비밀로는 풀리지 않는다", async () => {
    const s = await subscriber();
    const body = await encrypt(utf8("둘만"), s.target);
    await expect(decrypt(body, s.privateKey, s.publicKey, crypto.getRandomValues(new Uint8Array(16)))).rejects.toThrow();
  });

  it("레코드 하나에 들어가지 않는 본문, 맞지 않는 열쇠는 던진다", async () => {
    const s = await subscriber();
    await expect(encrypt(new Uint8Array(MAX_PLAIN + 1), s.target)).rejects.toThrow();
    // 머리 86 + 본문 3993 + 끝 표시 1 + 태그 16 = 4096
    await expect(encrypt(new Uint8Array(MAX_PLAIN), s.target)).resolves.toHaveLength(4096);
    await expect(encrypt(utf8("x"), { p256dh: s.target.p256dh, auth: b64url(new Uint8Array(8)) })).rejects.toThrow();
    await expect(encrypt(utf8("x"), { p256dh: b64url(new Uint8Array(65)), auth: s.target.auth })).rejects.toThrow();
  });
});

describe("VAPID(RFC 8292)", () => {
  const now = Date.UTC(2026, 11, 1, 0, 0, 0);

  it("ES256 JWT 의 서명이 서버 공개 열쇠로 검증되고, aud 는 푸시 서비스의 origin, exp 는 24시간 안, sub 가 있다", async () => {
    const v = await vapidPair("mailto:hello@example.com");
    const jwt = await readJwt(await vapidAuth("https://web.push.apple.com/QGuQyavXutnMH:abc?x=1", v, now), v.publicKey);
    expect(jwt.valid).toBe(true);
    expect(jwt.sigLength).toBe(64);
    expect(jwt.k).toBe(v.publicKey);
    expect(jwt.head).toEqual({ typ: "JWT", alg: "ES256" });
    expect(jwt.claims.aud).toBe("https://web.push.apple.com");
    expect(jwt.claims.sub).toBe("mailto:hello@example.com");
    const exp = jwt.claims.exp as number;
    expect(Number.isInteger(exp)).toBe(true);
    expect(exp).toBe(now / 1000 + JWT_SECONDS);
    expect(exp - now / 1000).toBeGreaterThan(0);
    expect(exp - now / 1000).toBeLessThanOrEqual(24 * 3600);
  });

  it("다른 서버 열쇠로는 검증되지 않는다", async () => {
    const [v, other] = await Promise.all([vapidPair(), vapidPair()]);
    const jwt = await readJwt(await vapidAuth("https://fcm.googleapis.com/fcm/send/x", v, now), other.publicKey);
    expect(jwt.valid).toBe(false);
  });

  it("푸시 서비스마다 aud 가 따로다", async () => {
    const v = await vapidPair();
    const a = await readJwt(await vapidAuth("https://fcm.googleapis.com/fcm/send/x", v, now), v.publicKey);
    const b = await readJwt(await vapidAuth("https://updates.push.services.mozilla.com/wpush/v2/y", v, now), v.publicKey);
    expect(a.claims.aud).toBe("https://fcm.googleapis.com");
    expect(b.claims.aud).toBe("https://updates.push.services.mozilla.com");
    expect(a.claims.sub).toBe(DEFAULT_SUBJECT);
  });
});

describe("푸시 요청 한 통", () => {
  it("머리글(aes128gcm·TTL·Urgency·VAPID)과, 기기가 풀면 서비스 워커가 읽는 본문", async () => {
    const [s, v] = await Promise.all([subscriber(), vapidPair()]);
    const req = await pushRequest(s.target, { title: "하늘이 콕 찔렀어요", body: "블라썸", url: "/h/sky", tag: "news:c1", renotify: true, urgent: true }, v);
    expect(req.endpoint).toBe(s.target.endpoint);
    expect(req.headers["Content-Encoding"]).toBe("aes128gcm");
    expect(req.headers["Content-Type"]).toBe("application/octet-stream");
    expect(Number(req.headers.TTL)).toBeGreaterThan(0);
    expect(req.headers.Urgency).toBe("high");
    expect((await readJwt(req.headers.Authorization, v.publicKey)).valid).toBe(true);
    const r = await decrypt(req.body, s.privateKey, s.publicKey, s.auth);
    expect(JSON.parse(r.plain)).toEqual({ title: "하늘이 콕 찔렀어요", body: "블라썸", url: "/h/sky", tag: "news:c1", renotify: true });
  });

  it("서두르지 않는 알림은 Urgency normal, 꼬리표가 없으면 renotify 도 없다, 주소가 없으면 첫 화면", async () => {
    const [s, v] = await Promise.all([subscriber(), vapidPair()]);
    const req = await pushRequest(s.target, { title: "오늘은 둘의 100일이에요", body: "블라썸 · 바다네" }, v);
    expect(req.headers.Urgency).toBe("normal");
    expect(JSON.parse((await decrypt(req.body, s.privateKey, s.publicKey, s.auth)).plain)).toEqual({ title: "오늘은 둘의 100일이에요", body: "블라썸 · 바다네", url: "/" });
  });

  it("긴 제목·본문은 잘라 레코드 하나에 담는다", () => {
    const p = payloadOf({ title: "가".repeat(500), body: "나".repeat(5000), tag: "t" });
    expect([...p.title]).toHaveLength(120);
    expect([...p.body]).toHaveLength(400);
    expect(utf8(JSON.stringify(p)).length).toBeLessThan(MAX_PLAIN);
  });
});

describe("푸시 서비스의 답", () => {
  it("2xx 받았다, 404·410 끝난 구독, 나머지는 받지 못했다", () => {
    expect([200, 201, 202].map(verdict)).toEqual(["ok", "ok", "ok"]);
    expect([404, 410].map(verdict)).toEqual(["gone", "gone"]);
    expect([400, 401, 403, 413, 429, 500, 503].map(verdict).every((v) => v === "fail")).toBe(true);
  });

  it("한 곳이라도 받으면 sent, 받은 곳 없이 막혔으면 failed, 구독이 없거나 모두 끝났으면 none", () => {
    expect(outcome(["fail", "ok", "gone"])).toBe("sent");
    expect(outcome(["fail", "gone"])).toBe("failed");
    expect(outcome(["gone", "gone"])).toBe("none");
    expect(outcome([])).toBe("none");
  });
});

describe("누구에게 웹 푸시, 누구에게 jarvis", () => {
  it("기기 알림을 켠 사람은 jarvis 사람이어도 웹 푸시로만", () => {
    expect(channelOf({ push: 1, subject: "owner" })).toBe("push");
    expect(channelOf({ push: 1, subject: "guest" })).toBe("push");
    expect(channelOf({ push: true, subject: null })).toBe("push");
  });

  it("켜지 않았으면 jarvis 에서 들어온 사람(운영자·손님)만 jarvis, 다른 사람은 보낼 곳이 없다", () => {
    expect(channelOf({ push: 0, subject: "owner" })).toBe("jarvis");
    expect(channelOf({ push: 0, subject: "guest" })).toBe("jarvis");
    expect(channelOf({ push: 0, subject: null })).toBeNull();
    expect(channelOf({ push: false, subject: "someone" })).toBeNull();
  });

  it("jarvis 의 자리는 owner·guest 만", () => {
    expect(jarvisSeat("owner")).toBe("owner");
    expect(jarvisSeat("guest")).toBe("guest");
    expect(jarvisSeat("naver")).toBeNull();
    expect(jarvisSeat(null)).toBeNull();
  });
});

describe("서버 열쇠(Worker 비밀)", () => {
  it("둘 다 있고 꼴이 맞아야 켜진다, sub 는 없으면 블라썸 주소", async () => {
    const v = await vapidPair();
    expect(vapidOf({})).toBeNull();
    expect(vapidOf({ VAPID_PUBLIC: v.publicKey })).toBeNull();
    expect(vapidOf({ VAPID_PUBLIC: v.publicKey, VAPID_PRIVATE: "짧다" })).toBeNull();
    expect(vapidOf({ VAPID_PUBLIC: v.privateKey, VAPID_PRIVATE: v.privateKey })).toBeNull();
    expect(vapidOf({ VAPID_PUBLIC: ` ${v.publicKey}\n`, VAPID_PRIVATE: v.privateKey })).toEqual({ ...v, subject: DEFAULT_SUBJECT });
    expect(vapidOf({ VAPID_PUBLIC: v.publicKey, VAPID_PRIVATE: v.privateKey, VAPID_SUBJECT: "mailto:a@example.com" })?.subject).toBe("mailto:a@example.com");
  });
});

describe("화면이 맡긴 구독 읽기", () => {
  it("https 알림 주소와 맞는 열쇠만 받는다(끝의 = 는 떼어 둔다)", async () => {
    const s = await subscriber();
    const keys = { p256dh: s.target.p256dh, auth: s.target.auth };
    expect(await readTarget({ endpoint: s.target.endpoint, keys })).toEqual(s.target);
    expect(await readTarget({ endpoint: s.target.endpoint, keys: { p256dh: `${keys.p256dh}=`, auth: `${keys.auth}==` } })).toEqual(s.target);
  });

  it("http, 사용자 정보가 든 주소, 너무 긴 주소, 주소가 아닌 것은 받지 않는다", async () => {
    const s = await subscriber();
    const keys = { p256dh: s.target.p256dh, auth: s.target.auth };
    expect(await readTarget({ endpoint: "http://fcm.googleapis.com/fcm/send/x", keys })).toBeNull();
    expect(await readTarget({ endpoint: "https://user:pw@fcm.googleapis.com/fcm/send/x", keys })).toBeNull();
    expect(await readTarget({ endpoint: `https://fcm.googleapis.com/${"a".repeat(MAX_ENDPOINT)}`, keys })).toBeNull();
    expect(await readTarget({ endpoint: "아무 말", keys })).toBeNull();
    expect(await readTarget({ keys })).toBeNull();
    expect(await readTarget(null)).toBeNull();
  });

  it("열쇠의 길이·꼴이 틀렸거나 곡선 위의 점이 아니면 받지 않는다", async () => {
    const s = await subscriber();
    const endpoint = s.target.endpoint;
    expect(await readTarget({ endpoint, keys: { p256dh: s.target.p256dh } })).toBeNull();
    expect(await readTarget({ endpoint, keys: { p256dh: s.target.p256dh, auth: b64url(new Uint8Array(15)) } })).toBeNull();
    expect(await readTarget({ endpoint, keys: { p256dh: b64url(s.publicKey.slice(0, 33)), auth: s.target.auth } })).toBeNull();
    const off = s.publicKey.slice();
    off[64] ^= 1;
    expect(await readTarget({ endpoint, keys: { p256dh: b64url(off), auth: s.target.auth } })).toBeNull();
    expect(await readTarget({ endpoint, keys: { p256dh: "!!!", auth: s.target.auth } })).toBeNull();
    expect(await readTarget({ endpoint, keys: "열쇠" })).toBeNull();
  });
});
