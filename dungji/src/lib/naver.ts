// 네이버로 들어오기가 켜져 있나(서버에 네이버 앱 정보가 있나). 첫 /api/me 가 알려 준다(app.tsx).

let ready = false;

export const naverReady = () => ready;
export const setNaverReady = (on: boolean) => {
  ready = on;
};
