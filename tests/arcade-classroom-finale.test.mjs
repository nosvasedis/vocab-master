import test from "node:test";
import assert from "node:assert/strict";
import { spellGuide, nextFree } from "../desktop/renderer/arcade/games/board.js";

test("Word Board spelling hints anchor a word without leaking the whole answer", () => {
  assert.deepEqual(spellGuide("ice-cream", 0), ["","","","-","","","","",""]);
  assert.deepEqual(spellGuide("ice-cream", 2), ["i","","","-","","r","","",""]);
  assert.deepEqual(spellGuide("no", 4), ["n",""]);
  assert.deepEqual(spellGuide("a", 9), [""]);
  assert.equal(spellGuide("living room", 2)[6], " ");
});

test("arrow navigation skips played tiles, crosses empty rows/columns, and can reach every available choice", () => {
  const b = [[true,null,true], [true,true,true], [null,true,null]];
  assert.deepEqual(nextFree(b, {r:0,c:1},0,1), {r:2,c:0});
  assert.deepEqual(nextFree(b, {r:2,c:0},0,-1), {r:0,c:1});
  for (const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    let sel={r:0,c:1};
    const seen=new Set();
    for(let i=0;i<3;i++){ sel=nextFree(b,sel,dr,dc); seen.add(sel.r+":"+sel.c); }
    assert.equal(seen.size,3);
  }
  assert.deepEqual(nextFree([[true]], {r:0,c:0},1,0),{r:0,c:0});
});
