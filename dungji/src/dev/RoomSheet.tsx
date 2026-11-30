// 견본 방 점검 화면(개발용: vite dev 의 /roomsheet.html, 빌드에는 들어가지 않는다). 화풍을 견줄 때 쓴다.
//   /roomsheet.html?style=doodle&night=1
// 서버 없이 정해 둔 물건으로 방 하나를 그리고, 둘이 스스로 지내게 둔다.

import { createRoot } from "react-dom/client";
import { useMemo } from "react";
import type { HomeView, ItemView } from "../../shared/api";
import { useDemoLife } from "../life/useLife";
import { Room, SKY } from "../room/Room";
import "../styles.css";

const q = new URLSearchParams(location.search);
const night = q.get("night") === "1";
const now = new Date(2026, 10, 30, night ? 23 : 14, 10);

const PLACED: [string, number, number, number, ("left" | "right")?][] = [
  ["rug_stripe", 2, 2, 1],
  ["bed_bunk", 6, 1, 0],
  ["bed_wood", 0, 1, 0],
  ["desk_computer", 2, 5, 2],
  ["chair_wood", 3, 4, 2],
  ["shelf_book", 3, 0, 0],
  ["lamp_floor", 2, 0, 0],
  ["plant_monstera", 5, 0, 0],
  ["wall_frames", 4, 0, 0, "right"],
  ["wall_window", 1, 0, 0, "left"],
  ["wall_clock", 4, 0, 0, "left"],
];

function sample(): HomeView {
  const items: ItemView[] = PLACED.map(([key, x, y, turn, wall], i) => ({
    id: `p${i}`,
    key,
    place: "room",
    x,
    y,
    turn,
    wall: wall ?? null,
    plant: key.startsWith("plant_") ? { water: 90, stage: 4, maxStage: 4, ready: false, wilted: false, nextHours: null, thirsty: false } : undefined,
  }));
  return {
    id: "sample-room",
    slug: "sample",
    name: "견본 방",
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
    wallpaper: "paper_plain",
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
  const home = useMemo(sample, []);
  const demo = useDemoLife(home);
  const phase = night ? "night" : "day";
  return (
    <div style={{ padding: 16, maxWidth: 720, margin: "0 auto" }}>
      <div className="sky" style={{ background: SKY[phase], borderRadius: 20, padding: "20px 8px 12px" }}>
        <Room home={home} phase={phase} now={now} label="견본 방" stage={demo.stage} people={demo.people} />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Sheet />);
