import {metrics} from './analytics.mjs';

export function distribution(values){
  const xs=values.filter(Number.isFinite).sort((a,b)=>a-b),n=xs.length;
  if(!n)return {n:0,min:null,median:null,mean:null,max:null,sd:null};
  const mean=xs.reduce((a,b)=>a+b,0)/n;
  return {n,min:xs[0],median:n%2?xs[(n-1)/2]:(xs[n/2-1]+xs[n/2])/2,mean,max:xs[n-1],sd:Math.sqrt(xs.reduce((a,b)=>a+(b-mean)**2,0)/n)};
}

export function dataProfile(data,state){
  const m=metrics(data,state),ids=new Set(m.flights.map(f=>f.id));
  const dates=rows=>rows.length?{from:[...rows].sort()[0],to:[...rows].sort().at(-1)}:null;
  return {metrics:m,fares:distribution(m.allBookings.map(b=>b.fare)),
    remaining:distribution(m.snapshots.map(s=>data.flights.find(f=>f.id===s.flightId).mintCapacity-s.booked)),
    bookingDates:dates(m.allBookings.map(b=>b.bookingDate)),departureDates:dates(m.flights.map(f=>f.departure)),
    snapshotRows:data.snapshots.filter(s=>ids.has(s.flightId)&&s.snapshotDate<=state.asof).length,
    routes:data.routes.filter(r=>m.flights.some(f=>f.routeId===r.id)).map(r=>{
      const fs=m.flights.filter(f=>f.routeId===r.id),fids=new Set(fs.map(f=>f.id)),bs=m.allBookings.filter(b=>fids.has(b.flightId));
      const capacity=fs.reduce((a,f)=>a+f.mintCapacity,0);
      return {id:r.id,departures:fs.length,bookings:bs.length,capacity,remaining:capacity-bs.length,average:bs.length?bs.reduce((a,b)=>a+b.fare,0)/bs.length:null};
    }),channels:['Direct','Travel partner'].map(source=>({source,count:m.allBookings.filter(b=>b.source===source).length}))};
}
