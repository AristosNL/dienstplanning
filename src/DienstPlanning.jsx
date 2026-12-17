/**
 * DienstPlanning.jsx — v2
 *
 * Nu volledig op de gedeelde context:
 *  - artsen komen uit staff (skill dienst_weekdag / dienst_weekend)
 *  - week- en weekenddienst staan per datum in de context
 *  - saldo-grootboek apart voor week en weekend
 * Hetzelfde datamodel wordt door dashboard en urencheck meegelezen.
 */

import { useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Cell, ResponsiveContainer, ReferenceLine, LabelList } from "recharts";
import { Bot, Hand, Upload, Scale, RotateCcw, X, Play, Loader2, AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Download, FileSpreadsheet } from "lucide-react";
import { useApp, ACTIVITY_COLORS, ACT_WEEKDAY, ACT_WEEKEND } from "./AppContext";

import WeekendImport from "./WeekendImport";
import { exportDienstenExcel, exportWeekendSelectieExcel } from "./dienstExport";
import C from "./tokens";
const BRAND=C.brand, BRAND_DK=C.brandDk, INK=C.ink, MUTE=C.mute, LINE=C.line, PANEL=C.panel;
const WD = ["ma","di","wo","do","vr"];
const fmt = (iso) => iso.split("-").reverse().join("-");
const addDays = (iso,n) => { const d=new Date(iso+"T00:00:00"); d.setDate(d.getDate()+n); const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),dy=String(d.getDate()).padStart(2,'0'); return `${y}-${m}-${dy}`; };
const mondayOf = (iso) => { const d=new Date(iso+"T00:00:00"); const wd=(d.getDay()+6)%7; d.setDate(d.getDate()-wd); const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),dy=String(d.getDate()).padStart(2,'0'); return `${y}-${m}-${dy}`; };
const localToday = () => { const n=new Date(); const y=n.getFullYear(),m=String(n.getMonth()+1).padStart(2,'0'),d=String(n.getDate()).padStart(2,'0'); return `${y}-${m}-${d}`; };
function isoWeek(iso){ const d=new Date(iso+"T00:00:00"),t=new Date(d.valueOf());const n=(d.getDay()+6)%7;t.setDate(t.getDate()-n+3);const f=new Date(t.getFullYear(),0,4);return 1+Math.round(((t-f)/86400000-3+((f.getDay()+6)%7))/7);}

const SourceTag = ({ kind }) => {
  const m = { auto:{Icon:Bot,c:C.brand}, manual:{Icon:Hand,c:"#7c3aed"}, import:{Icon:Upload,c:"#0891b2"} }[kind];
  if (!m) return null;
  const { Icon, c } = m;
  return <Icon size={11} color={c} strokeWidth={2.4} />;
};

