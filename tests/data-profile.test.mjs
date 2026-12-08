import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DEFAULTS} from '../public/analytics.mjs';
import {distribution,dataProfile} from '../public/data-profile.mjs';
const data=JSON.parse(fs.readFileSync(new URL('./fixtures/foundation.json',import.meta.url)));
test('profile reconciles to frozen portfolio and correctly weights fares',()=>{
  const p=dataProfile(data,DEFAULTS);
  assert.equal(p.fares.n,375);assert.equal(p.fares.median,1960);assert.equal(p.fares.mean,777930/375);
  assert.equal(p.remaining.n,48);assert.equal(p.remaining.mean,393/48);
  assert.equal(p.routes.reduce((n,r)=>n+r.remaining,0),393);
  assert.equal(p.channels.reduce((n,r)=>n+r.count,0),375);
});
test('JFK-LAX profile follows departure cutoff and all-channel inventory',()=>{
  const p=dataProfile(data,{...DEFAULTS,route:'JFK-LAX',to:'2026-11-25',channel:'Direct'});
  assert.equal(p.fares.n,49);assert.equal(p.fares.mean,91200/49);assert.equal(p.fares.median,1860);
  assert.equal(p.remaining.mean,31/5);assert.equal(p.routes.length,1);
  assert.deepEqual(p.departureDates,{from:'2026-11-12',to:'2026-11-24'});
});
test('empty populations stay unavailable and population spread handles singletons',()=>{
  const p=dataProfile(data,{...DEFAULTS,from:'2027-01-01',to:'2027-01-02'});
  assert.equal(p.fares.mean,null);assert.equal(p.remaining.median,null);assert.equal(p.departureDates,null);
  assert.deepEqual(distribution([8]),{n:1,min:8,median:8,mean:8,max:8,sd:0});
  assert.equal(distribution([2,4,4,4,5,5,7,9]).sd,2);
});
