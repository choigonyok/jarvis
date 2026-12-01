import { describe, expect, it } from "vitest";
import { UNSET_HOME_NAMES } from "../shared/news";
import { WEARS } from "../shared/look";
import { josa, particle, particleRo } from "../src/lib/josa";
import { starsShown } from "../src/lib/stars";
import { wearShown } from "../src/life/drawn";

describe("조사", () => {
  it("받침에 따라: 이에요/예요, 을/를", () => {
    expect(particle("작은 카페", "이에요", "예요")).toBe("예요");
    expect(particle("크리스마스 파티", "이에요", "예요")).toBe("예요");
    expect(particle("겨울 캠핑", "이에요", "예요")).toBe("이에요");
    expect(josa("위젯 스크립트", "을", "를")).toBe("위젯 스크립트를");
    expect(josa("블라썸", "이", "가")).toBe("블라썸이");
  });

  it("으로/로: ㄹ 받침과 받침 없는 말은 '로'", () => {
    expect(particleRo("봄날의 방")).toBe("으로");
    expect(particleRo("달빛 마을")).toBe("로");
    expect(particleRo("새 둥지")).toBe("로");
    expect(particleRo("블라썸")).toBe("으로");
  });
});

describe("별로 사는 것을 보일까", () => {
  it("결제가 붙었거나 별이 있을 때만", () => {
    expect(starsShown({ payments: false, stars: 0 })).toBe(false);
    expect(starsShown({ payments: undefined, stars: undefined })).toBe(false);
    expect(starsShown({ payments: true, stars: 0 })).toBe(true);
    expect(starsShown({ payments: false, stars: 5 })).toBe(true);
  });
});

describe("손그림 캐릭터에 보이는 옷", () => {
  it("캐릭터·색·상황복은 보이고, 후드는 보이지 않고, 모자·망토·안경은 그림이 있는 것만", () => {
    expect(wearShown("char_bear")).toBe(true);
    expect(wearShown("color_palesky")).toBe(true);
    expect(wearShown("hood_bear")).toBe(false);
    expect(wearShown("hat_santa")).toBe(true);
    expect(wearShown("cape_santa")).toBe(true);
    expect(wearShown("hat_beret")).toBe(false);
    expect(wearShown("glasses_round")).toBe(false);
    expect(wearShown("no_such_thing")).toBe(false);
    // 상황복은 덧그림이 있는 것만
    const outfits = WEARS.filter((w) => w.slot === "outfit");
    expect(outfits.some((w) => wearShown(w.key))).toBe(true);
  });
});

describe("이름을 정하지 않은 블라썸", () => {
  it("새 블라썸의 이름이 맨 앞, 예전 이름도 빈칸으로 연다", () => {
    expect(UNSET_HOME_NAMES[0]).toBe("우리 블라썸");
    expect(UNSET_HOME_NAMES).toContain("우리 둥지");
  });
});
