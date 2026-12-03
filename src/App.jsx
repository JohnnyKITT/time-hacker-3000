import React, { useEffect, useMemo, useRef, useState } from "react";

/* ===================================================================
   Time Hacker 3000 — long-press reorder + neon/classic theming
   - Only "Remove" stops event propagation (Edit is normal)
   - Theme toggle at bottom (neon ↔ classic) by toggling html.theme-neon
   - Neon title styling via .th-title (classic uses normal heading)
   - Dark, themed controls for add/search/edit (controls-panel)
   - Reordering: long-press to arm, drag to insertion line, release to drop
   - Right-edge scrubber, pinch-to-zoom (time grows more than label)
   - IP-based local; Open-Meteo daily hi/low; 7/19 sunrise fallback
   =================================================================== */

/* ---------- presets ---------- */
const ZONES = [
  "UTC","America/Los_Angeles","America/Denver","America/Chicago","America/New_York",
  "America/Phoenix","America/Sao_Paulo","Europe/London","Europe/Paris","Europe/Berlin",
  "Europe/Moscow","Africa/Johannesburg","Asia/Dubai","Asia/Kolkata","Asia/Bangkok",
  "Asia/Hong_Kong","Asia/Tokyo","Australia/Sydney","Pacific/Auckland",
];

const TOP_ZONES = [
  "America/New_York","America/Los_Angeles","America/Chicago","Europe/London","Europe/Paris",
  "Europe/Berlin","Asia/Tokyo","Australia/Sydney","UTC","Asia/Dubai",
];

/* Representative coords + fallback labels */
const ZONE_GEO = {
  UTC:{lat:51.48,lon:-0.0,label:"UTC"},
  "America/Los_Angeles":{lat:34.05,lon:-118.24,label:"Los Angeles"},
  "America/Denver":{lat:39.74,lon:-104.99,label:"Denver"},
  "America/Chicago":{lat:41.88,lon:-87.63,label:"Chicago"},
  "America/New_York":{lat:40.71,lon:-74.01,label:"New York"},
  "America/Phoenix":{lat:33.45,lon:-112.07,label:"Phoenix"},
  "America/Sao_Paulo":{lat:-23.55,lon:-46.63,label:"São Paulo"},
  "Europe/London":{lat:51.51,lon:-0.13,label:"London"},
  "Europe/Paris":{lat:48.86,lon:2.35,label:"Paris"},
  "Europe/Berlin":{lat:52.52,lon:13.40,label:"Berlin"},
  "Europe/Moscow":{lat:55.76,lon:37.62,label:"Moscow"},
  "Africa/Johannesburg":{lat:-26.20,lon:28.04,label:"Johannesburg"},
  "Asia/Dubai":{lat:25.20,lon:55.27,label:"Dubai"},
  "Asia/Kolkata":{lat:22.57,lon:88.36,label:"Kolkata"},
  "Asia/Bangkok":{lat:13.76,lon:100.50,label:"Bangkok"},
  "Asia/Hong_Kong":{lat:22.32,lon:114.17,label:"Hong Kong"},
  "Asia/Tokyo":{lat:35.68,lon:139.76,label:"Tokyo"},
  "Australia/Sydney":{lat:-33.87,lon:151.21,label:"Sydney"},
  "Pacific/Auckland":{lat:-36.85,lon:174.76,label:"Auckland"},
};

