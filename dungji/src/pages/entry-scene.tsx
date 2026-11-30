// 현관의 그림: 화면 가득 방의 안쪽 모서리. 왼쪽 벽은 곰의 연하늘, 오른쪽 벽은 토끼의 연분홍이고,
// 두 벽 사이에 '블라썸'이 적힌 리본 한 장이 걸려 있다. 한 끝은 곰의 벽에, 다른 끝은 토끼의 벽에 꽃핀으로 꽂혔다. 그 아래 둘이 서서 맞이한다.
// 벽의 기울기는 방 그림과 같은 비율(가로 2 : 세로 1)이고, 리본과 꽃핀은 캐릭터처럼 옅은 몸에 제 색의 어두운 선이다.
// 자리와 크기는 styles.css 의 '현관'이 한 단위(--u)로 정한다. 그림은 scripts/char-sprites.mjs 가 PSD 에서 두 배로 뽑은 것.

import { useEffect, useId, useState } from "react";
import { phaseOf } from "../lib/time";
import { drawWall } from "../room/art";
import { SKY } from "../room/Room";

/** 둘의 몸짓: 서 있기, 뒤돌아 벽 보기(비밀번호를 적는 동안), 통통 뛰기(확인하는 동안) */
export type Mood = "idle" | "away" | "busy";

/** 그림의 크기(px): 앞모습과 뒷모습은 발끝과 가운데가 같은 자리에 오게 맞춘다. */
const ART = {
  bear: { dir: "/entry/bear", color: "color_palesky", front: [382, 560], rear: [379, 552] },
  rabbit: { dir: "/entry/rabbit", color: "color_palepink", front: [382, 650], rear: [379, 641] },
} as const;

/** 처음 보이는 그림(둘의 앞모습과 눈)을 받아 둔다: 받기 전에 들어서면 둘이 뒤늦게 툭 나타난다. */
export function loadEntryArt(): Promise<void> {
  const urls = Object.values(ART).flatMap((a) => [`${a.dir}/se-${a.color}.png`, `${a.dir}/se-eyes-open.png`]);
  return Promise.all(
    urls.map((src) => {
      const img = new Image();
      img.src = src;
      return img.decode().catch(() => undefined);
    }),
  ).then(() => undefined);
}

function Greeter({ who, away }: { who: keyof typeof ART; away: boolean }) {
  const art = ART[who];
  const [blink, setBlink] = useState(false);
  /** 한 번이라도 돌아섰나: 처음 서 있을 때는 돌아서는 몸짓을 하지 않는다. */
  const [turned, setTurned] = useState(false);

  useEffect(() => {
    if (away) setTurned(true);
  }, [away]);

  useEffect(() => {
    if (away) return;
    let timer = 0;
    const wait = () => {
      timer = window.setTimeout(
        () => {
          setBlink(true);
          timer = window.setTimeout(() => {
            setBlink(false);
            wait();
          }, 130);
        },
        2400 + Math.random() * 3200,
      );
    };
    wait();
    return () => window.clearTimeout(timer);
  }, [away]);

  return (
    <div className={`entry-char is-${who}${away ? " is-away" : turned ? " is-back" : ""}`}>
      <div className="entry-char-body">
        <div className="entry-char-turn">
          <img className="entry-char-front" src={`${art.dir}/se-${art.color}.png`} alt="" draggable={false} />
          <img className="entry-char-eyes" src={`${art.dir}/se-eyes-open.png`} alt="" draggable={false} hidden={blink} />
          <img className="entry-char-eyes" src={`${art.dir}/se-eyes-closed.png`} alt="" draggable={false} hidden={!blink} />
          <img className="entry-char-rear" src={`${art.dir}/ne-${art.color}.png`} alt="" draggable={false} style={{ height: `${(art.rear[1] / art.front[1]) * 100}%` }} />
        </div>
      </div>
    </div>
  );
}

/** 몸 색을 35% 어둡게: 캐릭터와 물건의 선 색(scripts/char-sprites.mjs 의 LINE 과 같은 비율) */
function lineOf(hex: string) {
  return "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.65).toString(16).padStart(2, "0")).join("");
}

/** 꽃핀의 꽃잎 색: 곰과 토끼의 몸 색. 꽃술은 둘 다 노랗다. */
const PIN = { sky: "#DFECF6", pink: "#FAECF0", heart: "#F4D98F" } as const;

