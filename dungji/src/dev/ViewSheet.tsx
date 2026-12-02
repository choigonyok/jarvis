// 창밖 풍경 점검 화면(개발용: vite dev 의 /viewsheet.html, 빌드에는 들어가지 않는다).
//   /viewsheet.html?only=art           풍경만 크게, 풍경마다 새벽·낮·노을·밤
//   /viewsheet.html?only=room&phase=day 견본 방의 창문에 풍경마다 끼운 모습
//   /viewsheet.html?only=zoom&view=city 우리 방처럼 확대 화면(RoomZoom) 안의 방 하나: 넘기면 창밖 풍경이 덜 움직인다(시차)
//   &view=river 면 그 풍경 하나만

import { createRoot } from "react-dom/client";
import { useMemo } from "react";
import type { HomeView, ItemView } from "../../shared/api";
import type { Phase } from "../lib/time";
import { useDemoLife } from "../life/useLife";
import { proj, roomBox } from "../room/iso";
import { Room, SKY } from "../room/Room";
import { RoomZoom } from "../room/zoom";
import { VIEWS, ViewArt, type ViewKind } from "../room/views";
import "../styles.css";

const q = new URLSearchParams(location.search);
const only = q.get("only");
const one = q.get("view") as ViewKind | null;
const PHASES: Phase[] = ["dawn", "day", "dusk", "night"];
const PHASE_NAME: Record<Phase, string> = { dawn: "새벽", day: "낮", dusk: "노을", night: "밤" };
const HOUR: Record<Phase, number> = { dawn: 6, day: 14, dusk: 18, night: 22 };
const phaseQ = (q.get("phase") as Phase | null) ?? "day";
const list = VIEWS.filter((v) => !one || v.kind === one);

const PLACED: [string, number, number, number, ("left" | "right")?][] = [
  ["rug_stripe", 2, 2, 1],
  ["bed_wood", 0, 1, 0],
  ["shelf_book", 3, 0, 0],
  ["lamp_floor", 2, 0, 0],
  ["plant_monstera", 5, 0, 0],
  ["wall_window", 1, 0, 0, "right"],
  ["wall_window", 3, 0, 0, "left"],
];

function sample(kind: string): HomeView {
  const items: ItemView[] = PLACED.map(([key, x, y, turn, wall], i) => ({
    id: `${kind}-${i}`,
    key,
    place: "room",
    x,
    y,
    turn,
    wall: wall ?? null,
    plant: key.startsWith("plant_") ? { water: 90, stage: 4, maxStage: 4, ready: false, wilted: false, nextHours: null, thirsty: false } : undefined,
  }));
  return {
    id: `view-${kind}`,
    slug: kind,
    name: "풍경 방",
    intro: "",
    since: null,
    size: 6,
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

function RoomPanel({ kind, name }: { kind: ViewKind; name: string }) {
  const home = useMemo(() => sample(kind), [kind]);
  const demo = useDemoLife(home);
  const now = new Date(2026, 11, 2, HOUR[phaseQ], 10);
  return (
    <figure style={{ margin: 0 }} data-view={kind}>
      <div className="sky" style={{ background: SKY[phaseQ], borderRadius: 14, padding: "14px 6px 8px" }}>
        <Room home={home} phase={phaseQ} now={now} label={name} stage={demo.stage} people={demo.people} view={kind} />
      </div>
      <figcaption style={{ font: "600 13px system-ui", textAlign: "center", marginTop: 6 }}>{name}</figcaption>
    </figure>
  );
}

/** 우리 방처럼 확대 화면 안에 방 하나(창밖 시차를 보는 곳) */
function ZoomPanel({ kind }: { kind: ViewKind }) {
  const home = useMemo(() => sample(kind), [kind]);
  const demo = useDemoLife(home);
  const now = new Date(2026, 11, 2, HOUR[phaseQ], 10);
  return (
    <div className="sky" data-part="zoom" style={{ position: "relative", height: 640, background: SKY[phaseQ], borderRadius: 14, overflow: "hidden" }}>
      <RoomZoom box={roomBox(home.size)} focus={proj(1.6, 0.4, 1.6)} fill>
        <Room home={home} phase={phaseQ} now={now} label="풍경 방" stage={demo.stage} people={demo.people} view={kind} />
      </RoomZoom>
    </div>
  );
}

function Sheet() {
  if (only === "zoom") return <div style={{ padding: 16, maxWidth: 900, margin: "0 auto" }}>{<ZoomPanel kind={one ?? "city"} />}</div>;
  return (
    <div style={{ padding: 16, display: "grid", gap: 28, maxWidth: 1500, margin: "0 auto", font: "13px system-ui" }}>
      {only !== "room" && (
        <section style={{ display: "grid", gap: 18 }} data-part="art">
          {list.map((v) => (
            <div key={v.kind} data-view={v.kind} style={{ display: "grid", gap: 6 }}>
              <b>
                {v.name} ({v.high ? "높은 층" : "낮은 층"})
              </b>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10 }}>
                {PHASES.map((ph) => (
                  <figure key={ph} style={{ margin: 0 }} data-phase={ph}>
                    <div style={{ borderRadius: 8, overflow: "hidden" }}>
                      <ViewArt kind={v.kind} phase={ph} id={`a-${v.kind}-${ph}`} />
                    </div>
                    <figcaption style={{ textAlign: "center", marginTop: 4 }}>{PHASE_NAME[ph]}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
      {only !== "art" && (
        <section style={{ display: "grid", gridTemplateColumns: list.length === 1 ? "1fr" : "repeat(3, minmax(0, 1fr))", gap: 14 }} data-part="room">
          {list.map((v) => (
            <RoomPanel key={v.kind} kind={v.kind} name={v.name} />
          ))}
        </section>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Sheet />);
