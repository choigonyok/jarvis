import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { App } from "./app";
import { initEmbed } from "./lib/embed";
import { initTheme } from "./lib/theme";
import { initPush } from "./lib/push";

initTheme();
initEmbed();
initPush();
// 앱이 떴다: 배포 사이에 한 번 새로 연 표시를 지운다(다음 배포 때 다시 쓸 수 있게)
window.setTimeout(() => {
  try {
    sessionStorage.removeItem("dungji:reloaded");
  } catch {
    // 저장소를 못 쓰면 그만이다
  }
}, 10_000);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