/* ---------- formatting + sun helpers ---------- */
function fmtTime(d, timeZone){
  const opts={hour:"2-digit",minute:"2-digit",hour12:true,timeZone};
  const time=new Intl.DateTimeFormat(undefined,opts).format(d);
  return {time};
}
function dayOfYearInZone(atDate, timeZone){
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"})
    .formatToParts(atDate).reduce((a,p)=>({...a,[p.type]:p.value}),{});
  const y=+parts.year,m=+parts.month-1,d=+parts.day;
  return Math.floor((Date.UTC(y,m,d)-Date.UTC(y,0,1))/86400000)+1;
}
function localHourInZone(atDate, timeZone){
  const parts=new Intl.DateTimeFormat("en-US",{timeZone,hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false})
    .formatToParts(atDate).reduce((a,p)=>({...a,[p.type]:p.value}),{});
  const h=+(parts.hour||0),mi=+(parts.minute||0),se=+(parts.second||0);
  return h+mi/60+se/3600;
}
function approxSunriseSunsetLocalHours(atDate, lat, timeZone){
  try{
    const N=dayOfYearInZone(atDate,timeZone);
    const decl=(23.44*Math.PI*Math.sin((2*Math.PI*(284+N))/365))/180;
    const phi=(lat*Math.PI)/180;
    const cosH=-Math.tan(phi)*Math.tan(decl);
    if(!isFinite(cosH)) throw 0;
    const H=Math.acos(Math.max(-1,Math.min(1,cosH)));
    const daylight=(2*H*180)/Math.PI/15;
    const sunrise=12-daylight/2, sunset=12+daylight/2;
    if(!isFinite(sunrise)||!isFinite(sunset)||sunset-sunrise<6) throw 0;
    return {sunriseHour:sunrise,sunsetHour:sunset};
  }catch{return {sunriseHour:7,sunsetHour:19};}
}
function isDayInZone(atDate,timeZone,latIfAny){
  const geo=ZONE_GEO[timeZone]||null;
  const lat=latIfAny??geo?.lat??null;
  const h=localHourInZone(atDate,timeZone);
  if(lat==null) return h>=7&&h<19;
  const {sunriseHour,sunsetHour}=approxSunriseSunsetLocalHours(atDate,lat,timeZone);
  return h>=sunriseHour&&h<sunsetHour;
}

/* ---------- persistence ---------- */
const itemsKey="timeScrubber.items";
const unitKey="timeScrubber.unit";
const localKey="timeScrubber.local";

const DEFAULT_ZONES = [
  { kind:"tz", id:"tz:America/Los_Angeles", tz:"America/Los_Angeles", label:"Los Angeles", lat:34.05, lon:-118.24 },
  { kind:"tz", id:"tz:America/Denver",      tz:"America/Denver",      label:"Denver",     lat:39.74, lon:-104.99 },
  { kind:"tz", id:"tz:America/Chicago",     tz:"America/Chicago",     label:"Chicago",    lat:41.88, lon:-87.63 },
  { kind:"tz", id:"tz:America/New_York",    tz:"America/New_York",    label:"New York",   lat:40.71, lon:-74.01 },
];

const loadItems=()=>{ try{ return JSON.parse(localStorage.getItem(itemsKey)||"[]"); } catch { return []; } };
const saveItems=(z)=>{ try{ localStorage.setItem(itemsKey, JSON.stringify(z)); } catch {} };
const loadUnit =()=>{ try{ return localStorage.getItem(unitKey)||"F"; } catch { return "F"; } };
const saveUnit =(u)=>{ try{ localStorage.setItem(unitKey, u); } catch {} };
const loadLocal=()=>{ try{ return JSON.parse(localStorage.getItem(localKey)||"null"); } catch { return null; } };
const saveLocal=(v)=>{ try{ localStorage.setItem(localKey, JSON.stringify(v)); } catch {} };

/* ---------- weather (Open-Meteo) ---------- */
const wxCache=new Map();
async function fetchDailyHiLo({lat,lon,tz}){
  const key=`${lat.toFixed(3)},${lon.toFixed(3)},${tz}`;
  const cached=wxCache.get(key);
  if(cached&&Date.now()-cached.t<30*60*1000) return cached.v;
  const url=`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min&timezone=${encodeURIComponent(tz)}&forecast_days=1`;
  const r=await fetch(url);
  if(!r.ok) throw new Error("weather");
  const j=await r.json();
  const max=j?.daily?.temperature_2m_max?.[0];
  const min=j?.daily?.temperature_2m_min?.[0];
  const v=(Number.isFinite(max)&&Number.isFinite(min))?{max,min}:null; // °C
  wxCache.set(key,{t:Date.now(),v}); return v;
}
function useDailyHiLo(lat,lon,tz){
  const [data,setData]=useState(null);
  useEffect(()=>{
    let alive=true;
    if(lat==null||lon==null||!tz){setData(null);return;}
    fetchDailyHiLo({lat,lon,tz}).then(v=>{ if(alive) setData(v); }).catch(()=>{ if(alive) setData(null); });
    return ()=>{alive=false;};
  },[lat,lon,tz]);
  return data;
}

/* ---------- city search (Open-Meteo forward geocode) ---------- */
async function geocodeCity(q){
  const url=`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=en&format=json`;
  const r=await fetch(url);
  if(!r.ok) throw new Error("geocode");
  const j=await r.json();
  return (j?.results||[]).map(it=>({
    kind:"city",
    id:`city:${it.id}`,
    label:`${it.name}${it.admin1?", "+it.admin1:""}${it.country?", "+it.country:""}`,
    tz:it.timezone||"UTC",
    lat:it.latitude, lon:it.longitude,
  }));
}

