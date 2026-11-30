// 현관의 그림: 화면 가득 방의 안쪽 모서리. 왼쪽 벽은 곰의 연하늘, 오른쪽 벽은 토끼의 연분홍이고,
// 두 벽에 한 글자씩 적힌 '둥지'가 모서리에서 만나 한 낱말이 된다. 그 앞에 둘이 서서 맞이한다.
// 벽과 글자의 기울기는 방 그림과 같은 비율(가로 2 : 세로 1)이고, 글자는 캐릭터처럼 옅은 몸에 제 색의 어두운 선이다.
// 자리와 크기는 styles.css 의 '현관'이 한 단위(--u)로 정한다. 그림은 scripts/char-sprites.mjs 가 PSD 에서 두 배로 뽑은 것.

import { useEffect, useState } from "react";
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

function Letter({ ch }: { ch: string }) {
  return (
    <svg className="entry-letter" viewBox="0 0 104 114" focusable="false">
      <text x="52" y="92" textAnchor="middle">
        {ch}
      </text>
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
 * ready: 둥근 글자와 둘의 그림을 받았다(그때 글자와 둘이 한 번 들어선다).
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
        <Letter ch="둥" />
      </div>
      <div className="entry-wall is-pink">
        <WallThing what="window" now={now} />
        <Letter ch="지" />
      </div>
      <div className="entry-seam" />
      <Greeter who="bear" away={mood === "away"} />
      <Greeter who="rabbit" away={mood === "away"} />
    </div>
  );
}
