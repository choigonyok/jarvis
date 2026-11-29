// 창밖 날씨를 볼 동네. 정확한 자리를 받지 않고 고른 도시의 가운데 좌표로 날씨를 묻는다(Open-Meteo).

export interface Place {
  key: string;
  name: string;
  lat: number;
  lon: number;
}

export const PLACES: Place[] = [
  { key: "seoul", name: "서울", lat: 37.57, lon: 126.98 },
  { key: "incheon", name: "인천", lat: 37.46, lon: 126.71 },
  { key: "suwon", name: "수원", lat: 37.26, lon: 127.03 },
  { key: "chuncheon", name: "춘천", lat: 37.88, lon: 127.73 },
  { key: "gangneung", name: "강릉", lat: 37.75, lon: 128.88 },
  { key: "cheongju", name: "청주", lat: 36.64, lon: 127.49 },
  { key: "daejeon", name: "대전", lat: 36.35, lon: 127.38 },
  { key: "sejong", name: "세종", lat: 36.48, lon: 127.29 },
  { key: "jeonju", name: "전주", lat: 35.82, lon: 127.15 },
  { key: "gwangju", name: "광주", lat: 35.16, lon: 126.85 },
  { key: "andong", name: "안동", lat: 36.57, lon: 128.73 },
  { key: "daegu", name: "대구", lat: 35.87, lon: 128.6 },
  { key: "pohang", name: "포항", lat: 36.02, lon: 129.34 },
  { key: "ulsan", name: "울산", lat: 35.54, lon: 129.31 },
  { key: "changwon", name: "창원", lat: 35.23, lon: 128.68 },
  { key: "busan", name: "부산", lat: 35.18, lon: 129.08 },
  { key: "yeosu", name: "여수", lat: 34.76, lon: 127.66 },
  { key: "jeju", name: "제주", lat: 33.5, lon: 126.53 },
];

const PLACE_MAP = new Map(PLACES.map((p) => [p.key, p]));
export const placeDef = (key: string | null | undefined) => (key ? PLACE_MAP.get(key) : undefined);

export type Sky = "clear" | "cloudy" | "fog" | "rain" | "snow" | "storm";

export interface Weather {
  sky: Sky;
  /** 섭씨, 반올림 */
  temp: number;
  /** 받아 온 때 */
  at: number;
}

export const SKY_NAME: Record<Sky, string> = {
  clear: "맑음",
  cloudy: "흐림",
  fog: "안개",
  rain: "비",
  snow: "눈",
  storm: "뇌우",
};

/** WMO 날씨 코드(Open-Meteo 의 weather_code) → 창밖 모습 */
export function skyOf(code: number): Sky {
  if (code <= 1) return "clear";
  if (code <= 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  if (code >= 51 && code <= 82) return "rain";
  return "cloudy";
}

/** 날씨를 다시 묻는 간격 */
export const WEATHER_EVERY = 30 * 60_000;
