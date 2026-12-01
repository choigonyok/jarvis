// 별 충전을 어떻게 받나(worker/paymode.ts 의 payMode): 시험 결제는 적힌 둥지만, 모든 둥지("*")는 로컬 시험에서만,
// 적힌 둥지는 결제 대행사가 붙어도 시험 결제, 아무것도 없으면 충전할 수 없다.

import { describe, expect, it } from "vitest";
import { payMode } from "../worker/paymode";

describe("payMode", () => {
  it("아무것도 없으면 충전할 수 없다", () => {
    expect(payMode({}, "home1")).toBeNull();
    expect(payMode({ PAY_TEST_COUPLES: "" }, "home1")).toBeNull();
  });

  it("적힌 둥지만 시험 결제다(빈칸·빈 칸은 무시)", () => {
    const env = { PAY_TEST_COUPLES: " home1 , ,home2" };
    expect(payMode(env, "home1")).toBe("test");
    expect(payMode(env, "home2")).toBe("test");
    expect(payMode(env, "home3")).toBeNull();
    expect(payMode(env, "home")).toBeNull();
  });

  it('모든 둥지("*")는 TEST_PASSWORD_AUTH=1 인 로컬 시험에서만', () => {
    expect(payMode({ PAY_TEST_COUPLES: "*" }, "home1")).toBeNull();
    expect(payMode({ PAY_TEST_COUPLES: "*", TEST_PASSWORD_AUTH: "0" }, "home1")).toBeNull();
    expect(payMode({ PAY_TEST_COUPLES: "*", TEST_PASSWORD_AUTH: "1" }, "home1")).toBe("test");
  });

  it("결제 대행사가 붙으면 그 대행사로, 적힌 둥지는 그래도 시험 결제", () => {
    const env = { PAY_PROVIDER: "toss", PAY_TEST_COUPLES: "home1" };
    expect(payMode(env, "home1")).toBe("test");
    expect(payMode(env, "home2")).toBe("provider");
    expect(payMode({ PAY_PROVIDER: "toss", PAY_TEST_COUPLES: "*" }, "home2")).toBe("provider");
  });
});
