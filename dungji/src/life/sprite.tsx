// 손으로 그린 캐릭터(곰·토끼·고양이, PSD 에서 뽑은 그림, scripts/char-sprites.mjs·char-poses.mjs)로 사람을 그린다.
// 캐릭터 PSD 의 뒷모습(back)은 11시(왼쪽 위)를 보는 그림이라 11시에는 그대로, 1시에는 발을 축으로 뒤집어 쓴다(머리·몸·꼬리·옷·
// 걷는 층 모두). 모자·망토·안경의 뒷모습 그림은 1시를 보는 그림이라 1시에 그대로, 11시에 뒤집는다(BACK_WEAR).
// 그림은 서 있는 모습과 누운 모습이고 몸짓은 그림을 움직여 낸다: 걸으면 팔·다리를 앞뒤로 흔들며 걸음마다 살짝 뜨고,
// 기쁘면 폴짝, 앉으면 그 판 위에, 자면 누운 그림의 머리를 베개 위에. 방향은 네 대각선: 5시(오른쪽 아래)와 뒷모습 그림을 쓰고 7시는 좌우로
// 뒤집는다(뒷모습은 맨 위 설명대로). 안경·망토·모자는 캐릭터 그림의 기준점(anchor)에 그 그림의 기준점을 겹쳐 얹는다(몸·옷·눈 위에 안경과 망토, 그 위에 모자).
// 앞모습에서 가까운 귀가 모자 앞에 오는 모자(산타·생일 고깔)를 쓰면 그 귀(사용자가 그린 모자 위 귀)를 같은 방식으로 모자 위에 얹는다.

import { Fragment, useId, type ReactNode } from "react";
import { proj, TW, UH } from "../../shared/iso";
import { CHAR_ART, charArt, COLORS, OUTFIT_FILLS, outfitNow, situationOf, SITUATIONS, type Look, type Situation } from "../../shared/look";
import { bubbleNode, type CharPart, type CharView } from "./char";
import { headAt } from "./lie";

type Pt = readonly [number, number];
type Limb = "arm_l" | "arm_r" | "leg_l" | "leg_r";
/**
 * 걷는 그림의 한 층(scripts/char-sprites.mjs 가 PSD 의 부위를 아래에서 위로 묶은 것): 서 있는 그림 안의 자리(at, 왼쪽 위)·크기,
 * 팔·다리면 어느 것(캐릭터의 왼쪽 l·오른쪽 r)과 몸에 붙은 점(pivot), 머리만 있는 층이면 head(옷 덧그림이 없다).
 */
/**
 * 걷는 그림의 층 한 장: 서 있는 그림 안의 자리·크기, 흔드는 팔·다리면 그 부위와 축, 머리만 있는 층. 먼 팔이면 몸 자리 그림(hide·body)과
 * 선이 없는 칠 가장자리에 두른 선 그림(edge)의 자리·크기.
 */
type Box = { at: Pt; w: number; h: number };
type WalkLayer = Box & { limb?: Limb; pivot?: Pt; head?: boolean; hide?: Box; edge?: Box };
type Meta = { w: number; h: number; feet: Pt; anchor: Pt; walk: WalkLayer[] };
type LieMeta = { w: number; h: number; head: Pt; headR: number; anchor: Pt };
type Part = { w: number; h: number; anchor: Pt };
/**
 * 캐릭터의 그림마다(모두 그림의 px, 그림 폴더의 meta.json): 서 있는 그림은 크기·발이 닿는 점·기준점·걷는 그림의 층,
 * 누운 그림(face: 얼굴이 보임, 머리가 오른쪽 위 / back: 뒤통수가 보임, 머리가 왼쪽 아래)은 크기·머리 가운데·머리 반지름·기준점,
 * 모자 위 귀(ears.se: 앞모습)는 크기·기준점
 */
