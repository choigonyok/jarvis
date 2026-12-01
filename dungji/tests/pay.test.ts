// 별 충전을 무엇으로 받나(worker/paymode.ts): 시험 둥지는 적힌 둥지만(모든 둥지 "*" 는 로컬 시험에서만), 시험 둥지는 토스
// 테스트 키가 있으면 토스 결제창·없으면 블라썸 안의 시험 결제창, 라이브 키는 PAY_PROVIDER=toss 일 때 모두에게(시험 둥지는 여전히
// 돈 없이), 키는 클라이언트·시크릿이 같은 갈래여야, 토스의 답(Payment)은 DONE·주문 번호·금액이 다 맞아야 치른 것.

import { describe, expect, it } from "vitest";
import { chargeReason, orderName, payMode, tossKeys, tossOrigin, tossPaid } from "../worker/paymode";

const TEST = { TOSS_CLIENT_KEY: "test_ck_abc", TOSS_SECRET_KEY: "test_sk_abc" };
const LIVE = { TOSS_CLIENT_KEY: "live_ck_abc", TOSS_SECRET_KEY: "live_sk_abc" };

describe("payMode", () => {
  it("아무것도 없으면 충전할 수 없다", () => {
    expect(payMode({}, "home1")).toBeNull();
    expect(payMode({ PAY_TEST_COUPLES: "" }, "home1")).toBeNull();
    expect(payMode({ PAY_PROVIDER: "toss" }, "home1")).toBeNull();
  });

  it("적힌 둥지만 시험 둥지다(빈칸·빈 칸은 무시), 토스 키가 없으면 블라썸 안의 시험 결제창", () => {
    const env = { PAY_TEST_COUPLES: " home1 , ,home2" };
    expect(payMode(env, "home1")).toEqual({ via: "mock", test: true });
    expect(payMode(env, "home2")).toEqual({ via: "mock", test: true });
    expect(payMode(env, "home3")).toBeNull();
    expect(payMode(env, "home")).toBeNull();
  });

  it('모든 둥지("*")는 TEST_PASSWORD_AUTH=1 인 로컬 시험에서만', () => {
    expect(payMode({ PAY_TEST_COUPLES: "*" }, "home1")).toBeNull();
    expect(payMode({ PAY_TEST_COUPLES: "*", TEST_PASSWORD_AUTH: "0" }, "home1")).toBeNull();
    expect(payMode({ PAY_TEST_COUPLES: "*", TEST_PASSWORD_AUTH: "1" }, "home1")).toEqual({ via: "mock", test: true });
  });

  it("시험 둥지는 토스 테스트 키가 있으면 토스 결제창(돈 없음), 다른 둥지는 테스트 키로 충전하지 못한다", () => {
    const env = { PAY_TEST_COUPLES: "home1", ...TEST };
    expect(payMode(env, "home1")).toEqual({ via: "toss", test: true });
    expect(payMode({ PAY_TEST_COUPLES: "home1", TOSS_CLIENT_KEY: "test_gck_x", TOSS_SECRET_KEY: "test_gsk_y" }, "home1")).toEqual({ via: "toss", test: true });
    expect(payMode(env, "home2")).toBeNull();
    expect(payMode({ ...env, PAY_PROVIDER: "toss" }, "home2")).toBeNull();
  });

  it("라이브 키는 PAY_PROVIDER=toss 일 때 모두가 진짜로, 시험 둥지는 그래도 블라썸 안의 시험 결제창", () => {
    expect(payMode({ ...LIVE }, "home2")).toBeNull();
    expect(payMode({ ...LIVE, PAY_PROVIDER: "toss" }, "home2")).toEqual({ via: "toss", test: false });
    expect(payMode({ ...LIVE, PAY_PROVIDER: "other" }, "home2")).toBeNull();
    expect(payMode({ ...LIVE, PAY_PROVIDER: "toss", PAY_TEST_COUPLES: "home1" }, "home1")).toEqual({ via: "mock", test: true });
  });
});

describe("tossKeys", () => {
  it("클라이언트·시크릿이 같은 갈래일 때만: 결제창 키(ck·sk)는 window, 결제위젯 키(gck·gsk)는 widget", () => {
    expect(tossKeys(TEST)).toEqual({ client: "test_ck_abc", secret: "test_sk_abc", live: false, kind: "window" });
    expect(tossKeys(LIVE)).toEqual({ client: "live_ck_abc", secret: "live_sk_abc", live: true, kind: "window" });
    expect(tossKeys({ TOSS_CLIENT_KEY: "test_gck_docs_x", TOSS_SECRET_KEY: "test_gsk_docs_y" })).toEqual({ client: "test_gck_docs_x", secret: "test_gsk_docs_y", live: false, kind: "widget" });
    expect(tossKeys({ TOSS_CLIENT_KEY: "live_gck_x", TOSS_SECRET_KEY: "live_gsk_y" })?.kind).toBe("widget");
    expect(tossKeys({ TOSS_CLIENT_KEY: "test_ck_abc", TOSS_SECRET_KEY: "live_sk_abc" })).toBeNull();
    expect(tossKeys({ TOSS_CLIENT_KEY: "test_gck_abc", TOSS_SECRET_KEY: "test_sk_abc" })).toBeNull();
    expect(tossKeys({ TOSS_CLIENT_KEY: "test_ck_abc", TOSS_SECRET_KEY: "test_gsk_abc" })).toBeNull();
    expect(tossKeys({ TOSS_CLIENT_KEY: " test_ck_abc ", TOSS_SECRET_KEY: "test_sk_abc\n" })?.client).toBe("test_ck_abc");
    expect(tossKeys({})).toBeNull();
  });
});

describe("tossOrigin", () => {
  it("가짜 토스는 로컬 시험에서만", () => {
    expect(tossOrigin({})).toBe("https://api.tosspayments.com");
    expect(tossOrigin({ TOSS_TEST_ORIGIN: "http://127.0.0.1:8819" })).toBe("https://api.tosspayments.com");
    expect(tossOrigin({ TOSS_TEST_ORIGIN: "http://127.0.0.1:8819/", TEST_PASSWORD_AUTH: "1" })).toBe("http://127.0.0.1:8819");
  });
});

describe("tossPaid", () => {
  const order = { id: "order12345", won: 3300 };
  it("승인 완료(DONE)이고 주문 번호·금액이 같아야 치른 것", () => {
    expect(tossPaid({ status: "DONE", orderId: "order12345", totalAmount: 3300 }, order)).toBe(true);
    expect(tossPaid({ status: "IN_PROGRESS", orderId: "order12345", totalAmount: 3300 }, order)).toBe(false);
    expect(tossPaid({ status: "DONE", orderId: "other", totalAmount: 3300 }, order)).toBe(false);
    expect(tossPaid({ status: "DONE", orderId: "order12345", totalAmount: 33 }, order)).toBe(false);
    expect(tossPaid({ status: "DONE", orderId: "order12345", totalAmount: "3300" }, order)).toBe(false);
    expect(tossPaid(null, order)).toBe(false);
  });
});

describe("주문 이름·내역", () => {
  it("결제창의 주문 이름과 별 내역의 까닭", () => {
    expect(orderName(30)).toBe("블라썸 별 30개");
    expect(chargeReason({ via: "mock", test: true })).toBe("시험 충전");
    expect(chargeReason({ via: "toss", test: true })).toBe("토스 테스트 충전");
    expect(chargeReason({ via: "toss", test: false })).toBe("별 충전");
  });
});
