import { describe, expect, it } from "vitest";
import { STARTER } from "../shared/catalog";
import { applyCare, careLine, careNeeds, careWord, MEALS, PLAY_GAIN, tickCare, type Care } from "../shared/goods";
import { phrases } from "../shared/news";
import type { Placed } from "../shared/rules";
import { clockWord, spanWord } from "../src/lib/time";
import { SLOT } from "../src/life/brain";
import { buildWorld } from "../src/life/spots";
import { Stage } from "../src/life/stage";
import { DEFAULT_LOOKS } from "../shared/look";

const HOUR = 3_600_000;
const T0 = Date.parse("2026-12-01T03:00:00Z");
const full = (t = T0): Care => ({ full: 100, clean: 100, mood: 100, t });

describe("캐릭터 돌보기", () => {
  it("배부름·기분은 하루, 깨끗함은 사흘에 다 빈다(0 아래로 가지 않는다)", () => {
    const c = tickCare(full(), T0 + 12 * HOUR);
    expect(c.full).toBe(50);
    expect(c.mood).toBe(50);
    expect(c.clean).toBeCloseTo(83.33, 2);
    expect(c.t).toBe(T0 + 12 * HOUR);
    const empty = tickCare(full(), T0 + 100 * HOUR);
    expect(empty).toEqual({ full: 0, clean: 0, mood: 0, t: T0 + 100 * HOUR });
    // 시간이 흐르지 않았으면 그대로
    expect(tickCare(full(), T0)).toEqual(full());
  });

  it("밥은 배가 덜 찼을 때(70 아래) 다 채운다", () => {
    expect(applyCare(full(), "feed", T0 + HOUR)).toBeNull();
    const fed = applyCare(full(), "feed", T0 + 8 * HOUR)!;
    expect(fed.full).toBe(100);
    expect(fed.mood).toBeCloseTo(66.67, 2);
    expect(fed.t).toBe(T0 + 8 * HOUR);
  });

  it("씻기기는 꼬질꼬질할 때(60 아래), 놀기는 신나 있지 않을 때(80 아래) 기분을 40 올린다", () => {
    expect(applyCare(full(), "wash", T0 + 24 * HOUR)).toBeNull();
    expect(applyCare(full(), "wash", T0 + 30 * HOUR)!.clean).toBe(100);
    expect(applyCare(full(), "play", T0 + 4 * HOUR)).toBeNull();
    expect(applyCare(full(), "play", T0 + 6 * HOUR)!.mood).toBe(75 + PLAY_GAIN > 100 ? 100 : 75 + PLAY_GAIN);
    expect(applyCare({ ...full(), mood: 10 }, "play", T0)!.mood).toBe(10 + PLAY_GAIN);
  });

  it("바라는 것과 말: 가장 급한 것 하나", () => {
    expect(careNeeds({ full: 69, clean: 59, mood: 49 })).toEqual({ hungry: true, dirty: true, bored: true });
    expect(careNeeds({ full: 70, clean: 60, mood: 50 })).toEqual({ hungry: false, dirty: false, bored: false });
    expect(careLine({ full: 20, clean: 10, mood: 10 })).toBe("배고파해요");
    expect(careLine({ full: 80, clean: 10, mood: 10 })).toBe("시무룩해요");
    expect(careLine({ full: 50, clean: 10, mood: 90 })).toBe("출출해해요");
    expect(careLine({ full: 90, clean: 40, mood: 90 })).toBe("꼬질꼬질해요");
    expect(careLine({ full: 90, clean: 90, mood: 40 })).toBe("심심해해요");
    expect(careLine({ full: 90, clean: 90, mood: 90 })).toBe("기분 좋아요");
    expect(careLine({ full: 90, clean: 90, mood: 62 })).toBe("잘 지내요");
    // 판의 말과 '오늘 돌볼 것'의 경계가 같다: 심심하다고 하면 놀아 달라는 줄도 선다
    expect(careWord("mood", 62)).toBe("괜찮아요");
    expect(careWord("mood", 49)).toBe("심심해요");
    expect(careWord("full", 30)).toBe("출출해요");
    expect(careWord("clean", 24)).toBe("씻고 싶어요");
    expect(careWord("mood", 29)).toBe("시무룩해요");
  });

  it("도시락은 하나씩 사서 냉장고에 넣는다(한도는 냉장고 칸)", () => {
    expect(MEALS.count).toBe(1);
    expect(MEALS.price).toBeGreaterThan(0);
  });

  it("상대에게 알리는 말: 나를 돌봤으면 한 일, 상대를 돌봤으면 해 준 일", () => {
    expect(phrases([{ k: "care", what: "feed", self: true }], "2026-12-01")).toEqual(["밥을 먹었어요"]);
    expect(phrases([{ k: "care", what: "feed", self: false }], "2026-12-01")).toEqual(["밥을 차려 줬어요"]);
    expect(phrases([{ k: "care", what: "wash", self: true }, { k: "care", what: "wash", self: false }], "2026-12-01")).toEqual(["씻겨 줬어요"]);
    expect(phrases([{ k: "care", what: "play", self: false }], "2026-12-01")).toEqual(["놀아 줬어요"]);
    expect(phrases([{ k: "care", what: "play", self: true }], "2026-12-01")).toEqual(["신나게 놀았어요"]);
  });
});