const META: Record<string, { se: Meta; ne: Meta; lie: { face: LieMeta; back: LieMeta }; ears: { se: Part } }> = {
  cat: {
    se: {
      w: 570,
      h: 908,
      feet: [285, 893],
      anchor: [279, 622],
      walk: [
        { at: [360, 722], w: 112, h: 111, limb: "leg_l", pivot: [420, 745] },
        { at: [69, 563], w: 426, h: 305 },
        { at: [120, 801], w: 190, h: 105, limb: "leg_r", pivot: [210, 834] },
        { at: [459, 520], w: 75, h: 126, limb: "arm_l", pivot: [491, 528], hide: { at: [69, 563], w: 426, h: 305 }, edge: { at: [454, 526], w: 30, h: 120 } },
        { at: [51, 636], w: 139, h: 176, limb: "arm_r", pivot: [125, 644] },
        { at: [2, 2], w: 566, h: 664, head: true },
      ],
    },
    ne: {
      w: 565,
      h: 903,
      feet: [282, 888],
      anchor: [266, 622],
      walk: [
        { at: [69, 558], w: 427, h: 316 },
        { at: [95, 795], w: 173, h: 106, limb: "leg_l", pivot: [172, 818] },
        { at: [377, 664], w: 117, h: 168 },
        { at: [432, 485], w: 84, h: 147, limb: "arm_r", pivot: [473, 496], hide: { at: [69, 558], w: 427, h: 316 }, edge: { at: [431, 494], w: 52, h: 140 } },
        { at: [32, 626], w: 149, h: 185, limb: "arm_l", pivot: [112, 635] },
        { at: [2, 2], w: 561, h: 660, head: true },
      ],
    },
    lie: { face: { w: 904, h: 704, head: [469, 302], headR: 280, anchor: [377, 349] }, back: { w: 898, h: 560, head: [430, 280], headR: 281, anchor: [528, 258] } },
    ears: { se: { w: 151, h: 140, anchor: [234, 435] } },
  },
  bear: {
    se: {
      w: 570,
      h: 853,
      feet: [285, 838],
      anchor: [279, 567],
      walk: [
        { at: [360, 667], w: 112, h: 111, limb: "leg_l", pivot: [420, 690] },
        { at: [69, 508], w: 426, h: 305 },
        { at: [120, 746], w: 190, h: 105, limb: "leg_r", pivot: [210, 779] },
        { at: [459, 465], w: 75, h: 126, limb: "arm_l", pivot: [491, 473], hide: { at: [69, 508], w: 426, h: 305 }, edge: { at: [454, 471], w: 30, h: 120 } },
        { at: [51, 581], w: 139, h: 176, limb: "arm_r", pivot: [125, 589] },
        { at: [2, 2], w: 566, h: 609, head: true },
      ],
    },
    ne: {
      w: 565,
      h: 846,
      feet: [282, 831],
      anchor: [266, 565],
      walk: [
        { at: [69, 501], w: 427, h: 316 },
        { at: [95, 738], w: 173, h: 106, limb: "leg_l", pivot: [172, 761] },
        { at: [372, 694], w: 87, h: 92 },
        { at: [432, 428], w: 84, h: 147, limb: "arm_r", pivot: [473, 439], hide: { at: [69, 501], w: 427, h: 316 }, edge: { at: [431, 437], w: 52, h: 140 } },
        { at: [32, 569], w: 149, h: 185, limb: "arm_l", pivot: [112, 578] },
        { at: [2, 2], w: 561, h: 603, head: true },
      ],
    },
    lie: { face: { w: 835, h: 668, head: [469, 266], headR: 280, anchor: [377, 313] }, back: { w: 835, h: 560, head: [367, 280], headR: 281, anchor: [465, 258] } },
    ears: { se: { w: 207, h: 151, anchor: [234, 448] } },
  },
  rabbit: {
    se: {
      w: 570,
      h: 981,
      feet: [285, 966],
      anchor: [279, 695],
      walk: [
        { at: [360, 795], w: 112, h: 111, limb: "leg_l", pivot: [420, 818] },
        { at: [69, 636], w: 426, h: 305 },
        { at: [120, 874], w: 190, h: 105, limb: "leg_r", pivot: [210, 907] },
        { at: [459, 593], w: 75, h: 126, limb: "arm_l", pivot: [491, 601], hide: { at: [69, 636], w: 426, h: 305 }, edge: { at: [454, 599], w: 30, h: 120 } },
        { at: [51, 709], w: 139, h: 176, limb: "arm_r", pivot: [125, 717] },
        { at: [2, 2], w: 566, h: 737, head: true },
      ],
    },
    ne: {
      w: 565,
      h: 983,
      feet: [282, 968],
      anchor: [266, 702],
      walk: [
        { at: [69, 638], w: 427, h: 316 },
        { at: [95, 875], w: 173, h: 106, limb: "leg_l", pivot: [172, 898] },
        { at: [372, 831], w: 87, h: 92 },
        { at: [432, 565], w: 84, h: 147, limb: "arm_r", pivot: [473, 576], hide: { at: [69, 638], w: 427, h: 316 }, edge: { at: [431, 574], w: 52, h: 140 } },
        { at: [32, 706], w: 149, h: 185, limb: "arm_l", pivot: [112, 715] },
        { at: [2, 2], w: 561, h: 740, head: true },
      ],
    },
    lie: { face: { w: 915, h: 751, head: [469, 349], headR: 280, anchor: [377, 396] }, back: { w: 921, h: 560, head: [453, 280], headR: 281, anchor: [551, 258] } },
    ears: { se: { w: 207, h: 288, anchor: [230, 585] } },
  },
};
type WearView = "se" | "ne" | "lie-face" | "lie-back";
/** byChar: 캐릭터마다 귀 모양대로 판 그림이 따로 있다(<방향>-<캐릭터>.png, 크기·기준점은 같다) */
type WearPart = Part & { byChar?: boolean };
const WEAR_VIEWS: WearView[] = ["se", "ne", "lie-face", "lie-back"];
/**
 * 그림이 있는 쓰는 것(모자·망토·안경): 그린 방향마다 크기와 기준점(public/<dir>/meta.json, scripts/char-poses.mjs wear).
 * 그리지 않은 방향(망토의 누운 모습)과 그림이 없는 것은 그림에 보이지 않는다. ears: 앞모습에서 가까운 귀가 모자 앞에 와서
 * 모자 위에 귀 그림을 얹는다(산타 모자는 귀를 덮는 털 위로 귀가 나오고, 생일 고깔모자는 귀 모양대로 파인다).
 * 생일 고깔모자의 뒷모습·누운 얼굴은 캐릭터마다 그 귀 모양대로 판 그림(byChar)이다.
 * 누운 모습(lie-*)의 그림은 지금 누운 그림과 다른 누운 그림에 그려져, 기준점을 지금 누운 그림의 머리 가운데(모자)·눈 가운데(안경)에
 * 맞춘 값으로 둔다(public/<dir>/meta.json 도 같은 값).
 * between: 귀 사이로 쓰는 모자(산타 모자). 캐릭터 PSD 와 같은 캔버스에 그려 서 있는 모습은 귀 아래 장(under)·캐릭터의 귀(<방향>-ears-<색>.png)·
 * 귀 위 장(over) 차례로 몸과 같은 틀(뒷모습은 몸처럼 뒤집는다)에서 캐릭터 기준점에 겹친다. 누운 모습은 lie-* 한 장.
 */
