// 다른 계정으로 들어오기(네이버, Google): 서버와 화면이 같이 읽는 이름과 말.
// 한국어 문장에 이름을 넣을 때 조사가 이름마다 달라서(네이버로·Google 계정으로) 자리마다 다 적어 둔다.

export type Provider = "naver" | "google";

/** 현관에 단추가 서는 차례 */
export const PROVIDERS: readonly Provider[] = ["naver", "google"];

export const PROVIDER_TEXT: Record<
  Provider,
  {
    /** 이름(…이어짐, … 말고) */
    name: string;
    /** …로 들어와요 */
    by: string;
    /** …을 이었어요 */
    obj: string;
    /** 현관의 단추(들어가기 칸, 처음이에요 칸) */
    login: string;
    start: string;
  }
> = {
  naver: { name: "네이버", by: "네이버로", obj: "네이버를", login: "네이버로 로그인", start: "네이버로 시작하기" },
  google: { name: "Google", by: "Google 계정으로", obj: "Google 계정을", login: "Google 계정으로 로그인", start: "Google 계정으로 계속하기" },
};

export const isProvider = (v: unknown): v is Provider => v === "naver" || v === "google";
