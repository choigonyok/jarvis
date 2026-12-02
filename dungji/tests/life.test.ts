import { describe, expect, it } from "vitest";
import { itemDef, ROOM_START, STARTER } from "../shared/catalog";
import { allowance, beauty, completeSets, SETS } from "../shared/beauty";
import { anniversaryGift, anniversaryOn, dayCount, nextAnniversary, nextRoom, ROOM_STEPS, togetherDays } from "../shared/growth";
import { coupleLook, DEFAULT_LOOKS, DEFAULT_OUTFITS, lookProblem, readLook } from "../shared/look";
import { phrases } from "../shared/news";
import { skyOf } from "../shared/places";
import type { Placed } from "../shared/rules";
import { add, due, SOON } from "../worker/tell";
import { Brain, placeOfMind, SLOT, type Mind } from "../src/life/brain";
import { along, lengthOf, route } from "../src/life/path";
import { approachCells, buildWorld, cellsAround, clash, spotKey, spotsNear, tapShape } from "../src/life/spots";
import { Stage } from "../src/life/stage";
import { headAt } from "../src/life/lie";
import { drawnLie } from "../src/room/drawn";
import { proj, tapPoint } from "../src/room/iso";
import { asTurn, turnPoint } from "../src/room/model";

const KST = 9 * 3_600_000;
const at = (day: string, hour = 12) => Date.parse(`${day}T00:00:00Z`) - KST + hour * 3_600_000;

describe("넓어지는 방", () => {
  it("둥지에서 함께한 날: 함께 살기 시작한 날이 1일째", () => {
    expect(togetherDays(null, at("2026-11-29"))).toBe(0);
    expect(togetherDays(at("2026-11-29", 23), at("2026-11-29", 23.5))).toBe(1);
    // 한국 시각 자정을 넘으면 다음 날
    expect(togetherDays(at("2026-11-29", 23.9), at("2026-11-30", 0.1))).toBe(2);
    expect(togetherDays(at("2026-11-01"), at("2026-11-30"))).toBe(30);
  });

  it("한 칸씩, 12칸까지", () => {
    expect(nextRoom(ROOM_START)?.size).toBe(8);
    expect(nextRoom(11)?.size).toBe(12);
    expect(nextRoom(12)).toBeNull();
    // 날과 값은 차례로 늘어난다
    for (let i = 1; i < ROOM_STEPS.length; i++) {
      expect(ROOM_STEPS[i].days).toBeGreaterThan(ROOM_STEPS[i - 1].days);
      expect(ROOM_STEPS[i].price).toBeGreaterThan(ROOM_STEPS[i - 1].price);
    }
  });
});

describe("기념일", () => {
  it("처음 만난 날이 1일째: 50일, 100일마다, 해마다", () => {
    expect(dayCount("2026-01-01", "2026-01-01")).toBe(1);
    expect(anniversaryOn("2026-01-01", "2026-04-10")?.label).toBe("100일");
    expect(anniversaryOn("2026-01-01", "2026-02-19")?.label).toBe("50일");
    expect(anniversaryOn("2026-01-01", "2026-04-11")).toBeNull();
    expect(anniversaryOn("2025-11-29", "2026-11-29")).toMatchObject({ kind: "year", n: 1, label: "1주년", key: "anniv:year:1" });
    expect(anniversaryOn(null, "2026-11-29")).toBeNull();
    // 만나기 전 날은 기념일이 아니다
    expect(anniversaryOn("2026-12-01", "2026-11-29")).toBeNull();
  });

  it("2월 29일에 만났으면 평년에는 2월 28일", () => {
    expect(anniversaryOn("2024-02-29", "2025-02-28")?.label).toBe("1주년");
    expect(anniversaryOn("2024-02-29", "2028-02-29")?.label).toBe("4주년");
    expect(anniversaryOn("2024-02-29", "2028-02-28")).toBeNull();
  });

  it("다음 기념일과 남은 날", () => {
    const n = nextAnniversary("2026-11-01", "2026-11-29");
    expect(n).toMatchObject({ label: "50일", day: "2026-12-20", inDays: 21 });
    expect(nextAnniversary("2026-01-01", "2026-04-10")?.inDays).toBe(0);
  });

  it("선물: 해마다는 케이크, 천 일마다는 추억 나무, 그 밖에는 풍선", () => {
    expect(anniversaryGift(anniversaryOn("2025-11-29", "2026-11-29")!)).toBe("cake_stand");
    expect(anniversaryGift(anniversaryOn("2023-01-01", "2025-09-26")!)).toBe("memory_tree");
    expect(anniversaryGift(anniversaryOn("2026-01-01", "2026-04-10")!)).toBe("balloons");
  });
});

