// make-scene.mjs
// 由本组桩高生成两张图：
//   scene/spill-scene.svg   —— 台子俯视总图（简报最后一段的画面）
//   scene/spill-profile.svg —— 夜场从台右往左看的中排侧视
// 并写出 /workspace/单子.txt 与 scene/analysis.json。
// 等高线全部由仓库内的 d3-contour（src/index.js）按桩高计算，不手画线圈。

import {promises as fs} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {contours} from "../src/index.js";
import {analyze, assertSpec, sheetLines, HEIGHTS, COLS, ROWS} from "./spill-analysis.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

const a = analyze();
assertSpec(a);

const FONT = `'Noto Sans SC','Noto Sans CJK SC','PingFang SC','Microsoft YaHei','WenQuanYi Zen Hei',sans-serif`;
const fmt = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------- d3-contour 等高线（库内按高度画出，照旧保留其计算方式） ----------
const contourGen = contours().size([COLS, ROWS]).thresholds([2, 3, 4, 5]).smooth(true);
const contourSet = contourGen(HEIGHTS);

// 库坐标系：数组下标 (x,y) 的桩心落在环坐标 (x+0.5, y+0.5)（已用平滑后交点校验）。
// 俯视变换：x 向右；y=0 近排在页面下方，y=2 远排在上方。
const STEP = 150, LEFT = 180, TOP = 170;
const PX = (x) => LEFT + x * STEP;
const PY = (y) => TOP + (2 - y) * STEP;
const RX = (rx) => LEFT + (rx - 0.5) * STEP;
const RY = (ry) => TOP + (2.5 - ry) * STEP;

function ringD(ring, mapX = RX, mapY = RY) {
  return ring.map((p, i) => `${i === 0 ? "M" : "L"}${fmt(mapX(p[0]))},${fmt(mapY(p[1]))}`).join(" ") + " Z";
}
function ringBounds(ring) {
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  return {minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys)};
}
// 每个阈值返回“内侧线圈”（库还会因网格外补 0 产生一个包住全图的外框环，这里只取地形环）。
const innerRingsByLevel = new Map();
for (const cc of contourSet) {
  const rings = cc.coordinates.flatMap(poly => poly);
  const inner = rings.filter(r => {
    const b = ringBounds(r);
    return (b.maxX - b.minX) < 3.6 && (b.maxY - b.minY) < 2.6;
  });
  innerRingsByLevel.set(cc.value, inner);
}
const dAt = (level) => (innerRingsByLevel.get(level) || []).map(r => ringD(r)).join(" ");
const washD = dAt(4); // 阈值 4（3 与 5 之间）的线圈：恰好包住 (1,1)、(2,1)，右尖停在 x=2.5

// ---------- 通用 SVG 片段 ----------
function text(x, y, str, opts = {}) {
  const {size = 15, fill = "#374151", weight = 400, anchor = "middle", opacity = 1,
          style = "", halo = false, lineHeight} = opts;
  const haloAttr = halo ? ` paint-order="stroke" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"` : "";
  if (Array.isArray(str)) {
    const lh = lineHeight || size * 1.35;
    return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" opacity="${opacity}"${haloAttr} style="${style}">${str.map((t, i) => `<tspan x="${x}" dy="${i === 0 ? 0 : lh}">${esc(t)}</tspan>`).join("")}</text>`;
  }
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" opacity="${opacity}"${haloAttr} style="${style}">${esc(str)}</text>`;
}

