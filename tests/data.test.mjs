import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync(new URL('../data/'+name,import.meta.url)));
const d=read('dwrap.json'),g=read('world-simplified.geojson'),ids=new Map(d.countries.map(c=>[c.id,c]));
const fields=d.fields.map(f=>f.key);
test('coverage and source fingerprint match the reviewed dataset',()=>{
 assert.equal(d.summary.sourceSha256,'87187d76e14346fda546b6e12a60727f0f0728060c03f9aca98681585a3f3b69');
 assert.equal(d.summary.rawRows,11628);assert.equal(d.summary.excludedBenchmarkRows,144);
 assert.equal(d.summary.countryYearRows,11484);assert.equal(d.summary.historicalEntities,205);
 assert.equal(d.countries.length,198);assert.equal(ids.size,198);
 assert.ok(!ids.has(998)&&!ids.has(999));
});
test('every unique country pair retains exact field gaps and eligibility',()=>{
 assert.equal(d.pairs.length,198*197/2);const seen=new Set();
 for(const p of d.pairs){
  assert.notEqual(p.a,p.b);const key=[p.a,p.b].sort((a,b)=>a-b).join('-');assert.ok(!seen.has(key));seen.add(key);
  const a=ids.get(p.a),b=ids.get(p.b);assert.equal(p.overallGap,Math.abs(a.total-b.total));
  assert.equal(p.largestGap,Math.max(...fields.map(f=>Math.abs(a.scores[f]-b.scores[f]))));
  assert.equal(p.largestGap,Math.abs(a.scores[p.largestField]-b.scores[p.largestField]));
 }
 assert.equal(d.pairs.filter(p=>p.overallGap<=.005).length,405);
});
test('all 198 current entities have ordered histories matching their 2022 scores',()=>{
 assert.equal(Object.keys(d.histories).length,198);
 for(const c of d.countries){
  const h=d.histories[c.id];assert.ok(h?.length);assert.equal(new Set(h.map(r=>r.year)).size,h.length);
  h.forEach((r,i)=>{if(i)assert.ok(r.year>h[i-1].year);for(const f of ['total',...fields])assert.ok(r[f]>=0&&r[f]<=1);});
  const last=h.find(r=>r.year===2022);assert.equal(last.total,c.total);
  for(const f of fields)assert.equal(last[f],c.scores[f]);
 }
 assert.ok(!d.histories[d.countries.find(c=>c.name==='Azerbaijan').id].some(r=>r.year===1951));
});
test('map coverage counts matching shapes and historical values agree with timelines',()=>{
 const shapes=new Set(g.features.map(f=>f.properties.name));const names=new Map(d.countries.map(c=>[c.name,c.id]));
 let rows=0;
 for(const [year,series] of Object.entries(d.map.years)){
  assert.equal(series.length,d.map.coverage[year].mapped);rows+=d.map.coverage[year].total;
  assert.equal(new Set(series.map(r=>r[0])).size,series.length);
  for(const r of series){assert.ok(shapes.has(r[0]));const id=names.get(r[1]);if(id===undefined)continue;
   const h=d.histories[id].find(h=>h.year===Number(year));assert.ok(h);
   assert.deepEqual(r.slice(2),['total',...fields].map(f=>h[f]));
  }
 }
 assert.equal(rows,11484);assert.equal(d.map.coverage['2022'].mapped,197);
});
test('featured case retains the reviewed scores and codes',()=>{
 const p=d.focus.pair;assert.equal(ids.get(p.a).name,'Finland');assert.equal(ids.get(p.b).name,'Namibia');
 assert.equal(p.largestField,'movement');assert.equal(p.overallGap,0.0014437487593617626);assert.equal(p.largestGap,0.5272429793279994);
 assert.equal(ids.get(p.a).movementCodes.move,2);assert.equal(ids.get(p.b).movementCodes.move,0);
 assert.equal(ids.get(p.a).movementCodes.camp,1);assert.equal(ids.get(p.b).movementCodes.camp,1);
});