const starter = (): Placed[] => STARTER.map((s, i) => ({ id: `s${i}`, key: s.key, x: s.x, y: s.y, turn: s.turn ?? 0, wall: s.wall ?? null }));

describe("예쁨과 용돈", () => {
  it("빈 방은 낮고, 여러 가지를 알맞게 놓으면 높다", () => {
    const empty = beauty([], 7, 0).score;
    const room = beauty(
      starter().map((p) => ({ ...p, plant: p.key.startsWith("plant_") ? { water: 90, wilted: false } : undefined })),
      7,
      0,
    ).score;
    expect(empty).toBe(10); // 깨끗함만
    expect(room).toBeGreaterThan(empty + 15);
    expect(room).toBeLessThanOrEqual(100);
  });

  it("먼지가 쌓이면 깨끗함 점수가 줄고, 시든 화분은 세지 않는다", () => {
    const items = starter().map((p) => ({ ...p, plant: p.key.startsWith("plant_") ? { water: 90, wilted: false } : undefined }));
    expect(beauty(items, 7, 12).score).toBeLessThan(beauty(items, 7, 0).score);
    const dry = items.map((i) => (i.plant ? { ...i, plant: { water: 0, wilted: true } } : i));
    expect(beauty(dry, 7, 0).score).toBeLessThan(beauty(items, 7, 0).score);
  });

  it("세트를 다 놓으면 완성", () => {
    const set = SETS[0];
    expect(completeSets(set.items).map((s) => s.key)).toContain(set.key);
    expect(completeSets(set.items.slice(1))).toHaveLength(0);
  });

  it("용돈은 10~35", () => {
    expect(allowance(0)).toBe(10);
    expect(allowance(100)).toBe(35);
    expect(allowance(250)).toBe(35);
  });
});

