// render-png.mjs — 用 @resvg/resvg-js 把两张 SVG 渲染成 PNG 供目检（字体用 scene/fonts 下的 Noto Sans SC）。
import {Resvg} from "@resvg/resvg-js";
import {promises as fs} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const fontFile = path.join(here, "fonts", "NotoSansSC-VF.ttf");

for (const name of ["spill-scene", "spill-profile"]) {
  const svg = await fs.readFile(path.join(here, `${name}.svg`), "utf8");
  const resvg = new Resvg(svg, {
    fitTo: {mode: "zoom", value: 2},
    background: "#fbfaf6",
    font: {
      fontFiles: [fontFile],
      loadSystemFonts: false,
      defaultFontFamily: "Noto Sans SC"
    }
  });
  const png = resvg.render().asPng();
  const out = path.join(here, `${name}.png`);
  await fs.writeFile(out, png);
  console.log("wrote", out, png.length, "bytes");
}