function hollowNine(x, y) {
  return `<g>
    <circle cx="${x}" cy="${y}" r="17" fill="#ffffff" stroke="#334155" stroke-width="2.6"/>
    ${text(x, y + 6, "9", {size: 16, weight: 700, fill: "#334155"})}
  </g>`;
}
function solidPost(x, y, h, color, labelFill) {
  return `<g>
    <circle cx="${x}" cy="${y}" r="19" fill="${color}" stroke="#ffffff" stroke-width="2.5"/>
    ${text(x, y + 7, String(h), {size: 20, weight: 800, fill: labelFill})}
  </g>`;
}
function flag(x, y, scale = 1) {
  // 小旗以桩点 (x,y) 为杆基；旗面向右（台沿外侧）展开。
  const s = scale;
  const topY = y - 68 * s;
  return `<g>
    <circle cx="${x}" cy="${y}" r="${6 * s}" fill="#7c2d12"/>
    <line x1="${x}" y1="${y + 2 * s}" x2="${x}" y2="${topY + 2 * s}" stroke="#7c2d12" stroke-width="${4.5 * s}" stroke-linecap="round"/>
    <circle cx="${x}" cy="${topY}" r="${3.6 * s}" fill="#7c2d12"/>
    <path d="M${x},${topY + 3 * s} L${x + 64 * s},${topY + 19 * s} L${x},${topY + 37 * s} Z"
          fill="#e11d48" stroke="#9f1239" stroke-width="${1.6 * s}" stroke-linejoin="round"/>
    ${text(x + 21 * s, topY + 24 * s, "5", {size: 17 * s, weight: 800, fill: "#ffffff"})}
  </g>`;
}

