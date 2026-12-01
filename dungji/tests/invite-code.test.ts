import { describe, expect, it } from "vitest";
import { CONFUSABLE, HANGUL, tidyCode } from "../src/lib/invite-code";

describe("초대 코드에 없는 글자", () => {
  it("0·1·I·O 는 코드에 들어가지 않는다", () => {
    expect(CONFUSABLE.test("ABC0EF")).toBe(true);
    expect(CONFUSABLE.test("ABCIEF")).toBe(true);
    expect(CONFUSABLE.test("ABC234")).toBe(false);
    expect(CONFUSABLE.test("KQX4PA")).toBe(false);
  });
});

describe("초대 코드 칸의 글자 고르기", () => {
  it("붙여 넣은 하이픈·빈칸·점은 빼고 대문자로", () => {
    expect(tidyCode("abc-234")).toBe("ABC234");
    expect(tidyCode(" ab c 2.34 ")).toBe("ABC234");
    expect(tidyCode("ABC–234")).toBe("ABC234");
  });
  it("전각 글자는 반각으로", () => {
    expect(tidyCode("ＡＢＣ２３４")).toBe("ABC234");
  });
  it("여섯 글자까지", () => {
    expect(tidyCode("ABC2345")).toBe("ABC234");
    expect(tidyCode("ab")).toBe("AB");
  });
  it("한글이 섞이면 손대지 않는다(입력기가 조합하는 중일 수 있다)", () => {
    expect(tidyCode("뮻234")).toBe("뮻234");
    expect(tidyCode("ㅁㅠㅊ")).toBe("ㅁㅠㅊ");
    expect(HANGUL.test("ABC234")).toBe(false);
    expect(HANGUL.test("AB마")).toBe(true);
  });
});
