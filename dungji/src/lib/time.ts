// 시각에 따라 바뀌는 방의 하늘.

export type Phase = "dawn" | "day" | "dusk" | "night";

export function phaseOf(d: Date): Phase {
  const h = d.getHours();
  if (h >= 5 && h < 7) return "dawn";
  if (h >= 7 && h < 17) return "day";
  if (h >= 17 && h < 19) return "dusk";
  return "night";
}

export const PHASE_NAME: Record<Phase, string> = { dawn: "새벽", day: "낮", dusk: "저녁", night: "밤" };

/** 한국 시각으로 오늘(YYYY-MM-DD) */
export const todayKey = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);

export function daysSince(day: string, now = Date.now()) {
  const start = Date.parse(`${day}T00:00:00+09:00`);
  return Math.floor((now - start) / 86_400_000) + 1;
}

const SEOUL = "Asia/Seoul";
const hm = (ms: number) => new Date(ms).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: SEOUL });
const monthDay = (ms: number) => new Date(ms).toLocaleDateString("ko-KR", { month: "long", day: "numeric", timeZone: SEOUL });

/** 얼마 전인지(콘솔의 ago 와 같다): 방금, 3분 전, 2시간 전, 12시간이 지나면 그때(어제 21:04, 11월 7일). */
export function ago(ms: number, now = Date.now()) {
  const m = Math.floor((now - ms) / 60_000);
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  if (m < 12 * 60) return `${Math.floor(m / 60)}시간 전`;
  return stamp(ms, now);
}

/** 그때(콘솔의 날짜 모양): 오늘 14:02, 어제 21:04, 11월 7일 09:30 */
export function stamp(ms: number, now = Date.now()) {
  const day = todayKey(ms);
  if (day === todayKey(now)) return `오늘 ${hm(ms)}`;
  if (day === todayKey(now - 86_400_000)) return `어제 ${hm(ms)}`;
  return `${monthDay(ms)} ${hm(ms)}`;
}

/** 한국 시각을 말로: 밤 11시 40분, 밤 12시 10분, 새벽 2시, 아침 7시, 오후 3시 5분 */
export function clockWord(ms: number) {
  const d = new Date(ms + 9 * 3_600_000);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const part = h === 0 ? "밤" : h < 6 ? "새벽" : h < 9 ? "아침" : h < 12 ? "오전" : h < 13 ? "낮" : h < 18 ? "오후" : h < 21 ? "저녁" : "밤";
  const hh = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${part} ${hh}시${m ? ` ${m}분` : ""}`;
}

/** 흐른 시간을 말로: 방금, 25분, 2시간, 7시간 40분 */
export function spanWord(ms: number) {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "방금";
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`;
}