// ---------- 主图：俯视场景 ----------
const ninePositions = a.posts.filter(p => p.role === "rim").map(p => [PX(p.x), PY(p.y)]);
const plan = [];
plan.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 900" width="1120" height="900" role="img" aria-labelledby="title desc" style="max-width:100%;height:auto">
  <title id="title">台口积水与出口坎位示意图（四列三行）</title>
  <desc id="desc">${esc(sheetLines(a).join("；"))}。四周九根桩高 9 为空心圈；(1,1) 桩高 1 与 (2,1) 桩高 3 为两枚实心；(3,1) 桩高 5 为右沿小旗出口；浅色水面罩住两枚实心，不到小旗。</desc>
  <rect x="0" y="0" width="1120" height="900" fill="#fbfaf6"/>`);

// 标题
plan.push(text(560, 48, "台口积水与出口坎位示意图", {size: 28, weight: 800, fill: "#1f2937"}));
plan.push(text(560, 80, "四列三行 · 坐标为整数：x 左 0 → 右 3；y 近 0 · 中 1 · 远 2 · 图中高度为桩高", {size: 14.5, fill: "#6b7280"}));

// 台子（台板）
plan.push(`<rect x="100" y="90" width="610" height="460" rx="30" fill="#f6f1e7" stroke="#d9cfb8" stroke-width="2"/>`);
plan.push(`<rect x="112" y="102" width="586" height="436" rx="22" fill="none" stroke="#ece3cf" stroke-width="1.5"/>`);

// 四列三行网格导引虚线
for (let y = 0; y < ROWS; y++) {
  plan.push(`<line x1="${PX(0)}" y1="${PY(y)}" x2="${PX(3)}" y2="${PY(y)}" stroke="#e2d8c2" stroke-width="1.5" stroke-dasharray="2 8" stroke-linecap="round"/>`);
}
for (let x = 0; x < COLS; x++) {
  plan.push(`<line x1="${PX(x)}" y1="${PY(2)}" x2="${PX(x)}" y2="${PY(0)}" stroke="#e2d8c2" stroke-width="1.5" stroke-dasharray="2 8" stroke-linecap="round"/>`);
}

// 库等高线（先画低层线圈）
plan.push(`<path d="${dAt(2)}" fill="none" stroke="#8fa3bf" stroke-width="1.6" stroke-linejoin="round"/>`);
plan.push(`<path d="${dAt(3)}" fill="none" stroke="#3b82f6" stroke-width="2.1" stroke-linejoin="round"/>`);
// 漫出参考线 5（虚线，只描边不填色）
plan.push(`<path d="${dAt(5)}" fill="none" stroke="#c2410c" stroke-width="2" stroke-dasharray="9 6" stroke-linejoin="round" opacity="0.9"/>`);
// 漫出前连片水面：阈值 4 的库线圈填浅色，罩住两枚实心
plan.push(`<path d="${washD}" fill="#8fc0ff" fill-opacity="0.42" stroke="#2f7fe0" stroke-width="2.4" stroke-linejoin="round"/>`);

// 等高线批注（线圈上方空带，短标签，避免压住小旗与信息卡）
plan.push(text(300, 214, "连片水面 3", {size: 15, weight: 800, fill: "#1d4ed8", halo: true}));
plan.push(text(560, 214, "漫出水面 5", {size: 15, weight: 800, fill: "#c2410c", halo: true}));

// 坐标刻度
const yNames = {0: "近", 1: "中", 2: "远"};
for (let y = 0; y < ROWS; y++) {
  plan.push(`<line x1="96" y1="${PY(y)}" x2="106" y2="${PY(y)}" stroke="#b8ac90" stroke-width="1.6"/>`);
  plan.push(text(90, PY(y) + 5, `y=${y} ${yNames[y]}`, {size: 14.5, weight: 600, fill: "#475569", anchor: "end"}));
}
for (let x = 0; x < COLS; x++) {
  plan.push(`<line x1="${PX(x)}" y1="546" x2="${PX(x)}" y2="556" stroke="#b8ac90" stroke-width="1.6"/>`);
  plan.push(text(PX(x), 582, `x=${x}`, {size: 15, weight: 600, fill: "#475569"}));
}
plan.push(text(405, 606, "横坐标 x：最左 0 → 最右 3", {size: 13, fill: "#6b7280"}));

// 九根 9：空心圈
for (const [x, y] of ninePositions) plan.push(hollowNine(x, y));

// 两枚实心
plan.push(solidPost(PX(1), PY(1), 1, "#111827", "#ffffff"));
plan.push(solidPost(PX(2), PY(1), 3, "#c2410c", "#ffffff"));

// 水深标签（漫出那一刻的读数，对在各自桩上）
function depthPill(cx, cy, label) {
  const w = 126, h = 28;
  return `<g>
    <rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="14" fill="#eef6ff" stroke="#9cc4ff" stroke-width="1.4"/>
    ${text(cx, cy + 5, label, {size: 14.5, weight: 800, fill: "#1d4ed8"})}
  </g>`;
}
plan.push(depthPill(PX(1), 424, "(1,1) 水深 4"));
plan.push(depthPill(PX(2), 424, "(2,1) 水深 2"));

// 坎 5：右沿小旗
plan.push(flag(PX(3), PY(1), 1));
plan.push(text(648, 344, "右沿 · 干坎", {size: 13, weight: 700, fill: "#9f1239", anchor: "start", halo: true}));

// 出口信息卡
plan.push(`<path d="M736,302 C712,294 700,284 692,274" fill="none" stroke="#b45309" stroke-width="1.6"/>`);
plan.push(`<circle cx="692" cy="274" r="3" fill="#b45309"/>`);
plan.push(`<rect x="736" y="232" width="356" height="190" rx="16" fill="#fffdf7" stroke="#e2d8c2" stroke-width="1.6"/>`);
plan.push(text(758, 268, "出口坎 · 右沿 (3,1)", {size: 19, weight: 800, fill: "#9f1239", anchor: "start"}));
plan.push(`<line x1="758" y1="284" x2="1070" y2="284" stroke="#ecdfc4" stroke-width="1.5"/>`);
const cardLines = [
  "坎高 5 —— 图上画成一枚小旗，",
  "旗在右沿；它本身是干的坎。",
  "连片水面 3：刚好没过 (2,1) 桩顶。",
  "连片后再涨 2，到水面 5 才翻坎。",
  "漫出水深：(1,1)=4、(2,1)=2、坎=0。"
];
cardLines.forEach((s, i) => plan.push(text(758, 314 + i * 22, s, {size: 14.5, fill: "#374151", anchor: "start"})));

// 图例面板
plan.push(`<rect x="80" y="624" width="960" height="258" rx="16" fill="#ffffff" stroke="#e5dfd0" stroke-width="1.6"/>`);
plan.push(text(104, 657, "图例与单子要点（坐标都是整数；四周 9 桩不改，出口只认 3、1）", {size: 17, weight: 800, fill: "#1f2937", anchor: "start"}));
// 第一行
plan.push(`<circle cx="118" cy="692" r="10" fill="#ffffff" stroke="#334155" stroke-width="2.5"/>`);
plan.push(text(138, 697, "空心圈＝四周桩高 9（共 9 根，含四个角与左沿）", {size: 14.5, fill: "#374151", anchor: "start"}));
plan.push(`<circle cx="560" cy="692" r="10" fill="#111827"/>`);
plan.push(text(580, 697, "实心＝洼底 (1,1)，桩高 1", {size: 14.5, fill: "#374151", anchor: "start"}));
// 第二行
plan.push(`<circle cx="118" cy="734" r="10" fill="#c2410c"/>`);
plan.push(text(138, 739, "实心＝(2,1)，桩高 3（与洼底连成一片）", {size: 14.5, fill: "#374151", anchor: "start"}));
plan.push(`<g>
  <line x1="560" y1="744" x2="560" y2="720" stroke="#7c2d12" stroke-width="3" stroke-linecap="round"/>
  <path d="M560,721 L588,727 L560,736 Z" fill="#e11d48" stroke="#9f1239" stroke-width="1.2"/>
