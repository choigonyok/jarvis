// 사용자가 그린 그림의 테두리를 더 어둡게, 더 굵게 한다(char-poses.mjs 의 쓰는 것, furniture-art.mjs 의 가구). 캐릭터 선의
// 굵기(char-sprites.mjs·char-poses.mjs 의 THICK)도 여기의 LINE_WIDTH·charThick 로 정한다.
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

// ── 선 굵기 ──────────────────────────────────────────────────────

/** 사용자가 정한 선 굵기: 그림에 보이는 선(캐릭터는 그린 선을 BASE_THICK 만큼 넓힌 선, 소품·가구는 칠한 테두리)의 1.3배(면적으로) */
export const LINE_WIDTH = Number(process.env.LINE_WIDTH ?? 1.3);
/** 캐릭터 선을 그린 것보다 먼저 넓히던 반지름(px): 방을 작게 볼 때도 보이게. LINE_WIDTH 는 이 위에 곱한다. */
export const BASE_THICK = 2;

/** inside 가 1 인 곳마다 inside 가 0 인 가장 가까운 화소까지의 제곱 거리(Felzenszwalb 거리 변환) */
function insideDistance(inside, w, h) {
  const INF = 1e12;
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const pass = (len) => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  const g = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = inside[i] ? INF : 0;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    pass(h);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    pass(w);
    for (let x = 0; x < w; x++) g[y * w + x] = d[x];
  }
  return g;
}

/**
 * 선(투명도·몫 0~1, 0.5 넘는 곳)의 폭(px): 선 안 거리 변환의 능선(이웃 여덟 칸보다 작지 않은 곳)에서 잰 2d−0.5 의 중앙값.
 * 비스듬한 부드러운 선은 0.3px 쯤 작게, 가로·세로 홀수 폭은 0.5px 크게 잰다. 선이 없으면 0.
 */
export function strokeWidth(a, w, h) {
  const inside = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) inside[i] = a[i] > 0.5 ? 1 : 0;
  const g = insideDistance(inside, w, h);
  const widths = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!inside[i]) continue;
      let ridge = true;
      for (let dy = -1; dy <= 1 && ridge; dy++) for (let dx = -1; dx <= 1; dx++) if (g[i + dy * w + dx] > g[i]) (ridge = false);
      if (ridge) widths.push(2 * Math.sqrt(g[i]) - 0.5);
    }
  if (!widths.length) return 0;
  widths.sort((p, q) => p - q);
  return widths[widths.length >> 1];
}

/**
 * 몫(0~1)을 원 모양으로 r 만큼 넓힌다(제자리 크기 그대로, 넘치는 곳은 버린다): 반지름 안의 가장 진한 값.
 * 원 가장자리 한 칸은 걸친 만큼이라 소수 반지름도 그만큼 넓어지고, 그린 선의 부드러운 가장자리는 그대로 밖으로 옮겨 간다.
 */
export function thickenSoft(a, w, h, r) {
  if (r <= 0) return Float32Array.from(a);
  const R = Math.ceil(r + 1);
  const offs = [];
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const k = dx || dy ? Math.min(1, r + 1 - Math.hypot(dx, dy)) : 1;
      if (k > 0) offs.push([dx, dy, k]);
    }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = a[y * w + x];
      if (!v) continue;
      for (const [dx, dy, k] of offs) {
        const X = x + dx;
        const Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = Y * w + X;
        const val = v * k;
        if (out[j] < val) out[j] = val;
      }
    }
  return out;
}

/** 몫(0~1)을 반지름 r(정수) 픽셀 원판 안의 가장 진한 값으로 넓힌다: 캐릭터 선을 BASE_THICK 만큼 넓히던 방식 */
export function thickenDisc(a, w, h, r) {
  const offs = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) offs.push([dx, dy]);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = a[y * w + x];
      if (!v) continue;
      for (const [dx, dy] of offs) {
        const X = x + dx;
        const Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = Y * w + X;
        if (out[j] < v) out[j] = v;
      }
    }
  return out;
}

const areaOf = (a) => a.reduce((s, v) => s + v, 0);
/** 둘레를 pad 칸 비워 넓힐 자리를 둔다 */
function padded({ a, w, h }, pad) {
  const W = w + 2 * pad;
  const out = new Float32Array(W * (h + 2 * pad));
  for (let y = 0; y < h; y++) out.set(a.subarray(y * w, (y + 1) * w), (y + pad) * W + pad);
  return { a: out, w: W, h: h + 2 * pad };
}