/* ---------- IP geolocation (CORS-friendly) ---------- */
async function ipGeoLookup(){
  const url="https://ipwho.is/?fields=success,latitude,longitude,city,region,country,timezone";
  const r=await fetch(url);
  if(!r.ok) throw new Error("ipgeo");
  const j=await r.json();
  if(!j?.success) throw new Error("ipgeo-failed");
  const tz=j?.timezone?.id || "UTC";
  const parts=[j.city,j.region,j.country].filter(Boolean);
  const label=parts.length?parts[0]:labelFromTz(tz);
  return { tz, lat:j.latitude, lon:j.longitude, label };
}

/* ---------- utils ---------- */
const c2f = (c)=>c*9/5+32;
function labelFromTz(tz){ const part=(tz||"").split("/").pop()||tz||"Local"; return part.replace(/_/g," "); }

/* ---------- ZoneRow ---------- */
function ZoneRow({ item, dateObj, isLocal=false, unit, onEdit, scale=1, onRemove }){
  const { tz, label, lat, lon } = item;
  const { time } = fmtTime(dateObj, tz);
  const day = isDayInZone(dateObj, tz, lat);
  const wx = useDailyHiLo(lat, lon, tz); // °C

  const toUnit = v => unit==="F" ? Math.round(c2f(v)) : Math.round(v);
  const hi = wx ? toUnit(wx.max) : null;
  const lo = wx ? toUnit(wx.min) : null;

  // Smooth size mapping (time grows, name shrinks; temp hides when large)
  const baseTimePx = 28;
  const timePx     = Math.min(110, Math.max(22, baseTimePx * scale));
  const baseNamePx = 24;
  const namePx     = Math.max(12, Math.round(baseNamePx * (1 - 0.45*(scale-1))));
  const showTemp   = timePx < 70;

  return (
    <div className={`group relative card ${day ? "card-day" : "card-night"} p-5 shadow transition-colors duration-300 ${isLocal?"ring-1":""}`}>
      <div className="flex items-center gap-3 min-w-0">
        <div className="min-w-0 flex-1">
          <div className="font-semibold tracking-tight leading-tight" style={{ fontSize: `${namePx}px`, lineHeight: 1.1 }}>
            {label}
          </div>
          {showTemp && wx && (
            <div className="mt-1 card-subtle" style={{ fontSize: "13px" }}>
              H: {hi}° · L: {lo}° <span className="text-[10px] opacity-70">{unit}</span>
            </div>
          )}
        </div>

        <div className="ml-auto tabular-nums tracking-tight font-semibold" style={{ fontSize: `${timePx}px`, lineHeight: 1 }}>
          {time}
        </div>
      </div>

      {isLocal ? (
        <button
          type="button"
          // Edit NO LONGER stops propagation (per your ask: only Remove needs it)
          onClick={()=> onEdit?.()}
          className="absolute -right-2 -top-2 rounded-xl border px-2 py-1 text-xs shadow transition
                     border-zinc-300 bg-white/90 text-zinc-800
                     dark:border-zinc-600 dark:bg-zinc-900/90 dark:text-zinc-100"
        >
          Edit
        </button>
      ) : (
        <button
          type="button"
          // Only REMOVE prevents the long-press drag from hijacking the tap
          onPointerDown={(e)=>e.stopPropagation()}
          onTouchStart={(e)=>e.stopPropagation()}
          onMouseDown={(e)=>e.stopPropagation()}
          onClick={(e)=>{ e.stopPropagation(); onRemove?.(); }}
          className="absolute -right-2 -top-2 rounded-xl border px-2 py-1 text-xs shadow transition
                     border-zinc-300 bg-white/90 text-zinc-800
                     dark:border-zinc-600 dark:bg-zinc-900/90 dark:text-zinc-100"
        >
          Remove
        </button>
      )}
    </div>
  );
}

