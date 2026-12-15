/**
 * DagPlanning.jsx — v1
 *
 * Weekrooster: medewerkers (gegroepeerd) op de Y-as, 5 dagen × ochtend/middag
 * op de X-as. Eén activiteit per cel, erin gesleept vanuit het palet.
 *
 * - sleep een activiteit (of "Vrij" / "x") naar een cel
 * - inzetbaarheidscheck: vaste vrije dag / vakantie / vaardigheid / dagdeel
 *   → harde conflicten krijgen een rode rand (handmatig overrulen mag wél,
 *     maar wordt zichtbaar gemarkeerd); voorkeur-vrij is een zachte hint
 * - klik het kruisje om een cel te legen
 * - bron-vlag per cel (import / handmatig / auto)
 * - Bijzonderheden: vrije notities per week
 */

import { useState, useEffect, useRef, Fragment } from "react";
import {
  CalendarDays, ChevronLeft, ChevronRight, Bot, Hand, Upload,
  AlertTriangle, X, Plus, Trash2, StickyNote, Sun, Sunset,
  Loader2, CheckCircle2, AlertCircle, ChevronDown,
} from "lucide-react";
import { useApp, ACTIVITY_COLORS, activityColor, GROUPS, REQUIREMENT_ACT_MAP } from "./AppContext";
import C from "./tokens";

const VERSION = "v1";


const DAYS    = ["Maandag","Dinsdag","Woensdag","Donderdag","Vrijdag"];
const DAYS_SH = ["ma","di","wo","do","vr"];
const PERIODS = ["AM","PM"];
const PER_LBL = { AM:"Morgen", PM:"Middag" };

/* kleurcodering requirement-badges: okBg=ingepland (groen-tint), opBg=open.
   OK & PBK krijgen dezelfde groen/oranje codering; Poli een blauw-tint open-staat. */
const COL_FOR_REQ = {
  OK:   { okBg:"#dcfce7", okInk:"#166534", okBd:"#bbf7d0", opBg:"#fff7ed", opInk:"#9a3412", opBd:"#fed7aa" },
  PBK:  { okBg:"#dcfce7", okInk:"#166534", okBd:"#bbf7d0", opBg:"#fff7ed", opInk:"#9a3412", opBd:"#fed7aa" },
  Poli: { okBg:"#dcfce7", okInk:"#166534", okBd:"#bbf7d0", opBg:C.brandLt, opInk:"#1e40af", opBd:"#bfdbfe" },
};
const WD_MAP  = ["zo","ma","di","wo","do","vr","za"]; // JS getDay → code
const FIXED_DAY_IDX = { ma:0, di:1, wo:2, do:3, vr:4 }; // fixedOff code → dagIdx (za/zo niet in grid)

/* speciale niet-activiteit statussen */
const STATUS = {
  VRIJ: { code:"vrij", label:"Vrij",         bg:"#ecfdf5", ink:"#047857", border:"#a7f3d0" },
  X:    { code:"x",    label:"Niet werkzaam", bg:C.panel, ink:C.mute, border:C.line },
};

/* Afwezigheid uit Personeel — wordt NIET in de dagplanning opgeslagen maar
   afgeleid getoond. Personeel blijft zo de enige bron: pas je daar een
   vakantie aan, dan verandert de dagplanning direct mee en blijven er geen
   verouderde cellen achter. Kleuren gelijk aan die in Personeel. */
const ABSENCE = {
  vakantie: { code:"vakantie", label:"Vakantie", bg:"#dbeafe", ink:"#1e40af", border:"#bfdbfe" },
  cursus:   { code:"cursus",   label:"Cursus",   bg:"#fef9c3", ink:"#854d0e", border:"#fef08a" },
};
const absenceOn = (staff, dateStr) =>
  (staff.absences || []).find(a => a.type !== "geendienst" && a.from && a.to && dateStr >= a.from && dateStr <= a.to) || null;

/* ── date helpers ─────────────────────────────────────────────── */
const iso = (d) => { const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,'0'), day=String(d.getDate()).padStart(2,'0'); return `${y}-${m}-${day}`; };
const addDays = (isoStr, n) => { const d = new Date(isoStr+"T00:00:00"); d.setDate(d.getDate()+n); return iso(d); };
const fmtNL = (isoStr) => isoStr.split("-").reverse().join("-");
const fmtShort = (isoStr) => { const [,m,d]=isoStr.split("-"); return `${d}-${m}`; };

function mondayOf(isoStr) {
  const d = new Date(isoStr+"T00:00:00");
  const wd = (d.getDay()+6)%7; // ma=0
  d.setDate(d.getDate()-wd);
  return iso(d);
}
function isoWeek(isoStr) {
  const d = new Date(isoStr+"T00:00:00");
  const t = new Date(d.valueOf());
  const dayN = (d.getDay()+6)%7;
  t.setDate(t.getDate()-dayN+3);
  const firstThu = new Date(t.getFullYear(),0,4);
  const diff = (t - firstThu) / 86400000;
  return 1 + Math.round((diff - 3 + ((firstThu.getDay()+6)%7))/7);
}

/* "Om de week vrij" — hard, alleen op even of oneven ISO-weken.
   biweeklyOff: [{ day:"wo", parity:"even"|"oneven" }] */
