/**
 * AppContext.jsx — v6 — centrale masterdata + planning-state
 *
 * v6: live synchronisatie via cloudSync.js — wijzigingen van anderen
 *     verschijnen direct, alleen gewijzigde velden worden opgeslagen en de
 *     dagplanning staat per week in planweeks/{maandag}.
 *
 * v5: vaardigheden vervallen volledig. Activiteiten worden nu rechtstreeks
 *     aan personeelsleden gekoppeld via staff.activityIds. Een activiteit is
 *     vrij voor iedereen zolang niemand eraan gekoppeld is; zodra >=1 persoon
 *     gekoppeld is, mogen alleen die personen ingepland worden.
 *     Week-/weekenddienst zijn nu activiteiten met kind:"dienst".
 */

import { createContext, useContext, useState, useEffect, useRef } from "react";
import { doc, getDoc, setDoc, collection, onSnapshot, writeBatch, FieldPath, deleteField } from "firebase/firestore";
import { CloudSync } from "./cloudSync";
import { db, firebaseReady } from "./firebase";

const uuid  = () => crypto.randomUUID();
export const today = () => { const d=new Date(); const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,"0"), day=String(d.getDate()).padStart(2,"0"); return `${y}-${m}-${day}`; };

/* vaste ids voor de twee dienst-activiteiten (DienstPlanning filtert hierop) */
export const ACT_WEEKDAY = "act_dienst_weekdag";
export const ACT_WEEKEND = "act_dienst_weekend";

/* mapping Excel-vereiste-type → activiteit-id in de app */
export const REQUIREMENT_ACT_MAP = { "OK": "act_ok", "PBK": "act_pbk", "Poli": "act_poli" };

/* -- 10 zachte pastelkleuren ----------------------------------- */
export const ACTIVITY_COLORS = [
  { bg:"#dbeafe", ink:"#1e40af", border:"#bfdbfe" },
  { bg:"#dcfce7", ink:"#166534", border:"#bbf7d0" },
  { bg:"#fef9c3", ink:"#854d0e", border:"#fef08a" },
  { bg:"#fae8ff", ink:"#86198f", border:"#f5d0fe" },
  { bg:"#ffedd5", ink:"#9a3412", border:"#fed7aa" },
  { bg:"#cffafe", ink:"#155e75", border:"#a5f3fc" },
  { bg:"#fce7f3", ink:"#9d174d", border:"#fbcfe8" },
  { bg:"#f0fdf4", ink:"#14532d", border:"#bbf7d0" },
  { bg:"#fff7ed", ink:"#7c2d12", border:"#fed7aa" },
  { bg:"#f1f5f9", ink:"#334155", border:"#cbd5e1" },
];

/* Zet een hex-achtergrondkleur om naar een leesbaar {bg,ink,border}-drietal.
   Donkerdere tekst + iets donkerder border, afgeleid van de gekozen bg. */
export function shadesFromHex(hex) {
  const h = hex.replace("#","");
  const r = parseInt(h.slice(0,2),16), g = parseInt(h.slice(2,4),16), b = parseInt(h.slice(4,6),16);
  const mix = (c, t, f) => Math.round(c*(1-f) + t*f);
  const border = `#${[mix(r,0,.18),mix(g,0,.18),mix(b,0,.18)].map(x=>x.toString(16).padStart(2,"0")).join("")}`;
  const ink    = `#${[mix(r,0,.55),mix(g,0,.55),mix(b,0,.55)].map(x=>x.toString(16).padStart(2,"0")).join("")}`;
  return { bg:hex, ink, border };
}

/* Centrale kleur-resolver: vrije `color` (hex) wint, anders `colorIdx` uit het
   vaste palet, anders palet[0]. Overal gebruiken i.p.v. ACTIVITY_COLORS[idx]. */
export function activityColor(a) {
  if (a?.color) return shadesFromHex(a.color);
  return ACTIVITY_COLORS[a?.colorIdx ?? 0] || ACTIVITY_COLORS[0];
}

/* -- Groepen (volgorde = weergavevolgorde op Y-as, conform rooster) -- */
export const GROUPS = ["Secretariaat", "Assistenten", "Ondersteuning", "Artsen", "Dienst-artsen"];