/**
 * 선들(몫 0~1)을 thickenSoft 로 넓힌 면적의 합이 target 이 되는 반지름(이분 탐색, 0.01px 안).
 * 굵기는 폭 대신 면적으로 맞춘다: 선의 길이는 그대로라 면적의 비가 곧 폭의 비이고, 방향마다 다른 픽셀 원판의 폭에 휘둘리지 않는다.
 */
export function radiusFor(maps, target) {
  let lo = 0;
  let hi = 12;
  while (hi - lo > 0.01) {
    const r = (lo + hi) / 2;
    const area = maps.reduce((s, m) => s + areaOf(thickenSoft(m.a, m.w, m.h, r)), 0);
    if (area < target) lo = r;
    else hi = r;
  }
  return (lo + hi) / 2;
}

/** 캐릭터 선(그린 선 레이어들의 투명도 { a, w, h })의 넓히는 반지름: BASE_THICK 원판으로 넓히던 선 면적의 LINE_WIDTH 배 */
export function charThick(lines, k = LINE_WIDTH) {
  const maps = lines.map((l) => padded(l, 16));
  const base = maps.reduce((s, m) => s + areaOf(thickenDisc(m.a, m.w, m.h, BASE_THICK)), 0);
  return radiusFor(maps, k * base);
}

/** 칠한 테두리로 보지 않는 폭(px): 이보다 두꺼운 '테두리 색'은 선이 아니라 그늘·무늬로 칠한 곳이다 */
const MAX_STROKE = 16;

/**
 * 사용자가 칠한 테두리를 k 배로 굵게 한다(제자리에서 고친다). 테두리 색(outlineColors)마다 화소의 테두리 몫을 재고
 * (테두리 색이면 불투명한 만큼, 두 주된 색의 섞임이면 테두리 색이 섞인 만큼), 테두리 면적이 k 배가 되게 넓힌 몫만큼
 * 테두리 색을 겹친다(미리 곱한 색에서: 안쪽은 칠한 색 위로, 바깥은 투명한 곳으로). 폭이 MAX_STROKE 넘는 테두리 색은 그늘로 보고 두며,
 * 돌려주는 것은 테두리 색마다 잰 폭과 반지름.
 */
export function thickenOutlines(rgba, w, h, k = LINE_WIDTH) {
  const main = outlineColors(rgba, w, h);
  const done = [];
  for (const o of main.filter((m) => m.outline)) {
    const share = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const al = rgba[i * 4 + 3] / 255;
      if (!al) continue;
      const p = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]];
      if (dist(p, o.c) <= 8) {
        share[i] = al;
        continue;
      }
      // 이 테두리 색과 다른 주된 색 하나의 섞임(가장자리 화소)
      let best = null;
      let bd = 8;
      for (const m of main) {
        const d = dist(p, m.c);
        if (d <= bd) (best = m), (bd = d);
      }
      if (best) continue;
      let fit = 0;
      let fd = 12;
      for (const f of main) {
        if (f === o) continue;
        const ab = [o.c[0] - f.c[0], o.c[1] - f.c[1], o.c[2] - f.c[2]];
        const len = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
        const t = Math.max(0, Math.min(1, ((p[0] - f.c[0]) * ab[0] + (p[1] - f.c[1]) * ab[1] + (p[2] - f.c[2]) * ab[2]) / len));
        const d = dist(p, [f.c[0] + ab[0] * t, f.c[1] + ab[1] * t, f.c[2] + ab[2] * t]);
        if (d < fd) (fit = t), (fd = d);
      }
      share[i] = fit * al;
    }
    const width = strokeWidth(share, w, h);
    if (!width || width > MAX_STROKE) {
      done.push({ c: o.c, width, r: 0 });
      continue;
    }
    const r = radiusFor([{ a: share, w, h }], k * areaOf(share));
    const grown = thickenSoft(share, w, h, r);
    for (let i = 0; i < w * h; i++) {
      const t = share[i];
      const g = grown[i];
      if (g <= t + 1e-3 || t >= 1) continue;
      const s = (g - t) / (1 - t);
      const a0 = rgba[i * 4 + 3] / 255;
      const a1 = a0 + s * (1 - a0);
      for (let c = 0; c < 3; c++) {
        const pre = (rgba[i * 4 + c] / 255) * a0;
        rgba[i * 4 + c] = Math.round(((pre + s * (o.c[c] / 255 - pre)) / a1) * 255);
      }
      rgba[i * 4 + 3] = Math.round(a1 * 255);
    }
    done.push({ c: o.c, width, r: Math.round(r * 100) / 100 });
  }
  return done;
}
