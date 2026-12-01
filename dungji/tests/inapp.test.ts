import { describe, expect, it } from "vitest";
import { inAppBrowser, kakaoOutside } from "../src/lib/inapp";

const UA = {
  kakaoIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.9.0",
  kakaoAndroid: "Mozilla/5.0 (Linux; Android 14; SM-S921N Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 KAKAOTALK/10.9.0 (INAPP)",
  naverIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 NAVER(inapp; search; 2000; 12.9.1)",
  instagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.21.110",
  androidWebView: "Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36",
  safari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
};

describe("앱 안 브라우저 알아보기", () => {
  it("카카오톡(아이폰·안드로이드)", () => {
    expect(inAppBrowser(UA.kakaoIos)).toEqual({ app: "kakaotalk", android: false });
    expect(inAppBrowser(UA.kakaoAndroid)).toEqual({ app: "kakaotalk", android: true });
  });
  it("네이버 앱, 인스타그램, 안드로이드 웹뷰", () => {
    expect(inAppBrowser(UA.naverIos)?.app).toBe("naver");
    expect(inAppBrowser(UA.instagram)?.app).toBe("other");
    expect(inAppBrowser(UA.androidWebView)).toEqual({ app: "other", android: true });
  });
  it("보통 브라우저는 아니다(사파리, 크롬, 삼성 인터넷)", () => {
    expect(inAppBrowser(UA.safari)).toBeNull();
    expect(inAppBrowser(UA.chromeAndroid)).toBeNull();
    expect(inAppBrowser(UA.samsung)).toBeNull();
  });
  it("카카오톡의 바깥 브라우저로 열기 주소", () => {
    expect(kakaoOutside("https://blossome.choigonyok.com/signup?invite=ABC234")).toBe("kakaotalk://web/openExternal?url=https%3A%2F%2Fblossome.choigonyok.com%2Fsignup%3Finvite%3DABC234");
  });
});