</g>`);
plan.push(text(600, 739, "小旗＝坎 (3,1)，桩高 5，出口在右沿", {size: 14.5, fill: "#374151", anchor: "start"}));
// 第三行：浅色罩
plan.push(`<rect x="104" y="766" width="32" height="17" rx="3" fill="#8fc0ff" fill-opacity="0.5" stroke="#2f7fe0" stroke-width="1.5"/>`);
plan.push(text(146, 780, "浅色罩＝漫出前的连片水面（3＜水面＜5）：只罩 (1,1)、(2,1) 两枚实心，到不了小旗", {size: 14.5, fill: "#374151", anchor: "start"}));
// 第四行：库等高线线型
plan.push(`<line x1="104" y1="818" x2="140" y2="818" stroke="#2f7fe0" stroke-width="2.2"/>`);
plan.push(`<line x1="148" y1="818" x2="184" y2="818" stroke="#c2410c" stroke-width="2.2" stroke-dasharray="6 4"/>`);
plan.push(text(196, 823, "等高线由仓库内 d3-contour 按本组桩高画出：蓝实＝3（连片）/4（浅色罩），橙虚＝5（漫出）", {size: 14, fill: "#374151", anchor: "start"}));
// 第五行：线圈与坐标的精确对应
plan.push(text(104, 858, "阈值 3 的线圈恰好碰到 (2,1) 桩顶；阈值 5 的线圈恰好到达 (3,1) 坎顶。漫出那一刻，水深 4 对在 (1,1)、水深 2 对在 (2,1)，坎上水深 0。", {size: 13.5, fill: "#475569", anchor: "start"}));
plan.push(`</svg>`);
const planSvg = plan.join("\n");

// ---------- 副图：夜场侧视（从右往左看中排） ----------
const prof = [];
prof.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1040 600" width="1040" height="600" role="img" aria-labelledby="ptitle pdesc" style="max-width:100%;height:auto">
  <title id="ptitle">夜场侧视：从台右 (3,1) 沿中排往左看</title>
  <desc id="pdesc">中排桩高自右向左为 5（坎/出口）、3、1（洼底），左端 (0,1) 为 9。水面 3 时前两根连片，再涨 2 至 5 漫出；漫出时水深 0、2、4。</desc>
  <rect x="0" y="0" width="1040" height="600" fill="#fbfaf6"/>`);
