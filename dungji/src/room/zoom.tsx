// 방을 크게·작게 보는 틀. 가장 작게(1배)는 방 전체가 한 눈에 들어오는 크기이고, 처음에는 그 두 배로 연다.
// 틀은 하늘(부모)을 꽉 채우는 스크롤 칸이고, 그 안에서 방 그림이 배율만큼 커진다. 넘기기는 브라우저 스크롤 그대로
// (손가락·트랙패드), 마우스는 끌어서 넘긴다. 확대는 두 손가락 벌리기, 트랙패드 꼬집기(ctrl+휠·사파리 gesture), 단추.
// 손짓 중에는 React 를 다시 그리지 않고 크기와 스크롤만 직접 바꾼다(방 그림은 다시 그려지지 않는다).
// 카메라: 고정이면 내 캐릭터(follow)를 틀 가운데에 두고 프레임마다 따라간다(손으로는 넘기지 않고, 키우기는 캐릭터를 기준으로).
// 자유면 손으로 넘긴다. 고른 것은 이 기기에 남는다(src/lib/camera.ts).

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { setCameraMode, useCameraMode, type CameraMode } from "../lib/camera";
import { Icon } from "../ui/icons";
import { HOLD_MS, HOLD_SHOW_MS, HoldRing, holdSlop } from "./hold";

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
export const START_ZOOM = 2;
/** 단추로 오가는 배율 */
const STEPS = [1, 1.5, 2, 3, 4];
const SLOP = 6; // 마우스가 이만큼(px) 움직이면 끌어 넘기기
const EDGE = 40; // 물건을 끌며 틀 가장자리에서 이만큼(px) 안으로 오면 방이 그쪽으로 넘어간다
const EDGE_SPEED = 14; // 가장자리(또는 그 밖)에서 한 프레임에 넘어가는 px
const FOLLOW_MS = 50; // 카메라 고정: 캐릭터를 따라가는 부드러움(남은 거리가 이 시간마다 1/e 로 준다 - 걸을 때 몇 px 뒤에 붙는다)
/** 카메라 고정일 때 방 안에서 막는 키: 브라우저가 스크롤 칸을 넘기는 키 */
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", " "]);

type Frame = { W: number; H: number; pl: number; pr: number; pt: number; pb: number; fw: number; fh: number };
/** 방 그림 위의 한 점(그림 너비·높이에 대한 비율)을 틀 안의 한 자리(px)에 둔다 */
type Anchor = { fx: number; fy: number; vx: number; vy: number };

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/**
 * 배율 z 일 때 안쪽 판의 크기와 방 그림의 자리. 그림이 틀보다 작은 쪽은 여백 안에서 가운데에 둔다.
 * roomy(카메라 고정, 가장 작게 볼 때는 빼고): 방의 어느 점이든 틀 가운데에 올 수 있게 둘레에 틀 반만큼 하늘을 더 둔다
 * (방 끝에 선 캐릭터도 가운데에 - 그만큼 방 밖의 하늘이 보인다).
 */
function layout(f: Frame, z: number, roomy = false) {
  const cw = f.fw * z;
  const ch = f.fh * z;
  const needW = cw + f.pl + f.pr;
  const needH = ch + f.pt + f.pb;
  let Wc = needW <= f.W + 0.5 ? f.W : needW;
  let Hc = needH <= f.H + 0.5 ? f.H : needH;
  let ox = f.pl + Math.max(0, (f.W - f.pl - f.pr - cw) / 2);
  let oy = f.pt + Math.max(0, (f.H - f.pt - f.pb - ch) / 2);
  if (roomy && z > MIN_ZOOM + 0.001) {
    const mx = f.pl + (f.W - f.pl - f.pr) / 2;
    const my = f.pt + (f.H - f.pt - f.pb) / 2;
    ox = Math.max(ox, mx);
    oy = Math.max(oy, my);
    Wc = Math.max(Wc, ox + cw + f.W - mx);
    Hc = Math.max(Hc, oy + ch + f.H - my);
  }
  return { cw, ch, Wc, Hc, ox, oy };
}