const WEAR_ART: Record<string, { dir: string; ears?: boolean; between?: Record<"se" | "ne", Record<"under" | "over", WearPart>> } & Partial<Record<WearView, WearPart>>> = {
  hat_santa: {
    dir: "/hats/santa",
    between: {
      se: { under: { w: 569, h: 459, anchor: [297, 664] }, over: { w: 469, h: 435, anchor: [235, 648] } },
      ne: { under: { w: 576, h: 460, anchor: [256, 601] }, over: { w: 505, h: 413, anchor: [221, 601] } },
    },
    "lie-face": { w: 384, h: 510, anchor: [-12, 349] },
    "lie-back": { w: 414, h: 475, anchor: [371, 90] },
  },
  hat_party: {
    dir: "/hats/party",
    ears: true,
    se: { w: 281, h: 306, anchor: [186, 667] },
    ne: { w: 284, h: 313, anchor: [156, 620], byChar: true },
    "lie-face": { w: 217, h: 127, anchor: [-230, 264], byChar: true },
    "lie-back": { w: 274, h: 265, anchor: [420, -51] },
  },
  glasses_alien: {
    dir: "/glasses/alien",
    se: { w: 246, h: 184, anchor: [-15, 287] },
    ne: { w: 70, h: 85, anchor: [-222, 364] },
    "lie-face": { w: 260, h: 183, anchor: [52, 331] },
    "lie-back": { w: 260, h: 183, anchor: [219, 263] },
  },
  cape_santa: {
    dir: "/capes/santa",
    se: { w: 468, h: 233, anchor: [252, 86] },
    ne: { w: 474, h: 268, anchor: [226, 108] },
  },
};
/** 가구 PSD(blossome_가구.psd)를 그린 격자에서 한 칸의 화면 가로 반폭(PSD px): 원목 침대 두 칸이 963px 이다. */
export const ART_HALF_TILE = 482;
/**
 * 그림 1px 의 방 화면 길이: 사용자가 가구를 그린 격자의 한 칸을 방의 한 칸에 맞춘다(원목 침대가 2×2칸, 책상이 2×1칸을 꽉 채운다).
 * 모든 캐릭터가 PSD 크기 그대로라 하나이고, 손으로 그린 가구도 같은 비율이라(src/room/drawn.tsx) 누운·앉은 사람과 가구의
 * 크기가 그린 그대로다. scripts/furniture-art.mjs 의 S 와 같은 값이다.
 */
export const SPRITE_PX = TW / 2 / ART_HALF_TILE;
const S = SPRITE_PX;
/** 서 있는 캐릭터의 키(방 화면 길이, 그림 881px) */
export const CHAR_PX = 881 * SPRITE_PX;
/** 서 있는 캐릭터의 키(높이 단위): 사람 위의 이름표·누르는 곳·가림 범위가 이것에 비례한다 */
export const CHAR_Z = CHAR_PX / UH;
/**
 * 뒷모습에서 모자·망토·안경을 얹는 점: 캐릭터 뒷모습 그림(11시를 봄, 뒤집기 전)의 기준점(anchor)에서 이만큼(그림 px) 옮긴 점을
 * 1시로 뒤집은 몸 위에 둔다. 쓰는 것의 뒷모습 그림은 예전 1시 그림(IMG_3108 의 '거냥이 1시')에 맞춰 그려졌고, 지금 뒷모습을 뒤집어
 * 그 그림과 실루엣을 겹치면(95% 겹침) 예전 기준점이 여기에 온다. 세 캐릭터는 몸이 같아 하나다.
 */