function isBiweeklyOff(staff, dateStr, wd) {
  const rules = staff.biweeklyOff || [];
  if (rules.length === 0) return false;
  const parity = isoWeek(dateStr) % 2 === 0 ? "even" : "oneven";
  return rules.some(r => r.day === wd && r.parity === parity);
}

/* ── inzetbaarheidscheck ──────────────────────────────────────── */
/* Person-centric: iemand met een lege activityIds-lijst is vrij inzetbaar
   op alles. Heeft iemand WEL koppelingen, dan is elke andere activiteit
   een hard conflict. */
function checkEmployability(staff, dateStr, period, activity) {
  const hard = [];
  const soft = [];
  const wd = WD_MAP[new Date(dateStr+"T00:00:00").getDay()];

  if (staff.fixedOff?.includes(wd)) hard.push("Vaste vrije dag");
  if (isBiweeklyOff(staff, dateStr, wd)) hard.push("Vrij deze week (om de week)");
  for (const a of staff.absences||[]) {
    if (a.type === "geendienst") continue;   // geldt alleen voor diensten
    if (dateStr >= a.from && dateStr <= a.to) {
      hard.push(a.type === "cursus" ? "Cursus" : "Vakantie");
      break;
    }
  }
  if (activity && (staff.activityIds?.length > 0) && !staff.activityIds.includes(activity.id)) {
    hard.push("Activiteit niet gekoppeld aan persoon");
  }
  if (activity?.periods && !activity.periods.includes(period)) {
    hard.push(`Niet in ${period==="AM" ? "ochtend" : "middag"}`);
  }
  if (staff.preferOff?.includes(wd)) soft.push("Voorkeur vrij");

  return { ok: hard.length === 0, hard, soft };
}

/* ── bron-vlag ────────────────────────────────────────────────── */
function SourceIcon({ source }) {
  const m = {
    auto:   { Icon:Bot,    c:"#2563eb" },
    manual: { Icon:Hand,   c:"#7c3aed" },
    import: { Icon:Upload, c:"#0891b2" },
  }[source] || {};
  if (!m.Icon) return null;
  const { Icon, c } = m;
  return <Icon size={10} color={c} strokeWidth={2.4} style={{ flexShrink:0 }} />;
}

/* ── palet-chip ───────────────────────────────────────────────── */
function PaletteChip({ label, bg, ink, border, onDragStart }) {
  return (
    <div draggable onDragStart={onDragStart}
      style={{ background:bg, color:ink, border:`1px solid ${border||ink+"33"}`,
               borderRadius:6, padding:"4px 10px", fontSize:12, fontWeight:700,
               cursor:"grab", userSelect:"none", whiteSpace:"nowrap" }}>
      {label}
    </div>
  );
}

/* ── één cel ──────────────────────────────────────────────────── */
/* Geeft alleen de binnenste div terug — de <td> wrapper zit in de aanroep */
function Cell({ assignment, conflict, soft, activity, absence, onDrop, onClear }) {
  const [hover, setHover] = useState(false);

  let bg = C.white, ink = C.mute, border = C.line, content = null, dashed = true;
  /* Een ingevulde cel wint altijd van de afgeleide afwezigheid: staat er al
     "vrij" (of een activiteit), dan blijft die gewoon staan. */
  const showAbsence = !assignment && !!absence;
  const absStyle = showAbsence ? (ABSENCE[absence.type] || ABSENCE.vakantie) : null;

  if (assignment) {
    dashed = false;
    if (assignment.activityId === "VRIJ" || assignment.activityId === "X") {
      const st = assignment.activityId === "VRIJ" ? STATUS.VRIJ : STATUS.X;
      bg = st.bg; ink = st.ink; border = st.border; content = st.code;
    } else if (activity) {
      const col = activityColor(activity);
      bg = col.bg; ink = col.ink; border = col.border; content = activity.code || "?";
    }
  } else if (showAbsence) {
    dashed = false;
    bg = absStyle.bg; ink = absStyle.ink; border = absStyle.border; content = absStyle.code;
  }

  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onDragOver={(e)=>e.preventDefault()}
      onDrop={onDrop}
      title={conflict ? `Conflict: ${conflict}`
            : soft ? `Let op: ${soft}`
            : showAbsence ? `${absStyle.label}${absence.label ? ` — ${absence.label}` : ""} (${fmtNL(absence.from)} t/m ${fmtNL(absence.to)}) · ingesteld bij Personeel`
            : (activity?.label || "")}
      style={{
        position:"relative", height:"100%", width:"100%",
        borderRadius:7, background:bg,
        border: conflict ? `2px solid ${C.err}` : dashed ? `1.5px dashed ${C.line}` : `1px solid ${border}`,
        display:"flex", alignItems:"center", justifyContent:"center", gap:3,
        fontSize: showAbsence ? 10 : 11.5, fontWeight:700, color:ink, cursor:"default",
        boxShadow: hover && !dashed ? "0 2px 6px -1px rgba(45,19,51,.18)" : "none",
        transform: hover && !dashed ? "translateY(-1px)" : "none",
        transition: "box-shadow .12s, transform .12s",
      }}>
      {content}
      {conflict && <AlertTriangle size={10} color={C.err} style={{ position:"absolute", top:1, left:2 }} />}
      {soft && !conflict && <span style={{ position:"absolute", top:0, left:3, color:C.warn, fontSize:12, lineHeight:1 }}>•</span>}
      {assignment && <span style={{ position:"absolute", bottom:1, right:2 }}><SourceIcon source={assignment.source} /></span>}
      {assignment && hover && (
        <button onClick={onClear}
          style={{ position:"absolute", top:1, right:1, lineHeight:0, color:ink,
                   background:bg, borderRadius:3 }}>
          <X size={11} />
        </button>
      )}
    </div>
  );
}