describe("옷", () => {
  it("모르는 값은 처음 모습으로", () => {
    expect(readLook(null, 0).hood).toBe(DEFAULT_LOOKS[0].hood);
    expect(readLook(null, 1).hood).toBe(DEFAULT_LOOKS[1].hood);
    expect(readLook("{bad", 0).hood).toBe("hood_bear");
    expect(readLook(JSON.stringify({ hood: "hat_cap", color: "color_mint", hat: "hood_cat" }), 0)).toEqual({ char: "char_bear", hood: "hood_bear", color: "color_mint", hat: null, cape: null, glasses: null, outfits: DEFAULT_OUTFITS });
  });

  it("캐릭터: 먼저 온 사람은 곰, 나중에 온 사람은 토끼, 고른 캐릭터는 그대로", () => {
    expect(readLook(null, 0).char).toBe("char_bear");
    expect(readLook(null, 1).char).toBe("char_rabbit");
    expect(readLook(JSON.stringify({ hood: "hood_bear", color: "color_palesky" }), 1).char).toBe("char_rabbit");
    expect(readLook(JSON.stringify({ char: "char_cat", hood: "hood_bear", color: "color_cream" }), 0).char).toBe("char_cat");
    expect(readLook(JSON.stringify({ char: "hood_cat", hood: "hood_bear", color: "color_cream" }), 0).char).toBe("char_bear");
  });

  it("사람마다 처음 색이 같은 사람은 늘 같다", () => {
    expect(readLook(null, 0, "user-a")).toEqual(readLook(null, 0, "user-a"));
    const colors = new Set(["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => readLook(null, 0, id).color));
    expect(colors.size).toBeGreaterThan(1);
  });

  it("입으려면 가진 옷이어야 한다", () => {
    const owned = new Set(["hood_rabbit", "hat_beret"]);
    expect(lookProblem({ hood: "hood_rabbit", color: "color_cream", hat: "hat_beret", glasses: null }, owned)).toBeNull();
    expect(lookProblem({ hood: "hood_frog", color: "color_cream", hat: null, glasses: null }, owned)).toMatch(/후드/);
    expect(lookProblem({ hood: "hood_bear", color: "color_lemon", hat: null, glasses: null }, owned)).toMatch(/색/);
    expect(lookProblem({ hood: "hood_bear", color: "color_cream", hat: "glasses_sun", glasses: null }, owned)).toMatch(/모자/);
    // 캐릭터는 누구나 무료로 바꾸고, 빠져도 된다(지금 캐릭터를 둔다)
    expect(lookProblem({ char: "char_cat", hood: "hood_bear", color: "color_palepink", hat: null, glasses: null }, new Set())).toBeNull();
    expect(lookProblem({ char: "hood_cat", hood: "hood_bear", color: "color_cream", hat: null, glasses: null }, owned)).toMatch(/캐릭터/);
  });

  it("커플룩: 같은 후드를 같은 색으로, 손그림 캐릭터는 같은 색이면(후드가 그려지지 않는다)", () => {
    const a = { char: "char_bear", hood: "hood_cat", color: "color_mint", hat: null, glasses: null, outfits: { ...DEFAULT_OUTFITS } };
    expect(coupleLook(a, { ...a, hat: "hat_beret" })).toBe(true);
    expect(coupleLook(a, { ...a, color: "color_pink" })).toBe(false);
    expect(coupleLook(a, { ...a, hood: "hood_bear" })).toBe(false);
    expect(coupleLook(a, { ...a, char: "char_rabbit", hood: "hood_bear" }, true)).toBe(true);
    expect(coupleLook(a, { ...a, color: "color_pink" }, true)).toBe(false);
  });
});

describe("날씨", () => {
  it("WMO 코드", () => {
    expect(skyOf(0)).toBe("clear");
    expect(skyOf(3)).toBe("cloudy");
    expect(skyOf(45)).toBe("fog");
    expect(skyOf(63)).toBe("rain");
    expect(skyOf(73)).toBe("snow");
    expect(skyOf(95)).toBe("storm");
  });
});

describe("알리기", () => {
  it("콕 찌르기는 모으지 않고 곧 보낸다", () => {
    const now = 1_000_000;
    const p = add(undefined, [{ k: "poke" }], now, true);
    expect(due(p)).toBe(now + SOON);
    const q = add(undefined, [{ k: "buy", name: "의자" }], now, true);
    expect(due(q)).toBeGreaterThan(now + SOON);
  });

  it("새 한 일의 말", () => {
    expect(phrases([{ k: "poke" }, { k: "buy", name: "의자" }], "2026-11-29")[0]).toBe("콕 찔렀어요");
    expect(phrases([{ k: "grow", size: 8 }], "2026-11-29")).toEqual(["방을 8칸으로 넓혔어요"]);
    expect(phrases([{ k: "gift", name: "고양이 후드", to: "partner" }], "2026-11-29")).toEqual(["고양이 후드를 선물했어요"]);
    expect(phrases([{ k: "gift", name: "의자", to: "home", home: "달빛 다락방" }], "2026-11-29")).toEqual(["달빛 다락방에 의자를 보냈어요"]);
  });
});

describe("방 안의 길과 자리", () => {
  const world = buildWorld(7, starter());

  it("가구 칸은 걸을 수 없고, 길은 가구를 돌아간다", () => {
    expect(world.walkable(0, 1)).toBe(false); // 침대
    expect(world.walkable(3, 3)).toBe(true); // 러그 위
    expect(world.walkable(2, 0)).toBe(false); // 서랍장
    const path = route(world, { x: 4.5, y: 0.5 }, { x: 2.5, y: 4.5 })!;
    expect(path).not.toBeNull();
    for (let d = 0; d <= lengthOf(path); d += 0.1) {
      const { p } = along(path, d);
      expect(world.walkable(Math.floor(p.x), Math.floor(p.y))).toBe(true);
    }
  });

  it("침대에는 두 자리(짝), 창문 앞에는 보는 자리", () => {
    const bed = world.spots.filter((s) => s.key === "bed_wood");
    expect(bed).toHaveLength(2);
    expect(bed[0].pair).toBe(1);
    expect(bed.every((s) => s.inside && s.act === "sleep")).toBe(true);
    const win = world.spots.filter((s) => s.key === "wall_window");
    expect(win.length).toBeGreaterThan(0);
    expect(win[0].face).toBeCloseTo(-Math.PI / 2); // 오른쪽 벽을 본다
  });

  it("손으로 그린 침대: 누운 머리는 그림이 정한 머리 자리에, 자세(기울기)도 그대로", () => {
    for (const turn of [0, 1, 2, 3]) {
      const w = buildWorld(6, [{ id: "b", key: "bed_wood", x: 1, y: 1, turn, wall: null }]);
      const bed = w.spots.filter((s) => s.key === "bed_wood");
      expect(bed, `${turn}`).toHaveLength(2);
      const [ox, oy] = proj(1, 1);
      for (const s of bed) {
        const fit = drawnLie("bed_wood", asTurn(turn), s.index === 0 ? 0 : 1)!;
        const [hx, hy] = headAt(s.at.x, s.at.y, s.z, s.face);
        expect(hx - ox, `${turn} ${s.index}`).toBeCloseTo(fit.head[0], 6);
        expect(hy - oy, `${turn} ${s.index}`).toBeCloseTo(fit.head[1], 6);
        // 자세는 그림이 정한 각도 그대로(blossome_가구.psd 의 3D 자리 예시에 맞춘 값, 두 사람 모두 거의 수평)
        expect(s.tilt, `${turn}`).toBeCloseTo(fit.tilt, 6);
        expect(Math.abs(s.tilt ?? 0), `${turn}`).toBeLessThanOrEqual(3);
        // 누운 자리는 침대 넓이 안
        expect(s.at.x).toBeGreaterThan(1);
        expect(s.at.y).toBeGreaterThan(1);
        expect(s.at.x).toBeLessThan(3);
        expect(s.at.y).toBeLessThan(3);
      }
      // 두 사람은 침대의 양쪽에
      expect(Math.hypot(bed[0].at.x - bed[1].at.x, bed[0].at.y - bed[1].at.y), `${turn}`).toBeGreaterThan(0.6);
    }
  });

  it("처음 방의 원목 침대는 양쪽 다 방 바닥에서 들어간다(옷걸이에 막힌 왼쪽은 머리판 뒤 구석 말고 발치로)", () => {
    const bed = world.spots.filter((s) => s.key === "bed_wood");
    for (const s of bed) {
      const path = route(world, { x: 4.5, y: 4.5 }, s.from);
      expect(path, `${s.index} ${JSON.stringify(s.from)}`).not.toBeNull();
    }
    // 왼쪽 자리는 머리판 뒤 (0, 0)·(1, 0) 구석이 아니라 침대 발치 (1, 3)에서
    expect(bed[0].from).toEqual({ x: 1.5, y: 3.5 });
  });

  it("돌린 의자 앞에 식탁이 있으면 밥 먹는 자리", () => {
    const room: Placed[] = [
      { id: "t", key: "table_dining", x: 5, y: 2, turn: 1, wall: null },
      { id: "c", key: "chair_wood", x: 6, y: 2, turn: 3, wall: null },
    ];
    const w = buildWorld(7, room);
    const chair = w.spots.find((s) => s.item === "c")!;
    expect(chair.act).toBe("eat");
    expect(Math.cos(chair.face)).toBeCloseTo(-1); // -x(식탁 쪽)를 본다
  });
});

describe("스스로 지내기", () => {
  const world = buildWorld(7, [...starter(), { id: "sofa", key: "sofa_two", x: 2, y: 0, turn: 0, wall: null }]);
  const who = [
    { id: "sky", guest: false, waiting: false },
    { id: "sea", guest: false, waiting: false },
  ];

  it("어느 창에서 언제 계산을 시작해도 같은 칸에 같은 일", () => {
    const t = Date.parse("2026-11-29T05:00:00Z");
    const n = Math.floor(t / SLOT);
    const a = new Brain("home1", world, who, new Set());
    const b = new Brain("home1", world, who, new Set());
    // a 는 앞 칸들부터 차례로, b 는 바로 그 칸을
    for (let k = n - 20; k <= n; k++) a.mind("sky", k);
    for (let k = n; k <= n + 30; k++) {
      const x = a.mind("sky", k);
      const y = b.mind("sky", k);
      expect(x?.act).toBe(y?.act);
      expect(x?.spot?.item ?? null).toBe(y?.spot?.item ?? null);
      expect(a.mind("sea", k)?.act).toBe(b.mind("sea", k)?.act);
    }
  });

  it("둘이 같은 칸에 같은 자리를 고르지 않는다", () => {
    const brain = new Brain("home2", world, who, new Set());
    const n0 = Math.floor(Date.parse("2026-11-29T03:00:00Z") / SLOT);
    for (let n = n0; n < n0 + 200; n++) {
      const a = brain.mind("sky", n)?.spot;
      const b = brain.mind("sea", n)?.spot;
      if (a && b) expect(`${a.item}:${a.index}`).not.toBe(`${b.item}:${b.index}`);
    }
  });

  it("밤에는 거의 잔다", () => {
    const brain = new Brain("home3", world, who, new Set());
    const n0 = Math.floor(Date.parse("2026-11-29T16:00:00Z") / SLOT); // 한국 새벽 1시
    let sleep = 0;
    for (let n = n0; n < n0 + 60; n++) if (brain.mind("sky", n)?.act === "sleep") sleep++;
    expect(sleep).toBeGreaterThan(40);
  });

  it("들어와 있는 사람의 캐릭터는 자러 가지 않는다(나가 있는 사람은 밤에 잔다)", () => {
    const brain = new Brain("home5", world, [{ id: "sky", guest: false, waiting: false, awake: true }, { id: "sea", guest: false, waiting: false }], new Set());
    const n0 = Math.floor(Date.parse("2026-11-29T16:00:00Z") / SLOT); // 한국 새벽 1시
    let seaSlept = 0;
    for (let n = n0; n < n0 + 60; n++) {
      expect(brain.mind("sky", n)?.act).not.toBe("sleep");
      if (brain.mind("sea", n)?.act === "sleep") seaSlept++;
    }
    expect(seaSlept).toBeGreaterThan(40);
  });

  it("둘이 쓰는 침대에서는 밤새 제 자리에 눕는다(먼저 들어온 사람이 첫 자리, 서로 자리를 바꾸지 않는다)", () => {
    const brain = new Brain("home6", world, who, new Set());
    const n0 = Math.floor(Date.parse("2026-11-29T15:00:00Z") / SLOT); // 한국 밤 12시
    const sides = { sky: new Set<number>(), sea: new Set<number>() };
    for (let n = n0; n < n0 + 6 * 180; n++)
      for (const id of ["sky", "sea"] as const) {
        const m = brain.mind(id, n);
        if (m?.act === "sleep") sides[id].add(m.spot!.index);
      }
    expect(sides.sky.size).toBe(1);
    expect(sides.sea.size).toBe(1);
    expect([...sides.sky][0]).not.toBe([...sides.sea][0]);
  });

  it("이웃은 침대에 눕지 않는다", () => {
    const brain = new Brain("home4", world, [...who, { id: "guest", guest: true, waiting: false }], new Set());
    const n0 = Math.floor(Date.parse("2026-11-29T16:00:00Z") / SLOT);
    for (let n = n0; n < n0 + 100; n++) expect(brain.mind("guest", n)?.act).not.toBe("sleep");
  });
});

describe("바닥 칸을 따라서만 걷기", () => {
  const world = buildWorld(7, starter());
  const axis = (pts: { x: number; y: number }[]) => pts.slice(1).every((p, i) => Math.abs(p.x - pts[i].x) < 1e-9 || Math.abs(p.y - pts[i].y) < 1e-9);

  it("길의 마디는 칸의 두 축 방향뿐(대각선으로 가로지르지 않는다)", () => {
    for (const [from, to] of [
      [
        { x: 4.5, y: 0.5 },
        { x: 2.5, y: 4.5 },
      ],
      [
        { x: 5.5, y: 6.5 },
        { x: 3.5, y: 1.5 },
      ],
      [
        { x: 3.2, y: 3.7 },
        { x: 6.5, y: 5.5 },
      ],
    ]) {
      const path = route(world, from, to)!;
      expect(path).not.toBeNull();
      expect(axis(path), JSON.stringify(path)).toBe(true);
      expect(path[0]).toEqual(from);
      expect(path[path.length - 1]).toEqual(to);
    }
  });

  it("칸 밖의 점(물건 앞 자리)도 마지막 칸에서 ㄱ자로 들어간다", () => {
    const fridge = world.spots.find((s) => s.key === "fridge_mini")!;
    expect(fridge).toBeTruthy();
    const path = route(world, { x: 3.5, y: 4.5 }, fridge.at)!;
    expect(axis(path)).toBe(true);
    expect(path[path.length - 1]).toEqual(fridge.at);
  });

  it("옮긴 가구에 갇힌 사람은 가구를 가장 적게 넘어 빠져나오고, 갇히지 않았으면 막힌 곳으로는 길이 없다", () => {
    // (6,1) 칸: 위는 냉장고(6,0), 왼쪽은 화분(5,1), 아래는 식탁(5,2)~(6,2)
    const pocket = buildWorld(7, [
      { id: "f", key: "fridge_mini", x: 6, y: 0, turn: 0, wall: null },
      { id: "p", key: "plant_tulip", x: 5, y: 1, turn: 0, wall: null },
      { id: "t", key: "table_dining", x: 5, y: 2, turn: 0, wall: null },
    ]);
    const out = route(pocket, { x: 6.5, y: 1.5 }, { x: 1.5, y: 5.5 })!;
    expect(out).not.toBeNull();
    expect(axis(out)).toBe(true);
    // 넘은 가구 칸은 하나뿐
    let blocked = 0;
    for (let d = 0.05; d < lengthOf(out); d += 0.1) {
      const { p } = along(out, d);
      if (!pocket.walkable(Math.floor(p.x), Math.floor(p.y))) blocked++;
    }
    expect(blocked).toBeLessThanOrEqual(10);
    // 밖에서 그 갇힌 칸으로는 길이 없다(가구를 넘어 들어가지 않는다)
    expect(route(pocket, { x: 1.5, y: 5.5 }, { x: 6.5, y: 1.5 })).toBeNull();
  });

  it("같은 길이면 덜 꺾는 길(계단처럼 지그재그로 가지 않는다)", () => {
    const empty = buildWorld(7, []);
    const path = route(empty, { x: 0.5, y: 0.5 }, { x: 4.5, y: 4.5 })!;
    // 한 번만 꺾는다: 시작, 꺾는 곳, 끝
    expect(path).toHaveLength(3);
  });

  it("물건 앞 칸: 한 변이 닿은 빈 칸, 앞쪽 칸은 front", () => {
    const w = buildWorld(7, [{ id: "t", key: "table_dining", x: 2, y: 2, turn: 0, wall: null }]);
    const cells = approachCells(w, "t");
    expect(cells.length).toBe(6);
    const front = cells.filter((c) => c.front);
    expect(front.map((c) => c.at)).toEqual([
      { x: 2.5, y: 3.5 },
      { x: 3.5, y: 3.5 },
    ]);
    // 앞쪽 칸에서는 물건(−y 쪽)을 본다
    expect(front[0].face).toBeCloseTo(-Math.PI / 2);
    const wall = buildWorld(7, [{ id: "c", key: "wall_clock", x: 4, y: 0, turn: 0, wall: "right" }]);
    expect(approachCells(wall, "c")[0]).toMatchObject({ at: { x: 4.5, y: 0.5 }, front: true });
  });
});

describe("둘이 쓰는 가구는 누른 쪽 자리", () => {
  const tap = (key: string, turn: number, x: number, y: number, z: number) => {
    const shape = tapShape(key, 2, 2, turn, itemDef(key)!.h)!;
    const [sx, sy] = proj(x, y, z);
    return tapPoint(sx, sy, shape.solids, shape.floor);
  };
  for (const key of ["bed_wood", "futon", "sofa_two", "bench"])
    for (const turn of [0, 1, 2, 3])
      it(`${key} 돌림 ${turn}: 왼쪽 반을 누르면 왼쪽 자리, 오른쪽 반을 누르면 오른쪽 자리`, () => {
        const def = itemDef(key)!;
        const w = buildWorld(8, [{ id: "i", key, x: 2, y: 2, turn, wall: null }]);
        const spots = w.spots.filter((s) => s.item === "i");
        expect(spots).toHaveLength(2);
        const top = Math.max(...spots.map((s) => s.model.z));
        for (const s of spots) {
          const other = spots.find((o) => o !== s)!;
          let seen = 0;
          // 그 자리 쪽 반(가운데 0.2 는 빼고)의 겉면 점들: 윗면(뒤쪽 0.3 은 등받이·머리판 꼭대기, 나머지는 앉는 판·요), 앞면, 뒷면
          for (let mx = 0.05; mx < def.w; mx += 0.1) {
            if (Math.abs(mx - s.model.at[0]) > Math.abs(mx - other.model.at[0]) - 0.2) continue;
            const pts: [number, number][] = [];
            for (let my = 0.05; my < def.d; my += 0.1) pts.push([my, (my < 0.3 ? def.h : top) - 0.01]);
            for (let z = 0.05; z < top; z += 0.1) pts.push([def.d - 0.001, z], [0.001, z]);
            for (const [my, mz] of pts) {
              const [rx, ry] = turnPoint(asTurn(turn), def.w, def.d, mx, my);
              const p = { x: 2 + rx, y: 2 + ry };
              const at = tap(key, turn, p.x, p.y, mz);
              // 앞에 다른 면이 있어 보이지 않는 점은 건너뛴다(그 화면 점은 앞의 면을 누른 것)
              if (Math.hypot(at.x - p.x, at.y - p.y) > 0.02) continue;
              seen++;
              expect(spotsNear(spots, at)[0].index, `${key} ${turn} 자리 ${s.index} 모형 (${mx.toFixed(2)}, ${my.toFixed(2)}, ${mz.toFixed(2)})`).toBe(s.index);
            }
          }
          expect(seen, `${key} ${turn} 자리 ${s.index}`).toBeGreaterThan(10);
        }
      });

  it("누른 곳이 물건을 비껴가도 바닥 넓이 안의 점", () => {
    const shape = tapShape("sofa_two", 2, 2, 0, itemDef("sofa_two")!.h)!;
    const p = tapPoint(-500, -500, shape.solids, shape.floor);
    expect(p.x).toBeGreaterThanOrEqual(2);
    expect(p.x).toBeLessThanOrEqual(4);
    expect(p.y).toBeGreaterThanOrEqual(2);
    expect(p.y).toBeLessThanOrEqual(3);
  });
});

describe("다른 사람과 겹치지 않기", () => {
  const room: Placed[] = [
    { id: "sofa", key: "sofa_two", x: 1, y: 1, turn: 0, wall: null },
    { id: "bed", key: "bed_wood", x: 4, y: 0, turn: 0, wall: null },
    { id: "shelf", key: "bookshelf_low", x: 1, y: 4, turn: 0, wall: null },
  ];
  const world = buildWorld(7, room);
  const t0 = Date.parse("2026-12-02T05:00:10Z");
  const stageAt = (t = t0) => {
    const stage = new Stage("home-overlap", world, new Set());
    stage.setActors([
      { id: "sky", name: "하늘", look: DEFAULT_LOOKS[0], guest: false, waiting: false, awake: true },
      { id: "sea", name: "바다", look: DEFAULT_LOOKS[1], guest: false, waiting: false, awake: true },
    ]);
    stage.offset = t - Date.now();
    return stage;
  };
  const sofa = world.spots.filter((s) => s.item === "sofa");

  it("서 있는 칸: 칸 가운데는 그 칸만, 칸 경계에 서면 양쪽 칸", () => {
    expect(cellsAround({ x: 2.5, y: 3.5 })).toEqual(["2,3"]);
    expect(cellsAround({ x: 1.0, y: 1.42 }).sort()).toEqual(["0,1", "1,1"]);
    // 안기려고 다가간 자리(0.62 옆)는 상대의 칸을 차지하지 않는다
    expect(cellsAround({ x: 3.12, y: 3.5 })).toEqual(["3,3"]);
  });

  it("상대가 앉은(앉으러 가는) 자리는 그 사람이 차지하고, 옆자리는 비어 있다", () => {
    const stage = stageAt();
    const plan = stage.command("sea", sofa[0])!;
    expect(plan).not.toBeNull();
    expect(stage.holder(sofa[0], "sky")).toBe("sea");
    expect(stage.holder(sofa[1], "sky")).toBeNull();
    // 자기 자리는 자기를 막지 않는다
    expect(stage.holder(sofa[0], "sea")).toBeNull();
    // 닿은 뒤에도 그대로
    const later = stageAt(plan.at + 15_000);
    later.applyPlan(plan);
    later.tick();
    expect(later.seatOf("sea") && spotKey(later.seatOf("sea")!)).toBe(spotKey(sofa[0]));
    expect(later.holder(sofa[0], "sky")).toBe("sea");
  });

  it("상대가 서 있는(서러 가는) 칸에는 서지 못한다", () => {
    const stage = stageAt();
    stage.command("sea", { x: 5.5, y: 5.5 });
    expect(stage.holder({ x: 5.5, y: 5.5 }, "sky")).toBe("sea");
    expect(stage.holder({ x: 4.5, y: 5.5 }, "sky")).toBeNull();
    // 책장 앞에 서서 읽는 자리도 그 칸을 차지한다
    const read = world.spots.find((s) => s.item === "shelf")!;
    expect(read.inside).toBe(false);
    const other = stageAt();
    other.command("sea", read);
    const [cx, cy] = cellsAround(read.at)[0].split(",").map(Number);
    expect(other.holder({ x: cx + 0.5, y: cy + 0.5 }, "sky")).toBe("sea");
  });

  it("거의 같이 같은 자리를 시키면 먼저 시킨 쪽이 들고, 늦은 쪽은 제자리에 있는다", () => {
    const stage = stageAt();
    const t = stage.now();
    const seaFrom = stage.positionOf("sea")!;
    const skyFrom = stage.positionOf("sky")!;
    const to = { item: "sofa", spot: sofa[0].index };
    stage.applyPlan({ who: "sky", from: [skyFrom.x, skyFrom.y], to, at: t + 40, until: t + 90_000 });
    stage.applyPlan({ who: "sea", from: [seaFrom.x, seaFrom.y], to, at: t, until: t + 90_000 });
    // 15초 뒤: 바다는 소파 왼쪽에, 하늘은 소파에 들지 않았다
    const later = stageAt(t + 15_000);
    later.applyPlan({ who: "sky", from: [skyFrom.x, skyFrom.y], to, at: t + 40, until: t + 90_000 });
    later.applyPlan({ who: "sea", from: [seaFrom.x, seaFrom.y], to, at: t, until: t + 90_000 });
    later.tick();
    expect(later.seatOf("sea") && spotKey(later.seatOf("sea")!)).toBe(spotKey(sofa[0]));
    expect(later.seatOf("sky")).toBeNull();
    const sky = later.positionOf("sky")!;
    expect(Math.hypot(sky.x - skyFrom.x, sky.y - skyFrom.y)).toBeLessThan(0.05);
  });

  it("계획이 이어지는 동안 상대는 스스로 지내도 그 자리와 그 칸을 고르지 않는다", () => {
    const held = new Map<string, Mind>([["sky", { spot: sofa[0], cell: null, act: "sit" }]]);
    const read = world.spots.find((s) => s.item === "shelf")!;
    const standing = new Map<string, Mind>([["sky", { spot: null, cell: { x: read.at.x, y: read.at.y }, act: "idle" }]]);
    const who = [
      { id: "sky", guest: false, waiting: false },
      { id: "sea", guest: false, waiting: false },
    ];
    const n0 = Math.floor(Date.parse("2026-12-02T03:00:00Z") / SLOT);
    for (const hold of [held, standing]) {
      const brain = new Brain("home-held", world, who, new Set(), () => hold);
      for (let n = n0; n < n0 + 400; n++) {
        const sky = brain.mind("sky", n)!;
        const sea = brain.mind("sea", n)!;
        expect(sky).toBe(hold.get("sky"));
        expect(clash(placeOfMind(sky), placeOfMind(sea)), `${n}`).toBe(false);
      }
    }
  });

  it("스스로 지내는 둘은 한 칸에 같은 자리도, 겹치는 선 칸도 고르지 않는다", () => {
    const who = [
      { id: "sky", guest: false, waiting: false },
      { id: "sea", guest: false, waiting: false },
    ];
    const big = buildWorld(5, [{ id: "sofa", key: "sofa_two", x: 1, y: 1, turn: 0, wall: null }, { id: "shelf", key: "bookshelf_low", x: 3, y: 0, turn: 0, wall: null }]);
    const brain = new Brain("home-cells", big, who, new Set());
    const n0 = Math.floor(Date.parse("2026-12-02T03:00:00Z") / SLOT);
    for (let n = n0; n < n0 + 3000; n++) expect(clash(placeOfMind(brain.mind("sky", n)!), placeOfMind(brain.mind("sea", n)!)), `${n}`).toBe(false);
  });

  it("새 계획을 받으면 다음 칸부터 상대의 스스로 지내기가 그 자리를 비켜 간다", () => {
    const stage = stageAt();
    const n = Math.floor(stage.now() / SLOT);
    // 다음 칸들을 미리 셈해 둔다(계획 전의 답)
    for (let k = n; k < n + 30; k++) stage.brain.mind("sea", k);
    const plan = stage.command("sky", sofa[1], 30 * SLOT)!;
    for (let k = n + 1; k < n + 30; k++) {
      const sea = stage.brain.mind("sea", k)!;
      expect(sea.spot && spotKey(sea.spot)).not.toBe(spotKey(sofa[1]));
    }
    expect(plan.to).toEqual({ item: "sofa", spot: sofa[1].index });
  });
});