export const BACK_WEAR: Pt = [22, 15];
/**
 * 누운 그림을 머리 가운데를 축으로 돌리는 각도(도, 얼굴·뒤통수 그림 기준). 음수면 발 쪽이 내려가 상체가 서서
 * 베개에 기대 앉은 듯 보인다. 뒤집어 쓰는 방향은 반대로 돌려 네 방향이 같은 자세다. 손으로 그린 침대는 그림에 그려 둔
 * 자세(CharView 의 tilt)를 쓴다.
 */
export const LIE_TILT = -15;
/** 캐릭터(char_bear) → 그림 폴더(/chars/bear). 모르는 캐릭터는 고양이. */
function charDir(key: string | undefined) {
  const d = (key ?? "").replace(/^char_/, "");
  return `/chars/${META[d] ? d : "cat"}`;
}
/** 캐릭터 그림 폴더 이름(bear·rabbit·cat) */
const charName = (key: string | undefined) => charDir(key).slice("/chars/".length);
const metaOf = (key: string | undefined) => META[charName(key)];
/** 쓰는 것 그림 한 방향의 주소: 캐릭터마다 판 그림이면 그 캐릭터 것 */
const wearHref = (dir: string, view: WearView, p: WearPart, char: string) => `${dir}/${view}${p.byChar ? `-${char}` : ""}.png?v=${CHAR_ART}`;

type Dir = "se" | "sw" | "ne" | "nw";

const loaded = new Set<string>();
let roomSky: string | null = null;
/** 방이 창밖 날씨를 알려 준다: 비·눈 오는 날의 옷(상황복)을 고르는 데 쓴다 */
export function setRoomSky(sky: string | null) {
  roomSky = sky;
}
/** 지금 상황: 이 기기의 시각과 창밖 날씨(밤 10시~아침 7시는 밤) */
export function situationNow(): Situation {
  return situationOf(new Date().getHours(), roomSky);
}

/** 방에 있는 사람들의 캐릭터·색·옷·모자·망토·안경으로 쓸 그림을 미리 받아 둔다(처음 그릴 때 그림 없이 그림자만 보이지 않게). */
export function preloadSprites(looks: Pick<Look, "char" | "color" | "outfits" | "hat" | "cape" | "glasses">[]) {
  if (typeof Image === "undefined") return;
  const urls: string[] = [];
  for (const l of looks) {
    const dir = charDir(l.char);
    urls.push(charArt(dir, "se-eyes-open"), charArt(dir, "se-eyes-closed"));
    const m = metaOf(l.char);
    // 먼 팔의 몸 자리·가장자리 선 그림(색과 상관없이 한 장씩)
    for (const v of ["se", "ne"] as const)
      m[v].walk.forEach((w, i) => {
        if (w.hide) urls.push(charArt(dir, `${v}-w${i}-hide`), charArt(dir, `${v}-w${i}-body`));
        if (w.edge) urls.push(charArt(dir, `${v}-w${i}-edge`));
      });
    /** 서 있는 그림과 걷는 그림의 층(옷이면 머리만 있는 층은 없다) */
    const stand = (key: string, outfit: boolean) => {
      for (const v of ["se", "ne"] as const) {
        urls.push(charArt(dir, `${v}-${key}`));
        m[v].walk.forEach((w, i) => {
          if (!(outfit && w.head)) urls.push(charArt(dir, `${v}-w${i}-${key}`));
        });
      }
    };
    if (COLORS[l.color]) {
      stand(l.color, false);
      urls.push(charArt(dir, `lie-face-${l.color}`), charArt(dir, `lie-back-${l.color}`));
    }
    for (const s of SITUATIONS) {
      const o = l.outfits ? outfitNow(l, s) : null;
      if (o && OUTFIT_FILLS[o]) stand(o, true);
    }
    for (const key of [l.hat, l.cape, l.glasses]) {
      const art = key ? WEAR_ART[key] : undefined;
      if (art)
        for (const k of WEAR_VIEWS) {
          const p = art[k];
          if (p) urls.push(wearHref(art.dir, k, p, charName(l.char)));
        }
      if (art?.between) {
        for (const v of ["se", "ne"] as const) for (const k of ["under", "over"] as const) urls.push(`${art.dir}/${v}-${k}.png?v=${CHAR_ART}`);
        if (COLORS[l.color]) urls.push(charArt(dir, `se-ears-${l.color}`), charArt(dir, `ne-ears-${l.color}`));
      }
    }
    if (l.hat && WEAR_ART[l.hat]?.ears && COLORS[l.color]) urls.push(charArt(dir, `ears-se-${l.color}`));
  }
  for (const u of urls) {
    if (loaded.has(u)) continue;
    loaded.add(u);
    const img = new Image();
    img.decoding = "async";
    img.src = u;
  }
}