/* ── Bijzonderheden ───────────────────────────────────────────── */
function Notes({ weekKey }) {
  const { notes, addNote, deleteNote } = useApp();
  const list = notes[weekKey] || [];
  const [day, setDay]   = useState(0);
  const [time, setTime] = useState("");
  const [text, setText] = useState("");

  const add = () => { if (text.trim()) { addNote(weekKey, { dayIdx:day, time, text:text.trim() }); setText(""); setTime(""); } };

  return (
    <div style={{ borderRadius:12, background:C.white, border:`1px solid ${C.line}`, padding:16, marginTop:16 }}>
      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:10 }}>
        <StickyNote size={15} color={C.brand}/>
        <h3 style={{ fontWeight:700, fontSize:14, color:C.ink, margin:0 }}>Bijzonderheden</h3>
      </div>
      <div style={{ display:"flex", flexDirection:"column", gap:6, marginBottom:10 }}>
        {list.length === 0 && <p style={{ color:C.mute, fontSize:12.5, margin:0 }}>Nog geen bijzonderheden voor deze week.</p>}
        {list.map(n => (
          <div key={n.id} style={{ display:"flex", alignItems:"center", gap:8, fontSize:12.5,
                                    background:C.panel, borderRadius:7, padding:"6px 10px" }}>
            <span style={{ fontWeight:700, color:C.brand, minWidth:30 }}>{DAYS_SH[n.dayIdx]}</span>
            {n.time && <span style={{ color:C.sub, fontWeight:600 }}>{n.time}</span>}
            <span style={{ color:C.ink, flex:1 }}>{n.text}</span>
            <button onClick={() => deleteNote(weekKey, n.id)} style={{ color:C.err, lineHeight:0 }}>
              <Trash2 size={13}/>
            </button>
          </div>
        ))}
      </div>
      <div style={{ display:"flex", gap:6, flexWrap:"wrap", alignItems:"center" }}>
        <select value={day} onChange={e=>setDay(+e.target.value)}
          style={{ borderRadius:6, border:`1px solid ${C.line}`, padding:"6px 8px", fontSize:12.5 }}>
          {DAYS.map((d,i) => <option key={i} value={i}>{d}</option>)}
        </select>
        <input value={time} onChange={e=>setTime(e.target.value)} placeholder="tijd (optioneel)"
          style={{ borderRadius:6, border:`1px solid ${C.line}`, padding:"6px 8px", fontSize:12.5, width:120 }}/>
        <input value={text} onChange={e=>setText(e.target.value)} placeholder="bijzonderheid…"
          onKeyDown={e=>e.key==="Enter"&&add()}
          style={{ borderRadius:6, border:`1px solid ${C.line}`, padding:"6px 8px", fontSize:12.5, flex:1, minWidth:160 }}/>
        <button onClick={add}
          style={{ display:"inline-flex", alignItems:"center", gap:5, background:C.brand, color:"#fff",
                   border:"none", borderRadius:6, padding:"6px 12px", fontSize:12.5, fontWeight:600, cursor:"pointer" }}>
          <Plus size={13}/> Toevoegen
        </button>
      </div>
    </div>
  );
}