/* ---------- EdgeScrubber ---------- */
function EdgeScrubber({ value, min = -720, max = 720, step = 5, onChange }){
  const trackRef=useRef(null);
  const [dragging,setDragging]=useState(false);

  const setFromClientY=(clientY)=>{
    const el=trackRef.current; if(!el) return;
    const rect=el.getBoundingClientRect();
    const y=Math.min(Math.max(clientY-rect.top,0),rect.height);
    const ratio=1-y/rect.height;
    const raw=min+ratio*(max-min);
    const snapped=Math.round(raw/step)*step;
    onChange?.(snapped);
  };

  useEffect(()=>{
    const el=trackRef.current; if(!el) return;

    const onPointerDown=(e)=>{ e.preventDefault(); setDragging(true); el.setPointerCapture?.(e.pointerId); setFromClientY(e.clientY); };
    const onPointerMove =(e)=>{ if(!dragging) return; e.preventDefault(); setFromClientY(e.clientY); };
    const onPointerUp   =(e)=>{ setDragging(false); try{ el.releasePointerCapture?.(e.pointerId); }catch{} };

    const onTouchStart=(e)=>{ e.preventDefault(); if(e.touches?.[0]) setFromClientY(e.touches[0].clientY); };
    const onTouchMove =(e)=>{ e.preventDefault(); if(e.touches?.[0]) setFromClientY(e.touches[0].clientY); };

    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", onPointerUp);
    el.addEventListener("pointercancel", onPointerUp);
    el.addEventListener("touchstart", onTouchStart, { passive:false });
    el.addEventListener("touchmove",  onTouchMove,  { passive:false });
    el.addEventListener("touchend",   onPointerUp,  { passive:true });

    return ()=>{
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", onPointerUp);
      el.removeEventListener("pointercancel", onPointerUp);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove",  onTouchMove);
      el.removeEventListener("touchend",   onPointerUp);
    };
  },[dragging,min,max,step,onChange]);

  const pct=((value-min)/(max-min))*100;

  return (
    <div className="fixed right-0 top-0 h-screen w-16 sm:w-20 pointer-events-auto select-none flex flex-col items-center justify-center">
      <div
        id="scrubber-track"
        ref={trackRef}
        className="scrubber-track relative h-[76vh] w-4 sm:w-5 touch-none overscroll-contain [touch-action:none]"
        role="slider"
        aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-label="Time scrubber"
      >
        <div
          className="scrubber-handle absolute left-1/2 -translate-x-1/2 w-6 sm:w-7 h-6 sm:h-7 rounded-full shadow transition-transform duration-100"
          style={{ top:`calc(${100-pct}% - 12px)` }}
        />
        {[...Array(13)].map((_,i)=>(
          <div key={i} className="absolute left-1/2 -translate-x-1/2 w-6 border-t" style={{ top:`${(i/12)*100}%` }} />
        ))}
      </div>
    </div>
  );
}

/* ---------- scroll lock helpers ---------- */
function useScrollLock(){
  const scrollYRef = useRef(0);
  const lockedRef  = useRef(false);

  const lock = () => {
    if (lockedRef.current) return;
    lockedRef.current = true;
    scrollYRef.current = window.scrollY || 0;
    document.documentElement.style.overscrollBehaviorY = "none";
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollYRef.current}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
    document.body.style.touchAction = "none";
  };

  const unlock = () => {
    if (!lockedRef.current) return;
    lockedRef.current = false;
    document.documentElement.style.overscrollBehaviorY = "";
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    document.body.style.touchAction = "";
    window.scrollTo(0, scrollYRef.current);
  };

  return { lock, unlock };
}