/** 보는 방향(바닥 위 각도) → 네 대각선. 0 은 +x(오른쪽 아래), π/2 는 +y(왼쪽 아래). */
export function dirOf(face: number): Dir {
  const a = Math.atan2(Math.sin(face), Math.cos(face));
  if (a > -Math.PI / 4 && a <= Math.PI / 4) return "se";
  if (a > Math.PI / 4 && a <= (3 * Math.PI) / 4) return "sw";
  if (a > -(3 * Math.PI) / 4 && a <= -Math.PI / 4) return "ne";
  return "nw";
}

const SEATED = new Set(["sit", "eat", "read", "floor", "wait"]);
const SMILE = new Set(["happy", "hug", "five", "dance", "dress"]);

/** 걸음의 박자: 1초에 왼발·오른발 한 번씩 내딛는 횟수(한 번 = 두 걸음) */
const WALK_HZ = 1.9;
/** 다리를 앞뒤로 기울이는 각도·팔을 앞뒤로 돌리는 각도(도), 앞으로 내딛는 다리를 드는 높이(그림 px) */
const LEG_SWING = 28;
const ARM_SWING = 24;
const STEP_LIFT = 14;
/**
 * 뒷모습(1시·11시)의 팔은 이만큼만 돈다: 멀어지며 걸을 때 팔의 앞뒤는 거의 화면 안쪽·바깥쪽이라, 화면에서 크게 돌리면 뒤로 갈 때
 * 팔을 옆으로 들어 올린 것처럼(지느러미처럼) 보이고 앞으로 갈 때 등을 가로질러 쓴다.
 */
const ARM_SWING_BACK = 10;
/**
 * 먼 팔(hide 가 있는 층)이 몸 밖으로(앞으로) 나가는 쪽은 이만큼만 돈다: 그려진 먼 팔은 몸·머리에 가린 쪽이 평평한 반달이라 많이 돌리면
 * 평평한 쪽이 드러나 끝이 뾰족한 가시처럼 보인다. 몸 뒤로 가는 쪽은 가까운 팔만큼.
 */
const FAR_OUT = 0.3;
/**
 * 걷는 동안 팔·다리 한 층의 움직임(그림 px 의 SVG transform): 팔은 어깨(몸에 붙은 점)를 축으로 앞뒤로 돌리고, 다리는 그 점의
 * 높이를 축으로 앞뒤로 기울인다(skewX - 돌리면 짧고 넓은 발의 윗가장자리가 몸에서 떨어져 틈이 보인다, 팔을 기울이면 늘어나 보인다).
 * 앞은 보는 쪽(앞모습 그림은 오른쪽, 뒷모습 그림은 왼쪽 - 화면이 방향에 맞춰 그림째 뒤집는다).
 * 왼다리와 오른팔이 함께, 오른다리와 왼팔이 함께 나가고, 앞으로 내딛는 동안 다리를 든다.
 * 뒷모습처럼 다리가 하나면 그 다리가 가까운 다리. 먼 팔·먼 다리도 가까운 쪽만큼 흔든다(몸에 가린 곳까지 통째로 그려져 있다) - 다만 먼 팔이
 * 몸 밖(앞)으로 나가는 쪽은 FAR_OUT 만큼만.
 * back 은 뒷모습 그림: 11시를 보는 그림이라 앞이 그림의 왼쪽이고, 팔을 덜 돌린다(ARM_SWING_BACK).
 */
export function limbMove(layers: WalkLayer[], i: number, t: number, back = false): string | null {
  const l = layers[i];
  if (!l.limb || !l.pivot) return null;
  const leg = l.limb.startsWith("leg");
  const ph = (t / 1000) * Math.PI * 2 * WALK_HZ;
  const sign = (l.limb.endsWith("_l") ? 1 : -1) * (leg ? 1 : -1);
  const deg = Math.sin(ph) * sign * (leg ? LEG_SWING : back ? ARM_SWING_BACK : ARM_SWING) * (back ? -1 : 1);
  if (!leg) {
    let turn = -deg;
    // 먼 팔이 몸 밖으로: 어깨가 몸 가운데의 오른쪽이면 반시계(음수)가 밖
    if (l.hide && (l.pivot[0] > l.hide.at[0] + l.hide.w / 2 ? turn < 0 : turn > 0)) turn *= FAR_OUT;
    return `rotate(${(turn === 0 ? 0 : turn).toFixed(2)} ${l.pivot[0]} ${l.pivot[1]})`;
  }
  const lift = Math.max(0, Math.cos(ph) * sign) * STEP_LIFT;
  const k = Math.tan((deg * Math.PI) / 180);
  // x' = x + k·(y − 축 높이), y' = y − 든 높이
  return `matrix(1 0 ${k.toFixed(4)} 1 ${(0 - k * l.pivot[1]).toFixed(2)} ${(0 - lift).toFixed(2)})`;
}

