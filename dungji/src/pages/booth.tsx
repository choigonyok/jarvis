// 네컷 사진: 둘의 캐릭터를 네 칸에 세워 한 장으로. 틀·배경·포즈 묶음을 고르고(누구나 가진 것 말고는 깃털로 들인다),
// 사진으로 저장하거나 보낸다. 앱 밖의 사람에게도 우리 옷이 보이는 길.

import { useMemo, useRef, useState, type ReactNode } from "react";
import type { HomeView, Me } from "../../shared/api";
import { BOOTH, POSE_SETS, type BoothDef, type BoothPose } from "../../shared/goods";
import { outfitNow, type Look } from "../../shared/look";
import { Character, type CharView, type Pose } from "../life/char";
import { situationNow } from "../life/sprite";
import { svgToPng } from "../lib/snap";
import { useToast } from "../lib/toast";
import { Feathers, Icon } from "../ui/icons";
import { Sheet } from "../ui/sheet";
import type { HomeActions } from "./Home";

const W = 300;
const PANEL = { x: 14, w: 272, h: 190, gap: 12 };
const H = 14 + 4 * (PANEL.h + PANEL.gap) + 52;

const FRAMES: Record<string, { fill: string; ink: string; extra?: (h: number) => ReactNode }> = {
  booth_frame_white: { fill: "#FFFFFF", ink: "#2E3438" },
  booth_frame_black: { fill: "#1F1F23", ink: "#F4F4F4" },
  booth_frame_film: {
    fill: "#191919",
    ink: "#EDEDED",
    extra: (h) => (
      <g fill="#3A3A3A">
        {Array.from({ length: Math.floor(h / 22) }, (_, i) => (
          <g key={i}>
            <rect x={3} y={8 + i * 22} width={6} height={10} rx={1.5} />
            <rect x={W - 9} y={8 + i * 22} width={6} height={10} rx={1.5} />
          </g>
        ))}
      </g>
    ),
  },
  booth_frame_lace: {
    fill: "#FFF8F4",
    ink: "#7A4A58",
    extra: (h) => (
      <g fill="#F4CAD6">
        {Array.from({ length: Math.floor(h / 14) }, (_, i) => (
          <g key={i}>
            <circle cx={0} cy={7 + i * 14} r={5} />
            <circle cx={W} cy={7 + i * 14} r={5} />
          </g>
        ))}
      </g>
    ),
  },
  booth_frame_star: {
    fill: "#23305A",
    ink: "#FFE9A8",
    extra: (h) => (
      <g fill="#FFE9A8">
        {Array.from({ length: 40 }, (_, i) => (
          <circle key={i} cx={(i * 73) % W} cy={(i * 131) % h} r={i % 3 === 0 ? 1.4 : 0.8} opacity={0.8} />
        ))}
      </g>
    ),
  },
};

function background(key: string, x: number, y: number): ReactNode {
  const { w, h } = PANEL;
  switch (key) {
    case "booth_bg_pink":
      return <rect x={x} y={y} width={w} height={h} fill="url(#booth-pink)" />;
    case "booth_bg_night":
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} fill="#1E2A4A" />
          {Array.from({ length: 18 }, (_, i) => (
            <circle key={i} cx={x + ((i * 61) % w)} cy={y + ((i * 37) % (h - 40))} r={i % 4 === 0 ? 1.6 : 0.9} fill="#FFF6D6" />
          ))}
          <circle cx={x + w - 34} cy={y + 30} r={12} fill="#FFF1C2" />
          <circle cx={x + w - 29} cy={y + 26} r={11} fill="#1E2A4A" />
        </g>
      );
    case "booth_bg_sea":
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} fill="url(#booth-sea)" />
          <path d={`M ${x} ${y + h - 34} q 17 -8 34 0 t 34 0 t 34 0 t 34 0 t 34 0 t 34 0 t 34 0 t 34 0 L ${x + w} ${y + h} L ${x} ${y + h} Z`} fill="#5FB3D3" opacity={0.6} />
        </g>
      );
    case "booth_bg_snow":
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} fill="#DCEBF7" />
          {Array.from({ length: 26 }, (_, i) => (
            <circle key={i} cx={x + ((i * 47) % w)} cy={y + ((i * 29) % h)} r={i % 3 === 0 ? 2.2 : 1.3} fill="#FFFFFF" />
          ))}
          <rect x={x} y={y + h - 22} width={w} height={22} fill="#F4F9FD" />
        </g>
      );
    default:
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} fill="#FFF4E2" />
          {Array.from({ length: 14 }, (_, i) => (
            <circle key={i} cx={x + 12 + ((i * 53) % (w - 24))} cy={y + 12 + ((i * 41) % (h - 24))} r={2} fill="#F6DFC0" />
          ))}
        </g>
      );
  }
}