/* -- Activiteiten ---------------------------------------------- */
/* kind:"dag"    -> planbaar blok in de dagplanning (verschijnt in palet)
   kind:"dienst" -> dienst-inzetbaarheid (week/weekend), niet in dag-palet */
const INITIAL_ACTIVITIES = [
  { id:ACT_WEEKDAY, code:"Wd",      label:"Weekdienst",            cat:"Dienst",       kind:"dienst", periods:["AM","PM"], colorIdx:0, fromImport:false, demand:1 },
  { id:ACT_WEEKEND, code:"We",      label:"Weekenddienst",         cat:"Dienst",       kind:"dienst", periods:["AM","PM"], colorIdx:6, fromImport:false, demand:1 },

  { id:"act_a1",    code:"A1",      label:"Spreekkamer A1",        cat:"Huidtherapeut",     kind:"dag", periods:["AM","PM"], colorIdx:0, fromImport:true,  demand:1 },
  { id:"act_a2",    code:"A2",      label:"Spreekkamer A2",        cat:"Huidtherapeut",     kind:"dag", periods:["AM","PM"], colorIdx:1, fromImport:true,  demand:1 },
  { id:"act_b",     code:"B",       label:"Behandelkamer B",       cat:"Huidtherapeut",     kind:"dag", periods:["AM","PM"], colorIdx:2, fromImport:true,  demand:1 },
  { id:"act_o",     code:"O",       label:"OK-assistentie",        cat:"Huidtherapeut",     kind:"dag", periods:["AM","PM"], colorIdx:3, fromImport:false, demand:1 },
  { id:"act_poli",  code:"Poli",    label:"Polikliniek",           cat:"Huidtherapeut",     kind:"dag", periods:["AM","PM"], colorIdx:5, fromImport:true,  demand:1 },
  { id:"act_pbk",   code:"PBK",     label:"PBK",                   cat:"Huidtherapeut",     kind:"dag", periods:["AM","PM"], colorIdx:4, fromImport:false, demand:1 },
  { id:"act_ok",    code:"OK",      label:"Operatiekamer",         cat:"Huidtherapeut",     kind:"dag", periods:["AM","PM"], colorIdx:6, fromImport:false, demand:1 },
  { id:"act_cosm",  code:"Cosm",    label:"Cosmetisch spreekuur",  cat:"Huidtherapeut",     kind:"dag", periods:["AM","PM"], colorIdx:7, fromImport:false, demand:1 },
  { id:"act_sprtel",code:"spr/tel", label:"Spreekuur / telefoon",  cat:"Secretarieel", kind:"dag", periods:["AM","PM"], colorIdx:9, fromImport:false, demand:1 },
  { id:"act_machtig",code:"machtig",label:"Machtigingen",          cat:"Secretarieel", kind:"dag", periods:["AM","PM"], colorIdx:8, fromImport:false, demand:1 },
  { id:"act_huidth",code:"huidth.", label:"Huidtherapie",          cat:"Huidtherapeut",     kind:"dag", periods:["AM","PM"], colorIdx:1, fromImport:false, demand:1 },
  { id:"act_school",code:"school",  label:"School / opleiding",    cat:"Opleiding",    kind:"dag", periods:["AM","PM"], colorIdx:3, fromImport:false, demand:1 },
];

/* -- Medewerkers ----------------------------------------------- */
/* activityIds = activiteiten waaraan deze persoon gekoppeld is.
   Leeg laten = inzetbaar op alle vrije (ongekoppelde) activiteiten. */
const S = (id, name, role, group, activityIds=[]) => ({
  id, name, role, group, contractHours:36,
  fixedOff:[], preferOff:[], biweeklyOff:[], activityIds, absences:[],
});

