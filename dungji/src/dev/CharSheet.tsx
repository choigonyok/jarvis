// 사람 그림 점검 화면(개발용: vite dev 의 /chars.html, 빌드에는 들어가지 않는다).
//   /chars.html?poses=stand,walk&looks=0,1&t=0&hat=hat_santa&cape=cape_santa&glasses=glasses_alien  (hat·cape·glasses: 모든 모습에 그 모자·망토·안경을 입힌다)
// 줄마다 몸짓 하나, 칸마다 보는 방향 여덟(오른쪽 아래부터 시계 방향으로 45도씩).

import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { DEFAULT_OUTFITS, DEFAULT_LOOKS, type Look } from "../../shared/look";
import { Character, type Pose } from "../life/char";
import { proj } from "../../shared/iso";

const q = new URLSearchParams(location.search);
const POSES = (q.get("poses") ?? "stand,walk,sit,happy,wave,hug,five,eat,read,water,play,dance,wait,look,poked,sleep").split(",") as Pose[];
const LOOKS: Look[] = [
  ...DEFAULT_LOOKS,
  { char: "char_rabbit", hood: "hood_rabbit", color: "color_pink", hat: "hat_ribbon", glasses: null, outfits: { ...DEFAULT_OUTFITS } },
  { char: "char_cat", hood: "hood_frog", color: "color_lemon", hat: null, glasses: "glasses_round", outfits: { ...DEFAULT_OUTFITS } },
  { char: "char_bear", hood: "hood_dino", color: "color_lavender", hat: "hat_cap", glasses: null, outfits: { ...DEFAULT_OUTFITS } },
  { char: "char_rabbit", hood: "hood_chick", color: "color_lemon", hat: "hat_crown", glasses: "glasses_heart", outfits: { ...DEFAULT_OUTFITS } },
  { char: "char_cat", hood: "hood_sheep", color: "color_sky", hat: "hat_beanie", glasses: "glasses_sun", outfits: { ...DEFAULT_OUTFITS } },
  { char: "char_bear", hood: "hood_cat", color: "color_charcoal", hat: "hat_beret", glasses: null, outfits: { ...DEFAULT_OUTFITS } },
];
const lookIdx = (q.get("looks") ?? "0,1").split(",").map(Number);
const hatAll = q.get("hat");
const capeAll = q.get("cape");
const glassesAll = q.get("glasses");
const fixedT = q.get("t");
const party = q.get("party") === "1";

function Cell({ pose, look, dir, t, id }: { pose: Pose; look: Look; dir: number; t: number; id: string }) {
  const tile = [proj(-0.5, -0.5), proj(0.5, -0.5), proj(0.5, 0.5), proj(-0.5, 0.5)].map((p) => p.join(",")).join(" ");
  return (
    <svg viewBox="-34 -52 68 70" width={102} height={105} style={{ background: "#F4F1EC", borderRadius: 8 }}>
      <polygon points={tile} fill="#D3A979" opacity={0.55} />
      <Character id={id} v={{ x: 0, y: 0, z: pose === "sit" || pose === "eat" || pose === "read" ? 0.3 : 0, face: (dir * Math.PI) / 4, pose, t, look: { ...look, ...(hatAll ? { hat: hatAll } : {}), ...(capeAll ? { cape: capeAll } : {}), ...(glassesAll ? { glasses: glassesAll } : {}) }, party, bubble: pose === "sleep" ? "zz" : pose === "happy" ? "heart" : pose === "poked" ? "!" : pose === "wait" ? "…" : pose === "play" ? "note" : null }} />
    </svg>
  );
}

function Sheet() {
  const [t, setT] = useState(fixedT ? Number(fixedT) : 0);
  useEffect(() => {
    if (fixedT) return;
    let raf = 0;
    const start = performance.now();
    const tick = () => {
      setT(performance.now() - start);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div style={{ padding: 12, fontFamily: "system-ui", fontSize: 12 }}>
      {lookIdx.map((li) => (
        <div key={li} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 700, margin: "4px 0" }}>{JSON.stringify(LOOKS[li])}</div>
          {POSES.map((pose) => (
            <div key={pose} style={{ display: "flex", gap: 4, alignItems: "center", marginBottom: 4 }}>
              <div style={{ width: 44 }}>{pose}</div>
              {Array.from({ length: 8 }, (_, d) => (
                <Cell key={d} pose={pose} look={LOOKS[li]} dir={d} t={t} id={`${li}-${pose}-${d}`} />
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Sheet />);
