// 창밖 풍경: 블라썸마다 하나를 골라 방의 모든 창문(네모 창·동그란 창)에 그린다(그림은 src/room/views.tsx).
// 높은 층 풍경은 넓게 내려다보고, 낮은 층 풍경은 가까이 본다. 고르지 않으면(null) 창에는 하늘만 보인다.

export type Outlook = "river" | "city" | "beach" | "paddy" | "mountain" | "road";

export const OUTLOOKS: { key: Outlook; name: string; high: boolean }[] = [
  { key: "river", name: "강 뷰", high: true },
  { key: "city", name: "빌딩 뷰", high: true },
  { key: "beach", name: "해변 뷰", high: true },
  { key: "paddy", name: "논 뷰", high: false },
  { key: "mountain", name: "산 뷰", high: false },
  { key: "road", name: "도로 뷰", high: false },
];

export const isOutlook = (v: unknown): v is Outlook => OUTLOOKS.some((o) => o.key === v);
