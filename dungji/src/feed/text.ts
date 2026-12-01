// 이웃 피드의 글자 도우미. Bluesky social-app(MIT, Copyright 2023–2026 Bluesky Social PBC, public/licenses.html)에서 옮겼다:
//  - detectLinks: src/lib/strings/rich-text-detection.ts 의 detectLinkables 를 http(s) 주소만 찾게 줄였다
//    (블라썸에는 @이름이 없고, 맨 도메인을 가리려면 최상위 도메인 목록이 있어야 해서 뺐다).
//  - graphemes: 글 길이는 그림 글자도 한 자로 센다(Composer 가 MAX_GRAPHEME_LENGTH 와 견주는 방식).
//  - compactCount: src/view/com/util/numeric/format.ts 의 formatCount(1.2천, 3.4만처럼 버림으로 한 자리).

export type Piece = string | { link: string };

/** 글 안의 http(s) 주소를 링크 조각으로 나눈다. 끝의 문장 부호와 짝 없는 닫는 괄호는 주소에서 뺀다. */
export function detectLinks(text: string): Piece[] {
  const re = /(^|\s|\()(https?:\/\/[^\s]+)/gi;
  const out: Piece[] = [];
  let start = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const at = m.index + m[1].length;
    let link = m[2];
    if (/[.,;!?]$/.test(link)) link = link.slice(0, -1);
    if (/[)]$/.test(link) && !link.includes("(")) link = link.slice(0, -1);
    if (!/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(link)) continue;
    if (start !== at) out.push(text.slice(start, at));
    out.push({ link });
    start = at + link.length;
  }
  if (start < text.length) out.push(text.slice(start));
  return out;
}

const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("ko", { granularity: "grapheme" }) : null;

/** 글자 수(그림 글자·결합 글자는 한 자). 서버(worker/util.ts 의 text)와 같게 센다. */
export function graphemes(s: string) {
  return seg ? [...seg.segment(s)].length : [...s].length;
}

const compact = new Intl.NumberFormat("ko-KR", { notation: "compact", maximumFractionDigits: 1, roundingMode: "trunc" } as Intl.NumberFormatOptions);
/** 1,234 → 1.2천, 12,345 → 1.2만 */
export function compactCount(n: number) {
  return compact.format(n);
}