/** 쓰는 것(모자·망토·안경)의 그림 한 장: 캐릭터 그림(그림 px)의 기준점 at 에 그 그림의 기준점을 겹친다. 그 방향 그림이 없으면 없음. */
function wearImage(key: string | null | undefined, view: WearView, at: Pt, char: string) {
  const art = key ? WEAR_ART[key] : undefined;
  const p = art?.[view];
  if (!art || !p) return null;
  return <image href={wearHref(art.dir, view, p, char)} x={at[0] - p.anchor[0]} y={at[1] - p.anchor[1]} width={p.w} height={p.h} />;
}

/** 귀 사이로 쓰는 모자(between): 몸 그림 틀에서 귀 아래 장·귀·귀 위 장. 그런 모자가 아니면 없음 */
function betweenImages(key: string | null | undefined, view: "se" | "ne", at: Pt, dirPath: string, color: string, m: Part) {
  const b = key ? WEAR_ART[key]?.between?.[view] : undefined;
  if (!key || !b) return null;
  const dir = WEAR_ART[key].dir;
  const one = (k: "under" | "over") => <image href={`${dir}/${view}-${k}.png?v=${CHAR_ART}`} x={at[0] - b[k].anchor[0]} y={at[1] - b[k].anchor[1]} width={b[k].w} height={b[k].h} />;
  return (
    <>
      {one("under")}
      <image href={charArt(dirPath, `${view}-ears-${color}`)} width={m.w} height={m.h} />
      {one("over")}
    </>
  );
}

/** 모자 위 귀(앞모습): 가까운 귀가 모자 앞에 오는 모자를 쓰면 그 귀 그림을 캐릭터 그림의 기준점에 겹쳐 모자 위에 얹는다 */
function earsImage(hat: string | null | undefined, ears: Part | undefined, dirPath: string, color: string, at: Pt) {
  if (!hat || !WEAR_ART[hat]?.ears || !ears) return null;
  return <image href={charArt(dirPath, `ears-se-${color}`)} x={at[0] - ears.anchor[0]} y={at[1] - ears.anchor[1]} width={ears.w} height={ears.h} />;
}

/** 캐릭터 그림의 선 색: 몸(옷) 색을 0.8배(scripts/char-sprites.mjs 의 LINE 0.2 와 같다) */
export function lineColor(key: string) {
  const base = (OUTFIT_FILLS[key] ?? COLORS[key] ?? COLORS.color_cream).base;
  const rgb = [1, 3, 5].map((k) => Math.round(parseInt(base.slice(k, k + 2), 16) * 0.8));
  return `rgb(${rgb.join(",")})`;
}

/**
 * 몸 너머의 팔: 몸 위 레이어로 그려져 있어 흔들려 몸 안쪽으로 들어가면 몸 앞을 지나는 것처럼 보인다 - 가려질 몸 자리(hide 그림, 서 있을 때
 * 팔이 덮지 않던 몸의 칠·선)를 가린 채 그려 그곳에선 몸 뒤로 간다. 칠만 있고 선이 없는 가장자리(몸·머리에 가린 쪽)에는 그린 선과 같은
 * 색·굵기의 선(edge 그림 모양으로 칠한 판)을 팔과 함께 돌려 두르되, 몸 자리 전부(body 그림)를 가려 몸 밖으로 나온 곳에서만 보인다
 * (서 있을 때 모습은 그린 그대로). 몸 자리 마스크는 팔과 함께 돌지 않는다(몸 그림의 좌표).
 */
function BehindBody({ base, w, move, size, line, children }: { base: (name: string) => string; w: WalkLayer; move: string | null; size: readonly [number, number]; line: string; children: ReactNode }) {
  const id = `behind-${useId().replace(/[^\w-]/g, "")}`;
  const [sw, sh] = size;
  const all = { x: -sw, y: -sh, width: 3 * sw, height: 3 * sh };
  const turn = (node: ReactNode) => (move ? <g transform={move}>{node}</g> : node);
  const hide = w.hide!;
  const edge = w.edge;
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" {...all}>
        <rect {...all} fill="#fff" />
        <image href={base("hide")} x={hide.at[0]} y={hide.at[1]} width={hide.w} height={hide.h} />
      </mask>
      <g mask={`url(#${id})`}>{turn(children)}</g>
      {edge && (
        <>
          <mask id={`${id}-body`} maskUnits="userSpaceOnUse" {...all}>
            <rect {...all} fill="#fff" />
            <image href={base("body")} x={hide.at[0]} y={hide.at[1]} width={hide.w} height={hide.h} />
          </mask>
          <mask id={`${id}-edge`} maskUnits="userSpaceOnUse" x={edge.at[0]} y={edge.at[1]} width={edge.w} height={edge.h}>
            <image href={base("edge")} x={edge.at[0]} y={edge.at[1]} width={edge.w} height={edge.h} />
          </mask>
          <g mask={`url(#${id}-body)`}>{turn(<rect x={edge.at[0]} y={edge.at[1]} width={edge.w} height={edge.h} fill={line} mask={`url(#${id}-edge)`} />)}</g>
        </>
      )}
    </>
  );
}

