// 손으로 그린 캐릭터(곰·토끼·고양이, PSD 에서 뽑은 그림, scripts/char-sprites.mjs)로 사람을 그린다. 아직 서 있는 모습 한 가지라
// 몸짓은 그림을 움직여 낸다: 걸으면 통통 튀고 기울고, 기쁘면 폴짝, 앉으면 그 판 위에, 자면 머리만 베개 위에.
// 방향은 네 대각선: 5시(오른쪽 아래)와 1시(오른쪽 위, 뒷모습) 그림을 쓰고 7시·11시는 좌우로 뒤집는다.

import { proj } from "../../shared/iso";
import { COLORS, OUTFIT_FILLS, outfitNow, situationOf, SITUATIONS, type Look, type Situation } from "../../shared/look";
import { bubbleNode, type CharView } from "./char";

type Meta = { w: number; h: number; feet: readonly [number, number]; headCut: number };
/** 캐릭터의 그림마다: 크기, 발이 닿는 점, 잘 때 이불 밖으로 보이는 머리의 아래 끝(모두 그림의 px, 그림 폴더의 meta.json) */
const META: Record<string, { se: Meta; ne: Meta }> = {
  cat: { se: { w: 191, h: 300, feet: [96, 295], headCut: 186 }, ne: { w: 190, h: 297, feet: [95, 292], headCut: 183 } },
  bear: { se: { w: 191, h: 280, feet: [96, 275], headCut: 166 }, ne: { w: 190, h: 276, feet: [95, 271], headCut: 162 } },
  rabbit: { se: { w: 191, h: 325, feet: [96, 320], headCut: 211 }, ne: { w: 190, h: 320, feet: [95, 316], headCut: 206 } },
};
/** 그림 1px 의 방 화면 길이: 모든 캐릭터가 한 비율로 줄어 있어 하나다(고양이 앞모습 300px 가 방에서 38) */
const S = 38 / 300;
/** 캐릭터(char_bear) → 그림 폴더(/chars/bear). 모르는 캐릭터는 고양이. */
function charDir(key: string | undefined) {
  const d = (key ?? "").replace(/^char_/, "");
  return `/chars/${META[d] ? d : "cat"}`;
}
const metaOf = (key: string | undefined) => META[charDir(key).slice("/chars/".length)];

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

/** 방에 있는 사람들의 캐릭터·색·옷으로 쓸 그림을 미리 받아 둔다(처음 그릴 때 그림 없이 그림자만 보이지 않게). */
export function preloadSprites(looks: Pick<Look, "char" | "color" | "outfits">[]) {
  if (typeof Image === "undefined") return;
  const urls: string[] = [];
  for (const l of looks) {
    const dir = charDir(l.char);
    urls.push(`${dir}/se-eyes-open.png`, `${dir}/se-eyes-closed.png`);
    if (COLORS[l.color]) urls.push(`${dir}/se-${l.color}.png`, `${dir}/ne-${l.color}.png`);
    for (const s of SITUATIONS) {
      const o = l.outfits ? outfitNow(l, s) : null;
      if (o && OUTFIT_FILLS[o]) urls.push(`${dir}/se-${o}.png`, `${dir}/ne-${o}.png`);
    }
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

export function SpriteCharacter({ v, id }: { v: CharView; id: string }) {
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
  const sleep = v.pose === "sleep";
  const lying = v.pose === "lie";

  // 몸짓: 위로 뜨는 높이(방 단위), 기울기(도), 세로 눌림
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
  else if (!SEATED.has(v.pose) && !sleep) squash = 1 + Math.sin(t / 700) * 0.012;

  // 앉으면 판 위에 조금 묻히고, 자면 머리만 베개 위에(이불이 몸을 덮는다)
  const sink = SEATED.has(v.pose) ? 0.12 : 0;
  const [fx, fy] = proj(v.x, v.y, v.z + lift - sink);
  const eyes = front || lying ? (v.blink || sleep || lying || SMILE.has(v.pose) ? "closed" : "open") : null;
  const ax = m.feet[0] * S;
  const ay = (sleep ? m.headCut : m.feet[1]) * S;
  // 누우면 앞모습 그림을 발에서 머리 쪽(lie)으로 눕힌다. 머리가 왼쪽이면 좌우를 뒤집어 얼굴이 위를 보게.
  const lieDeg = v.lie ?? -90;
  const lieLeft = Math.cos((lieDeg * Math.PI) / 180) < 0;
  const rot = lying ? lieDeg + 90 : sleep ? (mirror ? 14 : -14) : tilt;
  const flip = lying ? lieLeft : mirror;
  const place = `translate(${fx.toFixed(2)} ${fy.toFixed(2)}) rotate(${rot.toFixed(1)}) scale(${flip ? -1 : 1} ${squash.toFixed(3)}) translate(${(-ax).toFixed(2)} ${(-ay).toFixed(2)})`;
  const clip = sleep ? `sp-${id}` : undefined;
  const [bx, by] = proj(v.x, v.y, v.z + lift - sink);
  const top = by - (sleep ? m.headCut * S * 0.9 : (m.feet[1] - 8) * S);

  return (
    <g opacity={v.fade ?? 1}>
      {!sleep && !lying && v.pose !== "ride" && <ellipse cx={fx} cy={proj(v.x, v.y, v.z - sink)[1]} rx={11 - lift * 18} ry={5 - lift * 8} fill="rgba(40,30,20,0.2)" />}
      {clip && (
        <clipPath id={clip}>
          <rect x={0} y={0} width={m.w} height={m.headCut} />
        </clipPath>
      )}
      <g transform={place}>
        <g transform={`scale(${S})`} clipPath={clip ? `url(#${clip})` : undefined}>
          <image href={`${dirPath}/${front ? "se" : "ne"}-${color}.png`} width={m.w} height={m.h} />
          {outfit && <image href={`${dirPath}/${front ? "se" : "ne"}-${outfit}.png`} width={m.w} height={m.h} />}
          {eyes && <image href={`${dirPath}/se-eyes-${eyes}.png`} width={m.w} height={m.h} />}
        </g>
      </g>
      {v.bubble && bubbleNode(v.bubble, bx, top, t)}
    </g>
  );
}
