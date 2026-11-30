// 화면의 SVG 그림을 PNG 로: 위젯이 보여 줄 우리 방, 네컷 사진. 그림 안의 사람 그림(PNG 주소)은 데이터 주소로 바꿔 넣어야
// 캔버스에 그려진다(SVG 를 그림으로 읽으면 바깥 주소를 받지 않는다).

const cache = new Map<string, string>();

async function dataUrl(href: string) {
  if (href.startsWith("data:")) return href;
  const abs = new URL(href, location.href).href;
  const had = cache.get(abs);
  if (had) return had;
  const blob = await (await fetch(abs)).blob();
  const url = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  cache.set(abs, url);
  return url;
}

/** SVG 하나를 width 픽셀 너비의 PNG 로(높이는 viewBox 비율). background 를 주면 그 색을 먼저 칠한다. */
export async function svgToPng(svg: SVGSVGElement, width: number, background?: string): Promise<Blob> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const vb = svg.viewBox.baseVal;
  const height = Math.round(width * (vb.height / vb.width));
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.removeAttribute("class");
  await Promise.all(
    Array.from(clone.querySelectorAll("image")).map(async (img) => {
      const href = img.getAttribute("href") ?? img.getAttribute("xlink:href");
      if (!href) return;
      try {
        img.setAttribute("href", await dataUrl(href));
      } catch {
        img.remove();
      }
    }),
  );
  const src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
  try {
    const im = new Image();
    im.src = src;
    await im.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d")!;
    if (background) {
      g.fillStyle = background;
      g.fillRect(0, 0, width, height);
    }
    g.drawImage(im, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("png"))), "image/png"));
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** 우리 방 그림을 위젯 자리에 올린다(성공하면 true) */
export async function uploadRoomImage(svg: SVGSVGElement, background: string) {
  try {
    const blob = await svgToPng(svg, 640, background);
    const r = await fetch("/api/widget/image", { method: "PUT", headers: { "content-type": "image/png", "x-dungji": "1" }, body: blob, credentials: "same-origin" });
    return r.ok;
  } catch {
    return false;
  }
}
