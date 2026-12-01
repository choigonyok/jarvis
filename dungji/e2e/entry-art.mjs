// 현관의 방 그림을 다시 찍는다(public/entry/room-dusk-2016·1008.webp).
//   npm run dev 뒤에  node e2e/entry-art.mjs [http://localhost:5180] [굽는 폴더=public/entry]
// /entrysheet.html?style=doodle(src/dev/EntrySheet.tsx)이 둘을 소파에 앉히면(window.__entryReady) 방 그림(svg)만
// 투명 바탕으로 3배로 찍고, cwebp 로 너비 2016·1008 의 webp 를 굽는다(-q 84 -alpha_q 90). 굽는 폴더를 주면 거기에 구워
// 견줘 볼 수 있다. 그림의 가로세로 비율이 바뀌면 src/pages/entry-scene.tsx 의 width·height 와 styles.css '현관'의
// 비율 계산(패드의 --scene-w 에 곱하는 0.95·1.13, 해와 방 높이 1.053, 폰의 svh 상한)도 바꾼다. 굽고 나면 링크 카드도 e2e/og.mjs 로 다시 찍는다.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const BASE = process.argv[2] ?? "http://localhost:5180";
const OUT = process.argv[3] ?? "public/entry";

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 760, height: 900 }, deviceScaleFactor: 3 });
page.on("pageerror", (e) => console.error("화면 오류:", e.message));
// 장면의 시각(EntrySheet 의 NOW, 해 질 녘)에서 시계가 흐르게: 밤에 구우면 둘이 소파 대신 자러 가고 잠옷을 입는다
await page.clock.install({ time: new Date(2026, 10, 30, 18, 40) });
await page.goto(`${BASE}/entrysheet.html?style=doodle`);
await page.waitForFunction(() => window.__entryReady === true, null, { timeout: 60_000 });
const dir = mkdtempSync(join(tmpdir(), "entry-art-"));
const png = join(dir, "room.png");
await page.locator(".sky svg").first().screenshot({ path: png, omitBackground: true });
await browser.close();
for (const w of [2016, 1008]) {
  execFileSync("cwebp", ["-quiet", "-q", "84", "-alpha_q", "90", "-resize", String(w), "0", png, "-o", join(OUT, `room-dusk-${w}.webp`)]);
  console.log(join(OUT, `room-dusk-${w}.webp`), execFileSync("webpinfo", [join(OUT, `room-dusk-${w}.webp`)]).toString().match(/Width: (\d+)\s+Height: (\d+)/)?.slice(1).join("×") ?? "");
}
rmSync(dir, { recursive: true });