prof.push(text(520, 44, "夜场侧视 · 从台右 (3,1) 往台左看（沿中排 y=1）", {size: 24, weight: 800, fill: "#1f2937"}));
prof.push(text(520, 72, "手边是坎 5；往左一根是 3，再往左是洼底 1；连片后还要再涨 2，才够到这道坎", {size: 14, fill: "#6b7280"}));

const Y0 = 470, K = 32;
const HY = (h) => Y0 - h * K;
const CX = (x) => 150 + x * 210;

// 高度轴
prof.push(`<line x1="96" y1="${HY(9) - 14}" x2="96" y2="${Y0}" stroke="#94a3b8" stroke-width="1.6"/>`);
for (let h = 0; h <= 9; h++) {
  prof.push(`<line x1="92" y1="${HY(h)}" x2="100" y2="${HY(h)}" stroke="#94a3b8" stroke-width="1.4"/>`);
  if ([0, 1, 3, 5, 9].includes(h)) prof.push(text(84, HY(h) + 5, String(h), {size: 12.5, weight: 700, fill: "#64748b", anchor: "end"}));
}
prof.push(text(60, 200, "桩高", {size: 13, fill: "#64748b", anchor: "middle", transform: `rotate(-90 60 200)`}));
// 基线
prof.push(`<line x1="100" y1="${Y0}" x2="940" y2="${Y0}" stroke="#6b7280" stroke-width="2.2"/>`);

// 漫出水位以下的浅色水体（先画，桩柱压在上面）
prof.push(`<rect x="118" y="${HY(5)}" width="690" height="${Y0 - HY(5)}" fill="#8fc0ff" fill-opacity="0.22"/>`);

// 两条水面线
prof.push(`<line x1="118" y1="${HY(3)}" x2="808" y2="${HY(3)}" stroke="#2f7fe0" stroke-width="2.3"/>`);
prof.push(text(192, HY(3) - 10, "连片水面 3", {size: 15, weight: 800, fill: "#1d4ed8", anchor: "start", halo: true}));
prof.push(`<line x1="118" y1="${HY(5)}" x2="808" y2="${HY(5)}" stroke="#c2410c" stroke-width="2.4" stroke-dasharray="9 6"/>`);
prof.push(text(192, HY(5) - 10, "漫出水面 5", {size: 15, weight: 800, fill: "#c2410c", anchor: "start", halo: true}));

// 翻出水流
prof.push(`<path d="M808,${HY(5)} C852,${HY(5) + 2} 872,360 906,424" fill="none" stroke="#2f7fe0" stroke-width="4.5" stroke-linecap="round" opacity="0.9"/>`);
prof.push(`<polygon points="910,432 888,422 900,408" fill="#2f7fe0"/>`);
prof.push(text(906, 462, "水翻出台沿", {size: 14, weight: 800, fill: "#1d4ed8"}));