function FairnessChart({ title, data, colorById }) {
  if (!data.length) return null;
  const avg = data.reduce((a,b)=>a+b.total,0)/data.length;
  const spread = Math.max(...data.map(d=>d.total)) - Math.min(...data.map(d=>d.total));
  return (
    <div style={{ borderRadius:12, padding:16, background:"#fff", border:`1px solid ${LINE}` }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", marginBottom:2 }}>
        <h3 style={{ color:INK, fontWeight:700, fontSize:14, margin:0 }}>{title}</h3>
        <span style={{ color: spread<=1 ? "#16a34a" : "#d97706", fontSize:12, fontWeight:600 }}>spread {spread}</span>
      </div>
      <p style={{ color:MUTE, fontSize:11, marginBottom:8 }}>cumulatief incl. saldo-grootboek · gemiddelde {avg.toFixed(1)}</p>
      <ResponsiveContainer width="100%" height={150}>
        <BarChart data={data} margin={{ top:14, right:8, left:-18, bottom:0 }}>
          <XAxis dataKey="name" tick={{ fontSize:11, fill:MUTE }} axisLine={false} tickLine={false} interval={0}/>
          <YAxis tick={{ fontSize:11, fill:MUTE }} axisLine={false} tickLine={false}/>
          <ReferenceLine y={avg} stroke={MUTE} strokeDasharray="4 4"/>
          <Bar dataKey="total" radius={[5,5,0,0]}>
            <LabelList dataKey="total" position="top" style={{ fontSize:11, fill:INK, fontWeight:600 }}/>
            {data.map(d => { const c=colorById[d.id]; return <Cell key={d.id} fill={c.bg} stroke={c.ink} strokeWidth={1}/>; })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const Th = ({ children, w }) => (
  <th style={{ color:MUTE, fontSize:11, fontWeight:600, textAlign:"center", padding:"6px 4px", width:w }}>{children}</th>
);

function exportICS(weekStarts, dienstWeekday, dienstWeekend, nameById) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AfdelingsPlan//NL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];

  const addEvent = (dateStr, summary) => {
    const start = dateStr.replace(/-/g, "");
    const end   = addDays(dateStr, 1).replace(/-/g, "");
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:afdplan-${dateStr}-${summary.replace(/\s+/g, "")}@afdelingsplan`);
    lines.push(`DTSTART;VALUE=DATE:${start}`);
    lines.push(`DTEND;VALUE=DATE:${end}`);
    lines.push(`SUMMARY:${summary.replace(/[\\,;]/g, m => "\\" + m).replace(/\r?\n/g, " ")}`);
    lines.push("END:VEVENT");
  };

  for (const wkStart of weekStarts) {
    for (let i = 0; i < 5; i++) {
      const date = addDays(wkStart, i);
      const a = dienstWeekday[date];
      if (a) addEvent(date, `Weekdienst: ${nameById[a.staffId] || a.staffId}`);
    }
    for (let off = 0; off < 7; off++) {
      const date = addDays(wkStart, off);
      const a = dienstWeekend[date];
      if (a) addEvent(date, `${a.holiday ? `Feestdagdienst (${a.holiday})` : "Weekenddienst"}: ${nameById[a.staffId] || a.staffId}`);
    }
  }

  lines.push("END:VCALENDAR");

  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const url  = URL.createObjectURL(blob);
  const el   = document.createElement("a");
  el.href     = url;
  el.download = "dienstplanning.ics";
  document.body.appendChild(el);
  el.click();
  document.body.removeChild(el);
  URL.revokeObjectURL(url);
}

export default function DienstPlanning() {
  const {
    staff, dienstWeekday, dienstWeekend, dienstCarry,
    setWeekdayDuty, clearWeekdayDuty,
    setWeekendPair, clearWeekendPair, clearWeekendDuty, setWeekendDuty, weekdayDutyCount, weekendDutyCount,
    solverUrl, setSolverUrl,
  } = useApp();
  const [dragId, setDragId] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [xlsRange, setXlsRange] = useState("view");   // view | year
  const [xlsScope, setXlsScope] = useState("all");    // all | dienstartsen
  const [xlsBusy, setXlsBusy]   = useState(false);
  const [solveStatus, setSolveStatus] = useState(null); // {state, msg}
  const [weStatus, setWeStatus]       = useState(null); // weekend-solver {state, msg}
  const [startWeek, setStartWeek] = useState(mondayOf(localToday()));
  const [weeks, setWeeks] = useState(4);

  const weekStarts = useMemo(
    () => Array.from({ length: weeks }, (_, i) => addDays(startWeek, i * 7)),
    [startWeek, weeks]
  );

  /* Excel-export van week- en weekenddiensten (zichtbare weken of heel jaar) */
  const exportExcel = async () => {
    const yr = startWeek.slice(0, 4);
    let starts = weekStarts;
    if (xlsRange === "year") {
      starts = [];
      for (let m = mondayOf(`${yr}-01-04`); ; m = addDays(m, 7)) {   // ISO-week 1 bevat altijd 4 januari
        if (addDays(m, 3).slice(0, 4) !== yr) break;
        starts.push(m);
      }
    }
    const last = addDays(starts[starts.length - 1], 6);
    const period = xlsRange === "year"
      ? `${yr}`
      : `week ${isoWeek(starts[0])} t/m ${isoWeek(starts[starts.length - 1])} (${fmt(starts[0])} – ${fmt(last)})`;
    const filePeriod = xlsRange === "year" ? yr : `${starts[0]} tm ${last}`;
    setXlsBusy(true);
    try {
      if (xlsScope === "dienstartsen") {
        const doctors = staff.filter(s => s.group === "Dienst-artsen");
        if (!doctors.length) { alert("Er staan geen medewerkers in de groep Dienst-artsen."); return; }
        await exportWeekendSelectieExcel({
          weekStarts: starts, dienstWeekend, doctors,
          title: `Weekenddiensten dienst-artsen ${period}`,
          fileName: `Weekenddiensten dienst-artsen ${filePeriod}.xlsx`,
        });
        return;
      }
      await exportDienstenExcel({
        weekStarts: starts, dienstWeekday, dienstWeekend, staff,
        title: xlsRange === "year"
          ? `Dienstrooster ${yr}`
          : `Dienstrooster week ${isoWeek(starts[0])} t/m ${isoWeek(starts[starts.length - 1])} (${fmt(starts[0])} – ${fmt(last)})`,
        fileName: xlsRange === "year" ? `Dienstrooster ${yr}.xlsx` : `Dienstrooster ${starts[0]} tm ${last}.xlsx`,
      });
    } catch (e) {
      console.error("Excel-export mislukt:", e);
      alert("Excel maken lukte niet. Probeer het opnieuw.");
    } finally { setXlsBusy(false); }
  };

  /* inzetbare artsen op basis van koppeling aan de dienst-activiteit */
  const weekdayDocs = staff.filter(s => s.activityIds?.includes(ACT_WEEKDAY) && s.group !== "Dienst-artsen");
  const weekendDocs = staff.filter(s => s.activityIds?.includes(ACT_WEEKEND) || s.group === "Dienst-artsen");
  const nameById = Object.fromEntries(staff.map(s => [s.id, s.name]));
  /* afwezigheid of geen-dienstvoorkeur van een arts op een datum (voor waarschuwing in de cel) */
  const dutyConflict = (sid, d) => {
    const hits = (staff.find(s => s.id === sid)?.absences || []).filter(a => a.from && a.to && a.from <= d && d <= a.to);
    return hits.find(a => a.type !== "geendienst") || hits[0] || null;
  };

  /* kleur per arts (stabiel op index in weekendlijst) */
  const colorById = useMemo(() => {
    const o = {};
    weekendDocs.forEach((s, i) => { o[s.id] = ACTIVITY_COLORS[i % ACTIVITY_COLORS.length]; });
    weekdayDocs.forEach((s, i) => { if (!o[s.id]) o[s.id] = ACTIVITY_COLORS[i % ACTIVITY_COLORS.length]; });
    return o;
  }, [staff]);

  const onDropWeekend = (date) => {
    if (!dragId) return;
    const hol = dienstWeekend[date]?.holiday;
    setWeekendPair(date, { staffId: dragId, source: "manual", ...(hol ? { holiday: hol } : {}) });
    setDragId(null);
  };
  const onDropHoliday = (date) => {
    if (!dragId) return;
    setWeekendDuty(date, { ...dienstWeekend[date], staffId: dragId, source: "manual" });
    setDragId(null);
  };
  /* doordeweekse feestdagdiensten (in dienstWeekend op ma–vr) per week */
  const weekdayHolidays = (start) => [0,1,2,3,4].map(i => addDays(start, i)).filter(d => dienstWeekend[d]);
  const onDropWeekday = (date) => {
    if (!dragId) return;
    setWeekdayDuty(date, { staffId: dragId, source: "manual" });
    setDragId(null);
  };
  const clearWeekend  = () => weekStarts.forEach(s => {
    clearWeekendPair(addDays(s, 5));
    for (let i = 0; i < 5; i++) if (dienstWeekend[addDays(s, i)]) clearWeekendDuty(addDays(s, i));
  });
  const clearWeekday  = () => weekStarts.forEach(st => { for (let i=0;i<5;i++) clearWeekdayDuty(addDays(st, i)); });

  const generateWeekday = async () => {
    if (!solverUrl.trim()) { setSolveStatus({ state:"err", msg:"Vul eerst de solver-URL in." }); return; }
    setSolveStatus({ state:"busy", msg:"Bezig met berekenen…" });
    try {
      /* datums in het zichtbare venster */
      const windowDates = new Set(weekStarts.flatMap(st => [0,1,2,3,4].map(i => addDays(st, i))));
      /* jaar-saldo: carry-in + weekdiensten van dit jaar buiten het venster,
         anders begint elke 4-weken-berekening weer op nul */
      const yr = startWeek.slice(0, 4);
      const doneThisYear = {};
      for (const [d, v] of Object.entries(dienstWeekday)) {
        if (!v?.staffId || windowDates.has(d) || !d.startsWith(yr)) continue;
        doneThisYear[v.staffId] = (doneThisYear[v.staffId] || 0) + 1;
      }
      const doctors = weekdayDocs.map(s => ({
        id: s.id,
        carryIn: (dienstCarry.weekday?.[s.id] || 0) + (doneThisYear[s.id] || 0),
        fixedOff: s.fixedOff || [],
        preferOff: s.preferOff || [],
        biweeklyOff: s.biweeklyOff || [],
        absences: (s.absences || []).map(a => ({ from:a.from, to:a.to, type:a.type })),
      }));
      /* handmatige weekdiensten blijven staan; doordeweekse feestdag = geen weekdienst */
      const fixed = {};
      for (const d of windowDates) {
        const v = dienstWeekday[d];
        if (v?.staffId && v.source !== "auto" && weekdayDocs.some(s => s.id === v.staffId)) fixed[d] = v.staffId;
      }
      const skipDates = [...windowDates].filter(d => dienstWeekend[d]);
      const body = { start: startWeek, weeks, doctors, fixed, skipDates };
      const resp = await fetch(solverUrl.trim().replace(/\/$/, "") + "/solve-weekday", {
        method:"POST", headers:{ "Content-Type":"application/json" }, body: JSON.stringify(body),
      });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const data = await resp.json();
      if (!data.feasible) { setSolveStatus({ state:"err", msg:`Geen oplossing mogelijk (${data.status}).` }); return; }
      /* alleen automatische dagen vervangen; handmatige blijven, feestdagen worden leeg */
      for (const d of windowDates) {
        if (fixed[d]) continue;
        if (dienstWeekday[d]) clearWeekdayDuty(d);
      }
      Object.entries(data.assignments)
        .filter(([date]) => !dienstWeekend[date] && !fixed[date])
        .forEach(([date, sid]) => setWeekdayDuty(date, { staffId:sid, source:"auto" }));
      setSolveStatus({ state:"ok", msg:`Berekend — status ${data.status}.` });
    } catch (e) {
      setSolveStatus({ state:"err", msg:"Kon de solver niet bereiken. Draait de service en klopt de URL?" });
    }
  };

  /* Weekenddienst via de solver: za+zo zelfde arts, zelfde regels als de weekdienst
     (vakantie/cursus nooit; vaste vrije dag 900 > geen-dienstvoorkeur 500).
     Handmatige en geïmporteerde dagen (ook feestdagen) blijven staan. */
  const generateWeekend = async () => {
    if (!solverUrl.trim()) { setWeStatus({ state:"err", msg:"Vul eerst de solver-URL in (bij Weekdienst)." }); return; }
    if (!weekendDocs.length) { setWeStatus({ state:"err", msg:"Geen artsen gekoppeld aan de weekenddienst." }); return; }
    setWeStatus({ state:"busy", msg: weeks > 13 ? "Bezig met berekenen… (kan tot ±20 seconden duren)" : "Bezig met berekenen…" });
    try {
      const weDates = new Set(weekStarts.flatMap(st => [addDays(st, 5), addDays(st, 6)]));
      const fixed = {};
      for (const d of weDates) {
        const v = dienstWeekend[d];
        if (v?.staffId && v.source !== "auto") fixed[d] = v.staffId;
      }
      /* jaar-saldo in dagen: carry-in (in weekend-eenheden, ×2) + diensten dit jaar buiten de za/zo van het venster */
      const yr = startWeek.slice(0, 4);
      const done = {};
      for (const [d, v] of Object.entries(dienstWeekend)) {
        if (!v?.staffId || weDates.has(d) || !d.startsWith(yr)) continue;
        done[v.staffId] = (done[v.staffId] || 0) + 1;
      }
      const doctors = weekendDocs.map(s => ({
        id: s.id,
        carryIn: (dienstCarry.weekend?.[s.id] || 0) * 2 + (done[s.id] || 0),
        fixedOff: s.fixedOff || [],
        preferOff: s.preferOff || [],
        biweeklyOff: s.biweeklyOff || [],
        absences: (s.absences || []).map(a => ({ from:a.from, to:a.to, type:a.type })),
      }));
      const resp = await fetch(solverUrl.trim().replace(/\/$/, "") + "/solve-weekend", {
        method:"POST", headers:{ "Content-Type":"application/json" },
        body: JSON.stringify({ start: startWeek, weeks, doctors, fixed }),
      });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const data = await resp.json();
      if (!data.feasible) { setWeStatus({ state:"err", msg:`Geen oplossing mogelijk (${data.status}).` }); return; }
      for (const d of weDates) if (!fixed[d] && dienstWeekend[d]) clearWeekendDuty(d);
      Object.entries(data.assignments).forEach(([d, sid]) => { if (!fixed[d]) setWeekendDuty(d, { staffId: sid, source: "auto" }); });
      const open = (data.uncovered || []).length;
      setWeStatus(open
        ? { state:"err", msg:`Berekend, maar ${open} dag(en) niet te vullen: ${data.uncovered.map(fmt).join(", ")} (iedereen afwezig).` }
        : { state:"ok", msg:`Berekend — status ${data.status}.` });
    } catch (e) {
      setWeStatus({ state:"err", msg:"Kon de solver niet bereiken. Draait de service en klopt de URL?" });
    }
  };

  const [chartYear, setChartYear] = useState(new Date().getFullYear());

  /* jaren waarvoor diensten bestaan + huidig jaar */
  const availableYears = [...new Set([
    new Date().getFullYear(),
    ...Object.keys(dienstWeekday).map(d => parseInt(d.slice(0,4))),
    ...Object.keys(dienstWeekend).map(d => parseInt(d.slice(0,4))),
  ])].sort();

  const yrStr = String(chartYear);
  const weekdayTotals = weekdayDocs.map(s => ({
    id:s.id, name:s.name,
    total: (dienstCarry.weekday[s.id]||0) +
      Object.entries(dienstWeekday)
        .filter(([date,v]) => v?.staffId===s.id && date.startsWith(yrStr)).length,
  }));
  const weekendTotals = weekendDocs.map(s => ({
    id:s.id, name:s.name,
    total: (dienstCarry.weekend[s.id]||0) +
      Object.entries(dienstWeekend)
        .filter(([date,v]) => v?.staffId===s.id && date.startsWith(yrStr)).length * 0.5,
  }));

  return (
    <div style={{ background:PANEL, minHeight:"100%", fontFamily:"ui-sans-serif, system-ui, sans-serif" }}>
      {/* header */}
      <div style={{ padding:"14px 22px 0", display:"flex", alignItems:"flex-start", gap:12, flexWrap:"wrap" }}>
        <div>
          <h1 style={{ fontWeight:700, fontSize:17, letterSpacing:-0.2, margin:0, color:INK }}>Dienstplanning</h1>
          <p style={{ color:MUTE, fontSize:12.5, marginTop:2, marginBottom:0 }}>
            Weekdienst automatisch (CP-SAT) · weekenddienst automatisch of handmatig · gescheiden saldi
          </p>
        </div>
        <div style={{ marginLeft:"auto", display:"inline-flex", alignItems:"center", gap:6, flexWrap:"wrap" }}>
          <select value={xlsScope} onChange={e => setXlsScope(e.target.value)} title="Welke diensten naar Excel"
            style={{ borderRadius:6, padding:"5px 6px", border:`1px solid ${LINE}`, fontSize:12.5, color:INK, background:"#fff" }}>
            <option value="all">alle diensten</option>
            <option value="dienstartsen">weekend · dienst-artsen</option>
          </select>
          <select value={xlsRange} onChange={e => setXlsRange(e.target.value)} title="Welke periode naar Excel"
            style={{ borderRadius:6, padding:"5px 6px", border:`1px solid ${LINE}`, fontSize:12.5, color:INK, background:"#fff" }}>
            <option value="view">weken in beeld</option>
            <option value="year">heel {startWeek.slice(0,4)}</option>
          </select>
          <button onClick={exportExcel} disabled={xlsBusy} title="Week- en weekenddiensten exporteren naar Excel"
            style={{ display:"inline-flex", alignItems:"center", gap:6, borderRadius:6, padding:"6px 12px",
                     border:`1px solid ${LINE}`, background:"#fff", color:"#15803d", fontSize:12.5, fontWeight:600,
                     cursor: xlsBusy ? "wait" : "pointer", opacity: xlsBusy ? .6 : 1 }}>
            {xlsBusy ? <Loader2 size={13}/> : <FileSpreadsheet size={13}/>} Excel
          </button>
        <button
          onClick={() => exportICS(weekStarts, dienstWeekday, dienstWeekend, nameById)} title="Diensten exporteren als agenda-bestand (.ics)"
          style={{ display:"inline-flex", alignItems:"center", gap:6,
                   borderRadius:6, padding:"6px 12px", border:`1px solid ${LINE}`,
                   background:"#fff", color:MUTE, fontSize:12.5, fontWeight:600, cursor:"pointer" }}>
          <Download size={13}/> ICS
        </button>
        </div>
      </div>

      {/* periode-kiezer */}
      <div style={{ padding:"14px 20px 0", display:"flex", alignItems:"center", gap:12, flexWrap:"wrap" }}>
        <button onClick={()=>setStartWeek(addDays(startWeek, -7*weeks))} style={navBtn}><ChevronLeft size={16}/></button>
        <div style={{ textAlign:"center", minWidth:230 }}>
          <div style={{ fontWeight:700, fontSize:15, color:INK }}>
            week {isoWeek(startWeek)} — {isoWeek(weekStarts[weeks-1])} · {startWeek.slice(0,4)}
          </div>
          <div style={{ fontSize:12, color:MUTE }}>{fmt(startWeek)} t/m {fmt(addDays(weekStarts[weeks-1],4))}</div>
        </div>
        <button onClick={()=>setStartWeek(addDays(startWeek, 7*weeks))} style={navBtn}><ChevronRight size={16}/></button>
        <button onClick={()=>setStartWeek(mondayOf(localToday()))}
          style={{ ...navBtn, padding:"4px 36px", fontSize:12, fontWeight:600 }}>
          Deze week
        </button>
        <div style={{ display:"flex", alignItems:"center", gap:8, marginLeft:8 }}>
          <label style={{ fontSize:12.5, color:MUTE }}>vanaf</label>
          <input type="date" value={startWeek} onChange={e=>e.target.value && setStartWeek(mondayOf(e.target.value))}
            style={{ borderRadius:6, border:`1px solid ${LINE}`, padding:"6px 8px", fontSize:12.5 }}/>
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:8 }}>
          <label style={{ fontSize:12.5, color:MUTE }}>weken</label>
          <input type="number" min={1} max={26} value={weeks}
            onChange={e=>setWeeks(Math.min(26, Math.max(1, +e.target.value || 1)))}
            style={{ width:60, borderRadius:6, border:`1px solid ${LINE}`, padding:"6px 8px", fontSize:13 }}/>
        </div>
      </div>

      <div style={{ padding:20, display:"grid", gap:18, gridTemplateColumns:"minmax(0,1fr)" }}>
        {/* WEEKDIENST */}
        <section style={{ borderRadius:12, padding:16, background:"#fff", border:`1px solid ${LINE}` }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:12, gap:12, flexWrap:"wrap" }}>
            <div style={{ display:"flex", alignItems:"center", gap:8 }}>
              <Bot size={16} color={BRAND}/>
              <h2 style={{ color:INK, fontWeight:700, fontSize:15, margin:0 }}>Weekdienst</h2>
              <span style={{ color:MUTE, fontSize:11.5 }}>automatisch (CP-SAT) of sleep zelf · {weekdayDocs.length} artsen</span>
            </div>
            <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
              <input value={solverUrl} onChange={e=>setSolverUrl(e.target.value)}
                placeholder="https://…solver-url"
                style={{ borderRadius:6, border:`1px solid ${LINE}`, padding:"6px 10px",
                         fontSize:12, width:220 }}/>
              <button onClick={generateWeekday} disabled={solveStatus?.state==="busy"}
                style={{ display:"inline-flex", alignItems:"center", gap:6, borderRadius:6,
                         padding:"6px 12px", background:BRAND, color:"#fff", border:"none",
                         fontSize:12.5, fontWeight:600, cursor:"pointer",
                         opacity: solveStatus?.state==="busy" ? .6 : 1 }}>
                {solveStatus?.state==="busy" ? <Loader2 size={13}/> : <Play size={13}/>}
                Genereer weekdienst
              </button>
              <button onClick={clearWeekday}
                style={{ display:"inline-flex", alignItems:"center", gap:6, borderRadius:6, padding:"6px 10px",
                         border:`1px solid ${LINE}`, color:MUTE, fontSize:12, fontWeight:600, background:"#fff", cursor:"pointer" }}>
                <RotateCcw size={13}/> leegmaken
              </button>
            </div>
          </div>
          {solveStatus && (
            <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:10, fontSize:12,
                          color: solveStatus.state==="err" ? "#dc2626" : solveStatus.state==="ok" ? "#16a34a" : MUTE }}>
              {solveStatus.state==="err" ? <AlertCircle size={13}/> : solveStatus.state==="ok" ? <CheckCircle2 size={13}/> : <Loader2 size={13}/>}
              {solveStatus.msg}
            </div>
          )}
          <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:10 }}>
            {weekdayDocs.map(s => {
              const c = colorById[s.id];
              return (
                <div key={s.id} draggable onDragStart={() => setDragId(s.id)}
                  style={{ background:c.bg, color:c.ink, border:`1px solid ${c.ink}22`,
                           borderRadius:6, padding:"5px 10px", fontWeight:600, fontSize:12.5,
                           cursor:"grab", userSelect:"none" }}>
                  {s.name}
                </div>
              );
            })}
            {weekdayDocs.length===0 && (
              <span style={{ color:MUTE, fontSize:12 }}>Geen artsen gekoppeld aan weekdienst.</span>
            )}
          </div>
          <div style={{ overflowX:"auto" }}>
            <table style={{ width:"100%", borderCollapse:"collapse", minWidth:560, tableLayout:"fixed" }}>
              <thead>
                <tr style={{ borderBottom:`1px solid ${LINE}` }}>
                  <Th w={96}>week</Th>{WD.map(d => <Th key={d}>{d}</Th>)}
                </tr>
              </thead>
              <tbody>
                {weekStarts.map((start, w) => (
                  <tr key={w} style={{ borderBottom:`1px solid ${LINE}` }}>
                    <td style={{ padding:"7px 6px", fontSize:11.5, color:MUTE, whiteSpace:"nowrap" }}>
                      <span style={{ fontWeight:700, color:INK }}>wk {isoWeek(start)}</span><br/>{fmt(start)}
                    </td>
                    {WD.map((_, i) => {
                      const date = addDays(start, i);
                      const a = dienstWeekday[date];
                      const c = a ? (colorById[a.staffId] || ACTIVITY_COLORS[9]) : null;
                      const hol = dienstWeekend[date];
                      return (
                        <td key={i} style={{ padding:4 }}>
                          {hol && (
                            <div title="Feestdagdienst (telt als weekenddienst)"
                              style={{ fontSize:10.5, fontWeight:600, color:"#6d28d9", background:"#ede9fe",
                                       borderRadius:5, padding:"2px 6px", marginBottom:3, textAlign:"center",
                                       whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>
                              {hol.holiday || "Feestdag"} · {nameById[hol.staffId] || hol.staffId}
                            </div>
                          )}
                          <div onDragOver={e=>e.preventDefault()} onDrop={()=>onDropWeekday(date)}
                               style={{ borderRadius:6, minHeight:44, padding:"6px 2px",
                                        display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center",
                                        background: a ? c.bg : "#fff",
                                        border: a ? `1px solid ${c.ink}33` : `1.5px dashed ${LINE}`,
                                        color: a ? c.ink : MUTE }}>
                            {a ? (
                              <>
                                <div style={{ display:"flex", alignItems:"center", gap:5 }}>
                                  <span style={{ fontWeight:600, fontSize:12.5, textAlign:"center", lineHeight:1.1 }}>
                                    {nameById[a.staffId]}
                                  </span>
                                  <button onClick={()=>clearWeekdayDuty(date)} style={{ lineHeight:0, color:c.ink }}>
                                    <X size={12}/>
                                  </button>
                                </div>
                                <span style={{ marginTop:2 }}><SourceTag kind={a.source}/></span>
                                <DutyWarn ab={dutyConflict(a.staffId, date)}/>
                              </>
                            ) : (
                              <span style={{ fontSize:11, color:"#94a3b8" }}>—</span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ color:MUTE, fontSize:11, marginTop:8 }}>
            Uitkomst van de CP-SAT engine: vaste vrije dagen en cursusweken gerespecteerd, continuïteit en gelijke verdeling geoptimaliseerd.
          </p>
        </section>

        {/* WEEKENDDIENST */}
        <section style={{ borderRadius:12, padding:16, background:"#fff", border:`1px solid ${LINE}` }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12 }}>
            <div style={{ display:"flex", alignItems:"center", gap:8 }}>
              <Hand size={16} color="#7c3aed"/>
              <h2 style={{ color:INK, fontWeight:700, fontSize:15, margin:0 }}>Weekenddienst</h2>
              <span style={{ color:MUTE, fontSize:11.5 }}>automatisch (CP-SAT) of sleep een naam naar een dag</span>
            </div>
            <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
              <button onClick={generateWeekend} disabled={weStatus?.state === "busy"}
                style={{ display:"inline-flex", alignItems:"center", gap:6, borderRadius:6, padding:"6px 12px",
                         border:"none", background:BRAND, color:"#fff", fontSize:12, fontWeight:600,
                         cursor: weStatus?.state === "busy" ? "wait" : "pointer", opacity: weStatus?.state === "busy" ? .6 : 1 }}>
                {weStatus?.state === "busy" ? <Loader2 size={13}/> : <Play size={13}/>} Genereer weekenddienst
              </button>
              <button onClick={() => setShowImport(true)}
                style={{ display:"inline-flex", alignItems:"center", gap:6, borderRadius:6, padding:"6px 10px",
                         border:`1px solid ${LINE}`, color:"#0891b2", fontSize:12, fontWeight:600, background:"#fff", cursor:"pointer" }}>
                <Upload size={13}/> Importeer Excel
              </button>
              <button onClick={clearWeekend}
                style={{ display:"inline-flex", alignItems:"center", gap:6, borderRadius:6, padding:"6px 10px",
                         border:`1px solid ${LINE}`, color:MUTE, fontSize:12, fontWeight:600, background:"#fff", cursor:"pointer" }}>
                <RotateCcw size={13}/> leegmaken
              </button>
            </div>
          </div>
          {weStatus && (
            <div style={{ display:"flex", alignItems:"center", gap:6, fontSize:12, margin:"-4px 0 10px",
                          color: weStatus.state==="err" ? "#dc2626" : weStatus.state==="ok" ? "#16a34a" : MUTE }}>
              {weStatus.state==="err" ? <AlertCircle size={13}/> : weStatus.state==="ok" ? <CheckCircle2 size={13}/> : <Loader2 size={13}/>}
              {weStatus.msg}
            </div>
          )}
          {showImport && <WeekendImport onClose={() => setShowImport(false)}/>}

          <div style={{ display:"grid", gap:14, gridTemplateColumns:"180px minmax(0,1fr)" }}>
            {/* tray */}
            <div>
              <p style={{ color:MUTE, fontSize:11, fontWeight:600, marginBottom:6 }}>
                BESCHIKBAAR ({weekendDocs.length})
              </p>
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                {weekendDocs.map(s => {
                  const c = colorById[s.id];
                  return (
                    <div key={s.id} draggable onDragStart={() => setDragId(s.id)}
                      style={{ background:c.bg, color:c.ink, border:`1px solid ${c.ink}22`,
                               borderRadius:6, padding:"7px 10px", fontWeight:600, fontSize:13,
                               cursor:"grab", userSelect:"none" }}>
                      {s.name}
                    </div>
                  );
                })}
                {weekendDocs.length===0 && (
                  <p style={{ color:MUTE, fontSize:12 }}>Geen artsen gekoppeld aan weekenddienst.</p>
                )}
              </div>
            </div>

            {/* grid */}
            <div style={{ overflowX:"auto" }}>
              <table style={{ width:"100%", borderCollapse:"collapse", minWidth:480 }}>
                <thead>
                  <tr style={{ borderBottom:`1px solid ${LINE}` }}>
                    <Th w={96}>week</Th><Th>zaterdag</Th><Th>zondag</Th><Th>feestdag doordeweeks</Th>
                  </tr>
                </thead>
                <tbody>
                  {weekStarts.map((start, w) => (
                    <tr key={w} style={{ borderBottom:`1px solid ${LINE}` }}>
                      <td style={{ padding:"7px 6px", fontSize:11.5, color:MUTE }}>
                        <span style={{ fontWeight:700, color:INK }}>wk {isoWeek(start)}</span>
                      </td>
                      {[5,6].map(off => {
                        const date = addDays(start, off);
                        const a = dienstWeekend[date];
                        const c = a ? (colorById[a.staffId] || ACTIVITY_COLORS[9]) : null;
                        return (
                          <td key={off} style={{ padding:4 }}>
                            <div onDragOver={e=>e.preventDefault()} onDrop={()=>onDropWeekend(date)}
                              style={{ minHeight:50, borderRadius:8, padding:5,
                                       border: a ? `1px solid ${c.ink}22` : `1.5px dashed ${LINE}`,
                                       background: a ? c.bg : "#fff",
                                       display:"flex", flexDirection:"column", justifyContent:"center" }}>
                              <span style={{ fontSize:10, color: a ? c.ink : MUTE, marginBottom:2 }}>
                                {fmt(date)}{a?.holiday && <b style={{ color:"#6d28d9" }}> · {a.holiday}</b>}
                              </span>
                              {a ? (
                                <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
                                  <span style={{ fontWeight:600, fontSize:13, color:c.ink }}>
                                    {nameById[a.staffId]} <DutyWarn ab={dutyConflict(a.staffId, date)}/>
                                  </span>
                                  <span style={{ display:"flex", alignItems:"center", gap:6 }}>
                                    <SourceTag kind={a.source || "manual"}/>
                                    <button onClick={()=>clearWeekendDuty(date)} style={{ lineHeight:0, color:c.ink }}>
                                      <X size={13}/>
                                    </button>
                                  </span>
                                </div>
                              ) : (
                                <span style={{ fontSize:11.5, color:"#94a3b8" }}>sleep hierheen</span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                      <td style={{ padding:4, verticalAlign:"middle" }}>
                        <div style={{ display:"flex", flexDirection:"column", gap:4 }}>
                          {weekdayHolidays(start).map(date => {
                            const a = dienstWeekend[date];
                            const c = colorById[a.staffId] || ACTIVITY_COLORS[9];
                            return (
                              <div key={date} onDragOver={e=>e.preventDefault()} onDrop={()=>onDropHoliday(date)}
                                style={{ borderRadius:8, padding:"4px 6px", background:c.bg, border:`1px solid ${c.ink}22` }}>
                                <span style={{ fontSize:10, color:"#6d28d9", fontWeight:600 }}>
                                  {a.holiday || "Feestdag"} · {fmt(date)}
                                </span>
                                <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:6 }}>
                                  <span style={{ fontWeight:600, fontSize:12.5, color:c.ink }}>
                                    {nameById[a.staffId] || a.staffId} <DutyWarn ab={dutyConflict(a.staffId, date)}/>
                                  </span>
                                  <span style={{ display:"flex", alignItems:"center", gap:6 }}>
                                    <SourceTag kind={a.source || "manual"}/>
                                    <button onClick={()=>clearWeekendDuty(date)} style={{ lineHeight:0, color:c.ink }}>
                                      <X size={13}/>
                                    </button>
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* FAIRNESS */}
        <section>
          <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:12, flexWrap:"wrap" }}>
            <Scale size={16} color={BRAND}/>
            <h2 style={{ color:INK, fontWeight:700, fontSize:15, margin:0 }}>Fairness — gescheiden saldi</h2>
            <div style={{ marginLeft:"auto", display:"flex", gap:4, padding:3, borderRadius:7,
                          background:"#f1f5f9", border:`1px solid ${LINE}` }}>
              {availableYears.map(yr => (
                <button key={yr} onClick={() => setChartYear(yr)}
                  style={{ padding:"3px 14px", borderRadius:5, fontSize:12, fontWeight:600,
                           cursor:"pointer", border:"none",
                           background: yr===chartYear ? BRAND : "transparent",
                           color:       yr===chartYear ? "#fff"  : MUTE }}>
                  {yr}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display:"grid", gap:14, gridTemplateColumns:"repeat(auto-fit, minmax(280px, 1fr))" }}>
            <FairnessChart title="Weekdienst" data={weekdayTotals} colorById={colorById}/>
            <FairnessChart title="Weekenddienst" data={weekendTotals} colorById={colorById}/>
          </div>
          <p style={{ color:MUTE, fontSize:11, marginTop:8 }}>
            Diensten in {chartYear} · carry-in is de historische startbalans vóór dit systeem · weekend- en feestdag telt 0,5 per dag.
          </p>
        </section>
      </div>
    </div>
  );
}

const navBtn = {
  display:"inline-flex", alignItems:"center", justifyContent:"center",
  width:34, height:34, borderRadius:8, border:`1px solid ${LINE}`,
  background:"#fff", color:MUTE, cursor:"pointer",
};


/* klein label in een dienstcel als de arts die dag vakantie/cursus of een geen-dienstvoorkeur heeft */
function DutyWarn({ ab }) {
  if (!ab) return null;
  const nd = ab.type === "geendienst";
  const lbl = nd ? "geen dienst" : ab.type === "cursus" ? "cursus" : "vakantie";
  return (
    <span title={nd ? "Deze arts heeft hier een 'geen dienst'-voorkeur" : `Deze arts heeft hier ${lbl}`}
      style={{ display:"inline-block", marginTop:2, fontSize:9.5, fontWeight:700, borderRadius:4, padding:"0 5px",
               background: nd ? "#ffedd5" : "#fee2e2", color: nd ? "#9a3412" : "#991b1b", whiteSpace:"nowrap" }}>
      ⚠ {lbl}
    </span>
  );
}
