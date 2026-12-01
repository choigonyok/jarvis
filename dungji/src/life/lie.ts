// 잠든 사람의 머리 자리: 자리(베개 가운데, 높이는 요 위)에 누운 사람의 머리 가운데가 오는 화면 점(src/life/sprite.tsx 가 그 점을
// 축으로 누운 그림을 놓는다)과, 그 거꾸로 머리 가운데가 정한 화면 점에 오는 자리(손으로 그린 침대, src/room/drawn.tsx).

import { proj, TH, TW, UH } from "../../shared/iso";

/** 누운 머리 가운데의 높이: 자리 높이(요 위)에서 베개 두께와 머리 반지름만큼 위, 베개에 조금 묻힌다(방 단위) */
export const HEAD_Z = 0.34;
/** 누운 머리 가운데를 자리(베개 가운데)에서 머리맡 쪽으로 옮기는 거리(방 단위): 머리는 베개 안쪽에, 몸은 요 위에 */
export const HEAD_BACK = 0.12;

/** 자리 (x, y)·높이 z 에 face 쪽을 보고 누운 사람의 머리 가운데(화면 점) */
export const headAt = (x: number, y: number, z: number, face: number) => proj(x - Math.cos(face) * HEAD_BACK, y - Math.sin(face) * HEAD_BACK, z + HEAD_Z);

/** 머리 가운데가 화면 점 (sx, sy) 에 오는 자리(바닥 좌표): headAt 의 거꾸로. 자리 높이 z 와 방향 face 는 준 대로 둔다. */
export function spotForHead(sx: number, sy: number, z: number, face: number): { x: number; y: number } {
  const across = sx / (TW / 2);
  const along = (sy + (z + HEAD_Z) * UH) / (TH / 2);
  return { x: (along + across) / 2 + Math.cos(face) * HEAD_BACK, y: (along - across) / 2 + Math.sin(face) * HEAD_BACK };
}