type Props = {
  /** 방 그림의 viewBox */
  box: readonly [number, number, number, number];
  /** 처음 열 때 가운데에 둘 그림 좌표 */
  focus: readonly [number, number];
  /** 넘기거나 배율이 바뀌었다(방 위에 띄운 판을 닫는 데 쓴다) */
  onMove?: () => void;
  /** 하늘의 높이를 부모가 정한다(방이 화면을 채우는 우리 방): 방 비율의 숨은 받침을 두지 않는다 */
  fill?: boolean;
  /** 배율 단추를 둘 곳. 주면 그 안에 그리고(아직 없으면 null), 안 주면 틀 오른쪽 아래에 그린다. */
  controls?: HTMLElement | null;
  /** 꾹 누르기: 방 어디서든 HOLD_MS 동안 누르고 있으면 부른다(꾸미기 열기). 누르는 동안 고리가 차오른다. 없으면 듣지 않는다. */
  onHold?: () => void;
  /**
   * 카메라 고정일 때 틀 가운데에 둘 그림 좌표(내 캐릭터): 프레임마다 부른다. null 이면(방에 내 캐릭터가 없다) 따라가지 않는다.
   * 주지 않으면(꾸미는 중) 고정이어도 따라가지 않고 손으로 넘긴다.
   */
  follow?: () => readonly [number, number] | null;
  /** 사람이 카메라 단추로 고정·자유를 바꿨다(알림을 띄운다) */
  onCamera?: (mode: CameraMode) => void;
  children: ReactNode;
};

/**
 * 하늘(부모, position: relative·padding 이 방 둘레 여백) 안에 둔다. 폰처럼 부모 높이가 정해지지 않은 곳에서는
 * 숨은 받침이 방 비율만큼 높이를 잡는다(넓은 화면은 부모가 높이를 정하고 받침은 숨는다).
 */
/** 창밖 풍경이 창보다 덜 움직이는 몫(창이 틀 가운데에서 떨어진 거리에 곱한다) */
const PARALLAX = 0.12;