const INITIAL_STAFF = [
  S("cora",    "Cora",         "secretaresse", "Secretariaat"),

  S("wendy",   "Wendy",        "assistent",    "Assistenten"),
  S("mardy",   "Mardy",        "assistent",    "Assistenten"),
  S("celsey",  "Celsey",       "assistent",    "Assistenten"),
  S("mariska", "Mariska",      "assistent",    "Assistenten"),
  S("maaike",  "Maaike",       "assistent",    "Assistenten"),
  S("martine", "Martine",      "assistent",    "Assistenten"),
  S("rolendis","Rolendis",     "assistent",    "Assistenten"),

  S("francis", "Francis",      "assistent",    "Ondersteuning"),
  S("anita",   "Anita",        "assistent",    "Ondersteuning"),
  S("liesbeth","Liesbeth",     "pa_io",        "Ondersteuning"),
  S("sanne",   "Sanne",        "huidtherapeut","Ondersteuning", ["act_huidth"]),

  S("citgez",  "Dr. Citgez",       "dokter",   "Artsen", [ACT_WEEKDAY, ACT_WEEKEND]),
  S("jippes",  "Dr. Jippes",       "dokter",   "Artsen", [ACT_WEEKDAY, ACT_WEEKEND]),
  S("dijkst",  "Dr. Dijksterhuis", "dokter",   "Artsen", [ACT_WEEKDAY, ACT_WEEKEND]),
];

/* -- Demo dagplanning (week 22-06-2026) ------------------------ */
const WK = "2026-06-22";
const INITIAL_DAGPLANNING = {
  [`${WK}__cora__0__AM`]:   { activityId:"act_b",       source:"import" },
  [`${WK}__cora__0__PM`]:   { activityId:"act_machtig",  source:"import" },
  [`${WK}__wendy__0__AM`]:  { activityId:"act_a1",       source:"manual" },
  [`${WK}__wendy__0__PM`]:  { activityId:"act_a2",       source:"manual" },
  [`${WK}__jippes__0__AM`]: { activityId:"act_poli",     source:"import" },
  [`${WK}__sanne__2__AM`]:  { activityId:"act_huidth",   source:"import" },
  [`${WK}__sanne__2__PM`]:  { activityId:"act_huidth",   source:"import" },
};

const INITIAL_NOTES = {
  [WK]: [
    { id:"n1", dayIdx:0, time:"16:30", text:"Wendy kennismakingsgesprek stagiair" },
    { id:"n2", dayIdx:3, time:"",      text:"Ochtend gezamenlijk OK Jippes en Dijksterhuis" },
  ],
};

/* -- Dienst: week- en weekenddienst ---------------------------- */
export const DIENST_WEEK_STARTS = ["2026-06-22","2026-06-29","2026-07-06","2026-07-13"];
const _dwd = (start, off) => { const d=new Date(start+"T00:00:00"); d.setDate(d.getDate()+off); const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,"0"),dy=String(d.getDate()).padStart(2,"0"); return `${y}-${m}-${dy}`; };

const WEEKDAY_SOLUTION = [
  ["dijkst","dijkst","dijkst","citgez","citgez"],
  ["citgez","jippes","jippes","jippes","jippes"],
  ["citgez","jippes","jippes","jippes","jippes"],
  ["dijkst","dijkst","dijkst","dijkst","citgez"],
];
const INITIAL_DIENST_WEEKDAY = (() => {
  const o = {};
  WEEKDAY_SOLUTION.forEach((row, w) =>
    row.forEach((sid, i) => { o[_dwd(DIENST_WEEK_STARTS[w], i)] = { staffId: sid, source: "auto" }; }));
  return o;
})();
const INITIAL_DIENST_WEEKEND = {};
const INITIAL_DIENST_CARRY = {
  weekday: { citgez:12, jippes:10, dijkst:11 },
  weekend: { citgez:4,  jippes:3,  dijkst:5  },
};

/* ── Per-persoon ICS-agenda genereren ──────────────────────────────
   Combineert dagplanning-toewijzingen (Mo 08:00-13:00 / Mi 13:00-16:00),
   weekdienst en weekenddienst (hele dag) voor één medewerker tot één
   geldig .ics-bestand. Wordt gepubliceerd naar Firestore publicAgenda/{id}
   en live geserveerd door de Netlify Function op /agenda/{id}.ics. */
const PERIOD_TIMES = { AM: ["08:00:00", "13:00:00"], PM: ["13:00:00", "16:00:00"] };

function icsEscape(s) {
  return String(s)
    .replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;")
    .replace(/\r?\n/g, "\\n");   // voorkomt ICS header-injectie via regeleindes in namen/labels
}

/* Tijdstempel (UTC) + volgnummer: zonder DTSTAMP is een VEVENT ongeldig, en
   zonder oplopende SEQUENCE/LAST-MODIFIED weigeren agenda's een gewijzigde
   afspraak te vervangen — dan blijft de oude versie zichtbaar staan. */
function icsStamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth()+1)}${p(d.getUTCDate())}`
       + `T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}
const nextDay = (dateStr) => {
  const dt = new Date(dateStr + "T00:00:00"); dt.setDate(dt.getDate() + 1);
  const y=dt.getFullYear(), m=String(dt.getMonth()+1).padStart(2,"0"), d=String(dt.getDate()).padStart(2,"0");
  return `${y}${m}${d}`;
};

export function buildPersonICS(staffId, staffName, dagplanning, activities, dienstWeekday, dienstWeekend) {
  const actById = Object.fromEntries(activities.map(a => [a.id, a]));
  const STAMP = icsStamp();
  const SEQ   = Math.floor((Date.now() - Date.UTC(2020, 0, 1)) / 60000); // loopt per minuut op
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AfdelingsPlan//NL",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(staffName)} — AfdelingsPlan`,
    "X-WR-TIMEZONE:Europe/Amsterdam",
    "X-PUBLISHED-TTL:PT1H",
  ];

  /* UID is stabiel per dagdeel-vakje (persoon + datum + dagdeel), los van
     WAT erin staat. Verandert een vakje van "Vrij" naar "Polikliniek", dan
     blijft de UID gelijk en vervangt de agenda de afspraak — in plaats van
     er een tweede naast te zetten en de oude als spook te laten staan. */
  const slotUid = (dateStr, period) => `afdplan-${staffId}-${dateStr}-${period}@afdelingsplan`;

  const addTimed = (dateStr, period, summary, uid) => {
    const [hS, hE] = PERIOD_TIMES[period];
    const d = dateStr.replace(/-/g, "");
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${STAMP}`);
    lines.push(`DTSTART:${d}T${hS.replace(/:/g,"")}`);
    lines.push(`DTEND:${d}T${hE.replace(/:/g,"")}`);
    lines.push(`SUMMARY:${icsEscape(summary)}`);
    lines.push(`SEQUENCE:${SEQ}`);
    lines.push(`LAST-MODIFIED:${STAMP}`);
    lines.push("END:VEVENT");
  };
  const addAllDay = (dateStr, summary, uid) => {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${STAMP}`);
    lines.push(`DTSTART;VALUE=DATE:${dateStr.replace(/-/g,"")}`);
    lines.push(`DTEND;VALUE=DATE:${nextDay(dateStr)}`);
    lines.push(`SUMMARY:${icsEscape(summary)}`);
    lines.push(`SEQUENCE:${SEQ}`);
    lines.push(`LAST-MODIFIED:${STAMP}`);
    lines.push("END:VEVENT");
  };
  /* Opruim-afspraak: vertelt de agenda expliciet dat een afspraak met deze
     UID weg moet. Nodig voor spoken die door de ÓÚDE UID-opzet zijn ontstaan
     (die UID komt nergens meer voor, dus zou de agenda hem nooit opruimen). */
  const addCancelled = (dateStr, uid) => {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${STAMP}`);
    lines.push(`DTSTART;VALUE=DATE:${dateStr.replace(/-/g,"")}`);
    lines.push(`DTEND;VALUE=DATE:${nextDay(dateStr)}`);
    lines.push("SUMMARY:(vervallen)");
    lines.push("STATUS:CANCELLED");
    lines.push(`SEQUENCE:${SEQ}`);
    lines.push(`LAST-MODIFIED:${STAMP}`);
    lines.push("END:VEVENT");
  };

  /* Dagplanning: sleutel = weekMaandag__staffId__dayIdx__period */
  for (const [key, val] of Object.entries(dagplanning)) {
    if (!val?.activityId) continue;
    const [wkMon, sid, dayIdxStr, period] = key.split("__");
    if (sid !== staffId) continue;
    if (!PERIOD_TIMES[period]) continue;               // onbekend dagdeel = corrupte sleutel
    const dayIdx = parseInt(dayIdxStr);
    if (!(dayIdx >= 0 && dayIdx <= 6)) continue;
    const d = new Date(wkMon + "T00:00:00");
    if (isNaN(d)) continue;                            // onleesbare weeksleutel overslaan
    d.setDate(d.getDate() + dayIdx);
    const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,"0"), dy=String(d.getDate()).padStart(2,"0");
    const dateStr = `${y}-${m}-${dy}`;
    const uid = slotUid(dateStr, period);

    if (val.activityId === "VRIJ") {
      addAllDay(dateStr, "Vrij", uid);
      // ruim een eventueel spook op uit de oude UID-opzet (toen was dit een activiteit)
      addCancelled(dateStr, `afdplan-${staffId}-${dateStr}-${period}-dag@afdelingsplan`);
    } else if (val.activityId === "X") {
      continue; // "niet werkzaam" — geen agenda-item
    } else {
      const label = actById[val.activityId]?.label || actById[val.activityId]?.code || val.activityId;
      addTimed(dateStr, period, label, uid);
      // ruim een eventueel spook op uit de oude UID-opzet (toen stond hier "Vrij")
      addCancelled(dateStr, `afdplan-${staffId}-${dateStr}-vrij-${period}@afdelingsplan`);
    }
  }

  /* Weekdienst — hele dag */
  for (const [dateStr, a] of Object.entries(dienstWeekday || {})) {
    if (a?.staffId === staffId) addAllDay(dateStr, "Weekdienst", `afdplan-${staffId}-${dateStr}-weekdag@afdelingsplan`);
  }
  /* Weekenddienst — hele dag */
  for (const [dateStr, a] of Object.entries(dienstWeekend || {})) {
    if (a?.staffId === staffId) addAllDay(dateStr, a.holiday ? `Feestdagdienst (${a.holiday})` : "Weekenddienst", `afdplan-${staffId}-${dateStr}-weekend@afdelingsplan`);
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

/* -- Migratie: oude masterdata (met skills) -> nieuw model ----- */
const SKILL_TO_ACT = {
  dienst_weekdag: ACT_WEEKDAY,
  dienst_weekend: ACT_WEEKEND,
  huidtherapie:   "act_huidth",
};
function migrateStaff(list) {
  return (list || []).map(s => {
    if (Array.isArray(s.activityIds)) return { biweeklyOff:[], ...s };  // al nieuw model, vul evt. ontbrekend veld aan
    const activityIds = (s.skills || [])
      .map(k => SKILL_TO_ACT[k]).filter(Boolean);
    const { skills, ...rest } = s;
    return { biweeklyOff:[], ...rest, activityIds };
  });
}
function migrateActivities(list) {
  return (list || []).map(a => {
    const { skillId, ...rest } = a;
    const kind = a.kind || (a.id === ACT_WEEKDAY || a.id === ACT_WEEKEND ? "dienst" : "dag");
    const cat  = a.cat === "Klinisch" ? "Huidtherapeut" : a.cat;
    return { ...rest, kind, cat };
  });
}

/* -- Context --------------------------------------------------- */
const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [staff,       setStaff]       = useState(INITIAL_STAFF);
  const [activities,  setActivities]  = useState(INITIAL_ACTIVITIES);
  const [dagplanning, setDagplanning] = useState(INITIAL_DAGPLANNING);
  /* Onthoudt welke normaal-vaste-vrije dagdelen (fixedOff/biweeklyOff) de
     gebruiker bewust heeft vrijgegeven, zodat het auto-VRIJ-effect in
     DagPlanning ze niet meteen weer dichttimmert. Sleutel: staffId__date__period. */
  const [freeDayOverrides, setFreeDayOverrides] = useState({});
  const setFreeDayOverride   = (key) => setFreeDayOverrides(p => ({ ...p, [key]: true }));
  const clearFreeDayOverride = (key) => setFreeDayOverrides(p => { const n={...p}; delete n[key]; return n; });
  const [notes,       setNotes]       = useState(INITIAL_NOTES);
  const [dienstWeekday, setDienstWeekday] = useState(INITIAL_DIENST_WEEKDAY);
  const [dienstWeekend, setDienstWeekend] = useState(INITIAL_DIENST_WEEKEND);
  const [dienstCarry, setDienstCarry]     = useState(INITIAL_DIENST_CARRY);
  /* wis de carry-in (startsaldo) van de fairness-telling — voor testen */
  const clearDienstCarry = () => setDienstCarry({ weekday:{}, weekend:{} });
  const [solverUrl,   setSolverUrl]       = useState("");
  /* requirements: { "2026-01-05": { AM: ["OK"], PM: ["PBK"] } }
     Geladen via /parse-requirements endpoint; aparte Firestore-doc */
  const [requirements, setRequirementsState] = useState({});
  const setRequirements  = (reqs) => setRequirementsState(reqs);
  const clearRequirements = ()   => setRequirementsState({});
  /* uitkomst van de arts-solver: teruggegeven OK/PBK + berekende Poli */
  const [returnedReqs, setReturnedReqs] = useState([]);   // [{date,period,type}]
  const [poliReqs,     setPoliReqs]     = useState({});    // {date:{AM:n,PM:n}}
  /* verwijder alle geplande OK/PBK/Poli uit de dagplanning (ongeacht source).
     Retourneert het aantal verwijderde cellen zodat de UI feedback kan geven. */
  const clearArtsPlanning = () => {
    const artsActs = new Set(["act_ok", "act_pbk", "act_poli"]);
    /* removed vooraf tellen op de huidige state — setDagplanning's updater-fn
       loopt pas tijdens Reacts volgende render-cyclus, dus mutatie daarin
       is hier nog niet zichtbaar als we synchroon een return-waarde nodig hebben */
    const removed = Object.values(dagplanning).filter(v => artsActs.has(v?.activityId)).length;
    setDagplanning(p => {
      const n = {};
      for (const [k, v] of Object.entries(p)) {
        if (artsActs.has(v?.activityId)) continue;
        n[k] = v;
      }
      return n;
    });
    setReturnedReqs([]);
    setPoliReqs({});
    return removed;
  };

  /* Wist ALLE weekdienst- en weekenddienst-toewijzingen voor een heel jaar
     (niet alleen de zichtbare weken in de navigator). Los van carry-in —
     dit raakt de daadwerkelijke roostertoewijzingen. Retourneert het aantal
     verwijderde dagen zodat de UI feedback kan geven. */
  const clearDienstYear = (year) => {
    const yr = String(year);
    let removedWd = 0, removedWe = 0;
    for (const d of Object.keys(dienstWeekday)) if (d.startsWith(yr)) removedWd++;
    for (const d of Object.keys(dienstWeekend)) if (d.startsWith(yr)) removedWe++;
    setDienstWeekday(p => {
      const n = {};
      for (const [d, v] of Object.entries(p)) if (!d.startsWith(yr)) n[d] = v;
      return n;
    });
    setDienstWeekend(p => {
      const n = {};
      for (const [d, v] of Object.entries(p)) if (!d.startsWith(yr)) n[d] = v;
      return n;
    });
    return { removedWd, removedWe };
  };

  /* Publiceer voor elke medewerker een actuele .ics naar Firestore
     publicAgenda/{staffId} — wordt live geserveerd via de Netlify Function
     op /agenda/{staffId}.ics. Retourneert {ok, failed} met staffId-lijsten. */
  const [publishStatus, setPublishStatus] = useState(null); // null|"busy"|"done"|"err"
  const publishAgendas = async () => {
    if (!firebaseReady || !db) {
      setPublishStatus("err");
      return { ok:[], failed: staff.map(s=>s.id), reason:"Geen Firestore-verbinding" };
    }
    setPublishStatus("busy");
    const ok = [], failed = [];
    for (const s of staff) {
      try {
        const ics = buildPersonICS(s.id, s.name, dagplanning, activities, dienstWeekday, dienstWeekend);
        await setDoc(doc(collection(db, "publicAgenda"), s.id), {
          ics, name:s.name, updatedAt: new Date().toISOString(),
        });
        ok.push(s.id);
      } catch (e) {
        failed.push(s.id);
      }
    }
    setPublishStatus(failed.length === 0 ? "done" : "err");
    return { ok, failed };
  };

  const [loaded,      setLoaded]          = useState(false);
  const [cloud,       setCloud]           = useState(firebaseReady ? "verbinden" : "lokaal");

  /* Activities CRUD */
  const addActivity    = (a)  => setActivities(p => [...p, { id:uuid(), code:"", demand:1, fromImport:false, periods:["AM","PM"], colorIdx:0, kind:"dag", ...a }]);
  const updateActivity = (u)  => setActivities(p => p.map(x => x.id===u.id ? u : x));
  const deleteActivity = (id) => {
    setActivities(p => p.filter(x => x.id!==id));
    setStaff(p => p.map(s => s.activityIds?.includes(id)
      ? { ...s, activityIds: s.activityIds.filter(a => a!==id) } : s));
    setDagplanning(p => {
      const next = { ...p };
      for (const k of Object.keys(next)) if (next[k]?.activityId === id) delete next[k];
      return next;
    });
  };

  /* Staff CRUD */
  const addStaff    = ()   => setStaff(p => [...p, {
    id:uuid(), name:"", role:"assistent", group:GROUPS[0], contractHours:36,
    fixedOff:[], preferOff:[], biweeklyOff:[], activityIds:[], absences:[],
  }]);
  const updateStaff = (u)  => setStaff(p => p.map(s => s.id===u.id ? u : s));
  const deleteStaff = (id) => {
    setStaff(p => p.filter(s => s.id!==id));
    setDagplanning(p => {
      const next = { ...p };
      for (const k of Object.keys(next)) if (k.split("__")[1] === id) delete next[k];
      return next;
    });
    setDienstWeekday(p => { const n={...p}; for (const k of Object.keys(n)) if (n[k]?.staffId===id) delete n[k]; return n; });
    setDienstWeekend(p => { const n={...p}; for (const k of Object.keys(n)) if (n[k]?.staffId===id) delete n[k]; return n; });
    setFreeDayOverrides(p => { const n={...p}; for (const k of Object.keys(n)) if (k.split("__")[0]===id) delete n[k]; return n; });
  };

  /* Dienst week/weekend */
  const setWeekdayDuty   = (date, val) => setDienstWeekday(p => ({ ...p, [date]: val }));
  const clearWeekdayDuty = (date)      => setDienstWeekday(p => { const n={...p}; delete n[date]; return n; });

  /* weekenddienst: altijd za+zo als één atomaire state-update behandelen */
  const _wePair = (date) => {
    const isSat = new Date(date + "T00:00:00").getDay() === 6;
    const other = new Date(date + "T00:00:00");
    other.setDate(other.getDate() + (isSat ? 1 : -1));
    const y = other.getFullYear(), m = String(other.getMonth()+1).padStart(2,"0"), d = String(other.getDate()).padStart(2,"0");
    return `${y}-${m}-${d}`;
  };
  const setWeekendDuty    = (date, val) => setDienstWeekend(p => ({ ...p, [date]: val }));
  /* partner krijgt dezelfde arts, maar niet de feestdagnaam van deze dag */
  const setWeekendPair    = (date, val) => { const pair=_wePair(date); setDienstWeekend(p => { const n={ ...p, [date]: val }; if (!n[pair]) { const { holiday, ...rest } = val; n[pair] = rest; } return n; }); };
  const clearWeekendDuty  = (date)      => setDienstWeekend(p => { const n={...p}; delete n[date]; return n; });
  const clearWeekendPair  = (date)      => { const pair=_wePair(date); setDienstWeekend(p => { const n={...p}; delete n[date]; delete n[pair]; return n; }); };

  const weekdayDutyCount = (sid) => Object.values(dienstWeekday).filter(v => v?.staffId===sid).length;
  /* tel 0,5 per weekenddag (za=0,5 + zo=0,5 = 1,0 per volledig weekend) */
  const weekendDutyCount = (sid) =>
    Object.values(dienstWeekend).filter(v => v?.staffId === sid).length * 0.5;

  /* Dagplanning */
  const setDagAssign   = (key, value) => setDagplanning(p => ({ ...p, [key]: value }));
  const clearDagAssign = (key)        => setDagplanning(p => { const n={...p}; delete n[key]; return n; });

  /* Notities per week */
  const addNote    = (wk, note)      => setNotes(p => ({ ...p, [wk]: [...(p[wk]||[]), { id:uuid(), ...note }] }));
  const updateNote = (wk, id, patch) => setNotes(p => ({ ...p, [wk]: (p[wk]||[]).map(n => n.id===id ? {...n,...patch} : n) }));
  const deleteNote = (wk, id)        => setNotes(p => ({ ...p, [wk]: (p[wk]||[]).filter(n => n.id!==id) }));

  /* Impact-helpers */
  const activityUsage  = (id) => Object.values(dagplanning).filter(v => v?.activityId===id);
  const activityStaff  = (id) => staff.filter(s => s.activityIds?.includes(id));
  const staffPlanUsage = (id) => Object.keys(dagplanning).filter(k => k.split("__")[1]===id);

  /* -- Firestore: live synchronisatie (zie cloudSync.js) -------
     Live luisteren naar wijzigingen van anderen; alleen gewijzigde velden
     opslaan; dagplanning per week in planweeks/{maandag}. */
  const slices = { staff, activities, dagplanning, notes, dienstWeekday, dienstWeekend,
                   freeDayOverrides, dienstCarry, solverUrl, requirements };
  const slicesRef = useRef(slices);
  slicesRef.current = slices;
  const syncRef = useRef(null);
  useEffect(() => {
    if (!firebaseReady || !db) { setLoaded(true); return; }
    const setters = { staff:setStaff, activities:setActivities, dagplanning:setDagplanning, notes:setNotes,
                      dienstWeekday:setDienstWeekday, dienstWeekend:setDienstWeekend,
                      freeDayOverrides:setFreeDayOverrides, dienstCarry:setDienstCarry,
                      solverUrl:setSolverUrl, requirements:setRequirementsState };
    const sync = new CloudSync(
      { db, doc, collection, getDoc, onSnapshot, writeBatch, FieldPath, deleteField },
      {
        getSlices: () => slicesRef.current,
        /* ref direct bijwerken, zodat een volgende snapshot vóór de render
           de juiste lokale waarde ziet; React past fn toe op de echte state */
        update: (name, fn) => {
          slicesRef.current = { ...slicesRef.current, [name]: fn(slicesRef.current[name]) };
          setters[name](fn);
        },
        onStatus: setCloud,
        onLoaded: () => setLoaded(true),
        seed: { staff:INITIAL_STAFF, activities:INITIAL_ACTIVITIES, dagplanning:INITIAL_DAGPLANNING,
                notes:INITIAL_NOTES, dienstWeekday:INITIAL_DIENST_WEEKDAY, dienstWeekend:INITIAL_DIENST_WEEKEND,
                dienstCarry:INITIAL_DIENST_CARRY, freeDayOverrides:{} },
        migrateStaff, migrateActivities,
      });
    syncRef.current = sync;
    sync.start();
    /* openstaande wijzigingen nog wegschrijven bij sluiten/wegklikken */
    const flushNow = () => sync.flush();
    const onVis = () => { if (document.visibilityState === "hidden") flushNow(); };
    window.addEventListener("beforeunload", flushNow);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      sync.flush(); sync.stop();
      window.removeEventListener("beforeunload", flushNow);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  useEffect(() => {
    if (loaded) syncRef.current?.schedule();
  }, [staff, activities, dagplanning, notes, dienstWeekday, dienstWeekend,
      freeDayOverrides, dienstCarry, solverUrl, requirements, loaded]);

  return (
    <AppContext.Provider value={{
      activities, addActivity, updateActivity, deleteActivity, activityUsage, activityStaff,
      staff, addStaff, updateStaff, deleteStaff, staffPlanUsage,
      dagplanning, setDagAssign, clearDagAssign,
      freeDayOverrides, setFreeDayOverride, clearFreeDayOverride,
      notes, addNote, updateNote, deleteNote,
      dienstWeekday, dienstWeekend, dienstCarry, clearDienstCarry,
      setWeekdayDuty, clearWeekdayDuty, setWeekendDuty, clearWeekendDuty,
      setWeekendPair, clearWeekendPair,
      weekdayDutyCount, weekendDutyCount,
      solverUrl, setSolverUrl,
      requirements, setRequirements, clearRequirements,
      returnedReqs, setReturnedReqs, poliReqs, setPoliReqs, clearArtsPlanning,
      clearDienstYear,
      publishAgendas, publishStatus,
      loaded, cloud, firebaseReady,
      /* openstaande wijzigingen direct wegschrijven (bv. vóór uitloggen) */
      flushCloud: () => syncRef.current?.flush() || Promise.resolve(),
      today,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export const useApp = () => useContext(AppContext);
