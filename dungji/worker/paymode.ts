// 이 둥지의 별 충전을 무엇으로 받나, 그리고 토스페이먼츠의 답을 어떻게 읽나. Cloudflare 타입을 쓰지 않는 계산이라
// 단위 시험(tests/pay.test.ts)이 Worker 없이 부른다. 충전의 길은 worker/pay.ts.
//
// - 시험 둥지(PAY_TEST_COUPLES): 돈이 나가지 않는다. 토스페이먼츠 테스트 키(test_ck_·test_sk_)가 있으면 토스의 진짜 결제창
//   (가상 승인), 없으면 블라썸 안의 시험 결제창. 라이브 키만 있으면 시험 둥지는 블라썸 안의 시험 결제창이다.
// - 그 밖의 둥지: PAY_PROVIDER=toss 이고 라이브 키(live_ck_·live_sk_)일 때만 토스 결제창으로 진짜 결제. 아니면 충전할 수 없다.

/** 이 둥지의 충전: 어느 결제창으로(블라썸 안의 시험 결제창 mock, 토스페이먼츠 결제창 toss), 돈이 나가지 않는가(test) */
export interface PayMode {
  via: "mock" | "toss";
  test: boolean;
}

/** 주문의 대행사 이름(charges.provider): 블라썸 안의 시험 결제창, 토스페이먼츠 */
export const MOCK_PROVIDER = "test";
export const TOSS_PROVIDER = "toss";

export interface PayEnv {
  PAY_PROVIDER?: string;
  PAY_TEST_COUPLES?: string;
  TEST_PASSWORD_AUTH?: string;
  TOSS_CLIENT_KEY?: string;
  TOSS_SECRET_KEY?: string;
  TOSS_TEST_ORIGIN?: string;
}

/**
 * 토스페이먼츠 키: 클라이언트·시크릿이 같은 갈래일 때만 쓴다. 'API 개별 연동 키'(ck·sk)는 결제창(window: SDK 의 payment()),
 * '결제위젯 연동 키'(gck·gsk)는 결제위젯(widget: SDK 의 widgets(), 결제 페이지에 결제 수단·약관을 그린다)으로 연다.
 * 전자결제 신청 전에는 개발자센터가 문서용 결제위젯 테스트 키(test_gck_docs_·test_gsk_docs_)만 보여 준다.
 */
export interface TossKeys {
  client: string;
  secret: string;
  live: boolean;
  kind: "window" | "widget";
}

const TOSS_PAIRS = [
  { client: "test_ck_", secret: "test_sk_", live: false, kind: "window" },
  { client: "live_ck_", secret: "live_sk_", live: true, kind: "window" },
  { client: "test_gck_", secret: "test_gsk_", live: false, kind: "widget" },
  { client: "live_gck_", secret: "live_gsk_", live: true, kind: "widget" },
] as const;

export function tossKeys(env: PayEnv): TossKeys | null {
  const client = (env.TOSS_CLIENT_KEY ?? "").trim();
  const secret = (env.TOSS_SECRET_KEY ?? "").trim();
  const pair = TOSS_PAIRS.find((p) => client.startsWith(p.client) && secret.startsWith(p.secret));
  return pair ? { client, secret, live: pair.live, kind: pair.kind } : null;
}

/**
 * 시험 둥지는 PAY_TEST_COUPLES 에 적힌 둥지만이다. 모든 둥지("*")는 TEST_PASSWORD_AUTH=1 인 로컬 시험에서만 받는다:
 * 운영에 잘못 넣어도 아무 둥지에나 돈 없이 별이 생기지 않게.
 */
export function payMode(env: PayEnv, coupleId: string): PayMode | null {
  const list = (env.PAY_TEST_COUPLES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const toss = tossKeys(env);
  if (list.includes(coupleId) || (list.includes("*") && env.TEST_PASSWORD_AUTH === "1")) return { via: toss && !toss.live ? "toss" : "mock", test: true };
  if (env.PAY_PROVIDER === "toss" && toss?.live) return { via: "toss", test: false };
  return null;
}

/** 토스페이먼츠 API 주소. 로컬 시험(TEST_PASSWORD_AUTH=1)만 TOSS_TEST_ORIGIN 의 가짜 토스로 보낸다. */
export function tossOrigin(env: PayEnv) {
  return env.TEST_PASSWORD_AUTH === "1" && env.TOSS_TEST_ORIGIN ? env.TOSS_TEST_ORIGIN.replace(/\/+$/, "") : "https://api.tosspayments.com";
}

/** 토스페이먼츠의 결제(Payment 객체)가 이 주문을 끝까지 치렀나: 승인 완료(DONE)이고 주문 번호·금액이 같다 */
export function tossPaid(payment: unknown, order: { id: string; won: number }): boolean {
  const p = payment as { status?: unknown; orderId?: unknown; totalAmount?: unknown } | null;
  return Boolean(p) && p!.status === "DONE" && p!.orderId === order.id && p!.totalAmount === order.won;
}

/** 결제창과 영수증에 적는 주문 이름 */
export const orderName = (stars: number) => `블라썸 별 ${stars}개`;

/** 별 내역에 남는 까닭 */
export const chargeReason = (mode: Pick<PayMode, "via" | "test">) => (mode.via === "mock" ? "시험 충전" : mode.test ? "토스 테스트 충전" : "별 충전");
