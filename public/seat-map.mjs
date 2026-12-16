import {rng,SEED} from './model.mjs';

// Illustrative assignments only. Allocation is fixed across observation dates.
// Hashing booking IDs avoids deriving the assignment from a future booking date.
const hash=text=>[...text].reduce((h,c)=>(Math.imul(h,31)+c.charCodeAt(0))|0,SEED);
export function seatInventory(data,flight,asof){
  if(asof>data.meta.asOf)throw new Error('Seat history cannot extend beyond the frozen source.');
  const bookings=data.bookings.filter(b=>b.flightId===flight.id).sort((a,b)=>a.id.localeCompare(b.id));
  if(bookings.length>flight.mintCapacity)throw new Error('Seat assignments exceed capacity.');
  const positions=Array.from({length:flight.mintCapacity},(_,i)=>i);
  const random=rng(hash(flight.id));
  for(let i=positions.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[positions[i],positions[j]]=[positions[j],positions[i]];}
  const assigned=new Map(bookings.map((b,i)=>[positions[i],b]));
  return Array.from({length:flight.mintCapacity},(_,i)=>{
    const candidate=assigned.get(i),booking=candidate?.bookingDate<=asof?{...candidate}:null;
    return {id:`${Math.floor(i/4)+1}${['A','C','D','F'][i%4]}`,row:Math.floor(i/4)+1,
      status:booking?'Booked':'Available',booking,
      history:booking?[{date:booking.bookingDate,status:'Booked',bookingId:booking.id,fare:booking.fare}]:[]};
  });
}

// Exchangeable available seats: no seat-preference or seat-specific training data.
export function seatOutlook(flight,result){
  const remaining=flight.mintCapacity-flight.mintBooked;
  if(!remaining)return null;
  const mean=key=>result.results.reduce((n,r)=>n+r[key],0)/result.results.length;
  return {fullFare:mean('premiumSales')/remaining,upgrade:mean('upgradeSales')/remaining,
    empty:mean('empty')/remaining,scenarios:result.results.length};
}

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd=value=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(value);
const pct=value=>`${(100*value).toFixed(1)}%`;
export function seatDetails(seat,flight,asof,outlook){
  return `<h3>Seat ${esc(seat.id)} · ${seat.status}</h3><p>${esc(flight.id)} · ${esc(flight.routeId)} · Departs ${esc(flight.departure)} at ${esc(flight.departureTime)} local</p><dl class="seat-facts"><div><dt>Status on ${esc(asof)}</dt><dd>${seat.status}</dd></div>${seat.booking?`<div><dt>Generated booking</dt><dd>${esc(seat.booking.id)}</dd></div><div><dt>Booked on</dt><dd>${esc(seat.booking.bookingDate)}</dd></div><div><dt>Mint ticket fare</dt><dd>${usd(seat.booking.fare)} · ${esc(seat.booking.source)}</dd></div>`:''}</dl><h4>History through this date</h4><p>${seat.booking?`${esc(seat.booking.bookingDate)}: available → booked. One synthetic Mint ticket; no changes or cancellations are modeled.`:'No booking recorded for this illustrative seat through the selected date. Later source records are hidden.'}</p><h4>Scenario outlook for departure</h4>${seat.booking?'<p>Already booked at the cutoff. No future sale is modeled for this seat; cancellations are outside the model.</p>':outlook?`<p>Under the controls below: <strong>${pct(outlook.fullFare)}</strong> full Mint ticket, <strong>${pct(outlook.upgrade)}</strong> paid upgrade, <strong>${pct(outlook.empty)}</strong> remains empty.</p><p>These shares divide expected future sales across all available seats equally (${outlook.scenarios} seeded scenarios). Every available seat has the same outlook. No seat preferences or booking-day prediction are modeled.</p>`:'<p>Outlook unavailable at this historical cutoff. Select 2026-11-10 for the scenario assumptions; future bookings are not used to fill the gap.</p>'}`;
}
export function seatMapPanel(data,flight,asof){
  const seats=seatInventory(data,flight,asof),booked=seats.filter(s=>s.booking).length;
  return `<section class="panel interactive-seats" data-seat-flight="${esc(flight.id)}"><h2>Mint seat map</h2><p class="panel-subtitle">${booked} booked · ${seats.length-booked} available · status on ${esc(asof)} · all channels</p><p>Hover, focus or select a seat to inspect it. Use Tab and Enter on a keyboard, or tap on a phone.</p><div class="seat-map-body"><div><div class="cabin-direction">Front of illustrative cabin ↑</div><div class="mint-cabin" role="group" aria-label="Illustrative Mint seats">${seats.map((s,i)=>`${i%4===2?'<span class="cabin-aisle" aria-hidden="true"></span>':''}<button type="button" class="mint-seat ${s.booking?'is-booked':'is-available'}" data-seat="${s.id}" aria-pressed="false" aria-controls="seat-inspector" aria-label="Seat ${s.id}, ${s.status}" title="${s.id} · ${s.status}${s.booking?' · '+s.booking.bookingDate+' · '+usd(s.booking.fare):''}"><strong>${s.id}</strong><small>${s.booking?'Booked':'Available'}</small></button>`).join('')}</div><p class="panel-footnote">Fixed 16-seat teaching layout. Seat labels and assignments are synthesized in the browser from booking IDs; they are not actual JetBlue seat records or an aircraft layout.</p></div><div id="seat-inspector" class="seat-inspector" role="region" aria-label="Seat information"><h3>Select a seat</h3><p>Its booking history and scenario outlook will appear here. Selecting a seat does not reserve it or change the source data.</p></div></div></section>`;
}
