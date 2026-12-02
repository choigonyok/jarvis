// scripts/furniture-art.mjs 가 blossome_가구.psd 에서 뽑은 자료다. 고칠 때는 PSD 를 고쳐 다시 뽑는다.
// 좌표는 PSD 화소, 뜻은 src/room/drawn.tsx 의 DrawnArt.

import type { DrawnArt } from "../drawn";

const art: DrawnArt = {
  dir: "/furniture/bookshelf_low",
  size: [1.488, 0.459],
  turn: 0,
  center: false,
  front: {
    origin: [594, 1447],
    under: [295, 859, 1266, 1222],
    outline: [
      [581, 860], [315, 992], [297, 1010], [300, 1598], [1258, 2078], [1271, 2078], [1557, 1936], [1559, 1346],
      [595, 860],
    ],
  },
  back: {
    origin: [594, 1447],
    under: [295, 859, 1266, 1222],
    outline: [
      [581, 860], [315, 992], [297, 1010], [300, 1598], [1258, 2078], [1271, 2078], [1557, 1936], [1559, 1346],
      [595, 860],
    ],
  },
};

export default art;
