// 이 둥지의 별 충전을 무엇으로 받나: 시험 결제(PAY_TEST_COUPLES), 결제 대행사(PAY_PROVIDER), 둘 다 아니면 못 한다.
// Cloudflare 타입을 쓰지 않는 계산이라 단위 시험(tests/pay.test.ts)이 Worker 없이 부른다. 충전의 길은 worker/pay.ts.

/** 이 둥지의 충전: 시험 결제(test), 결제 대행사(provider). 둘 다 아니면 충전할 수 없다(null). */
export type PayMode = "test" | "provider";

/** 시험 결제로 만든 주문의 대행사 이름(charges.provider) */
export const TEST_PROVIDER = "test";

/**
 * 시험 결제는 PAY_TEST_COUPLES 에 적힌 둥지만 켠다. 모든 둥지("*")는 TEST_PASSWORD_AUTH=1 인 로컬 시험에서만 받는다:
 * 운영에 잘못 넣어도 아무 둥지에나 돈 없이 별이 생기지 않게. 적힌 둥지는 결제 대행사가 붙어도 시험 결제다.
 */
export function payMode(env: { PAY_PROVIDER?: string; PAY_TEST_COUPLES?: string; TEST_PASSWORD_AUTH?: string }, coupleId: string): PayMode | null {
  const list = (env.PAY_TEST_COUPLES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.includes(coupleId) || (list.includes("*") && env.TEST_PASSWORD_AUTH === "1")) return "test";
  return env.PAY_PROVIDER ? "provider" : null;
}
