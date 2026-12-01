// 손으로 그린 캐릭터(곰·토끼·고양이, PSD 에서 뽑은 그림, scripts/char-sprites.mjs·char-poses.mjs)로 사람을 그린다.
// 그림은 서 있는 모습과 누운 모습이고 몸짓은 그림을 움직여 낸다: 걸으면 통통 튀고 기울고, 기쁘면 폴짝, 앉으면 그 판 위에,
// 자면 누운 그림의 머리를 베개 위에. 방향은 네 대각선: 5시(오른쪽 아래)와 1시(오른쪽 위, 뒷모습) 그림을 쓰고 7시·11시는 좌우로
// 뒤집는다. 안경·망토·모자는 캐릭터 그림의 기준점(anchor)에 그 그림의 기준점을 겹쳐 얹는다(몸·옷·눈 위에 안경과 망토, 그 위에 모자).
// 앞모습에서 가까운 귀가 모자 앞에 오는 모자(산타·생일 고깔)를 쓰면 그 귀(사용자가 그린 모자 위 귀)를 같은 방식으로 모자 위에 얹는다.

import { proj } from "../../shared/iso";
import { CHAR_ART, charArt, COLORS, OUTFIT_FILLS, outfitNow, situationOf, SITUATIONS, type Look, type Situation } from "../../shared/look";
import { bubbleNode, type CharPart, type CharView } from "./char";
import { headAt } from "./lie";

type Pt = readonly [number, number];
type Meta = { w: number; h: number; feet: Pt; anchor: Pt };
type LieMeta = { w: number; h: number; head: Pt; headR: number; anchor: Pt };
type Part = { w: number; h: number; anchor: Pt };
/**
 * 캐릭터의 그림마다(모두 그림의 px, 그림 폴더의 meta.json): 서 있는 그림은 크기·발이 닿는 점·기준점,
 * 누운 그림(face: 얼굴이 보임, 머리가 오른쪽 위 / back: 뒤통수가 보임, 머리가 왼쪽 아래)은 크기·머리 가운데·머리 반지름·기준점,
 * 모자 위 귀(ears.se: 앞모습)는 크기·기준점
 */
