import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {seatInventory,seatOutlook,seatDetails,seatMapPanel} from '../public/seat-map.mjs';
import {createWorlds,evaluate} from '../public/model.mjs';
const data=JSON.parse(fs.readFileSync(new URL('./fixtures/foundation.json',import.meta.url)));
test('seat assignments reconcile every flight to the frozen booking facts and fares',()=>{
  let booked=0,revenue=0;
  for(const f of data.flights){const seats=seatInventory(data,f,data.meta.asOf),bs=seats.filter(s=>s.booking);
    assert.equal(seats.length,f.mintCapacity);assert.equal(new Set(seats.map(s=>s.id)).size,f.mintCapacity);
    assert.equal(bs.length,f.mintBooked);assert.equal(bs.reduce((n,s)=>n+s.booking.fare,0),f.bookedRevenue);
    booked+=bs.length;revenue+=bs.reduce((n,s)=>n+s.booking.fare,0);
  }assert.equal(booked,375);assert.equal(revenue,777930);
});
test('historical seat status never exposes a later booking and assignments remain stable',()=>{
  for(const f of data.flights){
    const early=seatInventory(data,f,'2026-10-20'),late=seatInventory(data,f,data.meta.asOf);
    for(const s of early){const future=late.find(l=>l.id===s.id);
      if(s.booking){assert.ok(s.booking.bookingDate<='2026-10-20');assert.equal(s.booking.id,future.booking.id);}
      else{assert.equal(s.history.length,0);assert.equal(s.booking,null);}
    }
    const source=data.bookings.filter(b=>b.flightId===f.id&&b.bookingDate<='2026-10-20');
    assert.equal(early.filter(s=>s.booking).length,source.length);
  }
  assert.throws(()=>seatInventory(data,data.flights[0],'2027-01-01'));
});
test('available-seat outlook conserves modeled outcomes and does not pretend seat preference data',()=>{
  const f=data.flights[0],r=evaluate(f,createWorlds(f),{price:450,protect:3,cannibalization:.15});
  const p=seatOutlook(f,r);assert.ok(Math.abs(p.fullFare+p.upgrade+p.empty-1)<1e-12);
  const s=seatInventory(data,f,data.meta.asOf).find(s=>!s.booking);
  assert.match(seatDetails(s,f,data.meta.asOf,p),/Every available seat has the same outlook/);
  assert.equal(seatOutlook({...f,mintBooked:f.mintCapacity},r),null);
});
test('seat markup offers keyboard buttons, status text and escaped booking values',()=>{
  const f=data.flights[0],html=seatMapPanel(data,f,data.meta.asOf);
  assert.equal((html.match(/data-seat="/g)||[]).length,16);assert.match(html,/aria-controls="seat-inspector"/);
  const s={id:'1A',status:'Booked',booking:{id:'<img>',bookingDate:'2026-10-20',fare:900,source:'<svg>'}};
  const detail=seatDetails(s,f,data.meta.asOf,null);assert.ok(!detail.includes('<img>'));assert.match(detail,/&lt;img&gt;/);
});
