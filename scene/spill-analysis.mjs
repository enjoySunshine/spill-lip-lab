// spill-analysis.mjs
// 台口 4 列 × 3 行桩阵的汇水 / 连片 / 漫出分析。
// 坐标约定（与布景单一致）：
//   x = 0..3  从最左到最右
//   y = 0..2  近处 0、中间 1、远处 2
// 桩高即该坐标处桩顶的高度；四周一圈桩高 9，例外只有
//   (1,1) = 1  洼底
//   (2,1) = 3  连片的第二根实心桩
//   (3,1) = 5  右沿坎 / 出口小旗
// 其余 9 根（含四个角与左沿 (0,1)）全部为 9。

export const COLS = 4;
export const ROWS = 3;

// 行优先数组：index = y * COLS + x，y=0 为近排。
export const HEIGHTS = [
  9, 9, 9, 9, // y=0 近排（四根全 9）
  9, 1, 3, 5, // y=1 中排：(0,1)=9, (1,1)=1, (2,1)=3, (3,1)=5
  9, 9, 9, 9  // y=2 远排（四根全 9）
];

export const BASIN = {x: 1, y: 1, h: 1};
export const CONNECT_POST = {x: 2, y: 1, h: 3};
export const LIP = {x: 3, y: 1, h: 5};
export const RIM_HEIGHT = 9;

export const key = (x, y) => `${x},${y}`;
export const heightAt = (x, y) => HEIGHTS[y * COLS + x];

export const POSTS = (() => {
  const list = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const h = heightAt(x, y);
      let role = "rim";
      if (x === BASIN.x && y === BASIN.y) role = "basin";
      else if (x === CONNECT_POST.x && y === CONNECT_POST.y) role = "connect";
      else if (x === LIP.x && y === LIP.y) role = "lip";
      list.push({x, y, h, role, edge: x === 0 || x === COLS - 1 || y === 0 || y === ROWS - 1});
    }
  }
  return list;
})();

// 四邻接。
function neighbors(x, y) {
  const out = [];
  if (x > 0) out.push([x - 1, y]);
  if (x < COLS - 1) out.push([x + 1, y]);
  if (y > 0) out.push([x, y - 1]);
  if (y < ROWS - 1) out.push([x, y + 1]);
  return out;
}

// 从洼底出发，到任意台沿桩的“最小最大桩高”路径（minimax）。
// 水位涨到 H 时，路径上所有桩顶都不高于 H 即可通行；
// 因此某条出路径的漫出水位 = 路径上的最大桩高（含出口桩自身）。
export function minimaxExit() {
  const dist = new Map(); // 到达某点所需的最低水位（路径最大桩高）
  const prev = new Map();
  const startKey = key(BASIN.x, BASIN.y);
  dist.set(startKey, BASIN.h);

  // 简单优先队列（12 个点，足够）。
  const queue = [{x: BASIN.x, y: BASIN.y, cost: BASIN.h}];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    const ck = key(cur.x, cur.y);
    if (cur.cost > (dist.get(ck) ?? Infinity)) continue;
    for (const [nx, ny] of neighbors(cur.x, cur.y)) {
      const nk = key(nx, ny);
      const cost = Math.max(cur.cost, heightAt(nx, ny));
      if (cost < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, cost);
        prev.set(nk, ck);
        queue.push({x: nx, y: ny, cost});
      }
    }
  }

  // 所有台沿桩中，取 minimax 最小的那个作为真正出口。
  let best = null;
  for (const p of POSTS.filter(p => p.edge)) {
    const k = key(p.x, p.y);
    const cost = dist.get(k);
    if (cost == null) continue;
    if (!best || cost < best.cost) best = {x: p.x, y: p.y, h: p.h, cost};
  }

  // 回溯出口路径。
  const path = [];
  let k = key(best.x, best.y);
  while (k) {
    const [x, y] = k.split(",").map(Number);
    path.unshift({x, y, h: heightAt(x, y)});
    k = prev.get(k);
  }
  return {outlet: best, path, dist: [...dist.entries()].map(([k, cost]) => {
    const [x, y] = k.split(",").map(Number);
    return {x, y, h: heightAt(x, y), passLevel: cost};
  })};
}

// 在给定水面高度 H 下，与洼底同属一片连通水体的桩（桩顶 <= H 即被没过）。
export function wettedAt(level) {
  const seen = new Set();
  const stack = [[BASIN.x, BASIN.y]];
  while (stack.length) {
    const [x, y] = stack.pop();
    const k = key(x, y);
    if (seen.has(k)) continue;
    if (heightAt(x, y) > level) continue;
    seen.add(k);
    for (const n of neighbors(x, y)) stack.push(n);
  }
  return POSTS.filter(p => seen.has(key(p.x, p.y)));
}