const META: Record<string, { se: Meta; ne: Meta; lie: { face: LieMeta; back: LieMeta }; ears: { se: Part } }> = {
  cat: {
    se: { w: 574, h: 912, feet: [287, 895], anchor: [281, 624] },
    ne: { w: 569, h: 907, feet: [284, 890], anchor: [268, 624] },
    lie: { face: { w: 874, h: 644, head: [443, 315], headR: 280, anchor: [215, 384] }, back: { w: 872, h: 652, head: [403, 341], headR: 280, anchor: [200, 419] } },
    ears: { se: { w: 151, h: 140, anchor: [234, 435] } },
  },
  bear: {
    se: { w: 574, h: 857, feet: [287, 840], anchor: [281, 569] },
    ne: { w: 569, h: 850, feet: [284, 833], anchor: [268, 567] },
    lie: { face: { w: 808, h: 604, head: [444, 274], headR: 280, anchor: [216, 343] }, back: { w: 810, h: 632, head: [339, 343], headR: 280, anchor: [136, 421] } },
    ears: { se: { w: 207, h: 151, anchor: [234, 448] } },
  },
  rabbit: {
    se: { w: 574, h: 985, feet: [287, 968], anchor: [281, 697] },
    ne: { w: 569, h: 987, feet: [284, 970], anchor: [268, 704] },
    lie: { face: { w: 897, h: 680, head: [443, 351], headR: 280, anchor: [215, 420] }, back: { w: 905, h: 693, head: [436, 341], headR: 280, anchor: [233, 419] } },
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
 */
const WEAR_ART: Record<string, { dir: string; ears?: boolean } & Partial<Record<WearView, WearPart>>> = {
  hat_santa: {
    dir: "/hats/santa",
    ears: true,
    se: { w: 540, h: 446, anchor: [313, 657] },
    ne: { w: 548, h: 414, anchor: [287, 546] },
    "lie-face": { w: 384, h: 510, anchor: [-148, 371] },
    "lie-back": { w: 414, h: 475, anchor: [70, 190] },
  },
  hat_party: {
    dir: "/hats/party",
    ears: true,
    se: { w: 281, h: 306, anchor: [186, 667] },
    ne: { w: 284, h: 313, anchor: [156, 620], byChar: true },
    "lie-face": { w: 217, h: 127, anchor: [-366, 286], byChar: true },
    "lie-back": { w: 274, h: 265, anchor: [119, 49] },
  },
  glasses_alien: {
    dir: "/glasses/alien",
    se: { w: 246, h: 184, anchor: [-15, 287] },
    ne: { w: 70, h: 85, anchor: [-222, 364] },
    "lie-face": { w: 260, h: 183, anchor: [-143, 351] },
    "lie-back": { w: 260, h: 183, anchor: [-56, 290] },
  },
  cape_santa: {
    dir: "/capes/santa",
    se: { w: 468, h: 233, anchor: [252, 86] },
    ne: { w: 474, h: 268, anchor: [226, 108] },
  },
};
/**
 * 그림 1px 의 방 화면 길이: 모든 캐릭터가 PSD 크기 그대로라 하나다(PSD 881px 가 방에서 38, 고양이 앞모습은 39 쯤).
 * 손으로 그린 가구도 같은 비율로 그린다(src/room/drawn.tsx): 누운 사람과 침대의 크기가 그린 그대로다.
 */
export const SPRITE_PX = 38 / 881;
const S = SPRITE_PX;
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
    if (COLORS[l.color])
      urls.push(charArt(dir, `se-${l.color}`), charArt(dir, `ne-${l.color}`), charArt(dir, `lie-face-${l.color}`), charArt(dir, `lie-back-${l.color}`));
    for (const s of SITUATIONS) {
      const o = l.outfits ? outfitNow(l, s) : null;
      if (o && OUTFIT_FILLS[o]) urls.push(charArt(dir, `se-${o}`), charArt(dir, `ne-${o}`));
    }
    for (const key of [l.hat, l.cape, l.glasses]) {
      const art = key ? WEAR_ART[key] : undefined;
      if (art)
        for (const k of WEAR_VIEWS) {
          const p = art[k];
          if (p) urls.push(wearHref(art.dir, k, p, charName(l.char)));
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

/** 쓰는 것(모자·망토·안경)의 그림 한 장: 캐릭터 그림(그림 px)의 기준점 at 에 그 그림의 기준점을 겹친다. 그 방향 그림이 없으면 없음. */
function wearImage(key: string | null | undefined, view: WearView, at: Pt, char: string) {
  const art = key ? WEAR_ART[key] : undefined;
  const p = art?.[view];
  if (!art || !p) return null;
  return <image href={wearHref(art.dir, view, p, char)} x={at[0] - p.anchor[0]} y={at[1] - p.anchor[1]} width={p.w} height={p.h} />;
}

/** 모자 위 귀(앞모습): 가까운 귀가 모자 앞에 오는 모자를 쓰면 그 귀 그림을 캐릭터 그림의 기준점에 겹쳐 모자 위에 얹는다 */
function earsImage(hat: string | null | undefined, ears: Part | undefined, dirPath: string, color: string, at: Pt) {
  if (!hat || !WEAR_ART[hat]?.ears || !ears) return null;
  return <image href={charArt(dirPath, `ears-se-${color}`)} x={at[0] - ears.anchor[0]} y={at[1] - ears.anchor[1]} width={ears.w} height={ears.h} />;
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

  // 몸짓: 위로 뜨는 높이(방 단위), 기울기(도), 세로 눌림. 걸으면 어느 방향이든 서 있는 그림 그대로 통통 튄다.
  let lift = 0;
  let tilt = 0;
  let squash = 1;
  if (v.pose === "walk") {
    const ph = (t / 1000) * Math.PI * 2 * 1.9;
    lift = Math.abs(Math.sin(ph)) * 0.09;
    tilt = Math.sin(ph) * 5;
    squash = 1 - 0.05 * (1 - Math.abs(Math.sin(ph)));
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

  return (
    <g opacity={v.fade ?? 1}>
      {part !== "bubble" && (
        <>
          {!lying && v.pose !== "ride" && <ellipse cx={fx} cy={proj(v.x, v.y, v.z - sink)[1]} rx={11 - lift * 18} ry={5 - lift * 8} fill="rgba(40,30,20,0.2)" />}
          <g transform={place}>
            <g transform={`scale(${S})`}>
              <image href={charArt(dirPath, `${img}-${color}`)} width={m.w} height={m.h} />
              {outfit && <image href={charArt(dirPath, `${img}-${outfit}`)} width={m.w} height={m.h} />}
              {eyes && <image href={charArt(dirPath, `se-eyes-${eyes}`)} width={m.w} height={m.h} />}
              {wearImage(v.look.glasses, front ? "se" : "ne", m.anchor, charName(v.look.char))}
              {wearImage(v.look.cape, front ? "se" : "ne", m.anchor, charName(v.look.char))}
              {wearImage(v.look.hat, front ? "se" : "ne", m.anchor, charName(v.look.char))}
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
