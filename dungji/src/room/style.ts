// 물건 그림의 화풍. classic 은 지금 둥지의 그림, doodle 은 굵은 잉크 선·둥근 모서리·차분한 색의 손그림풍(src/room/items/doodle.tsx).
// 손그림풍은 아직 몇 가지만 있어서 주소에 ?style=doodle 을 붙인 화면에서만 쓴다(없는 물건은 지금 그림 그대로).

export type ArtStyle = "classic" | "doodle";

let current: ArtStyle = "classic";
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("style") === "doodle") current = "doodle";

export const artStyle = () => current;
export const setArtStyle = (s: ArtStyle) => {
  current = s;
};