const heartPath = (cx: number, cy: number, s: number) =>
  `M ${cx} ${cy + s * 0.9} C ${cx - s * 1.4} ${cy - s * 0.1} ${cx - s * 0.7} ${cy - s * 1.2} ${cx} ${cy - s * 0.45} C ${cx + s * 0.7} ${cy - s * 1.2} ${cx + s * 1.4} ${cy - s * 0.1} ${cx} ${cy + s * 0.9} Z`;

/** 한 칸에서 둘이 서는 법: 자리(칸 안의 가로 비율), 높이, 기울기, 자세, 보는 쪽(앞·뒤), 칸에 얹는 장식 */
function shot(pose: BoothPose): { at: [number, number]; z: [number, number]; pose: [Pose, Pose]; back?: boolean; t: number; deco?: "heart" | "sparkle" | "hearts" } {
  switch (pose) {
    case "wave":
      return { at: [0.34, 0.66], z: [0, 0], pose: ["wave", "wave"], t: 330 };
    case "heart":
      return { at: [0.36, 0.64], z: [0, 0], pose: ["happy", "happy"], t: 0, deco: "heart" };
    case "jump":
      return { at: [0.34, 0.66], z: [0.35, 0.3], pose: ["happy", "happy"], t: 400 };
    case "lean":
      return { at: [0.41, 0.59], z: [0, 0], pose: ["hug", "hug"], t: 345, deco: "hearts" };
    case "hug":
      return { at: [0.45, 0.55], z: [0, 0], pose: ["hug", "hug"], t: 0, deco: "hearts" };
    case "carry":
      return { at: [0.5, 0.53], z: [0, 0.5], pose: ["stand", "ride"], t: 0, deco: "hearts" };
    case "back":
      return { at: [0.38, 0.62], z: [0, 0], pose: ["stand", "stand"], back: true, t: 0 };
    case "hop":
      return { at: [0.34, 0.66], z: [0.3, 0], pose: ["happy", "stand"], t: 400 };
    case "peek":
      return { at: [0.4, 0.97], z: [0, 0], pose: ["wave", "stand"], t: 330 };
    case "sparkle":
      return { at: [0.36, 0.64], z: [0, 0], pose: ["dance", "dance"], t: 450, deco: "sparkle" };
    case "tongue":
    case "side":
    default:
      return { at: [0.36, 0.64], z: [0, 0], pose: ["stand", "stand"], t: 0 };
  }
}

function Panel({ i, bg, pose, looks }: { i: number; bg: string; pose: BoothPose; looks: Look[] }) {
  const x = PANEL.x;
  const y = 14 + i * (PANEL.h + PANEL.gap);
  const s = shot(pose);
  const scale = 3.1;
  const sit = situationNow();
  const people = looks.slice(0, 2).map((look, k) => {
    const left = k === 0;
    const face = s.back ? (left ? -Math.PI / 2 : Math.PI) : left ? 0 : Math.PI / 2;
    const v: CharView = { x: 0, y: 0, z: s.z[k] / scale, face, pose: s.pose[k], t: s.t, look, blink: false, outfit: outfitNow(look, sit) };
    const cx = x + PANEL.w * (looks.length === 1 ? 0.5 : s.at[k]);
    return (
      <g key={k} transform={`translate(${cx} ${y + PANEL.h - 16}) scale(${scale})`}>
        <Character v={v} id={`booth-${i}-${k}`} />
      </g>
    );
  });
  // 업힌 사람은 뒤에(먼저) 그린다
  const ordered = s.pose[1] === "ride" ? [people[1], people[0]] : people;
  return (
    <g>
      <clipPath id={`booth-clip-${i}`}>
        <rect x={x} y={y} width={PANEL.w} height={PANEL.h} rx={4} />
      </clipPath>
      <g clipPath={`url(#booth-clip-${i})`}>
        {background(bg, x, y)}
        {ordered}
        {s.deco === "heart" && <path d={heartPath(x + PANEL.w / 2, y + 48, 18)} fill="#F2577F" stroke="#B83B5C" strokeWidth={1.2} />}
        {s.deco === "hearts" &&
          [
            [0.5, 34, 9],
            [0.6, 52, 6],
            [0.42, 56, 5],
          ].map(([fx, dy, r], k) => <path key={k} d={heartPath(x + PANEL.w * fx, y + dy, r)} fill="#F58BA6" />)}
        {s.deco === "sparkle" &&
          [
            [0.2, 40],
            [0.8, 36],
            [0.5, 26],
            [0.88, 92],
            [0.12, 100],
          ].map(([fx, dy], k) => (
            <path key={k} d={`M ${x + PANEL.w * fx} ${y + dy - 7} L ${x + PANEL.w * fx + 2} ${y + dy - 2} L ${x + PANEL.w * fx + 7} ${y + dy} L ${x + PANEL.w * fx + 2} ${y + dy + 2} L ${x + PANEL.w * fx} ${y + dy + 7} L ${x + PANEL.w * fx - 2} ${y + dy + 2} L ${x + PANEL.w * fx - 7} ${y + dy} L ${x + PANEL.w * fx - 2} ${y + dy - 2} Z`} fill="#FFD66B" />
          ))}
      </g>
    </g>
  );
}

