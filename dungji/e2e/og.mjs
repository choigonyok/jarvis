// 링크를 보냈을 때 뜨는 그림(public/og.png, 1200×630)을 현관 화면에서 찍는다: 해와 방, 로고와 큰 제목만, 단추 없이.
// 현관의 그림을 바꾸면 다시 찍는다. 화면이 떠 있어야 한다(vite 개발 서버나 wrangler dev).
//
//   node e2e/og.mjs [http://127.0.0.1:8788]

import { chromium } from "playwright-core";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: "light", locale: "ko-KR" });
await page.goto(BASE + "/");
await page.locator(".entry-scene.is-ready").waitFor();
await page.addStyleTag({
  content: `
    .entry { min-height: 630px !important; }
    .entry-actions, .entry-legal { display: none !important; }
    .entry-scene.is-ready { animation: none !important; }
  `,
});
await page.waitForTimeout(900);
await page.screenshot({ path: "public/og.png", clip: { x: 0, y: 0, width: 1200, height: 630 } });
await browser.close();
console.log("public/og.png");
