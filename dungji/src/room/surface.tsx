// 바닥 무늬와 벽지 무늬: 타일 한 장의 줄·점을 방 전체에 직접 그린 도형(path)으로 깐다.
//
// SVG <pattern> 으로 채우면 사파리(WebKit)는 그 면을 다시 그릴 때마다 패턴 타일을 새로 만들어 비틀린(아이소메트릭) 변환에 맞춰
// 다시 뽑는다. 캐릭터가 걸으면 그 자리의 바닥·벽이 프레임마다 다시 그려져서, 폰·패드에서는 이것만으로 프레임을 놓쳤다(데스크톱
// 크롬은 GPU 로 그려 티가 나지 않는다). 그래서 같은 타일을 같은 자리에 도형으로 늘어놓는다: 모양·자리·칠하는 차례가 패턴과 같고,
// 반투명은 opacity(오프스크린 층) 대신 fill-opacity 로 준다(한 path 안의 도형은 서로 겹치지 않아 결과가 같다). 패턴처럼 그 면의
// 사각형 밖은 clip 으로 자른다. 좌표는 바닥(칸 단위, 0~grid)과 벽(가로 0~grid, 세로 0~WALL_H)의 것이다.

import { memo } from "react";
import { WALL_H } from "./iso";

type Box = [x: number, y: number, w: number, h: number];
type Circle = [cx: number, cy: number, r: number];
type Pt = [number, number];

const n3 = (v: number) => String(Math.round(v * 10000) / 10000);
/** 사각형들을 한 path 로 */
const rectsD = (rs: Box[]) => rs.map(([x, y, w, h]) => `M${n3(x)} ${n3(y)}h${n3(w)}v${n3(h)}h${n3(-w)}z`).join("");
/** 원들을 한 path 로(반원 두 개) */
const circlesD = (cs: Circle[]) => cs.map(([cx, cy, r]) => `M${n3(cx - r)} ${n3(cy)}a${n3(r)} ${n3(r)} 0 1 0 ${n3(2 * r)} 0a${n3(r)} ${n3(r)} 0 1 0 ${n3(-2 * r)} 0z`).join("");
/** 다각형들을 한 path 로 */
const polysD = (ps: Pt[][]) => ps.map((p) => `M${p.map(([x, y]) => `${n3(x)} ${n3(y)}`).join("L")}z`).join("");

/** w×h 영역에 tw×th 타일을 0,0 부터 깐 왼쪽 위 점들(마지막 줄·칸은 영역 밖으로 걸쳐도 놓는다 - 자르기는 clip 이) */
function tiles(w: number, h: number, tw: number, th: number): Pt[] {
  const out: Pt[] = [];
  for (let j = 0; j * th < h - 1e-9; j++) for (let i = 0; i * tw < w - 1e-9; i++) out.push([i * tw, j * th]);
  return out;
}