export function BoothSheet({ home, me, actions, onClose }: { home: HomeView; me: Me; actions: HomeActions; onClose: () => void }) {
  const toast = useToast();
  const ref = useRef<SVGSVGElement>(null);
  const owned = (b: BoothDef) => b.price === 0 || Boolean(home.unlocks?.includes(b.key));
  const [frame, setFrame] = useState("booth_frame_white");
  const [bg, setBg] = useState("booth_bg_cream");
  const [poses, setPoses] = useState("booth_pose_basic");
  const [busy, setBusy] = useState(false);
  const members = useMemo(() => [...home.members].sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : 0)), [home.members, me.id]);
  const f = FRAMES[frame] ?? FRAMES.booth_frame_white;
  const day = new Date().toLocaleDateString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/\s/g, "");
  const names = members.map((m) => m.name).join(" ♥ ");

  async function save() {
    if (!ref.current) return;
    setBusy(true);
    try {
      const blob = await svgToPng(ref.current, 900);
      const file = new File([blob], `블라썸-네컷-${new Date().toISOString().slice(0, 10)}.png`, { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: "블라썸 네컷" });
      else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        toast.show("네컷 사진을 저장했어요");
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast.show("사진을 만들지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  const picker = (kind: BoothDef["kind"], value: string, set: (k: string) => void, label: string) => (
    <div>
      <p className="mb-1.5 text-ui font-semibold">{label}</p>
      <div className="scroll-row -mx-5 flex gap-1.5 overflow-x-auto px-5 pb-1" role="radiogroup" aria-label={label}>
        {BOOTH.filter((b) => b.kind === kind).map((b) =>
          owned(b) ? (
            <button key={b.key} type="button" role="radio" aria-checked={value === b.key} onClick={() => set(b.key)} className={`h-11 shrink-0 rounded-full px-3.5 text-ui ${value === b.key ? "bg-glass-raised font-semibold ring-2 ring-foreground" : "bg-glass"}`}>
              {b.name}
            </button>
          ) : (
            <button key={b.key} type="button" onClick={() => actions.openSheet({ kind: "unlock", key: b.key })} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-well px-3.5 text-ui text-dim" aria-label={`${b.name}, 깃털 ${b.price}개로 들이기`}>
              <Icon name="lock" className="size-3.5" />
              {b.name} <Feathers n={b.price} className="text-aside" />
            </button>
          ),
        )}
      </div>
    </div>
  );

  return (
    <Sheet
      open
      onClose={onClose}
      title="네컷 사진"
      footer={
        <button type="button" className="btn btn-approve h-12 w-full" disabled={busy} onClick={save}>
          <Icon name="download" className="size-[18px]" />
          {busy ? "사진을 만드는 중" : "사진으로 저장·보내기"}
        </button>
      }
    >
      <div className="flex justify-center rounded-xl bg-well py-3">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="h-[min(58vh,560px)] w-auto drop-shadow-sm" role="img" aria-label={`네컷 사진: ${names}`}>
          <defs>
            <linearGradient id="booth-pink" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#FBD3DF" />
              <stop offset="1" stopColor="#FFE9D6" />
            </linearGradient>
            <linearGradient id="booth-sea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#CDEFFA" />
              <stop offset="1" stopColor="#8BD0E8" />
            </linearGradient>
          </defs>
          <rect x={0} y={0} width={W} height={H} rx={6} fill={f.fill} />
          {f.extra?.(H)}
          {(POSE_SETS[poses] ?? POSE_SETS.booth_pose_basic).map((p, i) => (
            <Panel key={i} i={i} bg={bg} pose={p} looks={members.map((m) => m.look)} />
          ))}
          <text x={W / 2} y={H - 28} textAnchor="middle" fontSize={11} fontWeight={700} fill={f.ink} style={{ fontFamily: "var(--font-sans), system-ui, sans-serif" }}>
            {names}
          </text>
          <text x={W / 2} y={H - 13} textAnchor="middle" fontSize={8} fill={f.ink} opacity={0.75} style={{ fontFamily: "var(--font-sans), system-ui, sans-serif" }}>
            블라썸 · {home.name} · {day}
          </text>
        </svg>
      </div>
      <div className="mt-4 space-y-3">
        {picker("frame", frame, setFrame, "틀")}
        {picker("bg", bg, setBg, "배경")}
        {picker("pose", poses, setPoses, "포즈")}
      </div>
      <p className="mt-3 text-aside text-dim">지금 입은 옷 그대로 찍혀요. 잠긴 것을 누르면 블라썸에 들여요.</p>
    </Sheet>
  );
}