// 完整结论（与布景单逐项对应）。
export function analyze() {
  const {outlet, path, dist} = minimaxExit();

  // 连片水位：洼底与 (2,1) 两根桩连成一片所需的最低水面
  // = max(1, 3) = 3（恰好没过 2、1 桩顶）。
  const connectLevel = Math.max(BASIN.h, CONNECT_POST.h);

  // 漫出水位 = 出口坎桩顶高度（minimax 结果应为 5，出口 (3,1)）。
  const spillLevel = outlet.cost;

  // 漫出那一刻各桩上的水深 = 水面 - 桩高（仅对被水体覆盖的桩有意义）。
  const depthsAtSpill = POSTS
    .filter(p => p.h <= spillLevel)
    .map(p => ({x: p.x, y: p.y, h: p.h, depth: spillLevel - p.h}));

  const depthOn = (x, y) => {
    const p = depthsAtSpill.find(d => d.x === x && d.y === y);
    return p ? p.depth : null;
  };

  const wettedAtConnect = wettedAt(connectLevel);
  const wettedAtSpill = wettedAt(spillLevel);

  return {
    grid: {cols: COLS, rows: ROWS, heights: HEIGHTS.slice()},
    posts: POSTS,
    basin: BASIN,
    connectPost: CONNECT_POST,
    lip: LIP,
    connectLevel,
    spillLevel,
    outlet,
    exitPath: path,
    minimax: dist,
    depthsAtSpill,
    depthBasin: depthOn(BASIN.x, BASIN.y),       // 4
    depthConnect: depthOn(CONNECT_POST.x, CONNECT_POST.y), // 2
    depthLip: depthOn(LIP.x, LIP.y),             // 0
    wettedAtConnect: wettedAtConnect.map(p => key(p.x, p.y)),
    wettedAtSpill: wettedAtSpill.map(p => key(p.x, p.y)),
    riseAfterConnect: spillLevel - connectLevel,  // 2
    rim9StaysDry: POSTS.filter(p => p.h === RIM_HEIGHT).map(p => key(p.x, p.y))
  };
}

// 单子四行（严格四行，数值与坐标均为整数）。
export function sheetLines(a = analyze()) {
  return [
    `洼底的桩：坐标 ${a.basin.x}、${a.basin.y}，桩高 ${a.basin.h}`,
    `连成一片时的水面：${a.connectLevel}（刚好没过 ${a.connectPost.x}、${a.connectPost.y} 桩顶，两根桩连成一片）`,
    `漫出时的水面：${a.spillLevel}；出口桩 ${a.outlet.x}、${a.outlet.y}（坎高 ${a.lip.h}）`,
    `两处水深：${a.basin.x}、${a.basin.y} 上水深 ${a.depthBasin}；${a.connectPost.x}、${a.connectPost.y} 上水深 ${a.depthConnect}`
  ];
}

// 自检： brief 中的硬性数字必须全部成立。
export function assertSpec(a = analyze()) {
  const fail = (msg) => { throw new Error(`spec check failed: ${msg}`); };
  if (HEIGHTS.length !== COLS * ROWS) fail("grid size");
  if (heightAt(1, 1) !== 1) fail("basin height");
  if (heightAt(2, 1) !== 3) fail("connect post height");
  if (heightAt(3, 1) !== 5) fail("lip height");
  const nines = POSTS.filter(p => p.h === 9);
  if (nines.length !== 9) fail(`expected 9 rim-9 posts, got ${nines.length}`);
  if (!POSTS.filter(p => p.h === 9).every(p => p.edge)) fail("all height-9 posts must be on the rim");
  if (a.connectLevel !== 3) fail(`connectLevel=${a.connectLevel}`);
  if (a.spillLevel !== 5) fail(`spillLevel=${a.spillLevel}`);
  if (a.outlet.x !== 3 || a.outlet.y !== 1) fail(`outlet=${a.outlet.x},${a.outlet.y}`);
  if (a.depthBasin !== 4) fail(`depthBasin=${a.depthBasin}`);
  if (a.depthConnect !== 2) fail(`depthConnect=${a.depthConnect}`);
  if (a.depthLip !== 0) fail(`depthLip=${a.depthLip}`);
  if (a.riseAfterConnect !== 2) fail("rise 3->5 must be 2");
  if (a.wettedAtConnect.join("|") !== "1,1|2,1") fail(`wetted@3=${a.wettedAtConnect}`);
  if (a.wettedAtSpill.join("|") !== "1,1|2,1|3,1") fail(`wetted@5=${a.wettedAtSpill}`);
  return true;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = analyze();
  assertSpec(a);
  console.log(sheetLines(a).join("\n"));
  console.log("\nexit path:", a.exitPath.map(p => `(${p.x},${p.y})=${p.h}`).join(" -> "));
  console.log("depths@5:", a.depthsAtSpill.map(d => `(${d.x},${d.y}):${d.depth}`).join("  "));
}
