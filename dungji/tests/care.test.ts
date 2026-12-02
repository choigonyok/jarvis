import { describe, expect, it } from "vitest";
import { STARTER } from "../shared/catalog";
import { applyCare, careLine, careNeeds, careWord, funAt, funTrend, funWord, MEALS, tickCare, type Care } from "../shared/goods";
import { phrases } from "../shared/news";
import type { Placed } from "../shared/rules";
import { clockWord, spanWord } from "../src/lib/time";
import { offPinsOf } from "../src/pages/care";
import type { ItemView } from "../shared/api";
import { SLOT } from "../src/life/brain";
import { buildWorld } from "../src/life/spots";
import { Stage } from "../src/life/stage";
import { DEFAULT_LOOKS } from "../shared/look";

const HOUR = 3_600_000;
const T0 = Date.parse("2026-12-01T03:00:00Z");
const full = (t = T0): Care => ({ full: 100, clean: 100, mood: 100, t });

describe("캐릭터 돌보기", () => {
  it("배부름은 하루, 깨끗함은 사흘에 다 빈다. 아무것도 켜져 있지 않으면 즐거움은 한 시간에 반 칸(10)씩(0 아래로 가지 않는다)", () => {
    const c = tickCare(full(), T0 + 12 * HOUR);
    expect(c.full).toBe(50);
    expect(c.mood).toBe(0);
    expect(c.clean).toBeCloseTo(83.33, 2);
    expect(c.t).toBe(T0 + 12 * HOUR);
    expect(tickCare(full(), T0 + 3 * HOUR).mood).toBe(70);
    const empty = tickCare(full(), T0 + 100 * HOUR);
    expect(empty).toEqual({ full: 0, clean: 0, mood: 0, t: T0 + 100 * HOUR });
    // 시간이 흐르지 않았으면 그대로
    expect(tickCare(full(), T0)).toEqual(full());
  });

  it("밥은 배가 덜 찼을 때(70 아래) 다 채운다", () => {
    expect(applyCare(full(), "feed", T0 + HOUR)).toBeNull();
    const fed = applyCare(full(), "feed", T0 + 8 * HOUR)!;
    expect(fed.full).toBe(100);
    expect(fed.mood).toBe(20);
    expect(fed.t).toBe(T0 + 8 * HOUR);
  });

  it("씻기기는 꼬질꼬질할 때(60 아래)", () => {
    expect(applyCare(full(), "wash", T0 + 24 * HOUR)).toBeNull();
    expect(applyCare(full(), "wash", T0 + 30 * HOUR)!.clean).toBe(100);
  });

  it("TV: 켠 때부터 30분마다 반 칸(10)씩 3시간까지 오르고, 3시간 30분부터 30분마다 반 칸씩 내린다", () => {
    const MIN = 60_000;
    const on = { tv: T0, music: null };
    expect(funAt(0, T0, T0 + 29 * MIN, on)).toBe(0);
    expect(funAt(0, T0, T0 + 30 * MIN, on)).toBe(10);
    expect(funAt(0, T0, T0 + 3 * HOUR, on)).toBe(60);
    // 3시간에서 3시간 29분 사이는 그대로, 3시간 30분부터 내린다
    expect(funAt(0, T0, T0 + 3 * HOUR + 29 * MIN, on)).toBe(60);
    expect(funAt(0, T0, T0 + 3.5 * HOUR, on)).toBe(50);
    expect(funAt(0, T0, T0 + 5 * HOUR, on)).toBe(20);
    // 켜져 있는 동안은 가만히 있어도 줄지 않는다(아무것도 안 할 때만 준다)
    expect(funAt(50, T0 + 10 * MIN, T0 + 20 * MIN, on)).toBe(50);
    // 이미 켜져 있던 TV 를 중간부터 이어 센다: 2시간 40분 → 4시간이면 3시간에 오르고 3시간 30분·4시간에 내린다
    expect(funAt(40, T0 + 2 * HOUR + 40 * MIN, T0 + 4 * HOUR, on)).toBe(40 + 10 - 10 - 10);
    // 다 차면 넘친 만큼은 버리고, 내려갈 때는 꽉 찬 데서 내려간다
    expect(funAt(90, T0, T0 + 4 * HOUR, on)).toBe(100 - 10 - 10);
  });

  it("음악: 10분마다 한 칸(20)씩 30분까지 오르고, 40분부터 10분마다 한 칸씩 내린다. TV 와 함께 켜면 둘 다 센다", () => {
    const MIN = 60_000;
    const on = { tv: null, music: T0 };
    expect(funAt(0, T0, T0 + 10 * MIN, on)).toBe(20);
    expect(funAt(0, T0, T0 + 30 * MIN, on)).toBe(60);
    expect(funAt(0, T0, T0 + 39 * MIN, on)).toBe(60);
    expect(funAt(0, T0, T0 + 40 * MIN, on)).toBe(40);
    expect(funAt(0, T0, T0 + 60 * MIN, on)).toBe(0);
    const both = { tv: T0, music: T0 };
    expect(funAt(0, T0, T0 + 30 * MIN, both)).toBe(70);
  });

  it("지금 오르나 내리나와 말: 내릴 차례가 오기 전부터(TV 3시간, 음악 30분) 그만 켜 두라고", () => {
    const MIN = 60_000;
    expect(funTrend(undefined, T0)).toEqual({ tv: null, music: null });
    expect(funTrend({ tv: T0, music: null }, T0 + 2 * HOUR).tv).toBe("up");
    expect(funTrend({ tv: T0, music: null }, T0 + 3 * HOUR).tv).toBe("down");
    expect(funTrend({ tv: null, music: T0 }, T0 + 29 * MIN).music).toBe("up");
    expect(funTrend({ tv: null, music: T0 }, T0 + 30 * MIN).music).toBe("down");
    expect(funWord(40, { tv: T0, music: null }, T0 + HOUR)).toBe("TV 보는 중");
    expect(funWord(40, { tv: null, music: T0 }, T0 + 35 * MIN)).toBe("귀가 아파요");
    expect(funWord(40, { tv: T0, music: null }, T0 + 4 * HOUR)).toBe("TV를 너무 봤어요");
    expect(funWord(40, { tv: null, music: null }, T0)).toBe("심심해요");
  });

  it("끄기 아이콘: 즐거움이 내릴 차례인 TV·음악 가운데 켜져 있는 것마다, 그 전이나 꺼진 것에는 없다", () => {
    const MIN = 60_000;
    const item = (id: string, key: string, on: 0 | 1, place: "room" | "storage" = "room"): ItemView => ({ id, key, place, x: 0, y: 0, turn: 0, wall: null, on });
    const items = [item("tv", "tv_stand", 1), item("tv2", "wall_tv", 0), item("rec", "record_player", 1), item("piano", "piano", 1, "storage"), item("lamp", "lamp_floor", 1)];
    const ids = (tv: number | null, music: number | null, now: number) => offPinsOf({ items, fun: { tv, music } }, now).map((p) => `${p.act}:${p.item}`);
    expect(ids(T0, T0, T0 + 29 * MIN)).toEqual([]);
    // 음악은 30분이 지나면(40분에 처음 내린다), TV 는 3시간이 지나면. 꺼 둔 TV·넣어 둔 피아노·스탠드에는 없다
    expect(ids(T0, T0, T0 + 30 * MIN)).toEqual(["off:rec"]);
    expect(ids(T0, T0, T0 + 3 * HOUR)).toEqual(["off:tv", "off:rec"]);
    expect(ids(null, null, T0 + 5 * HOUR)).toEqual([]);
    expect(offPinsOf({ items, fun: { tv: T0, music: null } }, T0 + 3 * HOUR)[0].label).toBe("TV 장 끄기: TV를 너무 오래 봤어요");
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
    // 판의 말과 '오늘 돌볼 것'의 경계가 같다: 심심하다고 하면 TV·음악을 켜 달라는 줄도 선다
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
