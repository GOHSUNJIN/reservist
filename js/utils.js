const PAL = Object.freeze({ ink:'#161f30', ink2:'#5c6678', muted:'#667085', blue:'#2f5fd0', green:'#1a7a50', red:'#b0342a', amberText:'#8f5c10', amberSolid:'#9a6512', whatsapp:'#1a7f4b' }); // mirrors the CSS variables in css/styles.css
const Utils = {
  initials(name){ const p=(name||'').trim().split(/\s+/); return ((p[0]||'')[0]||'').toUpperCase()+((p[p.length-1]||'')[0]||'').toUpperCase(); },
  meta(s){
    if(s==='present') return {label:'Present',color:PAL.green,bg:'#e7f3ec'};
    if(s==='mc')      return {label:'MC',  color:PAL.amberText,bg:'#f7efdc'};
    if(s==='absent')  return {label:'Absent', color:PAL.red,bg:'#f7e4e1'};
    if(s==='missed')    return {label:'Absent',    color:PAL.red,bg:'#f7e4e1'};
    if(s==='cancelled') return {label:'Cancelled', color:PAL.muted,bg:'#eceef2'};
    return {label:'Pending',color:PAL.blue,bg:'#eef3fc'};
  },
  leaveMeta(type){
    if(type==='personal'||type==='other') return {label:'Personal Leave',color:PAL.amberText,bg:'#f7efdc'};
    return {label:'Absent',color:PAL.red,bg:'#f7e4e1'};
  },
  hhmm(d){ const p=n=>String(n).padStart(2,'0'); return p(d.getHours())+':'+p(d.getMinutes()); },
  dateKey(d){ const p=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate()); },
  addDays(d,n){ const r=new Date(d); r.setDate(r.getDate()+n); return r; },
  mondayOf(d){ const wd=d.getDay(); return this.addDays(d, wd===0?-6:1-wd); },
  isReportDay(d, dept){ const w=d.getDay(); return this.deptKind(dept)==='lnf' ? w>=1&&w<=6 : w>=1&&w<=5; },
  _MS:['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],
  _WS:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],
  _ML:['January','February','March','April','May','June','July','August','September','October','November','December'],
  _WL:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],
  fmtShort(d){ return d.getDate()+' '+this._MS[d.getMonth()]; },
  fmtMed(d){ return this._WS[d.getDay()]+' '+d.getDate()+' '+this._MS[d.getMonth()]; },
  fmtLong(d){ return this._WL[d.getDay()]+', '+d.getDate()+' '+this._ML[d.getMonth()]+' '+d.getFullYear(); },

  // ── Batch cycle helpers ────────────────────────────────────────────────────
  // OPS/CAS cycles run Tue→Mon (13 days), dekit on Wed (+15 days from start).
  // Example: 16 Jun (Tue) → 29 Jun (Mon) → 1 Jul (Wed dekit).
  nextBatchTuesday(from){
    const d=new Date(from); d.setHours(0,0,0,0);
    const dow=d.getDay(); // 0=Sun,1=Mon,2=Tue...
    if(dow===2) return d;
    const days=dow<2?2-dow:9-dow;
    return this.addDays(d,days);
  },
  batchDatesFrom(startTue){
    const start=new Date(startTue); start.setHours(0,0,0,0);
    const end=this.addDays(start,13);   // Monday
    const dekit=this.addDays(start,15); // Wednesday
    return {start,end,dekit};
  },
  // LNF cycles run Mon→Sat (12 days across 2 weeks), dekit on Wed (+16 days from start).
  // Example: 16 Jun (Mon) → 28 Jun (Sat) → 1 Jul (Wed dekit).
  nextBatchMonday(from){
    const d=new Date(from); d.setHours(0,0,0,0);
    const dow=d.getDay();
    if(dow===1) return d;
    const days=dow===0?1:8-dow;
    return this.addDays(d,days);
  },
  lnfBatchDatesFrom(startMon){
    const start=new Date(startMon); start.setHours(0,0,0,0);
    const end=this.addDays(start,12);   // Saturday
    const dekit=this.addDays(start,16); // Wednesday
    return {start,end,dekit};
  },
  batchLabel(startDate, endDate, num){
    return 'Cycle '+(num||1)+'/'+startDate.slice(0,4);
  },

  // Fallback if API is unavailable; auto-updated via loadHolidays()
  SG_HOLIDAYS:{
    '2025-01-01':"New Year's Day",'2025-01-29':'Chinese New Year','2025-01-30':'Chinese New Year',
    '2025-03-31':'Hari Raya Puasa','2025-04-18':'Good Friday','2025-05-01':'Labour Day',
    '2025-05-03':'Polling Day','2025-05-12':'Vesak Day','2025-06-07':'Hari Raya Haji','2025-08-09':'National Day',
    '2025-10-20':'Deepavali','2025-12-25':'Christmas Day',
    // MOM gazetted lists (2026: 16 Jun 2025 release; 2027: 18 Jun 2026 release), incl. observed Mondays
    '2026-01-01':"New Year's Day",'2026-02-17':'Chinese New Year','2026-02-18':'Chinese New Year',
    '2026-03-21':'Hari Raya Puasa','2026-04-03':'Good Friday','2026-05-01':'Labour Day',
    '2026-05-27':'Hari Raya Haji','2026-05-31':'Vesak Day','2026-06-01':'Vesak Day (observed)',
    '2026-08-09':'National Day','2026-08-10':'National Day (observed)',
    '2026-11-08':'Deepavali','2026-11-09':'Deepavali (observed)','2026-12-25':'Christmas Day',
    '2027-01-01':"New Year's Day",'2027-02-06':'Chinese New Year','2027-02-07':'Chinese New Year',
    '2027-02-08':'Chinese New Year (observed)','2027-03-10':'Hari Raya Puasa','2027-03-26':'Good Friday',
    '2027-05-01':'Labour Day','2027-05-17':'Hari Raya Haji','2027-05-20':'Vesak Day','2027-08-09':'National Day',
    '2027-10-28':'Deepavali','2027-12-25':'Christmas Day',
  },
  holidayName(d){ return this.SG_HOLIDAYS[this.dateKey(d)]||null; },

  _phFeed:{}, // holidays read from the public feed this session (admins copy them to the database)
  async loadHolidays(...years){
    const TTL=30*24*60*60*1000; // 30 days
    for(const year of years){
      const key='sg_ph_'+year;
      try{
        const raw=localStorage.getItem(key);
        if(raw){
          const {data,ts}=JSON.parse(raw);
          if(Date.now()-ts<TTL){ Object.assign(this.SG_HOLIDAYS,data); Object.assign(this._phFeed,data); continue; }
        }
      }catch{}
      try{
        const res=await fetch('https://date.nager.at/api/v3/PublicHolidays/'+year+'/SG');
        if(!res.ok) continue;
        const list=await res.json();
        const data={};
        for(const h of list) data[h.date]=h.localName||h.name;
        Object.assign(this.SG_HOLIDAYS,data);
        Object.assign(this._phFeed,data);
        localStorage.setItem(key,JSON.stringify({data,ts:Date.now()}));
      }catch{}
    }
  },

  LATE_CUTOFF:{OFFICE:'09:00'},
  PHASE_WINDOWS:{
    OFFICE:{p1:['08:00','10:00'],p2:['11:00','14:00'],p3:['13:00','15:00'],p4:['14:00','23:59']},
    CAS:  {p1:['08:00','12:00'],p2:['11:00','14:00'],p3:['13:00','15:00'],p4:['14:00','23:59']},
    LNF:  {p1:['08:00','12:00'],p2:['11:00','14:00'],p3:['13:00','15:00'],p4:['14:00','23:59']},
  },

  // ── Custom phase timings (ops_security only) ───────────────────────────────
  DEFAULT_TIMINGS:{p1_open:'08:00',p2_open:'11:00',p3_open:'13:00',p4_open:'14:00'},
  _addMins(hhmm,mins){
    const[h,m]=(hhmm||'00:00').split(':').map(Number);
    const total=Math.min(h*60+m+mins,23*60+59);
    return String(Math.floor(total/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0');
  },
  effectiveTimings(batch){
    if(!batch||this.deptKind(batch.department)!=='ops_security') return this.DEFAULT_TIMINGS;
    return {...this.DEFAULT_TIMINGS,...(batch.phase_timings||{})};
  },
  effectivePhaseWindow(key,timings){
    const t=timings||this.DEFAULT_TIMINGS;
    if(key==='p1') return [t.p1_open,this._addMins(t.p1_open,120)];
    if(key==='p2') return [t.p2_open,this._addMins(t.p2_open,180)];
    if(key==='p3') return [t.p3_open,this._addMins(t.p3_open,120)];
    if(key==='p4') return [t.p4_open,'23:59'];
    return null;
  },
  // Has this day's shift finished? Past days yes, future days no, today once the shift end time has passed.
  // Ends: L&F 17:00, dinner shift 21:00, otherwise 18:00.
  // One filter chip style for the whole app: pill shape, accent when selected
  chip(active, accent){
    const a=accent||PAL.blue;
    return `-webkit-appearance:none;padding:0 11px;border-radius:var(--r-pill);font-size:var(--fs-small);font-weight:600;cursor:pointer;white-space:nowrap;flex-shrink:0;border:1px solid ${active?a:'#d4d9e2'};background:${active?a:'#fff'};color:${active?'#fff':PAL.ink2};`;
  },
  shiftOver(dateKey, dept, timings, dinnerMode, now){
    const n=now||new Date(), today=this.dateKey(n);
    if(dateKey<today) return true;
    if(dateKey>today) return false;
    const dinner=dinnerMode!=null?!!dinnerMode:this.isBreakDinner(timings);
    const end=this.deptKind(dept)==='lnf'?'17:00':(dinner?'21:00':'18:00');
    return this.hhmm(n)>=end;
  },
  isBreakDinner(timings){ return (timings||this.DEFAULT_TIMINGS).p2_open>='17:00'; },
  resolveBreakLabel(dinnerMode, modeChanges, dateKey, timings){
    if(dinnerMode!=null) return dinnerMode?'DINNER':'LUNCH';
    if(dateKey&&modeChanges.length>0){
      const rel=modeChanges.filter(e=>e.from<=dateKey);
      if(rel.length>0) return rel.reduce((a,b)=>a.from>b.from?a:b).dinner?'DINNER':'LUNCH';
    }
    return (timings&&this.isBreakDinner(timings))?'DINNER':'LUNCH';
  },
  buildModeChanges(existingChanges, startDate, prevWasDinner, today, newMode){
    const prevChanges=(existingChanges||[]).filter(e=>e.from!==today);
    const baseline=prevChanges.length===0?[{from:startDate||'2000-01-01',dinner:prevWasDinner}]:[];
    return [...baseline,...prevChanges,{from:today,dinner:newMode}];
  },

  phaseWindow(shift,key,dept){
    const k=this.deptKind(dept);
    const w=k==='cas'?this.PHASE_WINDOWS.CAS:k==='lnf'?this.PHASE_WINDOWS.LNF:this.PHASE_WINDOWS.OFFICE;
    return w[key]||null;
  },
  phaseInWindow(shift,key,now,dept,timings){
    const w=timings?this.effectivePhaseWindow(key,timings):this.phaseWindow(shift,key,dept);
    if(!w)return false;
    const p=n=>String(n).padStart(2,'0');
    const t=p(now.getHours())+':'+p(now.getMinutes());
    return t>=w[0]&&t<=w[1];
  },
  phaseWindowPast(shift,key,now,dept,timings){
    const w=timings?this.effectivePhaseWindow(key,timings):this.phaseWindow(shift,key,dept);
    if(!w)return false;
    const p=n=>String(n).padStart(2,'0');
    const t=p(now.getHours())+':'+p(now.getMinutes());
    return t>w[1];
  },

  // Work time utilities (used for meal allowance and work timer)
  _hmToMins(hhmm){ const[h,m]=(hhmm||'').split(':').map(Number); return (h||0)*60+(m||0); },
  workMins(rec, nowHhmm){
    if(!rec?.p1) return 0;
    const p1=this._hmToMins(rec.p1);
    const end=rec.p4?this._hmToMins(rec.p4):this._hmToMins(nowHhmm);
    let lunch=0;
    if(rec.p2){
      const p2=this._hmToMins(rec.p2);
      lunch=rec.p3?this._hmToMins(rec.p3)-p2:this._hmToMins(nowHhmm)-p2;
    }
    return Math.max(0,end-p1-Math.max(0,lunch));
  },
  mealEligible(rec, nowHhmm){ return this.workMins(rec,nowHhmm)>=360; },
  fmtMins(mins){ const h=Math.floor(mins/60),m=mins%60; return h>0?h+'h '+m+'m':m+'m'; },

  validateSGContact(raw) {
    const clean = (raw||'').replace(/[\s-]/g,'');
    if(!clean) return {clean:'', error:'Contact number is required.'};
    if(!/^[689]\d{7}$/.test(clean)) return {clean, error:'Contact must be an 8-digit Singapore number.'};
    return {clean, error:null};
  },

  // Departments come from the database (public.departments) once the app starts; these three are
  // the fallback until then. kind = how check-ins work: 'ops_security' (4 a day, adjustable times),
  // 'cas' (2 a day) or 'lnf' (4 a day, Saturdays, Monday cycles).
  DEPARTMENTS: {
    ops_security: { label: 'Ops Security',        short: 'OPS', kind: 'ops_security', archived: false },
    cas:          { label: 'Crime Prevention',    short: 'CAS', kind: 'cas',          archived: false },
    lnf:          { label: 'Logistics & Finance', short: 'LNF', kind: 'lnf',          archived: false },
  },
  BUILTIN_DEPTS: ['ops_security', 'cas', 'lnf'],
  setDepartments(rows) {
    if(!Array.isArray(rows) || !rows.length) return;
    const next = {};
    rows.slice().sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)).forEach(r => {
      next[r.slug] = { label: r.label, short: r.short_code, kind: r.kind, archived: !!r.archived_at, sort: r.sort_order||0 };
    });
    this.DEPARTMENTS = next;
  },
  deptLabel(dept) { return this.DEPARTMENTS[dept]?.label || dept || ''; },
  deptShort(dept) { return this.DEPARTMENTS[dept]?.short || (dept ? String(dept).slice(0,3).toUpperCase() : 'OPS'); },
  deptKind(dept)  { return this.DEPARTMENTS[dept]?.kind || dept || 'ops_security'; },
  isBuiltinDept(dept) { return this.BUILTIN_DEPTS.includes(dept); },
  // Departments open to new people (sign-up, moves), in display order
  openDeptOptions(exclude) { return Object.entries(this.DEPARTMENTS).filter(([v,d])=>!d.archived&&v!==exclude).map(([value,d])=>({value,label:d.label})); },
  avatarStyle(av) { return av ? `background-image:url("${av.replace(/\\/g,'%5C').replace(/"/g,'%22').replace(/\)/g,'%29')}");background-size:cover;background-position:center;color:transparent;` : ''; },
  filterByIds(obj, idSet) { return Object.fromEntries(Object.entries(obj).filter(([id])=>idSet.has(id))); },
};

// Keyboard support for tappable rows that contain other controls (role="button"): Enter/Space act like a tap
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof Element && e.target.matches('[role="button"]:not(button)')) {
    e.preventDefault(); e.target.click();
  }
});