/** 다각형을 [0,w]×[0,h] 상자 안으로 자른다(Sutherland–Hodgman): 패턴이 타일 밖으로 나간 선 끝을 타일에서 자르던 것과 같게 */
function clipToBox(poly: Pt[], w: number, h: number): Pt[] {
  const edges: [(p: Pt) => boolean, (a: Pt, b: Pt) => Pt][] = [
    [(p) => p[0] >= 0, (a, b) => [0, a[1] + ((b[1] - a[1]) * (0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= w, (a, b) => [w, a[1] + ((b[1] - a[1]) * (w - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= 0, (a, b) => [a[0] + ((b[0] - a[0]) * (0 - a[1])) / (b[1] - a[1]), 0]],
    [(p) => p[1] <= h, (a, b) => [a[0] + ((b[0] - a[0]) * (h - a[1])) / (b[1] - a[1]), h]],
  ];
  let out = poly;
  for (const [inside, cut] of edges) {
    const src = out;
    out = [];
    for (let k = 0; k < src.length; k++) {
      const a = src[(k + src.length - 1) % src.length];
      const b = src[k];
      if (inside(b)) {
        if (!inside(a)) out.push(cut(a, b));
        out.push(b);
      } else if (inside(a)) out.push(cut(a, b));
    }
    if (!out.length) break;
  }
  return out;
}

/** 굵기 sw 의 선분(끝은 butt)을 네모 다각형으로 */
function segmentPoly([x1, y1]: Pt, [x2, y2]: Pt, sw: number): Pt[] {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = (-(y2 - y1) / len) * (sw / 2);
  const ny = ((x2 - x1) / len) * (sw / 2);
  return [
    [x1 + nx, y1 + ny],
    [x2 + nx, y2 + ny],
    [x2 - nx, y2 - ny],
    [x1 - nx, y1 - ny],
  ];
}

const shift = (poly: Pt[], [dx, dy]: Pt): Pt[] => poly.map(([x, y]) => [x + dx, y + dy]);

/** 헤링본 타일(0.7칸): 네 사선을 굵기 0.03 으로, 타일 밖으로 나간 끝은 타일에서 자른 모양 */
const HERRING_TILE = 0.7;
const HERRING: Pt[][] = (
  [
    [[0, 0.35], [0.35, 0]],
    [[0.35, 0.7], [0.7, 0.35]],
    [[0, 0.35], [0.35, 0.7]],
    [[0.35, 0], [0.7, 0.35]],
  ] as [Pt, Pt][]
).map(([a, b]) => clipToBox(segmentPoly(a, b, 0.03), HERRING_TILE, HERRING_TILE));

type Paint = { d: string; fill?: string; fillOpacity?: number; stroke?: string; strokeWidth?: number; strokeLinecap?: "round" };

/** 바닥 무늬(바닥 좌표, 0~grid): 종류마다 예전 패턴 타일과 같은 줄·점 */
function floorPaints(kind: string, ink: string, g: number): Paint[] {
  switch (kind) {
    case "floor_tile": {
      // 1칸 타일: 위쪽 가로줄과 왼쪽 세로줄(굵기 0.03), 가로를 먼저
      const rows: Box[] = [];
      const cols: Box[] = [];
      for (const [x, y] of tiles(g, g, 1, 1)) {
        rows.push([x, y, 1, 0.03]);
        cols.push([x, y, 0.03, 1]);
      }
      return [
        { d: rectsD(rows), fill: ink },
        { d: rectsD(cols), fill: ink },
      ];
    }
    case "floor_carpet": {
      const dots: Circle[] = [];
      for (const [x, y] of tiles(g, g, 0.25, 0.25)) dots.push([x + 0.06, y + 0.06, 0.025], [x + 0.19, y + 0.17, 0.02]);
      return [{ d: circlesD(dots), fill: ink }];
    }
    case "floor_herring":
      return [{ d: polysD(tiles(g, g, HERRING_TILE, HERRING_TILE).flatMap((at) => HERRING.map((p) => shift(p, at)))), fill: ink }];
    case "floor_grass": {
      const d = tiles(g, g, 0.5, 0.5)
        .map(([x, y]) => `M${n3(x + 0.1)} ${n3(y + 0.3)}l0.03 -0.12M${n3(x + 0.3)} ${n3(y + 0.15)}l0.02 -0.1M${n3(x + 0.4)} ${n3(y + 0.42)}l0.03 -0.11`)
        .join("");
      return [{ d, stroke: ink, strokeWidth: 0.03, strokeLinecap: "round" }];
    }
    default: {
      // 원목: 2×0.5 타일의 위쪽 가로줄(0.025)과 0.7 자리의 세로 이음매(0.025, 70%)
      const rows: Box[] = [];
      const seams: Box[] = [];
      for (const [x, y] of tiles(g, g, 2, 0.5)) {
        rows.push([x, y, 2, 0.025]);
        seams.push([x + 0.7, y, 0.025, 0.5]);
      }
      return [
        { d: rectsD(rows), fill: ink },
        { d: rectsD(seams), fill: ink, fillOpacity: 0.7 },
      ];
    }
  }
}

/** 벽지 무늬(벽 좌표, 가로 0~grid · 세로 0~WALL_H). 민무늬는 아무것도 없다. */
function wallPaints(kind: string, ink: string, g: number): Paint[] {
  switch (kind) {
    case "paper_stripe":
      return [{ d: rectsD(tiles(g, WALL_H, 0.5, 1).map(([x, y]) => [x, y, 0.2, 1])), fill: ink }];
    case "paper_dot": {
      const dots: Circle[] = [];
      for (const [x, y] of tiles(g, WALL_H, 0.42, 0.42)) dots.push([x + 0.1, y + 0.1, 0.05], [x + 0.31, y + 0.31, 0.05]);
      return [{ d: circlesD(dots), fill: ink }];
    }
    case "paper_check": {
      // 0.5 타일: 가로줄과 세로줄(굵기 0.09, 80%), 가로를 먼저
      const at = tiles(g, WALL_H, 0.5, 0.5);
      return [
        { d: rectsD(at.map(([x, y]) => [x, y, 0.5, 0.09])), fill: ink, fillOpacity: 0.8 },
        { d: rectsD(at.map(([x, y]) => [x, y, 0.09, 0.5])), fill: ink, fillOpacity: 0.8 },
      ];
    }
    case "paper_wood":
      return [{ d: rectsD(tiles(g, WALL_H, 0.46, WALL_H).map(([x, y]) => [x, y, 0.025, WALL_H])), fill: ink }];
    case "paper_star": {
      const dots: Circle[] = [];
      for (const [x, y] of tiles(g, WALL_H, 1.1, 0.9)) dots.push([x + 0.2, y + 0.2, 0.03], [x + 0.75, y + 0.55, 0.022], [x + 0.45, y + 0.8, 0.018]);
      return [{ d: circlesD(dots), fill: ink }];
    }
    default:
      return [];
  }
}

function Paints({ paints, clip }: { paints: Paint[]; clip: string }) {
  if (!paints.length) return null;
  return (
    <g clipPath={`url(#${clip})`} pointerEvents="none">
      {paints.map((p, i) => (
        <path key={i} d={p.d} fill={p.fill ?? "none"} fillOpacity={p.fillOpacity} stroke={p.stroke} strokeWidth={p.strokeWidth} strokeLinecap={p.strokeLinecap} />
      ))}
    </g>
  );
}

/** 바닥 무늬. clip 은 바닥 사각형(0,0,grid,grid)의 clipPath id */
export const FloorLines = memo(function FloorLines({ kind, ink, grid, clip }: { kind: string; ink: string; grid: number; clip: string }) {
  return <Paints paints={floorPaints(kind, ink, grid)} clip={clip} />;
});

/** 벽지 무늬. clip 은 벽 사각형(0,0,grid,WALL_H)의 clipPath id */
export const WallLines = memo(function WallLines({ kind, ink, grid, clip }: { kind: string; ink: string; grid: number; clip: string }) {
  return <Paints paints={wallPaints(kind, ink, grid)} clip={clip} />;
});