/* ── Hoofdcomponent ───────────────────────────────────────────── */
export default function DagPlanning() {
  const { staff, activities, dagplanning, setDagAssign, clearDagAssign,
          requirements, solverUrl, poliReqs, setReturnedReqs, setPoliReqs,
          freeDayOverrides, setFreeDayOverride, clearFreeDayOverride, loaded } = useApp();
  const [weekStart, setWeekStart] = useState(mondayOf(iso(new Date())));
  /* sticky koppen: plakken onder het (ook sticky) palet, relatief aan het
     scrollende hoofdvenster — daarom heeft de grid zelf geen eigen scrollbox */
  const headRow1 = useRef(null);
  const paletRef = useRef(null);
  const [headH, setHeadH]   = useState(40);
  const [paletH, setPaletH] = useState(44);
  useEffect(() => {
    if (headRow1.current && headRow1.current.offsetHeight !== headH) setHeadH(headRow1.current.offsetHeight);
    if (paletRef.current && paletRef.current.offsetHeight !== paletH) setPaletH(paletRef.current.offsetHeight);
  });
  const [collapsed, setCollapsed] = useState({});
  const toggleGroup = (g) => setCollapsed(p => ({ ...p, [g]: !p[g] }));
  const [drag,      setDrag]      = useState(null);
  const [solveStatus, setSolveStatus] = useState(null); // null|"busy"|"ok"|"err"
  const [solveMsg,    setSolveMsg]    = useState("");
  const [bannerDismissed, setBannerDismissed] = useState(false);

  /* artsen automatisch matchen aan vereisten via CP-SAT solver */
  const generateArtsRooster = async () => {
    setSolveStatus("busy"); setSolveMsg("Artsen worden gepland…");
    try {
      const eligibleDocs = staff
        .filter(s => s.activityIds?.some(id => Object.values(REQUIREMENT_ACT_MAP).includes(id)))
        .map(s => ({
          id:          s.id,
          activityIds: s.activityIds  || [],
          fixedOff:    s.fixedOff     || [],
          preferOff:   s.preferOff    || [],
          biweeklyOff: s.biweeklyOff  || [],
          absences:    s.absences     || [],
        }));
      /* regel 3: jaar-eerlijkheid — tel per arts hoeveel OK/PBK/Poli al
         gepland staat in HET HUIDIGE JAAR, en geef dat als startstand mee */
      /* BUG-FIX: eerder werd de VOLLEDIGE requirements-set (alle maanden
         t/m oktober, 80+ dagen) in één keer naar de solver gestuurd. Bij
         zo'n groot CP-SAT-probleem werd de tijdslimiet (30s) overschreden en
         leverde de solver een niet-optimale tussenoplossing, waarin zachte
         regels zoals "OK ochtend+middag = 1 persoon" af en toe werden
         losgelaten. Fix: alleen de zichtbare week meesturen — elke week
         wordt dan apart en binnen de tijd optimaal opgelost. */
      const weekDates = new Set(
        Array.from({length:5}, (_,i) => addDays(weekStart, i))
      );
      const weekRequirements = {};
      for (const date of weekDates) {
        const r = requirements[date] || {};
        weekRequirements[date] = { AM: [...(r.AM || [])], PM: [...(r.PM || [])] };
      }

      /* Bezette dagdelen van deze week. Alles wat er al staat en NIET een
         automatisch arts-blok is (dat wordt opnieuw berekend), maakt de arts
         onbeschikbaar voor dat dagdeel: VRIJ-cel, "niet werkzaam", een
         andere activiteit of een handmatig/geïmporteerd OK/PBK/Poli-blok.
         Een handmatig OK/PBK-blok vervult bovendien al één vereiste. */
      const artsActIds = new Set(Object.values(REQUIREMENT_ACT_MAP));
      const typeByAct  = Object.fromEntries(Object.entries(REQUIREMENT_ACT_MAP).map(([t, a]) => [a, t]));
      const isRegenerated = (v) => v?.source === "auto" && artsActIds.has(v.activityId);
      const manualOff = {};
      for (const [key, val] of Object.entries(dagplanning)) {
        if (!val?.activityId || isRegenerated(val)) continue;
        const [wkMon, sid, dayIdxStr, period] = key.split("__");
        if (wkMon !== weekStart) continue;
        const date = addDays(wkMon, parseInt(dayIdxStr));
        (manualOff[sid] ||= []).push({ date, period });
        const t = typeByAct[val.activityId];
        const list = weekRequirements[date]?.[period];
        if (t && list) { const i = list.indexOf(t); if (i >= 0) list.splice(i, 1); }
      }
      for (const d of eligibleDocs) d.manualOff = manualOff[d.id] || [];

      /* Punt 2 (vervolg op de fix hierboven): een fixedOff/biweeklyOff-dag
         die de gebruiker bewust heeft vrijgegeven (freeDayOverrides) moet
         de solver ook NIET meer blokkeren. Zonder dit blijft de backend de
         rauwe fixedOff/biweeklyOff van de medewerker toepassen, ongeacht of
         de dagplanning-cel leeg is — de override moet dus expliciet mee. */
      const availableOverride = {};
      for (const ovKey of Object.keys(freeDayOverrides)) {
        const [sid, date, period] = ovKey.split("__");
        if (!weekDates.has(date)) continue;
        (availableOverride[sid] ||= []).push({ date, period });
      }
      for (const d of eligibleDocs) d.availableOverride = availableOverride[d.id] || [];

      /* jaar-saldo: alles van dit jaar BEHALVE de automatische arts-blokken
         van deze week (die worden opnieuw berekend en zouden anders dubbel tellen) */
      const yr = new Date().getFullYear();
      const priorTotals = {};
      for (const [key, val] of Object.entries(dagplanning)) {
        if (!artsActIds.has(val?.activityId)) continue;
        const parts = key.split("__");
        if (parts.length < 4) continue;
        if (parts[0] === weekStart && isRegenerated(val)) continue;
        const date = addDays(parts[0], parseInt(parts[2]));
        if (!date.startsWith(String(yr))) continue;
        const sid = parts[1];
        priorTotals[sid] = (priorTotals[sid] || 0) + 1;
      }

      const resp = await fetch(
        solverUrl.trim().replace(/\/$/, "") + "/solve-dagplanning",
        { method:"POST", headers:{"Content-Type":"application/json"},
          body: JSON.stringify({ requirements: weekRequirements, doctors: eligibleDocs,
                                 reqActMap: REQUIREMENT_ACT_MAP, priorTotals }) }
      );
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const data = await resp.json();

      /* eerst de oude automatische arts-blokken van deze week weghalen, anders
         blijft een vorige uitkomst naast de nieuwe staan (dubbele OK's) */
      for (const [key, val] of Object.entries(dagplanning)) {
        if (key.startsWith(weekStart + "__") && isRegenerated(val)) clearDagAssign(key);
      }
      /* schrijf toewijzingen terug; overschrijf alleen lege of auto-cellen.
         slotKey = "<date>__<period>__<type>__<i>" */
      for (const [slotKey, staffId] of Object.entries(data.assignments)) {
        const parts   = slotKey.split("__");
        const dateStr = parts[0], period = parts[1], reqType = parts[2];
        const actId   = REQUIREMENT_ACT_MAP[reqType];
        if (!actId) continue;
        const wkMon  = mondayOf(dateStr);
        const dayIdx = (new Date(dateStr + "T00:00:00").getDay() + 6) % 7;
        const k      = `${wkMon}__${staffId}__${dayIdx}__${period}`;
        const existing = dagplanning[k];
        if (!existing || isRegenerated(existing)) {
          setDagAssign(k, { activityId: actId, source: "auto" });
        }
      }
      setReturnedReqs(data.returned || []);
      setPoliReqs(data.poli || {});

      const { assigned, total, returned } = data.stats;
      setSolveStatus("ok");
      setSolveMsg(
        `${assigned}/${total} ingepland.` +
        (returned > 0 ? ` ${returned} teruggegeven (zie Beheer).` : "")
      );
    } catch {
      setSolveStatus("err");
      setSolveMsg("Plannen mislukt. Draait de solver-service en klopt de URL in Dienstplanning?");
    }
  };

  /* Maakt het automatisch gegenereerde arts-rooster van de zichtbare week
     weer leeg: alle auto-cellen met een arts-activiteit (OK/PBK/Poli).
     Handmatige toewijzingen en auto-VRIJ blijven staan. */
  const clearArtsRooster = () => {
    const artsActIds = new Set(Object.values(REQUIREMENT_ACT_MAP));
    for (let dayIdx = 0; dayIdx < 5; dayIdx++) {
      PERIODS.forEach(period => {
        for (const s of staff) {
          const k = `${weekStart}__${s.id}__${dayIdx}__${period}`;
          const v = dagplanning[k];
          if (v?.source === "auto" && artsActIds.has(v.activityId)) clearDagAssign(k);
        }
      });
    }
    setSolveStatus(null); setSolveMsg("");
  };

  /* Placeholder — knop staat klaar naast "Genereer arts-rooster", maar de
     business rules voor assistenten zijn nog niet bepaald. Zodra die
     bekend zijn: payload bouwen (zelfde patroon als generateArtsRooster,
     endpoint /solve-assistenten) en de disabled-state hierboven verwijderen. */
  const generateAssistentenRooster = async () => {};

  /* alleen dag-activiteiten in palet/grid; dienst-activiteiten horen hier niet */
  const dagActs = activities.filter(a => a.kind !== "dienst");
  const actById = Object.fromEntries(activities.map(a => [a.id, a]));

  /* precompute hoeveel keer elke activity ingepland is per datum+dagdeel */
  const assignedCountByDP = {};
  for (const [key, val] of Object.entries(dagplanning)) {
    if (!val?.activityId || val.activityId === "VRIJ" || val.activityId === "X") continue;
    const parts = key.split("__");
    if (parts.length < 4) continue;
    const date = addDays(parts[0], parseInt(parts[2]));
    const dp = `${date}__${parts[3]}__${val.activityId}`;
    assignedCountByDP[dp] = (assignedCountByDP[dp] || 0) + 1;
  }

  /* tellingen voor de generate-banner */
  const reqCount = Object.values(requirements)
    .reduce((n, v) => n + (v.AM?.length||0) + (v.PM?.length||0), 0);
  const openReqCount = Object.entries(requirements).reduce((n, [dt, periods]) => {
    for (const [period, types] of Object.entries(periods)) {
      const counts = {};
      for (const rType of (Array.isArray(types) ? types : [])) {
        const actId = REQUIREMENT_ACT_MAP[rType];
        if (!actId) continue;
        counts[rType] = (counts[rType]||0) + 1;
        if ((assignedCountByDP[`${dt}__${period}__${actId}`]||0) < counts[rType]) n++;
      }
    }
    return n;
  }, 0);
  useEffect(() => {
    if (!loaded) return;   // pas na het laden uit de cloud, anders werkt dit op demo-data
    staff.forEach(s => {
      for (let dayIdx = 0; dayIdx < 5; dayIdx++) {
        const dateStr = addDays(weekStart, dayIdx);
        const wd = WD_MAP[new Date(dateStr + "T00:00:00").getDay()];
        const isFixed = s.fixedOff?.includes(wd) || isBiweeklyOff(s, dateStr, wd);
        PERIODS.forEach(period => {
          const k = `${weekStart}__${s.id}__${dayIdx}__${period}`;
          const ovKey = `${s.id}__${dateStr}__${period}`;
          const existing = dagplanning[k];
          if (isFixed && !existing && !freeDayOverrides[ovKey]) {
            setDagAssign(k, { activityId: "VRIJ", source: "auto" });
          } else if (!isFixed && existing?.activityId === "VRIJ" && existing?.source === "auto") {
            clearDagAssign(k); // vaste/om-de-week vrije dag is verwijderd → verouderde entry opruimen
            if (freeDayOverrides[ovKey]) clearFreeDayOverride(ovKey);
          }
        });
      }
    });
  }, [weekStart, staff, loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const weekKey = weekStart;
  const dateOf  = (dayIdx) => addDays(weekStart, dayIdx);
  const keyOf   = (sid, dayIdx, period) => `${weekKey}__${sid}__${dayIdx}__${period}`;

  const handleDrop = (sid, dayIdx, period) => {
    if (!drag) return;
    const activityId = drag.type === "status" ? drag.id : drag.id;
    setDagAssign(keyOf(sid, dayIdx, period), { activityId, source:"manual" });
    setDrag(null);
  };

  /* groepen met hun medewerkers, in vaste volgorde — Dienst-artsen komen
     alleen in Weekenddienst voor, nooit in de dagplanning */
  const grouped = GROUPS
    .filter(g => g !== "Dienst-artsen")
    .map(g => ({ group:g, members: staff.filter(s => s.group === g) }))
    .filter(g => g.members.length > 0);
  // medewerkers zonder (bekende) groep onderaan
  const ungrouped = staff.filter(s => !GROUPS.includes(s.group));
  if (ungrouped.length) grouped.push({ group:"Overig", members:ungrouped });

  const colCount = 5 * 2;

  return (
    <div style={{ background:C.panel, minHeight:"100%", fontFamily:"ui-sans-serif, system-ui, sans-serif" }}>

      <div style={{ padding:"12px 4px 20px" }}>

        {/* weeknavigatie */}
        <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:14 }}>
          <button onClick={() => setWeekStart(addDays(weekStart,-7))}
            style={navBtn}><ChevronLeft size={16}/></button>
          <div style={{ textAlign:"center", minWidth:276 }}>
            <div style={{ fontWeight:700, fontSize:15, color:C.ink }}>
              {weekStart.slice(0,4)} — week {isoWeek(weekStart)}
            </div>
            <div style={{ fontSize:12, color:C.mute }}>
              {fmtNL(weekStart)} t/m {fmtNL(addDays(weekStart,4))}
            </div>
          </div>
          <button onClick={() => setWeekStart(addDays(weekStart,7))}
            style={navBtn}><ChevronRight size={16}/></button>
          <button onClick={() => setWeekStart(mondayOf(iso(new Date())))}
            style={{ ...navBtn, padding:"4px 36px", fontSize:12, fontWeight:600 }}>
            Deze week
          </button>
          <button
            onClick={generateAssistentenRooster}
            disabled
            title="Nog niet actief — business rules voor assistenten moeten eerst bepaald worden"
            style={{ display:"inline-flex", alignItems:"center", gap:6, marginLeft:"auto",
                     borderRadius:7, padding:"6px 14px", fontSize:12.5, fontWeight:700,
                     cursor:"not-allowed", background:"#fff", color:C.mute,
                     border:`1px solid ${C.line}`, opacity:.7 }}>
            <Bot size={13}/> Genereer assistenten-rooster
          </button>
        </div>

        {/* generate-banner: zichtbaar als er vereisten geladen zijn */}
        {reqCount > 0 && !bannerDismissed && (
          <div style={{ padding:"0 0 10px" }}>
            <div style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap",
                          padding:"9px 14px", borderRadius:8, background:"#fff7ed",
                          border:`1px solid #fed7aa` }}>
              <Bot size={15} color="#9a3412"/>
              <span style={{ fontSize:12.5, color:C.ink }}>
                <strong>{reqCount}</strong> vereisten geladen
                {openReqCount > 0 && (
                  <span style={{ color:"#9a3412" }}> · <strong>{openReqCount}</strong> nog open</span>
                )}
                {openReqCount === 0 && reqCount > 0 && (
                  <span style={{ color:"#16a34a" }}> · alles ingepland</span>
                )}
              </span>
              <button
                onClick={generateArtsRooster}
                disabled={solveStatus==="busy" || !solverUrl?.trim()}
                style={{ display:"inline-flex", alignItems:"center", gap:6, marginLeft:4,
                         borderRadius:7, padding:"5px 14px", fontSize:12.5, fontWeight:700,
                         cursor: solverUrl?.trim() ? "pointer" : "not-allowed",
                         background:C.brand, color:"#fff", border:"none",
                         opacity: (solveStatus==="busy" || !solverUrl?.trim()) ? .65 : 1 }}>
                {solveStatus === "busy"
                  ? <><Loader2 size={13}/> Bezig…</>
                  : <><Bot size={13}/> Genereer arts-rooster</>}
              </button>
              <button
                onClick={clearArtsRooster}
                disabled={solveStatus==="busy"}
                title="Verwijdert het automatisch gegenereerde arts-rooster van deze week (handmatige invoer blijft staan)"
                style={{ display:"inline-flex", alignItems:"center", gap:6,
                         borderRadius:7, padding:"5px 12px", fontSize:12.5, fontWeight:600,
                         cursor: solveStatus==="busy" ? "not-allowed" : "pointer",
                         background:"#fff", color:"#9a3412", border:"1px solid #fed7aa",
                         opacity: solveStatus==="busy" ? .6 : 1 }}>
                <Trash2 size={13}/> Leegmaken
              </button>
              {solveMsg && (
                <span style={{ fontSize:12, display:"inline-flex", alignItems:"center", gap:4,
                               color: solveStatus==="ok" ? "#166534" : "#991b1b" }}>
                  {solveStatus==="ok"  && <CheckCircle2 size={13}/>}
                  {solveStatus==="err" && <AlertCircle  size={13}/>}
                  {solveMsg}
                </span>
              )}
              <button onClick={() => setBannerDismissed(true)}
                title="Melding verbergen"
                style={{ marginLeft:"auto", lineHeight:0, color:"#9a3412", flexShrink:0,
                         background:"transparent", border:"none", cursor:"pointer", padding:2 }}>
                <X size={14}/>
              </button>
            </div>
          </div>
        )}

        {/* palet — blijft sticky bovenin tijdens scrollen */}
        <div ref={paletRef} style={{ position:"sticky", top:0, zIndex:20, background:C.panel,
                      padding:"6px 4px 8px", margin:"0 -4px 2px",
                      boxShadow:`0 4px 8px -4px rgba(45,19,51,0.12)`,
                      borderBottom:`1px solid ${C.line}` }}>
          <div style={{ display:"flex", flexWrap:"wrap", gap:5, alignItems:"center" }}>
            <span style={{ fontSize:10, fontWeight:700, color:C.mute, letterSpacing:.4,
                           marginRight:4 }}>PALET</span>
            {dagActs.map(a => {
              const col = activityColor(a);
              return (
                <PaletteChip key={a.id} label={a.code || a.label} bg={col.bg} ink={col.ink} border={col.border}
                  onDragStart={() => setDrag({ type:"activity", id:a.id })}/>
              );
            })}
            <span style={{ width:1, background:C.line, margin:"0 4px" }}/>
            <PaletteChip label={STATUS.VRIJ.label} bg={STATUS.VRIJ.bg} ink={STATUS.VRIJ.ink} border={STATUS.VRIJ.border}
              onDragStart={() => setDrag({ type:"status", id:"VRIJ" })}/>
            <PaletteChip label={STATUS.X.label} bg={STATUS.X.bg} ink={STATUS.X.ink} border={STATUS.X.border}
              onDragStart={() => setDrag({ type:"status", id:"X" })}/>
          </div>
        </div>

        {/* grid */}
        <div style={{ borderRadius:12, border:`1px solid ${C.line}`, background:C.white }}>
          <table style={{ borderCollapse:"separate", borderSpacing:0, minWidth:912, width:"100%", tableLayout:"fixed" }}>
            <thead>
              {/* dagen */}
              <tr ref={headRow1}>
                <th rowSpan={2} style={{ ...stickyName, ...thBase, position:"sticky", top:paletH, zIndex:6, textAlign:"left",
                                         padding:"5px 12px", verticalAlign:"bottom" }}>
                  Medewerker
                </th>
                {DAYS.map((d,i) => (
                  <th key={d} colSpan={2} style={{ ...thBase, ...stickyHead(paletH), textAlign:"center", padding:"4px 4px",
                                                   borderLeft:`2.5px solid ${C.line}` }}>
                    <div style={{ fontWeight:700, fontSize:12.5, color:C.ink }}>{d}</div>
                    <div style={{ fontSize:10.5, color:C.mute }}>{fmtShort(dateOf(i))}</div>
                  </th>
                ))}
              </tr>
              {/* dagdelen + requirement-badges (OK/PBK uit Excel, Poli berekend) */}
              <tr>
                {DAYS.map((d,i) => PERIODS.map(p => {
                  const date    = dateOf(i);
                  const reqs    = [...(requirements[date]?.[p] || [])];
                  const nPoli   = poliReqs[date]?.[p] || 0;
                  for (let q=0; q<nPoli; q++) reqs.push("Poli");
                  return (
                    <th key={d+p} style={{ ...thBase, ...stickyHead(paletH + headH), padding:"2px 4px", fontSize:10, color:C.sub,
                                           verticalAlign:"top",
                                           borderLeft: p==="AM" ? `2.5px solid ${C.line}` : "none" }}>
                      <span style={{ display:"inline-flex", alignItems:"center", gap:2 }}>
                        {p==="AM" ? <Sun size={10}/> : <Sunset size={10}/>}{PER_LBL[p]}
                      </span>
                      {reqs.map((rType, idx) => {
                        const actId     = REQUIREMENT_ACT_MAP[rType];
                        const col       = COL_FOR_REQ[rType] || COL_FOR_REQ.OK;
                        // satisfied = aantal ingeplande act van dit type >= positie idx+1
                        const assignedCount = assignedCountByDP[`${date}__${p}__${actId}`] || 0;
                        const myRank   = reqs.slice(0, idx+1).filter(t => t===rType).length;
                        const satisfied = assignedCount >= myRank;
                        return (
                          <span key={rType+idx} style={{
                            display:"block", marginTop:2, textAlign:"center",
                            fontSize:9, fontWeight:800, borderRadius:3,
                            padding:"1px 4px", letterSpacing:.3,
                            background: satisfied ? col.okBg  : col.opBg,
                            color:      satisfied ? col.okInk : col.opInk,
                            border:     `1px solid ${satisfied ? col.okBd : col.opBd}`,
                          }}>{rType}</span>
                        );
                      })}
                    </th>
                  );
                }))}
              </tr>
            </thead>
            <tbody>
              {grouped.map(({ group, members }) => (
                <Fragment key={"g_"+group}>
                  {/* groepskop — klikbaar om in/uit te klappen */}
                  <tr>
                    <td colSpan={1+colCount}
                      onClick={() => toggleGroup(group)}
                      style={{ background:C.brandLt, color:C.brand, fontWeight:700, fontSize:11.5,
                               letterSpacing:.5, padding:"5px 12px", textTransform:"uppercase",
                               position:"sticky", left:0, cursor:"pointer", userSelect:"none" }}>
                      <span style={{ display:"inline-flex", alignItems:"center", gap:5 }}>
                        <ChevronDown size={13} style={{
                          transform: collapsed[group] ? "rotate(-90deg)" : "none",
                          transition:"transform .15s" }}/>
                        {group}
                        <span style={{ fontWeight:500, opacity:.6 }}>({members.length})</span>
                      </span>
                    </td>
                  </tr>
                  {!collapsed[group] && members.map((s, ri) => (
                    <tr key={s.id} style={{ background: ri % 2 ? "#faf8fb" : "transparent" }}>
                      <td style={{ ...stickyName, padding:"5px 12px", fontSize:13, fontWeight:600,
                                   color:C.ink, borderTop:`1px solid ${C.lineLt}`,
                                   background: ri % 2 ? "#faf8fb" : C.white }}>
                        {s.name || <span style={{color:C.mute}}>—</span>}
                      </td>
                      {DAYS.map((d,dayIdx) => PERIODS.map(period => {
                        const k = keyOf(s.id, dayIdx, period);
                        const asg = dagplanning[k];
                        const act = asg && asg.activityId!=="VRIJ" && asg.activityId!=="X" ? actById[asg.activityId] : null;
                        let conflict = "", soft = "";
                        if (asg && act) {
                          const r = checkEmployability(s, dateOf(dayIdx), period, act);
                          conflict = r.hard.join(", ");
                          soft = r.soft.join(", ");
                        }
                        return (
                          <td key={k} style={{
                            padding:"3px 2px", height:41,
                            borderLeft: period==="AM" ? `2.5px solid ${C.line}` : "none",
                            borderTop:`1px solid ${C.lineLt}`,
                          }}>
                            <Cell
                              assignment={asg}
                              activity={act}
                              conflict={conflict}
                              soft={soft}
                              absence={asg ? null : absenceOn(s, dateOf(dayIdx))}
                              onDrop={() => handleDrop(s.id, dayIdx, period)}
                              onClear={() => {
                                const wd = WD_MAP[new Date(dateOf(dayIdx) + "T00:00:00").getDay()];
                                const isFixed = s.fixedOff?.includes(wd) || isBiweeklyOff(s, dateOf(dayIdx), wd);
                                if (isFixed) setFreeDayOverride(`${s.id}__${dateOf(dayIdx)}__${period}`);
                                clearDagAssign(k);
                              }}
                            />
                          </td>
                        );
                      }))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {/* legenda */}
        <div style={{ display:"flex", gap:16, flexWrap:"wrap", marginTop:10, fontSize:11.5, color:C.sub }}>
          <span style={{ display:"inline-flex", alignItems:"center", gap:4 }}><Upload size={12} color="#0891b2"/> import</span>
          <span style={{ display:"inline-flex", alignItems:"center", gap:4 }}><Hand size={12} color="#7c3aed"/> handmatig</span>
          <span style={{ display:"inline-flex", alignItems:"center", gap:4 }}><Bot size={12} color="#2563eb"/> automatisch</span>
          <span style={{ display:"inline-flex", alignItems:"center", gap:4 }}><AlertTriangle size={12} color={C.err}/> hard conflict (vrije dag / vakantie / koppeling)</span>
          <span style={{ display:"inline-flex", alignItems:"center", gap:4 }}>
            <span style={{ width:10, height:10, borderRadius:3, background:ABSENCE.vakantie.bg,
                           border:`1px solid ${ABSENCE.vakantie.border}`, display:"inline-block" }}/>
            <span style={{ width:10, height:10, borderRadius:3, background:ABSENCE.cursus.bg,
                           border:`1px solid ${ABSENCE.cursus.border}`, display:"inline-block" }}/>
            vakantie / cursus (uit Personeel)
          </span>
          <span style={{ display:"inline-flex", alignItems:"center", gap:4 }}><span style={{ color:C.warn, fontSize:15, lineHeight:1 }}>•</span> voorkeur vrij</span>
        </div>

        {/* bijzonderheden */}
        <Notes weekKey={weekKey}/>
      </div>
    </div>
  );
}

const navBtn = {
  display:"inline-flex", alignItems:"center", justifyContent:"center",
  width:34, height:34, borderRadius:8, border:`1px solid ${C.line}`,
  background:C.white, color:C.sub, cursor:"pointer",
};
const stickyHead = (top) => ({ position:"sticky", top, zIndex:5 });
const thBase = { background:C.panel, borderBottom:`1px solid ${C.line}` };
const stickyName = { position:"sticky", left:0, background:C.white, zIndex:2, width:155, minWidth:155, borderRight:`2px solid ${C.line}` };
