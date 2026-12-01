// 단추 곁에 뜨는 작은 판을 닫는 손짓: 판과 그 단추 바깥을 누르거나, Esc, 창 크기가 바뀌면 닫는다.
// 처음 한 번 판에 초점을 둔다(화면 읽기가 판의 제목부터 읽고, Tab 으로 안의 단추에 간다). 판을 띄운 화면이 자주 다시
// 그려져도 초점을 다시 가져오지 않게 onClose 는 ref 로 든다.

import { useEffect, useRef, type RefObject } from "react";

/** onClose(back) - back 이면 초점을 단추로 돌린다(Esc). 바깥 누르기·창 크기는 back 이 아니다. */
export function useDismiss(panel: RefObject<HTMLElement | null>, anchor: HTMLElement | null, onClose: (back: boolean) => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => panel.current?.focus({ preventScroll: true }), [panel]);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchor?.contains(t)) return;
      close.current(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current(true);
    };
    const resize = () => close.current(false);
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", resize);
    };
  }, [panel, anchor]);
}
