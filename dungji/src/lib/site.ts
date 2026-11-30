// 둥지를 jarvis 밖에서 여는 주소. 콘솔의 프레임(dungji.…) 안에서 만든 초대 링크와 안내도 이 주소를 가리킨다:
// 받는 사람은 jarvis 가 없으니 프레임의 주소가 아니라 혼자 여는 주소로 와야 한다. 이 기기에서 시험할 때는 열려 있는 주소 그대로.

const PUBLIC = "https://blossome.choigonyok.com";

export const OUTSIDE = typeof location === "undefined" || location.hostname.endsWith(".choigonyok.com") ? PUBLIC : location.origin;
export const OUTSIDE_HOST = new URL(OUTSIDE).host;
