// 현관 그림을 찍는 장면(개발용: vite dev 의 /entrysheet.html?style=doodle, 빌드에는 들어가지 않는다).
// 해 질 녘의 손그림풍 방에 둘(곰 연하늘·토끼 연분홍)이 소파에 나란히 앉아 앞을 본다. 바탕은 투명이고, 둘이 다 앉으면
// window.__entryReady 가 선다. e2e/entry-art.mjs 가 그때 방 그림만 크게 찍어 public/entry/room-dusk-*.webp 로 굽는다.
// 소파는 그림의 왼쪽·가운데에 둔다: 패드부터는 현관 카드가 그림의 오른쪽 4분의 1을 덮는다(styles.css 의 '현관').

import { createRoot } from "react-dom/client";
import { useEffect, useMemo } from "react";
import type { HomeView, ItemView } from "../../shared/api";
import { DEFAULT_OUTFITS } from "../../shared/look";
import { buildWorld } from "../life/spots";
import { useDemoLife } from "../life/useLife";
import { Room } from "../room/Room";
import "../styles.css";

declare global {
  interface Window {
    __entryReady?: boolean;
  }
}

const SOFA = "p-sofa";
/** [id, 물건, x, y, 돌림, 벽] - 오른쪽 벽은 y = 0, 왼쪽 벽은 x = 0 */
const PLACED: [string, string, number, number, number, ("left" | "right")?][] = [
  ["p-rug", "rug_stripe", 3, 2, 0],
  // 소파는 앞(+x)을 본다: 둘이 오른쪽 아래(5시, 그려 둔 앞모습)를 봐서 패드에서는 카드 쪽, 폰에서는 아래 제목 쪽을 본다
  [SOFA, "sofa_two", 2, 2, 1],
  ["p-bed", "bed_wood", 0, 0, 0],
  ["p-lamp", "lamp_floor", 2, 0, 0],
  ["p-shelf", "shelf_book", 3, 0, 0],
  ["p-desk", "desk_computer", 4, 0, 0],
  ["p-chair", "chair_wood", 4, 1, 2],
  ["p-plant", "plant_monstera", 6, 0, 0],
  ["p-frames", "wall_frames", 4, 0, 0, "right"],
  ["p-window", "wall_window", 1, 0, 0, "left"],
  ["p-photos", "wall_polaroid", 3, 0, 0, "left"],
  ["p-tulip", "plant_tulip", 2, 4, 0],
];

/** 해 질 녘(방 그림의 낮·노을·밤은 시각을 따른다) */
const NOW = new Date(2026, 10, 30, 18, 40);

function scene(): HomeView {
  const items: ItemView[] = PLACED.map(([id, key, x, y, turn, wall]) => ({
    id,
    key,
    place: "room",
    x,
    y,
    turn,
    wall: wall ?? null,
    plant: key.startsWith("plant_") ? { water: 90, stage: 4, maxStage: 4, ready: false, wilted: false, nextHours: null, thirsty: false } : undefined,
  }));
  return {
    id: "entry-room",
    slug: "entry",
    name: "현관 그림",
    intro: "",
    since: null,
    size: 7,
    together: 0,
    anniversary: null,
    nextAnniversary: null,
    beauty: 0,
    weather: null,
    traces: [],
    hearts: { today: 0, mine: false },
    photos: {},
    wallpaper: "paper_wood",
    floor: "floor_wood",
    members: [],
    cleanliness: 100,
    dirt: [],
    items,
    visits: { today: 0, total: 0, recent: [] },
    owner: false,
    presents: [],
    pets: [],
  };
}

function Sheet() {
  const home = useMemo(scene, []);
  const demo = useDemoLife(home);

  useEffect(() => {
    const { stage } = demo;
    const outfits = { ...DEFAULT_OUTFITS };
    stage.setActors([
      { id: "demo-a", name: "곰", look: { char: "char_bear", hood: "hood_bear", color: "color_palesky", hat: null, glasses: null, outfits }, guest: false, waiting: false },
      { id: "demo-b", name: "토끼", look: { char: "char_rabbit", hood: "hood_cat", color: "color_palepink", hat: null, glasses: null, outfits }, guest: false, waiting: false },
    ]);
    const placed = home.items.map((i) => ({ id: i.id, key: i.key, x: i.x, y: i.y, turn: i.turn, wall: i.wall }));
    const seats = buildWorld(home.size, placed).spots.filter((s) => s.item === SOFA);
    stage.command("demo-a", seats[0], 10 * 60_000);
    stage.command("demo-b", seats[1], 10 * 60_000);
    const timer = window.setInterval(() => {
      if (stage.seatOf("demo-a")?.item !== SOFA || stage.seatOf("demo-b")?.item !== SOFA) return;
      window.clearInterval(timer);
      // 앉는 움직임이 다 끝난 뒤
      window.setTimeout(() => (window.__entryReady = true), 800);
    }, 200);
    return () => window.clearInterval(timer);
  }, [demo, home]);

  return (
    <div style={{ padding: 16, width: 720 }}>
      <div className="sky" style={{ padding: "20px 8px 12px" }}>
        <Room home={home} phase="dusk" now={NOW} label="현관 그림" stage={demo.stage} people={demo.people} />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Sheet />);
