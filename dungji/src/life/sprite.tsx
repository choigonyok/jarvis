// 손으로 그린 캐릭터(곰·토끼·고양이, PSD 에서 뽑은 그림, scripts/char-sprites.mjs·char-poses.mjs)로 사람을 그린다.
// 그림은 서 있는 모습과 누운 모습이고 몸짓은 그림을 움직여 낸다: 걸으면 통통 튀고 기울고, 기쁘면 폴짝, 앉으면 그 판 위에,
// 자면 누운 그림의 머리를 베개 위에. 방향은 네 대각선: 5시(오른쪽 아래)와 1시(오른쪽 위, 뒷모습) 그림을 쓰고 7시·11시는 좌우로
// 뒤집는다. 안경·망토·모자는 캐릭터 그림의 기준점(anchor)에 그 그림의 기준점을 겹쳐 얹는다(몸·옷·눈 위에 안경과 망토, 그 위에 모자).
// 앞모습에서 가까운 귀가 모자 앞에 오는 모자(산타·생일 고깔)를 쓰면 그 귀(사용자가 그린 모자 위 귀)를 같은 방식으로 모자 위에 얹는다.

import { proj } from "../../shared/iso";
import { COLORS, OUTFIT_FILLS, outfitNow, situationOf, SITUATIONS, type Look, type Situation } from "../../shared/look";
import { bubbleNode, type CharView } from "./char";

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
    se: { w: 191, h: 300, feet: [96, 295], anchor: [103, 213] },
    ne: { w: 190, h: 297, feet: [95, 292], anchor: [92, 213] },
    lie: { face: { w: 297, h: 219, head: [151, 107], headR: 95, anchor: [73, 130] }, back: { w: 296, h: 221, head: [137, 116], headR: 95, anchor: [68, 142] } },
    ears: { se: { w: 51, h: 48, anchor: [80, 148] } },
  },
  bear: {
    se: { w: 191, h: 280, feet: [96, 275], anchor: [103, 193] },
    ne: { w: 190, h: 276, feet: [95, 271], anchor: [92, 192] },
    lie: { face: { w: 274, h: 204, head: [151, 93], headR: 95, anchor: [73, 116] }, back: { w: 274, h: 214, head: [115, 116], headR: 95, anchor: [46, 143] } },
    ears: { se: { w: 70, h: 51, anchor: [80, 152] } },
  },
  rabbit: {
    se: { w: 191, h: 325, feet: [96, 320], anchor: [103, 238] },
    ne: { w: 190, h: 320, feet: [95, 316], anchor: [92, 236] },
    lie: { face: { w: 305, h: 231, head: [151, 119], headR: 95, anchor: [73, 143] }, back: { w: 307, h: 235, head: [148, 116], headR: 95, anchor: [79, 142] } },
    ears: { se: { w: 70, h: 98, anchor: [78, 199] } },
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
    se: { w: 184, h: 152, anchor: [107, 224] },
    ne: { w: 187, h: 141, anchor: [98, 186] },
    "lie-face": { w: 131, h: 174, anchor: [-50, 126] },
    "lie-back": { w: 141, h: 162, anchor: [24, 65] },
  },
  hat_party: {
    dir: "/hats/party",
    ears: true,
    se: { w: 96, h: 104, anchor: [63, 227] },
    ne: { w: 97, h: 107, anchor: [53, 211], byChar: true },
    "lie-face": { w: 74, h: 43, anchor: [-125, 97], byChar: true },
    "lie-back": { w: 93, h: 90, anchor: [41, 17] },
  },
  glasses_alien: {
    dir: "/glasses/alien",
    se: { w: 84, h: 63, anchor: [-5, 98] },
    ne: { w: 24, h: 29, anchor: [-76, 124] },
    "lie-face": { w: 89, h: 62, anchor: [-49, 119] },
    "lie-back": { w: 89, h: 62, anchor: [-19, 99] },
  },
  cape_santa: {
    dir: "/capes/santa",
    se: { w: 159, h: 79, anchor: [86, 29] },
    ne: { w: 161, h: 91, anchor: [77, 37] },
  },
};
/** 그림 1px 의 방 화면 길이: 모든 캐릭터가 한 비율로 줄어 있어 하나다(고양이 앞모습 300px 가 방에서 38) */
const S = 38 / 300;
/** 누운 머리 가운데의 높이: 자리 높이(요 위)에서 베개 두께와 머리 반지름만큼 위, 베개에 조금 묻힌다(방 단위) */
const HEAD_Z = 0.34;
/** 누운 머리 가운데를 자리(베개 가운데)에서 머리맡 쪽으로 옮기는 거리(방 단위): 머리는 베개 안쪽에, 몸은 요 위에 */
const HEAD_BACK = 0.12;
/** 캐릭터(char_bear) → 그림 폴더(/chars/bear). 모르는 캐릭터는 고양이. */
function charDir(key: string | undefined) {
  const d = (key ?? "").replace(/^char_/, "");
  return `/chars/${META[d] ? d : "cat"}`;
}
/** 캐릭터 그림 폴더 이름(bear·rabbit·cat) */
const charName = (key: string | undefined) => charDir(key).slice("/chars/".length);
const metaOf = (key: string | undefined) => META[charName(key)];
/** 쓰는 것 그림 한 방향의 주소: 캐릭터마다 판 그림이면 그 캐릭터 것 */
const wearHref = (dir: string, view: WearView, p: WearPart, char: string) => `${dir}/${view}${p.byChar ? `-${char}` : ""}.png`;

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
    urls.push(`${dir}/se-eyes-open.png`, `${dir}/se-eyes-closed.png`);
    if (COLORS[l.color])
      urls.push(`${dir}/se-${l.color}.png`, `${dir}/ne-${l.color}.png`, `${dir}/lie-face-${l.color}.png`, `${dir}/lie-back-${l.color}.png`);
    for (const s of SITUATIONS) {
      const o = l.outfits ? outfitNow(l, s) : null;
      if (o && OUTFIT_FILLS[o]) urls.push(`${dir}/se-${o}.png`, `${dir}/ne-${o}.png`);
    }
    for (const key of [l.hat, l.cape, l.glasses]) {
      const art = key ? WEAR_ART[key] : undefined;
      if (art)
        for (const k of WEAR_VIEWS) {
          const p = art[k];
          if (p) urls.push(wearHref(art.dir, k, p, charName(l.char)));
        }
    }
    if (l.hat && WEAR_ART[l.hat]?.ears && COLORS[l.color]) urls.push(`${dir}/ears-se-${l.color}.png`);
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
  return <image href={`${dirPath}/ears-se-${color}.png`} x={at[0] - ears.anchor[0]} y={at[1] - ears.anchor[1]} width={ears.w} height={ears.h} />;
}