describe("잠든 상대", () => {
  const starter = (): Placed[] => STARTER.map((s, i) => ({ id: `s${i}`, key: s.key, x: s.x, y: s.y, turn: s.turn ?? 0, wall: s.wall ?? null }));
  const kst = (iso: string) => Date.parse(`${iso}+09:00`);
  const stageAt = (t: number) => {
    const stage = new Stage("home-sleep", buildWorld(7, starter()), new Set());
    stage.setActors([
      { id: "sky", name: "하늘", look: DEFAULT_LOOKS[0], guest: false, waiting: false },
      { id: "sea", name: "바다", look: DEFAULT_LOOKS[1], guest: false, waiting: false },
    ]);
    stage.offset = t - Date.now();
    return stage;
  };

  it("밤에 자는 사람: 밤 11시 무렵부터 아침 7시 무렵까지(뒤척인 틈은 잇는다)", () => {
    const stage = stageAt(kst("2026-11-30T02:00:00"));
    const span = stage.sleepSpan("sea");
    expect(span).not.toBeNull();
    expect(span!.from).toBeGreaterThanOrEqual(kst("2026-11-29T22:30:00"));
    expect(span!.from).toBeLessThan(kst("2026-11-29T23:30:00"));
    expect(span!.to).toBeGreaterThanOrEqual(kst("2026-11-30T07:00:00"));
    expect(span!.to).toBeLessThan(kst("2026-11-30T07:30:00"));
  });

  it("처음은 그 사람이 둥지를 나간 때보다 앞서지 않는다", () => {
    const stage = stageAt(kst("2026-11-30T02:00:00"));
    const left = kst("2026-11-30T00:40:00");
    expect(stage.sleepSpan("sea", left)!.from).toBe(left);
  });

  it("깨어 있으면 없다", () => {
    const t = kst("2026-11-30T12:00:00");
    const stage = stageAt(t);
    const n = Math.floor(stage.now() / SLOT);
    if (stage.brain.mind("sea", n)?.act !== "sleep") expect(stage.sleepSpan("sea")).toBeNull();
    expect(stage.sleepSpan("nobody")).toBeNull();
  });

  it("시각과 흐른 시간을 말로", () => {
    expect(clockWord(kst("2026-11-29T23:40:00"))).toBe("밤 11시 40분");
    expect(clockWord(kst("2026-11-30T00:10:00"))).toBe("밤 12시 10분");
    expect(clockWord(kst("2026-11-30T02:00:00"))).toBe("새벽 2시");
    expect(clockWord(kst("2026-11-30T07:00:00"))).toBe("아침 7시");
    expect(clockWord(kst("2026-11-30T12:30:00"))).toBe("낮 12시 30분");
    expect(clockWord(kst("2026-11-30T15:05:00"))).toBe("오후 3시 5분");
    expect(spanWord(30_000)).toBe("방금");
    expect(spanWord(25 * 60_000)).toBe("25분");
    expect(spanWord(2 * HOUR)).toBe("2시간");
    expect(spanWord(7 * HOUR + 40 * 60_000)).toBe("7시간 40분");
  });
});