export function SpriteCharacter({ v, part }: { v: CharView; part?: CharPart }) {
  if (v.pose === "sleep") return <SleepingSprite v={v} part={part} />;
  const dir = dirOf(v.face);
  const front = v.pose === "lie" || dir === "se" || dir === "sw";
  const dirPath = charDir(v.look.char);
  const m = metaOf(v.look.char)[front ? "se" : "ne"];
  const mirror = dir === "sw" || dir === "nw";
  const color = COLORS[v.look.color] ? v.look.color : "color_cream";
  // 옷: 정해 준 옷(옷장의 미리 보기)이 있으면 그것, 아니면 지금 상황(시각·날씨)에 고른 옷
  const outfitKey = v.outfit !== undefined ? v.outfit : v.look.outfits ? outfitNow(v.look, situationNow()) : null;
  const outfit = outfitKey && OUTFIT_FILLS[outfitKey] ? outfitKey : null;
  const t = v.t;
  const lying = v.pose === "lie";
  const img = front ? "se" : "ne";

  // 몸짓: 위로 뜨는 높이(방 단위), 기울기(도), 세로 눌림. 걸으면 팔·다리를 흔들고(limbMove), 두 발이 몸 밑을 지날 때마다
  // 살짝 떴다가 발을 벌린 때 내려앉으며 걸음마다 조금 기우뚱한다.
  let lift = 0;
  let tilt = 0;
  let squash = 1;
  const walking = v.pose === "walk";
  if (walking) {
    const ph = (t / 1000) * Math.PI * 2 * WALK_HZ;
    lift = Math.abs(Math.cos(ph)) * 0.04;
    tilt = Math.sin(ph) * 2;
    squash = 1 - 0.025 * (1 - Math.abs(Math.cos(ph)));
  } else if (v.pose === "happy" || v.pose === "five") lift = Math.abs(Math.sin(t / 260)) * 0.2;
  else if (v.pose === "poked") lift = Math.max(0, Math.sin(Math.min(t, 500) / 160)) * 0.16;
  else if (v.pose === "dance") {
    lift = Math.abs(Math.sin(t / 300)) * 0.08;
    tilt = Math.sin(t / 600) * 8;
  } else if (v.pose === "wave" || v.pose === "hug") tilt = Math.sin(t / 220) * 4;
  else if (v.pose === "dress") tilt = Math.sin(t / 120) * 10;
  else if (!SEATED.has(v.pose)) squash = 1 + Math.sin(t / 700) * 0.012;

  // 앉으면 판 위에 조금 묻힌다
  const sink = SEATED.has(v.pose) ? 0.12 : 0;
  const [fx, fy] = proj(v.x, v.y, v.z + lift - sink);
  const eyes = front || lying ? (v.blink || lying || SMILE.has(v.pose) ? "closed" : "open") : null;
  const ax = m.feet[0] * S;
  const ay = m.feet[1] * S;
  // 누우면 앞모습 그림을 발에서 머리 쪽(lie)으로 눕힌다. 머리가 왼쪽이면 좌우를 뒤집어 얼굴이 위를 보게.
  const lieDeg = v.lie ?? -90;
  const lieLeft = Math.cos((lieDeg * Math.PI) / 180) < 0;
  const rot = lying ? lieDeg + 90 : tilt;
  const flip = lying ? lieLeft : mirror;
  const place = `translate(${fx.toFixed(2)} ${fy.toFixed(2)}) rotate(${rot.toFixed(1)}) scale(${flip ? -1 : 1} ${squash.toFixed(3)}) translate(${(-ax).toFixed(2)} ${(-ay).toFixed(2)})`;
  const top = fy - (m.feet[1] - 8) * S;
  // 뒷모습: 몸 그림은 발을 지나는 세로줄을 축으로 한 번 더 뒤집고(11시 그림 → 1시), 쓰는 것은 뒤집은 몸에서 예전 기준점이 오는 자리에
  const bodyTurn = front ? undefined : `matrix(-1 0 0 1 ${2 * m.feet[0]} 0)`;
  const wearAt: Pt = front ? m.anchor : [2 * m.feet[0] - (m.anchor[0] + BACK_WEAR[0]), m.anchor[1] + BACK_WEAR[1]];

  return (
    <g opacity={v.fade ?? 1}>
      {part !== "bubble" && (
        <>
          {!lying && v.pose !== "ride" && <ellipse cx={fx} cy={proj(v.x, v.y, v.z - sink)[1]} rx={CHAR_PX * (0.29 - lift * 0.47)} ry={CHAR_PX * (0.13 - lift * 0.21)} fill="rgba(40,30,20,0.2)" />}
          <g transform={place}>
            <g transform={`scale(${S})`}>
              <g transform={bodyTurn}>
                {walking ? (
                  m.walk.map((w, i) => {
                    // 옷을 입으면 머리가 아닌 층은 옷 그림만: 옷 그림이 그 층을 빈틈없이 덮어, 몸 색을 밑에 깔면 팔·다리의 부드러운
                    // 가장자리로 몸 색이 비쳐 옷 무늬에 이음새가 보인다
                    const key = outfit && !w.head ? outfit : color;
                    const layer = <image href={charArt(dirPath, `${img}-w${i}-${key}`)} x={w.at[0]} y={w.at[1]} width={w.w} height={w.h} />;
                    const move = limbMove(m.walk, i, t, !front);
                    if (w.hide)
                      return (
                        <BehindBody key={i} base={(name) => charArt(dirPath, `${img}-w${i}-${name}`)} w={w} move={move} size={[m.w, m.h]} line={lineColor(key)}>
                          {layer}
                        </BehindBody>
                      );
                    return <Fragment key={i}>{move ? <g transform={move}>{layer}</g> : layer}</Fragment>;
                  })
                ) : (
                  <>
                    <image href={charArt(dirPath, `${img}-${color}`)} width={m.w} height={m.h} />
                    {outfit && <image href={charArt(dirPath, `${img}-${outfit}`)} width={m.w} height={m.h} />}
                  </>
                )}
              </g>
              {eyes && <image href={charArt(dirPath, `se-eyes-${eyes}`)} width={m.w} height={m.h} />}
              {wearImage(v.look.glasses, front ? "se" : "ne", wearAt, charName(v.look.char))}
              {wearImage(v.look.cape, front ? "se" : "ne", wearAt, charName(v.look.char))}
              {wearImage(v.look.hat, front ? "se" : "ne", wearAt, charName(v.look.char))}
              <g transform={bodyTurn}>{betweenImages(v.look.hat, img, m.anchor, dirPath, color, m)}</g>
              {front && earsImage(v.look.hat, metaOf(v.look.char).ears?.se, dirPath, color, m.anchor)}
            </g>
          </g>
        </>
      )}
      {part !== "body" && v.bubble && bubbleNode(v.bubble, fx, top, t)}
    </g>
  );
}

