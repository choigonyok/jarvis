// 방을 보는 카메라: 고정이면 내 캐릭터를 틀 가운데에 두고 따라가고(손으로 넘기지 않는다), 자유면 손으로 넘겨 본다.
// 마지막에 고른 것이 이 기기에 남아 나갔다 와도 이어진다(설정의 '이 기기'와 같은 자리, localStorage). 처음은 자유.

import { useSyncExternalStore } from "react";

export type CameraMode = "fixed" | "free";

const KEY = "dungji:camera";

function read(): CameraMode {
  try {
    return localStorage.getItem(KEY) === "fixed" ? "fixed" : "free";
  } catch {
    return "free";
  }
}

let mode: CameraMode = typeof window === "undefined" ? "free" : read();
const listeners = new Set<() => void>();

export function setCameraMode(next: CameraMode) {
  mode = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // 저장소를 못 쓰면 이번 화면에만 맞는다
  }
  listeners.forEach((fn) => fn());
}

export function useCameraMode(): CameraMode {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => mode,
    () => "free",
  );
}
