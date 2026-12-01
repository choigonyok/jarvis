// 사용자가 그린 그림의 테두리를 더 어둡게 한다(char-poses.mjs 의 쓰는 것, furniture-art.mjs 의 가구).
// 사용자는 칠한 곳마다 같은 색 계열의 조금 어두운 색으로 테두리를 그린다(빨강 238,50,50 에 217,42,42, 흰 털 255 에 244,
// 나무 209,169,133 에 183,141,104). 그림의 주된 색들 가운데, 같은 색 계열의 더 밝은 색 바로 곁에 붙어 있는 더 어두운 색을
// 테두리 색으로 보고, 그 화소를 OUTLINE 만큼 어둡게 한다. 두 색이 섞인 가장자리 화소는 테두리 색이 섞인 만큼만 어둡게 한다.
// 캐릭터 몸의 선은 이것이 아니라 몸 색에서 정한다(char-sprites.mjs·char-poses.mjs 의 LINE).

/** 테두리를 이만큼 어둡게(0.2 = 색의 0.8배): 사용자가 고른 진하기 */
export const OUTLINE = Number(process.env.OUTLINE ?? 0.2);

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** 색 계열(밝기를 뺀 비율). 검정·회색·흰색은 모두 같은 무채색 */
const chroma = (c) => {
  const s = c[0] + c[1] + c[2];
  return s === 0 ? [1 / 3, 1 / 3, 1 / 3] : [c[0] / s, c[1] / s, c[2] / s];
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** 마스크를 r 칸 넓힌다(가로·세로 따로) */
function grow(m, w, h, r) {
  const a = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) {
    let last = -1e9;
    for (let x = 0; x < w; x++) {
      if (m[y * w + x]) last = x;
      if (x - last <= r) a[y * w + x] = 1;
    }
    last = 1e9;
    for (let x = w - 1; x >= 0; x--) {
      if (m[y * w + x]) last = x;
      if (last - x <= r) a[y * w + x] = 1;
    }
  }
  const b = new Uint8Array(m.length);
  for (let x = 0; x < w; x++) {
    let last = -1e9;
    for (let y = 0; y < h; y++) {
      if (a[y * w + x]) last = y;
      if (y - last <= r) b[y * w + x] = 1;
    }
    last = 1e9;
    for (let y = h - 1; y >= 0; y--) {
      if (a[y * w + x]) last = y;
      if (last - y <= r) b[y * w + x] = 1;
    }
  }
  return b;
}

/**
 * 그림의 주된 색과 그 가운데 테두리 색. 주된 색은 불투명 화소의 0.3% 넘게 쓴 색(그와 6 안쪽의 색은 같은 색으로 본다).
 * 테두리 색: 같은 색 계열(비율 차이 0.07 안)이고 밝기가 4 넘게 더 밝은 주된 색이 있고, 그 색 4px 안에 제 화소가 절반 넘게 있다.
 */
export function outlineColors(rgba, w, h) {
  const n = w * h;
  const hist = new Map();
  let opaque = 0;
  for (let i = 0; i < n; i++) {
    if (rgba[i * 4 + 3] < 128) continue;
    opaque++;
    const k = (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2];
    hist.set(k, (hist.get(k) ?? 0) + 1);
  }
  const main = [];
  for (const [k, count] of [...hist].sort((a, b) => b[1] - a[1])) {
    if (count < Math.max(20, opaque * 0.003)) break;
    const c = [k >> 16, (k >> 8) & 255, k & 255];
    if (main.some((m) => dist(m.c, c) <= 6)) continue;
    main.push({ c, count, outline: false });
  }
  const near = (i, c) => rgba[i * 4 + 3] >= 128 && dist([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]], c) <= 6;
  const grown = new Map();
  for (const o of main)
    for (const f of main) {
      if (f === o || o.outline || lum(f.c) - lum(o.c) <= 4 || dist(chroma(f.c), chroma(o.c)) > 0.07) continue;
      if (!grown.has(f)) {
        const m = new Uint8Array(n);
        for (let i = 0; i < n; i++) if (near(i, f.c)) m[i] = 1;
        grown.set(f, grow(m, w, h, 4));
      }
      const g = grown.get(f);
      let mine = 0;
      let touching = 0;
      for (let i = 0; i < n; i++)
        if (near(i, o.c)) {
          mine++;
          if (g[i]) touching++;
        }
      if (mine && touching / mine > 0.5) o.outline = true;
    }
  return main;
}

/**
 * 테두리를 k 만큼 어둡게 한다(제자리에서 고친다). 화소마다 주된 색 하나(8 안쪽)이면 그 색이 테두리일 때 통째로,
 * 아니면 가장 가까운 두 주된 색의 섞임(선분까지 12 안쪽)으로 보고 테두리 색이 섞인 몫만큼 어둡게 한다. 돌려주는 것은 주된 색 목록.
 */
export function darkenOutlines(rgba, w, h, k = OUTLINE) {
  const main = outlineColors(rgba, w, h);
  if (!k || !main.some((m) => m.outline)) return main;
  const pairs = [];
  for (let a = 0; a < main.length; a++) for (let b = a + 1; b < main.length; b++) if (main[a].outline || main[b].outline) pairs.push([main[a], main[b]]);
  for (let i = 0; i < w * h; i++) {
    if (!rgba[i * 4 + 3]) continue;
    const p = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]];
    let best = null;
    let bd = 8;
    for (const m of main) {
      const d = dist(p, m.c);
      if (d <= bd) (best = m), (bd = d);
    }
    let dark = [0, 0, 0];
    if (best) {
      if (!best.outline) continue;
      dark = p;
    } else {
      // 두 주된 색의 섞임(가장자리 화소): 선분 A→B 위의 가장 가까운 점
      let fit = null;
      let fd = 12;
      for (const [A, B] of pairs) {
        const ab = [B.c[0] - A.c[0], B.c[1] - A.c[1], B.c[2] - A.c[2]];
        const len = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
        const t = Math.max(0, Math.min(1, ((p[0] - A.c[0]) * ab[0] + (p[1] - A.c[1]) * ab[1] + (p[2] - A.c[2]) * ab[2]) / len));
        const d = dist(p, [A.c[0] + ab[0] * t, A.c[1] + ab[1] * t, A.c[2] + ab[2] * t]);
        if (d < fd) (fit = { A, B, t }), (fd = d);
      }
      if (!fit) continue;
      for (let c = 0; c < 3; c++) dark[c] = (fit.A.outline ? (1 - fit.t) * fit.A.c[c] : 0) + (fit.B.outline ? fit.t * fit.B.c[c] : 0);
    }
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = Math.max(0, Math.round(p[c] - k * dark[c]));
  }
  return main;
}
