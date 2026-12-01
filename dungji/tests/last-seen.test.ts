// 머리 줄 얼굴의 작은 판 한 줄(src/lib/time.ts 의 lastSeenLine): 들어와 있으면 '지금 접속 중', 아니면 '마지막 접속' 과 얼마 전
// (1분 안은 '방금 전', 1시간 안은 분, 12시간 안은 시간, 그 뒤는 그때 - 오늘·어제·몇 월 며칠과 시각).

import { describe, expect, it } from "vitest";
import { lastSeenLine } from "../src/lib/time";

const NOW = Date.parse("2026-12-02T15:00:00+09:00");
const MIN = 60_000;

describe("lastSeenLine", () => {
  it("들어와 있으면 마지막 접속과 상관없이 '지금 접속 중'", () => {
    expect(lastSeenLine(true, NOW - 5 * 86_400_000, NOW)).toBe("지금 접속 중");
  });
  it("나가 있으면 얼마 전에 있었는지", () => {
    expect(lastSeenLine(false, NOW - 20_000, NOW)).toBe("마지막 접속 방금 전");
    expect(lastSeenLine(false, NOW - 3 * MIN, NOW)).toBe("마지막 접속 3분 전");
    expect(lastSeenLine(false, NOW - 59 * MIN, NOW)).toBe("마지막 접속 59분 전");
    expect(lastSeenLine(false, NOW - 2 * 60 * MIN, NOW)).toBe("마지막 접속 2시간 전");
  });
  it("12시간이 지나면 그때(어제·날짜와 시각, 한국 시각)", () => {
    expect(lastSeenLine(false, Date.parse("2026-12-01T21:04:00+09:00"), NOW)).toBe("마지막 접속 어제 21:04");
    expect(lastSeenLine(false, Date.parse("2026-11-28T09:30:00+09:00"), NOW)).toBe("마지막 접속 11월 28일 09:30");
  });
});