/**
 * 침대에서 자는 사람: 누운 그림의 머리 가운데를 베개 위(자리에서 머리맡 쪽, 베개 두께와 머리 반지름만큼 위)에 놓고,
 * 그 점을 축으로 LIE_TILT 만큼 돌려 베개에 기댄 자세로 둔다(모자·안경도 같이 돈다).
 * 보는 쪽(발 쪽)이 왼쪽 아래면 얼굴 그림, 오른쪽 아래면 그것을 뒤집어, 오른쪽 위면 뒤통수 그림, 왼쪽 위면 그것을 뒤집어 쓴다.
 * 그림에 눈을 감은 얼굴이 들어 있다.
 */
function SleepingSprite({ v, part }: { v: CharView; part?: CharPart }) {
  const dir = dirOf(v.face);
  const side = dir === "sw" || dir === "se" ? "face" : "back";
  const flip = dir === "se" || dir === "nw";
  const m = metaOf(v.look.char).lie[side];
  const color = COLORS[v.look.color] ? v.look.color : "color_cream";
  const [hx, hy] = headAt(v.x, v.y, v.z, v.face);
  const tilt = v.tilt ?? LIE_TILT;
  const place = `translate(${hx.toFixed(2)} ${hy.toFixed(2)}) rotate(${flip ? -tilt : tilt}) scale(${flip ? -S : S} ${S}) translate(${-m.head[0]} ${-m.head[1]})`;
  return (
    <g opacity={v.fade ?? 1}>
      {part !== "bubble" && (
        <g transform={place}>
          <image href={charArt(charDir(v.look.char), `lie-${side}-${color}`)} width={m.w} height={m.h} />
          {wearImage(v.look.glasses, `lie-${side}`, m.anchor, charName(v.look.char))}
          {wearImage(v.look.cape, `lie-${side}`, m.anchor, charName(v.look.char))}
          {wearImage(v.look.hat, `lie-${side}`, m.anchor, charName(v.look.char))}
        </g>
      )}
      {part !== "body" && v.bubble && bubbleNode(v.bubble, hx, hy - m.headR * S, v.t)}
    </g>
  );
}

/** 그 옷(모자·망토·안경)을 손으로 그린 그림이 있나: 없으면 손그림 캐릭터에게 입혀도 보이지 않는다(src/life/drawn.ts) */
export const hasWearArt = (key: string) => Boolean(WEAR_ART[key]);
