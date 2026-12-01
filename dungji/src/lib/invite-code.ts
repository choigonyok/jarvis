// 초대 코드 칸이 적힌 글자를 고르는 규칙(현관의 코드 칸과 처음 보는 계정 카드의 코드 칸이 같이 쓴다).

/** 한글 자판으로 적은 글자(초대 코드는 영문 대문자와 숫자뿐이다) */
export const HANGUL = /[ᄀ-ᇿㄱ-ㆎ가-힣]/;

/** 초대 코드에 들어가지 않는 글자: 헷갈리는 0·1·I·O(worker/util.ts 의 CODE_CHARS 에 없다). 서버에 묻지 않고 바로 알린다. */
export const CONFUSABLE = /[01IO]/;

/**
 * 적은 초대 코드를 고른다: 붙여 넣은 하이픈·빈칸·점은 빼고, 전각 글자는 반각으로, 대문자 여섯 글자까지.
 * 한글이 섞여 있으면 입력기가 글자를 조합하는 중일 수 있어 손대지 않는다(칸 아래에서 영문으로 바꾸라고 알린다).
 */
export function tidyCode(typed: string) {
  if (HANGUL.test(typed)) return typed;
  return typed
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
}
