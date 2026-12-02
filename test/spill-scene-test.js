import assert from "node:assert";
import {it} from "vitest";
import {contours} from "d3-contour";
import {
  HEIGHTS,
  COLS,
  ROWS,
  analyze,
  assertSpec,
  sheetLines,
  heightAt
} from "../scene/spill-analysis.mjs";

// 场景：台子四列三行。四周一圈桩高 9；例外 (1,1)=1 洼底、(2,1)=3、(3,1)=5 右沿坎。
it("encodes the specified 4x3 stage height set", () => {
  assert.equal(COLS, 4);
  assert.equal(ROWS, 3);
  assert.deepStrictEqual(HEIGHTS, [
    9, 9, 9, 9,
    9, 1, 3, 5,
    9, 9, 9, 9
  ]);
  assert.equal(heightAt(1, 1), 1);
  assert.equal(heightAt(2, 1), 3);
  assert.equal(heightAt(3, 1), 5);
  assert.equal(HEIGHTS.filter(h => h === 9).length, 9);
});

it("computes connection level 3, spill level 5 at outlet (3,1), and depths 4 / 2 / 0", () => {
  const a = analyze();
  assertSpec(a);

  assert.equal(a.connectLevel, 3);
  assert.equal(a.spillLevel, 5);
  assert.deepStrictEqual(a.outlet, {x: 3, y: 1, h: 5, cost: 5});
  assert.deepStrictEqual(a.exitPath.map(p => `${p.x},${p.y}`), ["1,1", "2,1", "3,1"]);

  assert.equal(a.depthBasin, 4);
  assert.equal(a.depthConnect, 2);
  assert.equal(a.depthLip, 0);
  assert.equal(a.riseAfterConnect, 2);

  assert.deepStrictEqual(a.wettedAtConnect, ["1,1", "2,1"]);
  assert.deepStrictEqual(a.wettedAtSpill, ["1,1", "2,1", "3,1"]);
  assert.deepStrictEqual(a.rim9StaysDry.sort(), [
    "0,0", "0,1", "0,2", "1,0", "1,2", "2,0", "2,2", "3,0", "3,2"
  ]);
});

it("writes the four-line sheet with the exact readings", () => {
  const lines = sheetLines();
  assert.equal(lines.length, 4);
  assert.match(lines[0], /坐标 1、1，桩高 1/);
  assert.match(lines[1], /水面：3/);
  assert.match(lines[1], /2、1/);
  assert.match(lines[2], /水面：5；出口桩 3、1/);
  assert.match(lines[3], /1、1 上水深 4/);
  assert.match(lines[3], /2、1 上水深 2/);
});

it("d3-contour rings line up with the story levels: 3 touches (2,1), 5 reaches (3,1), 4 stays between", () => {
  const findInnerRing = (value) => {
    const cs = contours().size([4, 3]).thresholds([value]).smooth(true)(HEIGHTS);
    const rings = cs[0].coordinates.flatMap(poly => poly);
    return rings.find(r => {
      const xs = r.map(p => p[0]);
      const ys = r.map(p => p[1]);
      return Math.max(...xs) - Math.min(...xs) < 3.6 && Math.max(...ys) - Math.min(...ys) < 2.6;
    });
  };

  // 桩 (x,y) 在库环坐标中位于 (x + 0.5, y + 0.5)。
  const r3 = findInnerRing(3);
  assert.ok(r3.some(p => Math.abs(p[0] - 2.5) < 1e-9 && Math.abs(p[1] - 1.5) < 1e-9),
    "threshold-3 ring touches the (2,1) post top at ring coordinate (2.5,1.5)");

  const r5 = findInnerRing(5);
  assert.ok(r5.some(p => Math.abs(p[0] - 3.5) < 1e-9 && Math.abs(p[1] - 1.5) < 1e-9),
    "threshold-5 ring reaches the (3,1) lip at ring coordinate (3.5,1.5)");

  const r4 = findInnerRing(4);
  const maxX = Math.max(...r4.map(p => p[0]));
  assert.ok(maxX >= 3, "threshold-4 wash extends across the corridor past (2,1)");
  assert.ok(maxX < 3.5, "threshold-4 wash does not reach the (3,1) flag post");
});