// 桩柱
function bar(x, h, fill, stroke) {
  const cx = CX(x), w = 54, top = HY(h);
  return `<rect x="${cx - w / 2}" y="${top}" width="${w}" height="${Y0 - top}" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
}
prof.push(bar(0, 9, "#e9e2d0", "#8a8068"));
prof.push(text(CX(0), HY(9) - 12, "(0,1) 左沿桩 9", {size: 14, weight: 700, fill: "#57534e"}));
prof.push(bar(1, 1, "#111827", "#0b1220"));
prof.push(text(CX(1), HY(1) + 22, "1", {size: 19, weight: 800, fill: "#ffffff"}));
prof.push(bar(2, 3, "#c2410c", "#7c2d12"));
prof.push(text(CX(2), HY(3) + 24, "3", {size: 19, weight: 800, fill: "#ffffff"}));
prof.push(bar(3, 5, "#fcd34d", "#b45309"));
prof.push(text(CX(3), HY(5) + 26, "5", {size: 19, weight: 800, fill: "#7c2d12"}));
prof.push(flag(CX(3), HY(5), 0.82));

// 水深尺寸线（漫出时刻 H=5）
function dimV(xd, yTop, yBot, label, color, lx) {
  const h = yBot - yTop;
  return `<g stroke="${color}" stroke-width="1.8" fill="${color}">
    <line x1="${xd}" y1="${yTop}" x2="${xd}" y2="${yBot}"/>
    <polygon points="${xd},${yTop} ${xd - 5},${yTop + 9} ${xd + 5},${yTop + 9}"/>
    <polygon points="${xd},${yBot} ${xd - 5},${yBot - 9} ${xd + 5},${yBot - 9}"/>
    <line x1="${xd - 7}" y1="${yTop}" x2="${xd + 7}" y2="${yTop}"/>
    <line x1="${xd - 7}" y1="${yBot}" x2="${xd + 7}" y2="${yBot}"/>
  </g>` + text(lx ?? xd + 12, (yTop + yBot) / 2 + 5, label, {size: 15, weight: 800, fill: color, anchor: "start", halo: true});
}
prof.push(dimV(CX(1) + 52, HY(5), HY(1), "水深 4", "#1d4ed8", CX(1) + 62));
prof.push(dimV(CX(2) + 52, HY(5), HY(3), "水深 2", "#1d4ed8", CX(2) + 62));
// 3 -> 5 的上涨量
prof.push(`<g stroke="#c2410c" stroke-width="1.8">
  <line x1="700" y1="${HY(3)}" x2="700" y2="${HY(5)}"/>
  <polygon points="700,${HY(3)} 695,${HY(3) + 9} 705,${HY(3) + 9}" fill="#c2410c" stroke="none"/>
  <polygon points="700,${HY(5)} 695,${HY(5) - 9} 705,${HY(5) - 9}" fill="#c2410c" stroke="none"/>
  <line x1="693" y1="${HY(3)}" x2="707" y2="${HY(3)}"/>
  <line x1="693" y1="${HY(5)}" x2="707" y2="${HY(5)}"/>
</g>`);
prof.push(text(700, 404, "再涨 2", {size: 15, weight: 800, fill: "#c2410c", anchor: "middle", halo: true}));
prof.push(text(884, 290, "坎顶水深 0（干坎）", {size: 14, weight: 800, fill: "#9f1239", anchor: "middle", halo: true}));

// x 轴坐标标签
const xLabels = [
  [0, "x=0", "左沿 9，一直干着"],
  [1, "x=1", "洼底，桩高 1"],
  [2, "x=2", "桩高 3"],
  [3, "x=3", "右沿坎，桩高 5"]
];
for (const [x, t1, t2] of xLabels) {
  prof.push(text(CX(x), 500, t1, {size: 15, weight: 800, fill: "#334155"}));
  prof.push(text(CX(x), 521, t2, {size: 13, fill: "#6b7280"}));
}
prof.push(text(520, 560, "近处 y=0 与远处 y=2 的桩高都是 9，比水面高；水连成片后还要再涨 2 才够到 (3,1) 这道坎，涨够之前右沿是干的。", {size: 14, fill: "#475569"}));
prof.push(`</svg>`);
const profileSvg = prof.join("\n");

// ---------- 写出产物 ----------
const sheet = sheetLines(a).join("\n") + "\n";
await fs.writeFile(path.join(root, "单子.txt"), sheet, "utf8");
await fs.writeFile(path.join(here, "spill-scene.svg"), planSvg, "utf8");
await fs.writeFile(path.join(here, "spill-profile.svg"), profileSvg, "utf8");
await fs.writeFile(path.join(here, "analysis.json"), JSON.stringify({
  ...a,
  sheet: sheetLines(a),
  contourLevels: [2, 3, 4, 5]
}, null, 2) + "\n", "utf8");

console.log("wrote:");
console.log("  /workspace/单子.txt");
console.log("  /workspace/scene/spill-scene.svg", planSvg.length, "bytes");
console.log("  /workspace/scene/spill-profile.svg", profileSvg.length, "bytes");
console.log("  /workspace/scene/analysis.json");
console.log("\n" + sheet);
