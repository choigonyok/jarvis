// 현관의 둥근 글자(Jua). 캐릭터의 선처럼 끝이 둥근 획이라 벽의 이름과 단추에 쓴다. 굵기는 하나다.
// 한글 글꼴을 통째로 받으면 조각이 수십 개라, 화면에 적힌 글자만 담은 조각 하나를 받는다(몇 KB).
// 여기 없는 글자(사람이 적는 값, 서버가 주는 문장)는 본문 글꼴로 보인다.

const FAMILY = "Jua";
let asked = "";

/**
 * 이 글자들을 둥근 글자로 쓸 수 있게 받는다. 받았거나 기다리다 그만두면(ms) 끝난다.
 * 못 받아도 본문 글꼴로 읽힌다.
 */
export function loadSoftFont(text: string, ms = 900): Promise<void> {
  const glyphs = [...new Set(text.replace(/\s/g, ""))].sort().join("");
  if (!glyphs || typeof document === "undefined") return Promise.resolve();
  const ready = () => document.fonts.load(`1em ${FAMILY}`, glyphs).then(() => undefined);
  const wait = new Promise<void>((done) => {
    if (glyphs === asked) return void ready().then(done, done);
    asked = glyphs;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${FAMILY}&display=swap&text=${encodeURIComponent(glyphs)}`;
    link.onload = () => void ready().then(done, done);
    link.onerror = () => done();
    document.head.appendChild(link);
  });
  return Promise.race([wait, new Promise<void>((done) => setTimeout(done, ms))]);
}
