import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3, DataUtils, HalfFloatType, EquirectangularReflectionMapping } from "three";
import { radianceMap } from "../pagina/radiance.js";
import { renderBudget } from "../pagina/rendering.js";

test("the panoramic light is deterministic linear HDR with a directional, unclipped solar disc", () => {
  const dir = new Vector3(-10,14,8).normalize();
  const image = radianceMap("studio","explore",dir);
  const { data,width,height } = image.image;
  assert.equal(image.type,HalfFloatType);
  assert.equal(image.mapping,EquirectangularReflectionMapping);
  assert.equal(width,2*height);
  const same = radianceMap("studio","explore",dir);
  const other = radianceMap("orbital","flight",dir);
  assert.deepEqual(data,same.image.data);
  assert.notDeepEqual(data,other.image.data);
  let peak = 0, at = 0;
  for (let i=0;i<data.length;i++) {
    const v=DataUtils.fromHalfFloat(data[i]);
    assert.ok(v>=0 && Number.isFinite(v));
    if (v>peak) { peak=v; at=Math.floor(i/4); }
  }
  assert.ok(peak>20);
  const a=((at%width+.5)/width-.5)*Math.PI*2;
  const b=((Math.floor(at/width)+.5)/height-.5)*Math.PI;
  assert.ok(new Vector3(Math.cos(b)*Math.cos(a),Math.sin(b),Math.cos(b)*Math.sin(a)).dot(dir)>.999);
  for (const map of [image,same,other]) map.dispose();
});

test("screen buffers have a ceiling, including at high DPR and on software WebGL", () => {
  const phone = { preference:"auto",software:false,light:true,pixels:390*524,floating:true,map:false };
  assert.ok(renderBudget(phone).temporalAA);
  for (const options of [{floating:false},{preference:"economy"},{pixels:8192*4320}]) {
    const budget = renderBudget({...phone,...options});
    assert.ok(!budget.post && !budget.temporalAA);
  }
  assert.equal(renderBudget({...phone,software:true}).temporalAA,false);
  assert.ok(renderBudget({...phone,software:true,preference:"detail"}).temporalAA);
  assert.equal(renderBudget({...phone,light:false,pixels:4100000}).temporalAA,false);
  assert.equal(renderBudget({...phone,preference:"economy"}).shadowSize,0);
});
