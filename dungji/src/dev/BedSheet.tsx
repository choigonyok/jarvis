// 잠든 사람 점검 화면(개발용: vite dev 의 /bedsheet.html, 빌드에는 들어가지 않는다).
//   /bedsheet.html?hat=hat_santa&glasses=glasses_alien&night=1&chars=classic&sleepers=1
//   /bedsheet.html?items=chair_wood,desk,bookshelf_low&act=sit
// 침대·싱글 침대·요를 네 방향으로 돌려 놓고, 자리마다 곰·토끼·고양이를 눕힌다(누운 그림의 머리·모자·이불 겹침을 본다).
// sleepers 는 눕힐 사람 수(0 이면 빈 침대, 1 이면 첫 자리만 - 기본은 자리마다). items 는 침대 대신 놓을 물건들(칸 (1, 1)),
// act 는 사람을 둘 자리의 일(기본 sleep, 의자는 sit).

import { createRoot } from "react-dom/client";
import { useEffect, useMemo } from "react";
import type { HomeView, ItemView } from "../../shared/api";
import { DEFAULT_OUTFITS, type Look } from "../../shared/look";
import { buildWorld } from "../life/spots";
import { Stage } from "../life/stage";
import { Room, SKY } from "../room/Room";
import "../styles.css";

const q = new URLSearchParams(location.search);
const night = q.get("night") === "1";
const hat = q.get("hat") ?? null;
const glasses = q.get("glasses") ?? null;
const sleepers = q.has("sleepers") ? Number(q.get("sleepers")) : Infinity;
const act = q.get("act") ?? "sleep";
const now = new Date(2026, 11, 1, night ? 23 : 14, 10);
const CHARS = ["char_bear", "char_rabbit", "char_cat"];
const COLORS = ["color_palesky", "color_palepink", "color_lemon"];

/** 4칸 방 하나에 물건 하나: 돌린 정도마다 들어갈 자리 */
const BEDS: [string, number, number][] = [
  ["bed_wood", 1, 0],
  ["bed_single", 1, 1],
  ["futon", 1, 1],
];

function home(key: string, x: number, y: number, turn: number): HomeView {
  const odd = turn % 2 === 1;
  const item: ItemView = { id: `${key}-${turn}`, key, place: "room", x: odd ? y : x, y: odd ? x : y, turn, wall: null };
  return {
    id: `bed-${key}-${turn}`,
    slug: "bed",
    name: "잠든 방",
    intro: "",
    since: null,
    size: 4,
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
    items: [item],
    visits: { today: 0, total: 0, recent: [] },
    owner: false,
    presents: [],
    pets: [],
  };
}

function Panel({ bed, turn, seed }: { bed: [string, number, number]; turn: number; seed: number }) {
  const h = useMemo(() => home(bed[0], bed[1], bed[2], turn), [bed, turn]);
  const stage = useMemo(() => {
    const placed = h.items.map((i) => ({ id: i.id, key: i.key, x: i.x, y: i.y, turn: i.turn, wall: i.wall }));
    const world = buildWorld(h.size, placed);
    const s = new Stage(h.id, world, new Set());
    const spots = world.spots.filter((sp) => sp.act === act).slice(0, sleepers);
    s.setActors(
      spots.map((_, k) => {
        const look: Look = { char: CHARS[(seed + k) % 3], hood: "hood_bear", color: COLORS[(seed + k) % 3], hat, glasses, outfits: { ...DEFAULT_OUTFITS } };
        return { id: `p${k}`, name: `사람${k}`, look, guest: false, waiting: false };
      }),
    );
    // 이미 누워 있게: 자리 앞에서 오래전에 출발한 계획
    const t = s.now();
    spots.forEach((sp, k) => s.applyPlan({ who: `p${k}`, from: [sp.from.x, sp.from.y], to: { item: sp.item, spot: sp.index }, at: t - 120_000, until: t + 3_600_000 }));
    return s;
  }, [h, seed]);
  useEffect(() => {
    stage.start();
    return () => stage.stop();
  }, [stage]);
  const phase = night ? "night" : "day";
  return (
    <figure style={{ margin: 0 }}>
      <div className="sky" style={{ background: SKY[phase], borderRadius: 14, padding: "10px 4px 6px" }}>
        <Room home={h} phase={phase} now={now} label={`${bed[0]} ${turn}`} stage={stage} people={{}} />
      </div>
      <figcaption style={{ font: "12px system-ui", textAlign: "center", marginTop: 4 }}>
        {bed[0]} · 돌림 {turn}
      </figcaption>
    </figure>
  );
}

const ITEMS: [string, number, number][] = q.has("items") ? q.get("items")!.split(",").map((k) => [k, 1, 1]) : BEDS;

function Sheet() {
  return (
    <div style={{ padding: 12, display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12, maxWidth: 1400, margin: "0 auto" }}>
      {ITEMS.flatMap((bed, b) => [0, 1, 2, 3].map((turn) => <Panel key={`${bed[0]}-${turn}`} bed={bed} turn={turn} seed={b + turn} />))}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Sheet />);
