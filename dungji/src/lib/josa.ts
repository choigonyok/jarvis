/** 받침이 있으면 a, 없으면 b 를 붙인다: josa("튤립", "이", "가") → "튤립이" */
export function josa(word: string, a: string, b: string) {
  return word + particle(word, a, b);
}

/** '으로/로': 받침이 없거나 ㄹ 받침이면 '로'(마을로), 다른 받침이면 '으로'(방으로) */
export function particleRo(word: string) {
  const code = word.charCodeAt(word.length - 1);
  const hangul = code >= 0xac00 && code <= 0xd7a3;
  const last = (code - 0xac00) % 28;
  return hangul && last !== 0 && last !== 8 ? "으로" : "로";
}

/** 붙일 조사만: 낱말을 따로 꾸밀 때(따옴표·굵은 글자 뒤) particle("작은 카페", "이에요", "예요") → "예요" */
export function particle(word: string, a: string, b: string) {
  const code = word.charCodeAt(word.length - 1);
  const hangul = code >= 0xac00 && code <= 0xd7a3;
  return hangul && (code - 0xac00) % 28 !== 0 ? a : b;
}
