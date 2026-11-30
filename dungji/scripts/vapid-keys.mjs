// 웹 푸시(이 기기로 알림 받기)의 서버 열쇠(VAPID) 한 쌍을 새로 만들어 worker/webpush.ts 가 읽는 꼴로 찍는다.
// VAPID_PUBLIC 은 압축하지 않은 P-256 공개 열쇠(65바이트), VAPID_PRIVATE 는 비밀 수 d(32바이트), 둘 다 base64url.
//
//   node scripts/vapid-keys.mjs
//
// 운영: 찍힌 두 값을 Worker 비밀로 넣는다(npx wrangler secret put VAPID_PUBLIC, npx wrangler secret put VAPID_PRIVATE).
// 로컬: .dev.vars 에 두 줄을 그대로 붙인다. 열쇠를 바꾸면 이미 켠 기기는 알림을 다시 켜야 한다(옛 구독은 서버가 지운다).

const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey);

console.log(`VAPID_PUBLIC=${Buffer.from(raw).toString("base64url")}`);
console.log(`VAPID_PRIVATE=${d}`);