/** 리본 끝을 벽에 꽂은 꽃핀: 동그란 꽃잎 다섯 장(선을 먼저 긋고 몸을 덮어 바깥 선만 남긴다)과 꽃술 */
function Blossom({ x, y, petal }: { x: number; y: number; petal: string }) {
  const petals = [0, 1, 2, 3, 4].map((i) => {
    const a = ((i * 72 - 90) * Math.PI) / 180;
    return <circle key={i} cx={x + Math.cos(a) * 5.6} cy={y + Math.sin(a) * 5.6} r={5} />;
  });
  return (
    <g>
      <g fill={lineOf(petal)} stroke={lineOf(petal)} strokeWidth={3.2}>
        {petals}
      </g>
      <g fill={petal}>{petals}</g>
      <circle cx={x} cy={y} r={2.5} fill={PIN.heart} stroke={lineOf(PIN.heart)} strokeWidth={1.4} />
    </g>
  );
}

/**
 * 모서리를 가로질러 건 이름 리본. 두 끝(갈라진 꼬리)은 벽에 붙어 벽처럼 기울고(가로 2 : 세로 1),
 * 꽃핀 사이는 벽에서 떨어져 정면으로 살짝 늘어진다(벽에서 먼 가운데일수록 그림자가 아래로 진다). 이름은 늘어진 결을 따라 한 줄로 쓴다.
 * 좌표 10 이 한 단위(--u): 너비 26u, 꽃핀은 모서리에서 양옆으로 9.4u.
 */
function Ribbon({ name }: { name: string }) {
  const path = useId();
  return (
    <svg className="entry-ribbon" viewBox="0 0 260 92" focusable="false">
      <path className="entry-ribbon-tail" d="M36 12 L10 25 L20 50 L10 85 L36 72 Z" />
      <path className="entry-ribbon-tail" d="M224 12 L250 25 L240 50 L250 85 L224 72 Z" />
      <path className="entry-ribbon-shade" d="M36 12 Q130 28 224 12 L224 72 Q130 100 36 72 Z" />
      <path className="entry-ribbon-band" d="M36 12 Q130 28 224 12 L224 72 Q130 88 36 72 Z" />
      <path id={path} d="M36 59.5 Q130 75.5 224 59.5" fill="none" />
      <text className="entry-ribbon-name">
        <textPath href={`#${path}`} startOffset="50%" textAnchor="middle">
          {name}
        </textPath>
      </text>
      <Blossom x={36} y={24} petal={PIN.sky} />
      <Blossom x={224} y={24} petal={PIN.pink} />
    </svg>
  );
}

/** 넓은 화면의 벽에 거는 것: 방과 같은 그림의 시계(지금 시각)와 창문(지금 하늘). 벽 좌표로 그린 그림이 벽과 함께 기운다. */
function WallThing({ what, now }: { what: "clock" | "window"; now: Date }) {
  const phase = phaseOf(now);
  const ctx = { id: `entry-${what}`, night: phase === "night", now, sky: SKY[phase] };
  return (
    <svg className={`entry-thing is-${what}`} viewBox={what === "clock" ? "0.1 0.6 0.8 0.8" : "0 0.48 2 1.62"} focusable="false">
      {drawWall(`wall_${what}`, 0, ctx)}
    </svg>
  );
}

/**
 * ready: 둥근 글자와 둘의 그림을 받았다(그때 리본이 걸리고 둘이 한 번 들어선다).
 * oops: 들어가지 못한 횟수(늘 때마다 둘이 고개를 젓는다).
 */
export function EntryScene({ mood, oops, ready }: { mood: Mood; oops: number; ready: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const cls = ["entry-scene"];
  if (ready) cls.push("is-ready");
  if (mood === "busy") cls.push("is-busy");
  if (oops) cls.push(oops % 2 ? "is-oops-a" : "is-oops-b");
  return (
    <div className={cls.join(" ")} aria-hidden="true">
      <div className="entry-wall is-sky">
        <WallThing what="clock" now={now} />
      </div>
      <div className="entry-wall is-pink">
        <WallThing what="window" now={now} />
      </div>
      <div className="entry-seam" />
      <Ribbon name="블라썸" />
      <Greeter who="bear" away={mood === "away"} />
      <Greeter who="rabbit" away={mood === "away"} />
    </div>
  );
}