/* ---------- App ---------- */
export default function App(){
  // Theme: neon is default (per your latest)
  const [neon,setNeon]=useState(()=>document.documentElement.classList.contains("theme-neon") || true);

  useEffect(()=>{
    const el=document.documentElement;
    if(neon) el.classList.add("theme-neon");
    else el.classList.remove("theme-neon");
  },[neon]);

  // Extras list (defaults for first visit)
  const [items,setItems]=useState(()=>{
    const saved=loadItems();
    return saved.length ? saved : DEFAULT_ZONES;
  });

  const [picker,setPicker]=useState("");
  const [search,setSearch]=useState("");
  const [results,setResults]=useState([]);

  const [offsetMin,setOffsetMin]=useState(0);
  const [tick,setTick]=useState(0);
  const [unit,setUnit]=useState(()=>loadUnit());
  const [scale,setScale]=useState(1); // pinch zoom emphasis

  // Local row: saved edit or IP on first load
  const [localGeo,setLocalGeo]=useState(()=>loadLocal()||null);
  const [editingLocal,setEditingLocal]=useState(false);
  const [localSearch,setLocalSearch]=useState("");
  const [localResults,setLocalResults]=useState([]);

  // Reorder state (long-press to arm; insertion line)
  const [armedId,setArmedId]=useState(null);
  const [insertIndex,setInsertIndex]=useState(null);

  // Live refs for event handlers
  const armedRef  = useRef(null);
  const insertRef = useRef(null);
  const itemsRef  = useRef(items);
  useEffect(()=>{ armedRef.current  = armedId;      },[armedId]);
  useEffect(()=>{ insertRef.current = insertIndex;  },[insertIndex]);
  useEffect(()=>{ itemsRef.current  = items;        },[items]);

  const listRef    = useRef(null);
  const contentRef = useRef(null);

  // Scroll lock
  const { lock: lockScroll, unlock: unlockScroll } = useScrollLock();

  useEffect(()=>{ document.title="World Clock Time Slider"; },[]);
  useEffect(()=>{ saveItems(items); },[items]);
  useEffect(()=>{ saveUnit(unit); },[unit]);
  useEffect(()=>{ if(localGeo) saveLocal(localGeo); },[localGeo]);

  // First mount: set local via IP if not saved
  useEffect(()=>{
    let alive=true;
    if(loadLocal()) return;
    (async()=>{
      try{
        const info=await ipGeoLookup();
        if(!alive) return;
        setLocalGeo(info);
      }catch{}
    })();
    return ()=>{alive=false;};
  },[]);

  const baseNow=useMemo(()=>new Date(),[tick]);
  const scrubNow=useMemo(()=>new Date(baseNow.getTime()+offsetMin*60_000),[baseNow,offsetMin]);

  // Live ticking when "Now"
  useEffect(()=>{
    if(offsetMin!==0) return;
    const id=setInterval(()=>setTick(t=>t+1),1000);
    return ()=>clearInterval(id);
  },[offsetMin]);

  // Pinch-to-zoom (time grows, name shrinks)
  useEffect(()=>{
    const el = contentRef.current; if(!el) return;
    let startDist=null, startScale=1;
    const dist=(t0,t1)=>Math.hypot(t0.clientX-t1.clientX,t0.clientY-t1.clientY);
    const onTouchStart=(e)=>{
      if(e.touches.length===2){
        e.preventDefault();
        startDist=dist(e.touches[0],e.touches[1]);
        startScale=scale;
      }
    };
    const onTouchMove=(e)=>{
      if(e.touches.length===2 && startDist){
        e.preventDefault();
        const d=dist(e.touches[0],e.touches[1]);
        const next=Math.max(0.8,Math.min(2.5,startScale*(d/startDist)));
        setScale(next);
      }
    };
    const onTouchEnd=()=>{ if(startDist!==null) startDist=null; };
    el.addEventListener("touchstart", onTouchStart, { passive:false });
    el.addEventListener("touchmove",  onTouchMove,  { passive:false });
    el.addEventListener("touchend",   onTouchEnd,   { passive:true });
    el.addEventListener("touchcancel",onTouchEnd,   { passive:true });
    return ()=>{
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove",  onTouchMove);
      el.removeEventListener("touchend",   onTouchEnd);
      el.removeEventListener("touchcancel",onTouchEnd);
    };
  },[scale]);

  const availableTz=useMemo(()=>{
    const already=new Set(items.filter(i=>i.kind==="tz").map(i=>i.tz));
    return ZONES.filter(z=>!already.has(z));
  },[items]);

  // add/remove
  const addTz=(z)=>{
    if(!z) return;
    const g=ZONE_GEO[z]||{lat:0,lon:0,label:labelFromTz(z)};
    setItems(prev=>[...prev,{kind:"tz",id:`tz:${z}`,tz:z,label:g.label,lat:g.lat,lon:g.lon}]);
    setPicker("");
  };
  const addCity=(cityItem)=>{ setItems(prev=>[...prev,cityItem]); setSearch(""); setResults([]); };
  const removeItem=(id)=>setItems(prev=>prev.filter(x=>x.id!==id));

  /* ----------------- Reorder helpers (insertion line) ----------------- */
  const rowNodes = () => Array.from(listRef.current?.querySelectorAll("[data-row-id]") || []);
  const computeInsertIndex = (clientY, ignoreId) => {
    const rows = rowNodes().filter(el => el.dataset.rowId !== ignoreId);
    if (rows.length === 0) return 0;
    let idx = rows.length;
    for (let i=0;i<rows.length;i++){
      const r = rows[i].getBoundingClientRect();
      const mid = r.top + r.height/2;
      if (clientY < mid){ idx = i; break; }
    }
    return idx;
  };

  // Pointer handlers: long-press (touch) or immediate (mouse); with scroll lock
  const longRef = useRef(null);
  const startPointRef = useRef({x:0,y:0});

  const onRowPointerDown = (id) => (e) => {
    startPointRef.current = { x: e.clientX, y: e.clientY };
    const isMouse = e.pointerType === "mouse";

    const arm = () => {
      setArmedId(id);
      armedRef.current = id;
      const here = itemsRef.current.findIndex(x => x.id === id);
      setInsertIndex(here);
      insertRef.current = here;
      lockScroll();
      try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch {}
    };

    if (isMouse) {
      arm();
    } else {
      longRef.current = window.setTimeout(arm, 180);
    }

    const onPointerMove = (ev) => {
      if (!armedRef.current) {
        if (!isMouse) {
          const dx=Math.abs(ev.clientX-startPointRef.current.x);
          const dy=Math.abs(ev.clientY-startPointRef.current.y);
          if (dx>8 || dy>8) { clearTimeout(longRef.current); longRef.current=null; }
        }
        return;
      }
      ev.preventDefault();
      const idx = computeInsertIndex(ev.clientY, id);
      if (idx !== insertRef.current) {
        setInsertIndex(idx);
        insertRef.current = idx;
      }
    };

    const onTouchMove = (tev) => {
      if (!armedRef.current) return;
      if (tev.touches && tev.touches[0]) {
        tev.preventDefault();
        const clientY = tev.touches[0].clientY;
        const idx = computeInsertIndex(clientY, id);
        if (idx !== insertRef.current) {
          setInsertIndex(idx);
          insertRef.current = idx;
        }
      }
    };

    const cleanup = () => {
      clearTimeout(longRef.current); longRef.current=null;

      const armed = armedRef.current;
      const idx   = insertRef.current;
      const arr   = itemsRef.current.slice();

      if (armed != null && idx != null) {
        const from = arr.findIndex(x => x.id === armed);
        let to     = idx;
        if (to > from) to = to - 1;
        if (from !== -1 && to !== from) {
          const [m] = arr.splice(from, 1);
          arr.splice(to, 0, m);
          setItems(arr);
        }
      }

      setArmedId(null);      armedRef.current  = null;
      setInsertIndex(null);  insertRef.current = null;
      unlockScroll();

      try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch {}
      window.removeEventListener("pointermove", onPointerMove, { capture:true });
      window.removeEventListener("pointerup", cleanup, { capture:true });
      window.removeEventListener("pointercancel", cleanup, { capture:true });
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", cleanup);
      window.removeEventListener("touchcancel", cleanup);
    };

    window.addEventListener("pointermove", onPointerMove, { passive:false, capture:true });
    window.addEventListener("pointerup",   cleanup,       { passive:true,  capture:true });
    window.addEventListener("pointercancel", cleanup,     { passive:true,  capture:true });
    window.addEventListener("touchmove", onTouchMove, { passive:false });
    window.addEventListener("touchend", cleanup, { passive:true });
    window.addEventListener("touchcancel", cleanup, { passive:true });
  };

  // Debounced searches (extras + local editor)
  useEffect(()=>{
    let id;
    if(search.trim().length<2){ setResults([]); return; }
    id=setTimeout(async()=>{ try{ setResults(await geocodeCity(search.trim())); } catch{ setResults([]); } },350);
    return ()=>clearTimeout(id);
  },[search]);
  useEffect(()=>{
    let id;
    if(!editingLocal || localSearch.trim().length<2){ setLocalResults([]); return; }
    id=setTimeout(async()=>{ try{ setLocalResults(await geocodeCity(localSearch.trim())); } catch{ setLocalResults([]); } },350);
    return ()=>clearTimeout(id);
  },[localSearch,editingLocal]);

  const localItem = useMemo(
    () => localGeo
      ? { kind:"tz", id:`local:${localGeo.tz}`, tz:localGeo.tz, label:localGeo.label, lat:localGeo.lat, lon:localGeo.lon }
      : null,
    [localGeo]
  );

  return (
    <div className="app-bg min-h-screen overscroll-none relative">
      <div
        ref={contentRef}
        className="mx-auto max-w-5xl px-4 pr-20 sm:pr-24 py-6 sm:py-10 overflow-y-auto overflow-x-hidden"
        style={{ touchAction: armedId ? "none" : "pan-y" }}
      >
        {/* Safe area (battery/notch) */}
        <div className="h-[50px]" />

        <header className="mb-6 flex items-center justify-between gap-4">
          <div>
            {/* Neon title in neon mode; classic title otherwise */}
            <h1 className={neon ? "th-title text-2xl sm:text-3xl font-semibold tracking-tight" : "text-2xl sm:text-3xl font-semibold tracking-tight"}>
              Time Hacker 3000
            </h1>
            <p className="text-sm card-subtle">
              Drag the wide bar on the right to move through time. Long-press a row to reorder; release to drop.
            </p>
          </div>
          <div className="text-right">
            <div className="text-xs card-subtle">
              {offsetMin===0 ? "Live" : `${offsetMin>0?"+":""}${(offsetMin/60).toFixed(2)}h`}
            </div>
            <button
              type="button"
              className="mt-1 rounded-xl border px-3 py-2 text-xs hover:opacity-90 controls-panel"
              onClick={()=>setOffsetMin(0)}
            >
              Now
            </button>
          </div>
        </header>

        {/* LIST CONTAINER */}
        <div ref={listRef} className="grid grid-cols-1 gap-3 pr-4 sm:pr-8">
          {/* Local row */}
          {localItem ? (
            <div className="relative" data-row-id={localItem.id}>
              <ZoneRow
                item={localItem}
                dateObj={scrubNow}
                isLocal
                unit={unit}
                onEdit={() => setEditingLocal(true)}
                scale={scale}
              />
            </div>
          ) : (
            <div className="rounded-2xl border p-5 text-sm card-subtle controls-panel">
              Detecting your location…
            </div>
          )}

          {/* Inline editor for local */}
          {editingLocal && (
            <div className="controls-panel relative rounded-2xl border p-3">
              <div className="flex gap-2 items-center">
                <input
                  value={localSearch}
                  onChange={(e)=>setLocalSearch(e.target.value)}
                  placeholder="Search your city to set local (e.g., St. John’s, Houston, San Francisco)"
                  className="flex-1 rounded-xl border px-3 py-2 text-sm controls-panel"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={()=>{ setEditingLocal(false); setLocalSearch(""); setLocalResults([]); }}
                  className="shrink-0 rounded-xl border px-3 py-2 text-sm hover:opacity-90 controls-panel"
                >
                  Done
                </button>
              </div>
              {localResults.length>0 && (
                <div className="absolute z-10 left-3 right-3 top-[calc(100%+0.5rem)] rounded-xl border controls-panel">
                  <ul className="max-h-64 overflow-auto">
                    {localResults.map(r=>(
                      <li key={r.id}
                          className="px-3 py-2 text-sm hover:opacity-90 cursor-pointer"
                          onMouseDown={(e)=>e.stopPropagation()}
                          onTouchStart={(e)=>e.stopPropagation()}
                          onClick={()=>{
                            setLocalGeo({ tz:r.tz, label:r.label, lat:r.lat, lon:r.lon });
                            setEditingLocal(false); setLocalSearch(""); setLocalResults([]);
                          }}>
                        {r.label} <span className="text-xs card-subtle">({r.tz})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-xs card-subtle mt-2">
                This sets your <strong>local</strong> time zone and weather source. You can change it anytime.
              </p>
            </div>
          )}

          {/* Divider */}
          <div className="my-1 -mx-1 border-t-2 border-dashed" />

          {/* Extra rows with arming + insertion line */}
          {items.map((it,i)=>(
            <React.Fragment key={it.id}>
              {/* insertion line BEFORE item */}
              {armedId && insertIndex===i && (
                <div className="h-0.5 neon-insert-line" />
              )}

              <div
                data-row-id={it.id}
                className={`relative rounded-2xl ${armedId===it.id ? "opacity-60" : ""}`}
                onPointerDown={onRowPointerDown(it.id)}
                style={{ touchAction: "manipulation" }}
              >
                <ZoneRow
                  item={it}
                  dateObj={scrubNow}
                  unit={unit}
                  scale={scale}
                  onRemove={() => removeItem(it.id)}
                />
                <div className="absolute left-2 top-1/2 -translate-y-1/2 select-none card-subtle">≡</div>
              </div>
            </React.Fragment>
          ))}

          {/* insertion line AFTER last item */}
          {armedId && insertIndex===items.length && (
            <div className="h-0.5 neon-insert-line" />
          )}

          {/* Add TZ + city search */}
          <div className="mt-1 flex flex-col gap-2 rounded-2xl border backdrop-blur p-3 relative controls-panel">
            <div className="flex gap-2 items-center">
              <select
                className="flex-1 rounded-xl border px-3 py-2 text-sm controls-panel"
                value={picker}
                onChange={(e)=>setPicker(e.target.value)}
              >
                <optgroup label="Top time zones">
                  <option value="">Choose…</option>
                  {TOP_ZONES.filter(z=>ZONES.includes(z)).map(z=>(
                    <option key={z} value={z}>
                      {(ZONE_GEO[z]?.label||labelFromTz(z))} ({z})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="All time zones">
                  {ZONES.filter(z=>!TOP_ZONES.includes(z)).map(z=>(
                    <option key={z} value={z}>
                      {(ZONE_GEO[z]?.label||labelFromTz(z))} ({z})
                    </option>
                  ))}
                </optgroup>
              </select>
              <button onClick={()=>addTz(picker)} disabled={!picker}
                      className="shrink-0 rounded-xl border px-3 py-2 text-sm hover:opacity-90 disabled:opacity-50 controls-panel">
                Add TZ
              </button>
            </div>

            <div className="flex gap-2 items-center">
              <input
                value={search}
                onChange={(e)=>setSearch(e.target.value)}
                placeholder="Search city to add (Houston, San Francisco, Washington DC …)"
                className="flex-1 rounded-xl border px-3 py-2 text-sm controls-panel"
              />
              {results.length>0&&(
                <div className="absolute z-10 left-3 right-3 top-[calc(100%+0.5rem)] rounded-xl border controls-panel">
                  <ul className="max-h-64 overflow-auto">
                    {results.map(r=>(
                      <li key={r.id}
                          className="px-3 py-2 text-sm hover:opacity-90 cursor-pointer"
                          onMouseDown={(e)=>e.stopPropagation()}
                          onTouchStart={(e)=>e.stopPropagation()}
                          onClick={()=>addCity(r)}>
                        {r.label} <span className="text-xs card-subtle">({r.tz})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Units toggle */}
          <div className="flex items-center justify-end gap-2 mt-2">
            <span className="text-xs card-subtle">Units:</span>
            <div className="inline-flex rounded-lg border overflow-hidden controls-panel">
              <button className={`px-3 py-1 text-xs ${unit==="F"?"opacity-100 font-semibold":"opacity-70"}`} onClick={()=>setUnit("F")}>°F</button>
              <button className={`px-3 py-1 text-xs ${unit==="C"?"opacity-100 font-semibold":"opacity-70"}`} onClick={()=>setUnit("C")}>°C</button>
            </div>
          </div>

          <p className="text-xs card-subtle mt-1">
            Long-press (touch) or press (mouse) to arm a row. Move to position the yellow line, release to drop. Pinch to make the <em>time</em> bigger.
          </p>
        </div>
      </div>

      {/* Right-edge scrubber */}
      <EdgeScrubber value={offsetMin} min={-24*60} max={24*60} step={5} onChange={setOffsetMin} />

      {/* Footer: Theme toggle + legal */}
      <footer className="text-xs text-center mt-4 mb-6 card-subtle">
        <button
          type="button"
          onClick={()=>setNeon(n=>!n)}
          className="rounded-xl border px-3 py-2 text-xs hover:opacity-90 controls-panel mr-3"
        >
          {neon ? "Switch to Classic" : "Switch to Neon"}
        </button>
        <a href="/privacy" target="_blank" rel="noopener" className="underline hover:opacity-90">Privacy Policy</a>
        <span className="mx-2">•</span>
        <a href="/terms" target="_blank" rel="noopener" className="underline hover:opacity-90">Terms of Use</a>
        {/* Open-Meteo's data is CC BY 4.0: the credit is required (added 2026-12-03, Claude Sonnet 5.5) */}
        <span className="mx-2">•</span>
        <a href="https://open-meteo.com/" target="_blank" rel="noopener" className="underline hover:opacity-90">Weather data by Open-Meteo.com</a>
      </footer>
    </div>
  );
}
