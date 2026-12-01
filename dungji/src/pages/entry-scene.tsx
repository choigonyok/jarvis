// 현관의 그림: 해 질 녘의 해와 그 앞의 방(곰과 토끼가 창가에 나란히 서 있다). 방은 방을 그리는 코드 없이 정지 그림이다
// (public/entry/room-dusk-*.webp, 방 그림을 크게 찍은 것). 현관 묶음에 방 그림 코드를 싣지 않으려는 것이다.
// 해의 크기와 자리는 그림 너비에 대한 비율이라(styles.css 의 '현관') 화면이 커지면 함께 커진다.

import { useEffect, useRef, useState } from "react";

const SRC = "/entry/room-dusk-1008.webp";
const SRCSET = "/entry/room-dusk-1008.webp 1008w, /entry/room-dusk-2016.webp 2016w";
/** 폰은 화면 너비, 패드는 왼쪽 칸의 절반 남짓, 넓은 화면은 720px 까지 */
const SIZES = "(min-width: 64rem) min(46vw, 720px), (min-width: 48rem) 52vw, 96vw";

/** 해와 방. 그림을 다 받으면 들어선다(느린 망에서는 기다리다 그만두고 있는 대로 보인다). */
export function EntryScene() {
  const [ready, setReady] = useState(false);
  const img = useRef<HTMLImageElement>(null);

  useEffect(() => {
    let on = true;
    const done = () => on && setReady(true);
    const timer = setTimeout(done, 1200);
    const el = img.current;
    if (el) (el.complete ? Promise.resolve() : el.decode()).then(done, done);
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, []);

  return (
    <div className={`entry-scene${ready ? " is-ready" : ""}`} aria-hidden="true">
      <span className="entry-sun" />
      <img ref={img} className="entry-room" src={SRC} srcSet={SRCSET} sizes={SIZES} width={1008} height={774} alt="" decoding="async" fetchPriority="high" />
    </div>
  );
}