export function SpriteCharacter({ v }: { v: CharView }) {
  if (v.pose === "sleep") return <SleepingSprite v={v} />;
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
      {!lying && v.pose !== "ride" && <ellipse cx={fx} cy={proj(v.x, v.y, v.z - sink)[1]} rx={11 - lift * 18} ry={5 - lift * 8} fill="rgba(40,30,20,0.2)" />}
      <g transform={place}>
        <g transform={`scale(${S})`}>
          <image href={`${dirPath}/${img}-${color}.png`} width={m.w} height={m.h} />
          {outfit && <image href={`${dirPath}/${img}-${outfit}.png`} width={m.w} height={m.h} />}
          {eyes && <image href={`${dirPath}/se-eyes-${eyes}.png`} width={m.w} height={m.h} />}
          {wearImage(v.look.glasses, front ? "se" : "ne", m.anchor, charName(v.look.char))}
          {wearImage(v.look.cape, front ? "se" : "ne", m.anchor, charName(v.look.char))}
          {wearImage(v.look.hat, front ? "se" : "ne", m.anchor, charName(v.look.char))}
          {front && earsImage(v.look.hat, metaOf(v.look.char).ears?.se, dirPath, color, m.anchor)}
        </g>
      </g>
      {v.bubble && bubbleNode(v.bubble, fx, top, t)}
    </g>
  );
}

/**
 * 침대에서 자는 사람: 누운 그림의 머리 가운데를 베개 위(자리에서 머리맡 쪽, 베개 두께와 머리 반지름만큼 위)에 놓는다.
 * 보는 쪽(발 쪽)이 왼쪽 아래면 얼굴 그림, 오른쪽 아래면 그것을 뒤집어, 오른쪽 위면 뒤통수 그림, 왼쪽 위면 그것을 뒤집어 쓴다.
 * 그림에 눈을 감은 얼굴이 들어 있다.
 */
function SleepingSprite({ v }: { v: CharView }) {
  const dir = dirOf(v.face);
  const side = dir === "sw" || dir === "se" ? "face" : "back";
  const flip = dir === "se" || dir === "nw";
  const m = metaOf(v.look.char).lie[side];
  const color = COLORS[v.look.color] ? v.look.color : "color_cream";
  const [hx, hy] = proj(v.x - Math.cos(v.face) * HEAD_BACK, v.y - Math.sin(v.face) * HEAD_BACK, v.z + HEAD_Z);
  const place = `translate(${hx.toFixed(2)} ${hy.toFixed(2)}) scale(${flip ? -S : S} ${S}) translate(${-m.head[0]} ${-m.head[1]})`;
  return (
    <g opacity={v.fade ?? 1}>
      <g transform={place}>
        <image href={`${charDir(v.look.char)}/lie-${side}-${color}.png`} width={m.w} height={m.h} />
        {wearImage(v.look.glasses, `lie-${side}`, m.anchor, charName(v.look.char))}
        {wearImage(v.look.cape, `lie-${side}`, m.anchor, charName(v.look.char))}
        {wearImage(v.look.hat, `lie-${side}`, m.anchor, charName(v.look.char))}
      </g>
      {v.bubble && bubbleNode(v.bubble, hx, hy - m.headR * S, v.t)}
    </g>
  );
}

/** 그 옷(모자·망토·안경)을 손으로 그린 그림이 있나: 없으면 손그림 캐릭터에게 입혀도 보이지 않는다(src/life/drawn.ts) */
export const hasWearArt = (key: string) => Boolean(WEAR_ART[key]);
