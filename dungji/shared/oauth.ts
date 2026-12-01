// 다른 계정으로 들어오기(네이버, Google): 서버와 화면이 같이 읽는 이름과 말.
// 한국어 문장에 이름을 넣을 때 조사가 이름마다 달라서(네이버로·Google 계정으로) 자리마다 다 적어 둔다.

export type Provider = "naver" | "google";

/** 현관에 단추가 서는 차례 */
export const PROVIDERS: readonly Provider[] = ["naver", "google"];

export const PROVIDER_TEXT: Record<
  Provider,
  {
    /** 이름(…이어짐, 이 … 계정) */
    name: string;
    /** …로 들어와요 */
    by: string;
    /** …을 이었어요 */
    obj: string;
    /**
     * 현관의 단추. 처음 온 사람과 다시 온 사람이 같은 단추를 누른다(가입과 로그인을 나누지 않는다).
     * Google 은 Google 의 단추 문구 '계속하기'. 둘 다 모음으로 끝나 뒤에 '로'가 붙는다.
     */
    start: string;
  }
> = {
  naver: { name: "네이버", by: "네이버로", obj: "네이버를", start: "네이버로 시작하기" },
  google: { name: "Google", by: "Google 계정으로", obj: "Google 계정을", start: "Google 계정으로 계속하기" },
};

export const isProvider = (v: unknown): v is Provider => v === "naver" || v === "google";