export function RoomZoom({ box, focus, onMove, fill = false, controls, onHold, follow, onCamera, children }: Props) {
  const portRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const frame = useRef<Frame | null>(null);
  const zoom = useRef(START_ZOOM);
  /** 사람이 넘기거나 배율을 바꿨나. 그 전에는 잴 때마다 처음 자리(focus)로 맞춘다 - 웹킷은 스타일이 다 붙기 전에 한 번 재서
      그때 맞춘 스크롤이 0 으로 떨어진다. */
  const touched = useRef(false);
  /** 마지막으로 스크립트가 둔 스크롤(이와 다르면 사람이 넘긴 것) */
  const placed = useRef<[number, number]>([0, 0]);
  const anim = useRef(0);
  /** 단추로 가는 중인 배율(움직이는 중에 또 누르면 여기서 다음 단계로) */
  const goal = useRef<number | null>(null);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const [level, setLevel] = useState(START_ZOOM);
  const [panning, setPanning] = useState(false);
  const aspect = box[2] / box[3];
  const focusFx = (focus[0] - box[0]) / box[2];
  const focusFy = (focus[1] - box[1]) / box[3];
  const boxRef = useRef(box);
  boxRef.current = box;
  const camera = useCameraMode();
  const following = camera === "fixed" && Boolean(follow);
  const followRef = useRef(follow);
  followRef.current = follow;
  const followingRef = useRef(following);
  followingRef.current = following;
  /** 지금 판이 카메라 고정의 둘레(layout 의 roomy)를 두었나: 고정을 켜고 끌 때 보던 자리를 지키며 바꾼다 */
  const roomy = useRef(false);

  /** 카메라 고정: 내 캐릭터를 여백 안쪽 가운데에 두는 자리(따라가지 않거나 캐릭터가 없으면 null) */
  function followAnchor(): Anchor | null {
    if (!followingRef.current || !frame.current) return null;
    const p = followRef.current?.();
    if (!p) return null;
    const b = boxRef.current;
    const [vx, vy] = middle();
    return { fx: (p[0] - b[0]) / b[2], fy: (p[1] - b[1]) / b[3], vx, vy };
  }

  /** 틀 안의 한 자리(px)에 지금 보이는 그림 점 */
  function anchorAt(vx: number, vy: number): Anchor | null {
    const port = portRef.current;
    const f = frame.current;
    if (!port || !f) return null;
    const L = layout(f, zoom.current, roomy.current);
    return { fx: (port.scrollLeft + vx - L.ox) / L.cw, fy: (port.scrollTop + vy - L.oy) / L.ch, vx, vy };
  }

  /** 여백 안쪽 가운데(넓은 화면에서 위·아래에 뜬 판에 가리지 않는 곳) */
  function middle(): [number, number] {
    const f = frame.current!;
    return [f.pl + (f.W - f.pl - f.pr) / 2, f.pt + (f.H - f.pt - f.pb) / 2];
  }

  /** 배율을 z 로 바꾸고 a 가 가리킨 그림 점을 그 자리에 둔다 */
  function apply(z: number, a: Anchor | null) {
    const port = portRef.current;
    const stage = stageRef.current;
    const art = artRef.current;
    const f = frame.current;
    if (!port || !stage || !art || !f) return;
    zoom.current = clampZoom(z);
    const L = layout(f, zoom.current, roomy.current);
    stage.style.width = `${L.Wc}px`;
    stage.style.height = `${L.Hc}px`;
    art.style.left = `${L.ox}px`;
    art.style.top = `${L.oy}px`;
    art.style.width = `${L.cw}px`;
    art.style.height = `${L.ch}px`;
    port.dataset.zoomed = zoom.current > MIN_ZOOM + 0.001 ? "1" : "";
    if (a) {
      port.scrollLeft = L.ox + a.fx * L.cw - a.vx;
      port.scrollTop = L.oy + a.fy * L.ch - a.vy;
    }
    placed.current = [port.scrollLeft, port.scrollTop];
  }

  /** 손짓이 끝났을 때: 단추의 켜짐·꺼짐을 맞춘다 */
  const settle = () => setLevel(zoom.current);
  /** 손짓이 단추의 움직임을 끊는다 */
  const halt = () => {
    cancelAnimationFrame(anim.current);
    goal.current = null;
  };

  /** 단추: 다음 배율로 부드럽게(틀 가운데를 지키며) */
  function step(dir: 1 | -1) {
    const base = goal.current ?? zoom.current;
    zoomTo(dir > 0 ? (STEPS.find((s) => s > base + 0.01) ?? MAX_ZOOM) : ([...STEPS].reverse().find((s) => s < base - 0.01) ?? MIN_ZOOM));
  }

  /** 배율 to 로 부드럽게(틀 가운데를 지키며, 카메라 고정이면 내 캐릭터를 가운데에 둔 채) */
  function zoomTo(to: number) {
    if (!frame.current) return;
    touched.current = true;
    const now = zoom.current;
    const [vx, vy] = middle();
    const a = followAnchor() ?? anchorAt(vx, vy);
    halt();
    moveRef.current?.();
    setLevel(to);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply(to, a);
      return;
    }
    goal.current = to;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 200);
      const e = 1 - (1 - k) ** 3;
      apply(now * (to / now) ** e, a);
      if (k < 1) anim.current = requestAnimationFrame(tick);
      else goal.current = null;
    };
    anim.current = requestAnimationFrame(tick);
  }

  // 틀의 크기를 재고(처음·창 크기·방이 넓어질 때), 보던 가운데를 지킨다. 숨어 있으면(다른 칸) 그대로 둔다.
  useLayoutEffect(() => {
    const port = portRef.current;
    const sky = port?.parentElement;
    if (!port || !sky) return;
    const measure = () => {
      const W = port.clientWidth;
      const H = port.clientHeight;
      if (!W || !H) return;
      const cs = getComputedStyle(sky);
      const pl = parseFloat(cs.paddingLeft) || 0;
      const pr = parseFloat(cs.paddingRight) || 0;
      const pt = parseFloat(cs.paddingTop) || 0;
      const pb = parseFloat(cs.paddingBottom) || 0;
      const fw = Math.max(1, Math.min(W - pl - pr, (H - pt - pb) * aspect));
      const before = touched.current && frame.current ? anchorAt(...middle()) : null;
      frame.current = { W, H, pl, pr, pt, pb, fw, fh: fw / aspect };
      // 처음 잴 때 이미 카메라 고정이면 둘레도 함께(고정을 켜고 끄는 때는 아래 효과가 맞춘다)
      roomy.current = followingRef.current;
      const [vx, vy] = middle();
      apply(zoom.current, before ? { ...before, vx, vy } : { fx: focusFx, fy: focusFy, vx, vy });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(port);
    return () => ro.disconnect();
    // anchorAt·apply·middle 은 ref 만 읽는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspect, focusFx, focusFy]);

  // 손짓: 두 손가락 벌리기(터치), ctrl+휠(크롬·파이어폭스의 트랙패드 꼬집기와 ctrl+마우스 휠), 사파리 gesture.
  // 모두 브라우저의 페이지 확대 대신 방만 키운다.
  useEffect(() => {
    const port = portRef.current;
    if (!port) return;
    let pinch: { d0: number; z0: number; a: Anchor } | null = null;
    let gesture: { z0: number } | null = null;
    let touching = 0;
    let raf = 0;
    let want: { z: number; a: Anchor } | null = null;
    const local = (x: number, y: number): [number, number] => {
      const r = port.getBoundingClientRect();
      return [x - r.left, y - r.top];
    };
    const later = (z: number, a: Anchor) => {
      want = { z, a };
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (want) apply(want.z, want.a);
        want = null;
      });
    };
    const two = (e: TouchEvent) => {
      const [p, q] = [e.touches[0], e.touches[1]];
      return { d: Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY), mx: (p.clientX + q.clientX) / 2, my: (p.clientY + q.clientY) / 2 };
    };
    const tstart = (e: TouchEvent) => {
      touching = e.touches.length;
      touched.current = true;
      if (e.touches.length !== 2) return;
      const t = two(e);
      const a = anchorAt(...local(t.mx, t.my));
      if (!a) return;
      halt();
      pinch = { d0: Math.max(1, t.d), z0: zoom.current, a };
      moveRef.current?.();
    };
    const tmove = (e: TouchEvent) => {
      if (!pinch || e.touches.length < 2) return;
      if (e.cancelable) e.preventDefault();
      const t = two(e);
      const [vx, vy] = local(t.mx, t.my);
      // 두 손가락 사이에 잡은 그림 점을 손가락 가운데에 붙여 둔다(벌리며 옮기기도 된다). 카메라 고정이면 캐릭터를 가운데에 둔 채 키운다.
      later(pinch.z0 * (t.d / pinch.d0), followAnchor() ?? { fx: pinch.a.fx, fy: pinch.a.fy, vx, vy });
    };
    const tend = (e: TouchEvent) => {
      touching = e.touches.length;
      if (pinch && e.touches.length < 2) {
        pinch = null;
        settle();
      }
    };
    const wheel = (e: WheelEvent) => {
      touched.current = true;
      if (!e.ctrlKey) {
        // 카메라 고정: 넘김 칸이 overflow: auto 그대로라(styles.css 의 .room-view[data-follow]) 휠·트랙패드로도 넘기지 않게
        if (followingRef.current && e.cancelable) e.preventDefault();
        return;
      }
      e.preventDefault();
      const a = followAnchor() ?? anchorAt(...local(e.clientX, e.clientY));
      if (!a) return;
      halt();
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      const z = clampZoom(zoom.current * Math.exp(-Math.max(-50, Math.min(50, d)) * 0.006));
      apply(z, a);
      moveRef.current?.();
      clearTimeout(wheelDone);
      wheelDone = setTimeout(settle, 120);
    };
    let wheelDone: ReturnType<typeof setTimeout> | undefined;
    // 사파리: 손가락 꼬집기는 터치로 처리하니 페이지 확대만 막고, 터치가 없는 트랙패드 꼬집기는 여기서 키운다
    type GestureEvent = Event & { scale: number; clientX: number; clientY: number };
    const gstart = (e: Event) => {
      e.preventDefault();
      touched.current = true;
      if (touching) return;
      halt();
      gesture = { z0: zoom.current };
    };
    const gchange = (e: Event) => {
      e.preventDefault();
      if (touching || !gesture) return;
      const g = e as GestureEvent;
      const a = followAnchor() ?? anchorAt(...local(g.clientX, g.clientY));
      if (a) later(gesture.z0 * g.scale, a);
      moveRef.current?.();
    };
    const gend = (e: Event) => {
      e.preventDefault();
      if (gesture) {
        gesture = null;
        settle();
      }
    };
    // 물건을 끄는 중(방이 손가락·마우스를 붙잡았을 때 - Room 의 setPointerCapture) 가장자리에 닿으면 방을 그쪽으로 넘긴다.
    // 손가락이 멈춰 있어도 그 밑의 칸이 바뀌므로, 넘긴 뒤 같은 자리의 pointermove 를 방에 다시 보낸다.
    let edge: { id: number; x0: number; y0: number; x: number; y: number; type: string; live: boolean } | null = null;
    let edgeRaf = 0;
    let echo = false;
    const svgOf = () => port.querySelector<SVGSVGElement>("svg.room-svg");
    const edgeTick = () => {
      edgeRaf = 0;
      const svg = svgOf();
      const f = frame.current;
      if (!edge || !svg || !f || !svg.hasPointerCapture(edge.id)) return;
      const r = port.getBoundingClientRect();
      const L = Math.max(r.left + f.pl, 0);
      const R = Math.min(r.right - f.pr, window.innerWidth);
      const T = Math.max(r.top + f.pt, 0);
      const B = Math.min(r.bottom - f.pb, window.innerHeight);
      const push = (v: number, lo: number, hi: number) => (v < lo + EDGE ? -Math.min(1, (lo + EDGE - v) / EDGE) : v > hi - EDGE ? Math.min(1, (v - hi + EDGE) / EDGE) : 0);
      const dx = push(edge.x, L, R);
      const dy = push(edge.y, T, B);
      if (!dx && !dy) return;
      const [sl, st] = [port.scrollLeft, port.scrollTop];
      port.scrollLeft = sl + dx * EDGE_SPEED;
      port.scrollTop = st + dy * EDGE_SPEED;
      if (port.scrollLeft === sl && port.scrollTop === st) return;
      echo = true;
      svg.dispatchEvent(new PointerEvent("pointermove", { pointerId: edge.id, clientX: edge.x, clientY: edge.y, pointerType: edge.type, isPrimary: true, bubbles: true }));
      echo = false;
      edgeRaf = requestAnimationFrame(edgeTick);
    };
    const pdown = (e: PointerEvent) => {
      if (e.isPrimary) edge = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, type: e.pointerType, live: false };
    };
    const pmove = (e: PointerEvent) => {
      if (echo || !edge || e.pointerId !== edge.id) return;
      edge.x = e.clientX;
      edge.y = e.clientY;
      if (!edge.live && Math.hypot(edge.x - edge.x0, edge.y - edge.y0) < SLOP) return;
      edge.live = true;
      if (!edgeRaf && svgOf()?.hasPointerCapture(edge.id)) edgeRaf = requestAnimationFrame(edgeTick);
    };
    const pup = (e: PointerEvent) => {
      if (edge && e.pointerId === edge.id) edge = null;
    };
    port.addEventListener("pointerdown", pdown, true);
    port.addEventListener("pointermove", pmove);
    port.addEventListener("pointerup", pup);
    port.addEventListener("pointercancel", pup);
    port.addEventListener("touchstart", tstart, { passive: true });
    port.addEventListener("touchmove", tmove, { passive: false });
    port.addEventListener("touchend", tend);
    port.addEventListener("touchcancel", tend);
    port.addEventListener("wheel", wheel, { passive: false });
    port.addEventListener("gesturestart", gstart);
    port.addEventListener("gesturechange", gchange);
    port.addEventListener("gestureend", gend);
    return () => {
      cancelAnimationFrame(edgeRaf);
      port.removeEventListener("pointerdown", pdown, true);
      port.removeEventListener("pointermove", pmove);
      port.removeEventListener("pointerup", pup);
      port.removeEventListener("pointercancel", pup);
      cancelAnimationFrame(raf);
      cancelAnimationFrame(anim.current);
      clearTimeout(wheelDone);
      port.removeEventListener("touchstart", tstart);
      port.removeEventListener("touchmove", tmove);
      port.removeEventListener("touchend", tend);
      port.removeEventListener("touchcancel", tend);
      port.removeEventListener("wheel", wheel);
      port.removeEventListener("gesturestart", gstart);
      port.removeEventListener("gesturechange", gchange);
      port.removeEventListener("gestureend", gend);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 마우스로 끌어 넘기기. 꾸미기 중 물건을 잡은 누르기는 방이 먼저 받아(전파를 멈춰) 여기 오지 않는다.
  // 꾸미기 밖의 물건은 길게 누르면 들어 올리므로, 그 전에 움직이기 시작한 것만 넘기기다.
  // 끌어 넘긴 뒤의 클릭(바닥 누르면 걸어가기 등)은 버린다.
  const drag = useRef<{ x: number; y: number; sl: number; st: number; t: number; onItem: boolean; live: boolean } | null>(null);
  const swallow = useRef(false);
  function onPointerDown(e: React.PointerEvent) {
    touched.current = true;
    if (e.pointerType !== "mouse" || e.button !== 0 || zoom.current <= MIN_ZOOM + 0.001 || followingRef.current) return;
    const port = portRef.current!;
    const onItem = Boolean((e.target as Element).closest?.("[data-item],[data-grab]"));
    drag.current = { x: e.clientX, y: e.clientY, sl: port.scrollLeft, st: port.scrollTop, t: performance.now(), onItem, live: false };
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if (!d.live) {
        if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < SLOP) return;
        if (d.onItem && performance.now() - d.t >= HOLD_MS) return stop();
        d.live = true;
        setPanning(true);
        moveRef.current?.();
      }
      port.scrollLeft = d.sl - (ev.clientX - d.x);
      port.scrollTop = d.st - (ev.clientY - d.y);
    };
    const stop = () => {
      const d = drag.current;
      drag.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      if (d?.live) {
        setPanning(false);
        swallow.current = true;
        setTimeout(() => (swallow.current = false), 0);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  // 꾹 누르기(onHold): 손가락(마우스)이 HOLD_MS 동안 거의 움직이지 않으면 부른다. 물건 위의 누르기는 방(Room)도 같은 때에
  // 그 물건을 들어 올린다. 다른 손가락이 닿거나(키우기), 방이 넘어가거나, 떼면 그만둔다. 사람·먼지처럼 누르기를 제 것으로
  // 받는(전파를 멈추는) 것 위에서도 듣도록 틀에서 먼저(capture) 듣는다.
  const holdRef = useRef(onHold);
  holdRef.current = onHold;
  const [ring, setRing] = useState<{ x: number; y: number; touch: boolean; done: boolean; key: number } | null>(null);
  useEffect(() => {
    const port = portRef.current;
    if (!port) return;
    let h: { id: number; x: number; y: number; slop: number; timers: number[] } | null = null;
    let fade = 0;
    const stop = () => {
      if (!h) return;
      h.timers.forEach((t) => clearTimeout(t));
      h = null;
      setRing((r) => (r?.done ? r : null));
    };
    const down = (e: PointerEvent) => {
      // 꾹 누른 뒤 오지 않은 클릭을 기다리던 것은 새 누르기에서 잊는다
      swallow.current = false;
      if (!e.isPrimary) return stop();
      stop();
      if (!holdRef.current || (e.pointerType === "mouse" && e.button !== 0)) return;
      const { pointerId: id, clientX: x, clientY: y, timeStamp: key } = e;
      const touch = e.pointerType !== "mouse";
      const cur = { id, x, y, slop: holdSlop(e.pointerType), timers: [] as number[] };
      cur.timers.push(
        window.setTimeout(() => setRing({ x, y, touch, done: false, key }), HOLD_SHOW_MS),
        window.setTimeout(() => {
          h = null;
          const run = holdRef.current;
          if (!run) return setRing(null);
          // 뗄 때 오는 클릭(바닥을 누르면 걷기, 사람을 누르면 작은 판)은 버린다
          swallow.current = true;
          navigator.vibrate?.(12);
          setRing({ x, y, touch, done: true, key });
          clearTimeout(fade);
          fade = window.setTimeout(() => setRing((r) => (r?.key === key ? null : r)), 320);
          run();
        }, HOLD_MS),
      );
      h = cur;
    };
    const move = (e: PointerEvent) => {
      if (h && e.pointerId === h.id && Math.hypot(e.clientX - h.x, e.clientY - h.y) >= h.slop) stop();
    };
    const end = (e: PointerEvent) => {
      if (h && e.pointerId === h.id) stop();
    };
    port.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
    // 넘기면 그만둔다. 스크립트가 옮긴 스크롤(카메라 고정의 따라가기)은 사람이 넘긴 것이 아니다.
    const scrolled = () => {
      if (Math.abs(port.scrollLeft - placed.current[0]) > 1 || Math.abs(port.scrollTop - placed.current[1]) > 1) stop();
    };
    port.addEventListener("scroll", scrolled, { passive: true });
    port.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      stop();
      clearTimeout(fade);
      port.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      port.removeEventListener("scroll", scrolled);
      port.removeEventListener("wheel", stop);
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", stop);
    };
  }, []);

  // 카메라 고정을 켜고 끌 때: 판의 둘레를 바꾸고 보던 자리를 그대로 둔다(그다음 따라가기가 캐릭터로 데려간다)
  useLayoutEffect(() => {
    if (roomy.current === following || !frame.current) return;
    const before = anchorAt(...middle());
    roomy.current = following;
    apply(zoom.current, before);
    // anchorAt·apply·middle 은 ref 만 읽는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [following]);

  // 카메라 고정: 프레임마다 내 캐릭터를 가운데로. 처음 열 때(아직 아무도 손대지 않았을 때)는 바로 그 자리에, 그 뒤는 부드럽게 따라간다.
  useEffect(() => {
    if (!following) return;
    const port = portRef.current;
    if (!port) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(100, now - last);
      last = now;
      const f = frame.current;
      // 단추로 배율을 바꾸는 중에는 그 움직임이 캐릭터를 가운데에 둔다
      if (!f || goal.current !== null) return;
      const a = followAnchor();
      if (!a) return;
      const L = layout(f, zoom.current, roomy.current);
      const tx = Math.min(Math.max(0, L.ox + a.fx * L.cw - a.vx), port.scrollWidth - port.clientWidth);
      const ty = Math.min(Math.max(0, L.oy + a.fy * L.ch - a.vy), port.scrollHeight - port.clientHeight);
      const dx = tx - port.scrollLeft;
      const dy = ty - port.scrollTop;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      // 남은 거리가 1px 안이면 바로 맞춘다(스크롤 값이 화소에 맞춰 반올림돼 조금씩 다가가다 멈추지 않게)
      const k = reduce || !touched.current ? 1 : 1 - Math.exp(-dt / FOLLOW_MS);
      port.scrollLeft = Math.abs(dx) < 1 ? tx : port.scrollLeft + dx * k;
      port.scrollTop = Math.abs(dy) < 1 ? ty : port.scrollTop + dy * k;
      placed.current = [port.scrollLeft, port.scrollTop];
    };
    raf = requestAnimationFrame(tick);
    // 키보드로도 넘기지 않게(손가락은 touch-action, 휠은 wheel 이 막는다): 방 안에 초점이 있을 때 화살표·쪽 넘김·스페이스.
    // 사람·물건의 Enter·스페이스는 그 노드의 onKeyDown 이 따로 받는다.
    const key = (e: KeyboardEvent) => {
      if (SCROLL_KEYS.has(e.key) && !e.altKey && !e.metaKey && !e.ctrlKey) e.preventDefault();
    };
    port.addEventListener("keydown", key);
    return () => {
      cancelAnimationFrame(raf);
      port.removeEventListener("keydown", key);
    };
    // followAnchor·layout 은 ref 만 읽는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [following]);

  /** 카메라 단추: 고정 ↔ 자유. 가장 작게(방 전체) 보고 있으면 가운데에 둘 수 없어서 고정을 켤 때 처음 배율로 키운다. */
  function toggleCamera() {
    const next: CameraMode = camera === "fixed" ? "free" : "fixed";
    touched.current = true;
    setCameraMode(next);
    onCamera?.(next);
    if (next === "fixed" && zoom.current <= MIN_ZOOM + 0.001) zoomTo(START_ZOOM);
  }

  const canOut = level > MIN_ZOOM + 0.01;
  const canIn = level < MAX_ZOOM - 0.01;
  const pct = Math.round(level * 100);

  /** 배율 단추: −, (넓은 화면은 배율 숫자), + */
  const zoomButtons = (
    <div
      role="group"
      aria-label={`방 보기 배율 ${pct}%`}
      className={`zoom-ctl float-card${controls === undefined ? " absolute right-2 bottom-2 z-10" : ""}`}
    >
      <button
        type="button"
        className={`camera-btn focus-ring${camera === "fixed" ? " is-on" : ""}`}
        aria-label="카메라 고정"
        aria-pressed={camera === "fixed"}
        title={camera === "fixed" ? "카메라 고정: 내 캐릭터가 가운데에 있어요" : "카메라 자유: 손으로 넘겨 봐요"}
        onClick={toggleCamera}
      >
        <Icon name={camera === "fixed" ? "locateFixed" : "locate"} className="size-[18px]" />
        <span className="hidden text-aside font-medium lg:inline" aria-hidden>
          {camera === "fixed" ? "고정" : "자유"}
        </span>
      </button>
      <span className="zoom-ctl-rule" aria-hidden />
      <button type="button" className="focus-ring grid size-11 place-items-center rounded-full disabled:opacity-35" disabled={!canOut} aria-label="방 작게 보기" onClick={() => step(-1)}>
        <Icon name="zoomOut" className="size-[18px]" />
      </button>
      <span className="tnum hidden w-11 text-center text-aside font-medium lg:block" aria-hidden>
        {pct}%
      </span>
      <button type="button" className="focus-ring grid size-11 place-items-center rounded-full disabled:opacity-35" disabled={!canIn} aria-label="방 크게 보기" onClick={() => step(1)}>
        <Icon name="zoomIn" className="size-[18px]" />
      </button>
    </div>
  );

  // 창밖 풍경의 시차: 방을 넘기면 창 너머 풍경(src/room/views.tsx 의 win-parallax)은 창보다 덜 움직인다(먼 곳이라서).
  // 창이 보이는 틀의 가운데에서 떨어진 만큼(화면 px)의 PARALLAX 몫을 풍경 단위로 바꿔 반대쪽으로 옮긴다(data-mx·my 까지).
  // 방 그림이 다시 그려지면 새 풍경에도 준다.
  useEffect(() => {
    const port = portRef.current;
    if (!port) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const box = port.getBoundingClientRect();
      const cx = box.left + box.width / 2;
      const cy = box.top + box.height / 2;
      port.querySelectorAll<SVGGElement>(".win-parallax").forEach((el) => {
        const at = (el.parentNode as SVGGraphicsElement | null)?.getScreenCTM?.();
        if (!at) return;
        const scale = Math.hypot(at.a, at.b) || 1;
        const mx = Number(el.dataset.mx ?? 6);
        const my = Number(el.dataset.my ?? 6);
        const dx = Math.max(-mx, Math.min(mx, (-(at.e - cx) * PARALLAX) / scale));
        const dy = Math.max(-my, Math.min(my, (-(at.f - cy) * PARALLAX) / scale));
        const move = `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`;
        if (el.style.transform !== move) el.style.transform = move;
      });
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    port.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    const watch = new MutationObserver(queue);
    watch.observe(port, { childList: true, subtree: true });
    queue();
    return () => {
      port.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      watch.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      {/* 부모가 높이를 정하지 않으면(폰·패드의 방 카드) 방 비율대로, 다만 가로로 눕힌 폰에서도 머리 줄 아래 한 화면을 넘지 않게 */}
      {!fill && <div aria-hidden className="pointer-events-none max-h-[calc(100dvh-6.5rem)] lg:hidden" style={{ aspectRatio: `${box[2]} / ${box[3]}` }} />}
      <div
        ref={portRef}
        className="room-view"
        data-panning={panning ? "1" : undefined}
        data-follow={following ? "1" : undefined}
        onPointerDown={onPointerDown}
        onClickCapture={(e) => {
          if (!swallow.current) return;
          swallow.current = false;
          e.stopPropagation();
          e.preventDefault();
        }}
        onScroll={(e) => {
          // 사람이 넘긴 것만: 스크립트가 둔 자리(배율 바꾸기·카메라 고정의 따라가기)는 방 위에 띄운 판을 닫지 않는다
          const el = e.currentTarget;
          if (Math.abs(el.scrollLeft - placed.current[0]) <= 1 && Math.abs(el.scrollTop - placed.current[1]) <= 1) return;
          touched.current = true;
          moveRef.current?.();
        }}
      >
        <div ref={stageRef} className="room-view-stage">
          <div ref={artRef} className="room-view-art">
            {children}
          </div>
        </div>
      </div>
      {controls === undefined ? zoomButtons : controls && createPortal(zoomButtons, controls)}
      {ring && <HoldRing key={ring.key} x={ring.x} y={ring.y} touch={ring.touch} done={ring.done} />}
    </>
  );
}
