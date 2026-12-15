/**
 * Admin.jsx — v4
 *
 * Eén masterdata-sectie: activiteiten (planbare blokken + dienst-inzetbaarheid).
 * v4: vaardigheden vervallen. Activiteiten worden in Personeel aan medewerkers
 *     gekoppeld; hier beheer je naam/code/categorie/dagdelen/kleur en soort
 *     (dag of dienst). De koppel-telling is read-only.
 */

import { useState, useEffect, Fragment } from "react";
import {
  Settings, Plus, Pencil, Trash2, Check, X,
  CalendarClock, Sun, Sunset, Users, Upload, FileText, AlertCircle, CheckCircle2,
  CalendarDays, Copy, Loader2, Search,
} from "lucide-react";
import { useApp, ACTIVITY_COLORS, activityColor } from "./AppContext";
import ConfirmDialog from "./ConfirmDialog";
import C from "./tokens";

const VERSION = "v4";


const ACT_CATS   = ["Huidtherapeut", "Arts", "PA", "DA", "Secretarieel", "Opleiding", "Dienst"];
const PERIODS    = ["AM", "PM"];
const PERIOD_LBL = { AM:"Ochtend", PM:"Middag" };
const KINDS = [
  { id:"dag",    label:"Dagplanning" },
  { id:"dienst", label:"Dienst (week/weekend)" },
];

/* ================================================================
   ACTIVITEITEN
   ================================================================ */

const emptyActivity = (colorIdx) => ({
  label:"", code:"", cat:"Huidtherapeut", kind:"dag",
  periods:["AM","PM"], colorIdx, fromImport:false, demand:1,
});

function ColorPicker({ activity, onChange }) {
  const cur = activityColor(activity);
  const paletActive = !activity.color; // palet actief zolang er geen vrije kleur is
  return (
    <div style={{ display:"flex", gap:5, flexWrap:"wrap", alignItems:"center" }}>
      {ACTIVITY_COLORS.map((c, i) => {
        const on = paletActive && (activity.colorIdx ?? 0) === i;
        return (
          <button key={i} onClick={() => onChange({ colorIdx:i, color:null })} title={`Kleur ${i+1}`}
            style={{
              width:22, height:22, borderRadius:5, cursor:"pointer",
              background:c.bg, border:`2px solid ${on ? c.ink : c.border}`,
              outline: on ? `2px solid ${c.ink}` : "none", outlineOffset:1,
            }}/>
        );
      })}
      {/* vrije kleurkiezer */}
      <label title="Eigen kleur kiezen"
        style={{ display:"inline-flex", alignItems:"center", gap:6, marginLeft:4,
                 padding:"2px 8px 2px 4px", borderRadius:6, cursor:"pointer",
                 border:`2px solid ${activity.color ? cur.ink : "#e2e8f0"}`,
                 background: activity.color ? cur.bg : "#fff" }}>
        <input type="color" value={activity.color || cur.bg}
          onChange={e => onChange({ color:e.target.value })}
          style={{ width:22, height:22, border:"none", borderRadius:4, padding:0,
                   background:"none", cursor:"pointer" }}/>
        <span style={{ fontSize:11, fontWeight:600, color: activity.color ? cur.ink : "#64748b" }}>
          Eigen
        </span>
      </label>
    </div>
  );
}

function PeriodPicker({ value, onChange }) {
  return (
    <div style={{ display:"flex", gap:6 }}>
      {PERIODS.map(p => {
        const on = value.includes(p);
        return (
          <button key={p}
            onClick={() => onChange(on && value.length>1 ? value.filter(x=>x!==p) : [...new Set([...value,p])])}
            style={{
              display:"flex", alignItems:"center", gap:4,
              borderRadius:6, padding:"4px 10px", fontSize:12, fontWeight:600, cursor:"pointer",
              background: on ? C.brand : C.panel, color: on ? "#fff" : C.sub,
              border:`1px solid ${on ? C.brand : C.line}`,
            }}>
            {p==="AM" ? <Sun size={12}/> : <Sunset size={12}/>} {PERIOD_LBL[p]}
          </button>
        );
      })}
    </div>
  );
}

function ActivityCard({ activity, linkedStaff, onSave, onDelete }) {
  const [open,  setOpen]  = useState(false);
  const [draft, setDraft] = useState(activity);
  const [dirty, setDirty] = useState(false);
  /* wijziging van elders (live sync) overnemen zolang je hier niet bewerkt */
  useEffect(() => { if (!dirty) setDraft(activity); }, [activity]); // eslint-disable-line react-hooks/exhaustive-deps

  const upd    = (f,v) => { setDraft(d => ({...d,[f]:v})); setDirty(true); };
  const save   = () => { onSave(draft); setDirty(false); setOpen(false); };
  const cancel = () => { setDraft(activity); setDirty(false); setOpen(false); };

  const col      = activityColor(draft);
  const isDienst = draft.kind === "dienst";

  return (
    <>
      <tr style={{ borderBottom: open ? "none" : `1px solid ${C.line}`,
                   background: open ? C.brandLt : C.white }}
          onMouseEnter={e => { if (!open) e.currentTarget.style.background=C.panel; }}
          onMouseLeave={e => { if (!open) e.currentTarget.style.background=C.white; }}>
        {/* kleur + code */}
        <td style={{ padding:"9px 12px", width:96 }}>
          <div style={{ display:"flex", alignItems:"center", gap:6 }}>
            <div style={{ width:10, height:10, borderRadius:3, flexShrink:0,
                          background:col.bg, border:`2px solid ${col.ink}` }}/>
            {draft.code
              ? <span style={{ background:col.bg, color:col.ink, border:`1px solid ${col.ink}33`,
                               borderRadius:5, padding:"1px 6px", fontSize:11.5, fontWeight:800 }}>
                  {draft.code}
                </span>
              : <span style={{ color:C.mute, fontSize:11 }}>—</span>}
          </div>
        </td>
        {/* naam */}
        <td style={{ padding:"9px 12px", fontSize:13.5, fontWeight:600, color:C.ink }}>
          {draft.label || <span style={{color:C.mute}}>Naamloos</span>}
          {dirty && <span style={{ fontSize:10, color:C.warn, fontWeight:600, marginLeft:6 }}>●</span>}
        </td>
        {/* categorie */}
        <td style={{ padding:"9px 12px" }}>
          <CatBadge bg={col.bg} ink={col.ink}>{draft.cat}</CatBadge>
        </td>
        {/* soort */}
        <td style={{ padding:"9px 12px" }}>
          <span style={{ fontSize:11.5, fontWeight:700, borderRadius:99, padding:"2px 10px",
                         background: isDienst ? "#fae8ff" : "#dcfce7",
                         color: isDienst ? "#86198f" : "#166534" }}>
            {isDienst ? "Dienst" : "Dag"}
          </span>
        </td>
        {/* gekoppeld */}
        <td style={{ padding:"9px 12px", fontSize:12, color: linkedStaff.length ? C.sub : C.mute }}>
          {linkedStaff.length
            ? <span style={{ display:"inline-flex", alignItems:"center", gap:4 }}>
                <Users size={12}/> {linkedStaff.length}
              </span>
            : <span style={{ color:C.line }}>vrij voor allen</span>}
        </td>
        {/* acties */}
        <td style={{ padding:"9px 12px" }}>
          <div style={{ display:"flex", gap:6, justifyContent:"flex-end" }}>
            <Btn onClick={() => setOpen(o=>!o)}>
              <Pencil size={12}/> {open ? "Sluiten" : "Bewerken"}
            </Btn>
            <Btn danger onClick={onDelete}><Trash2 size={12}/></Btn>
          </div>
        </td>
      </tr>
      {open && (
        <tr style={{ borderBottom:`1px solid ${C.line}` }}>
          <td colSpan={6} style={{ padding:"14px 18px 18px", background:C.brandLt }}>
            <div style={{ display:"grid", gap:14, gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))" }}>
              <FormField label="Code (kort, in de cel)">
                <input value={draft.code} onChange={e=>upd("code",e.target.value)}
                  placeholder="bv. A1, OK, Poli" maxLength={8} style={iStyle}/>
              </FormField>
              <FormField label="Naam (volledig)">
                <input value={draft.label} onChange={e=>upd("label",e.target.value)} style={iStyle}/>
              </FormField>
              <FormField label="Categorie">
                <select value={draft.cat} onChange={e=>upd("cat",e.target.value)} style={iStyle}>
                  {ACT_CATS.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </FormField>
              <FormField label="Soort">
                <select value={draft.kind} onChange={e=>upd("kind",e.target.value)} style={iStyle}>
                  {KINDS.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
                </select>
              </FormField>
              <FormField label="Aantal personen (demand)">
                <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                  <input type="number" min={1} max={5} value={draft.demand}
                    onChange={e=>upd("demand",Math.max(1,+e.target.value))}
                    style={{ ...iStyle, width:64 }}/>
                  <span style={{ color:C.mute, fontSize:12 }}>persoon/personen tegelijk</span>
                </div>
              </FormField>
              <FormField label="Dagdelen">
                <PeriodPicker value={draft.periods||["AM","PM"]} onChange={v=>upd("periods",v)}/>
              </FormField>
              <FormField label="Kleur">
                <ColorPicker activity={draft}
                  onChange={patch => { setDraft(d => ({...d, ...patch})); setDirty(true); }}/>
              </FormField>
              <FormField label="Importeerbaar via Excel">
                <label style={{ display:"flex", alignItems:"center", gap:8, cursor:"pointer" }}>
                  <input type="checkbox" checked={draft.fromImport}
                    onChange={e=>upd("fromImport",e.target.checked)}
                    style={{ width:16, height:16 }}/>
                  <span style={{ fontSize:13, color:C.sub }}>
                    Deze activiteit kan vanuit Excel-import worden ingeladen
                  </span>
                </label>
              </FormField>
            </div>

            {/* gekoppelde medewerkers — read-only, beheer in Personeel */}
            <div style={{ marginTop:14, padding:"10px 12px", borderRadius:8,
                          background:C.white, border:`1px solid ${C.line}` }}>
              <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:4 }}>
                <Users size={13} color={C.brand}/>
                <span style={{ fontSize:12, fontWeight:700, color:C.sub }}>Gekoppelde medewerkers</span>
              </div>
              {linkedStaff.length ? (
                <p style={{ fontSize:12.5, color:C.ink, margin:0 }}>
                  {linkedStaff.map(s => s.name).join(", ")}.
                  <span style={{ color:C.mute }}> Alleen zij zijn op deze activiteit inzetbaar.</span>
                </p>
              ) : (
                <p style={{ fontSize:12.5, color:C.mute, margin:0 }}>
                  Niemand gekoppeld — vrij voor iedereen. Koppelen doe je per medewerker onder Personeel.
                </p>
              )}
            </div>

            <div style={{ display:"flex", gap:10, marginTop:16, paddingTop:14, borderTop:`1px solid ${C.line}` }}>
              <Btn primary onClick={save}><Check size={13}/> Opslaan</Btn>
              <Btn onClick={cancel}><X size={13}/> Annuleren</Btn>
              <Btn danger onClick={onDelete} style={{ marginLeft:"auto" }}><Trash2 size={13}/> Verwijderen</Btn>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/* ================================================================
   HOOFDCOMPONENT
   ================================================================ */

export default function Admin() {
  const {
    activities, addActivity, updateActivity, deleteActivity, activityUsage, activityStaff,
    requirements, setRequirements, clearRequirements, solverUrl,
    returnedReqs, clearArtsPlanning, dienstCarry, clearDienstCarry,
    clearDienstYear, dienstWeekday, dienstWeekend,
    staff, publishAgendas, publishStatus,
  } = useApp();

  const [toDelAct,   setToDelAct] = useState(null);
  const [actCatFilter, setActCat] = useState("all");

  /* requirements import */
  const [okFile,       setOkFile]       = useState(null);
  const [pbkFile,      setPbkFile]      = useState(null);
  const [importStatus, setImportStatus] = useState(null); // null | "busy" | "ok" | "err"
  const [importMsg,    setImportMsg]    = useState("");
  const [clearMsg,     setClearMsg]     = useState("");
  const [carryMsg,     setCarryMsg]     = useState("");
  const [yearMsg,       setYearMsg]      = useState("");
  const yearOptions = [...new Set([
    new Date().getFullYear(),
    ...Object.keys(dienstWeekday).map(d => parseInt(d.slice(0,4))),
    ...Object.keys(dienstWeekend).map(d => parseInt(d.slice(0,4))),
  ])].sort();
  const [clearYear, setClearYear] = useState(new Date().getFullYear());
  const [showRaw, setShowRaw] = useState(false);
  const [publishMsg,   setPublishMsg]   = useState("");

  const reqCount = Object.values(requirements)
    .reduce((n, v) => n + (v.AM?.length || 0) + (v.PM?.length || 0), 0);

  const handleImport = async () => {
    if (!okFile && !pbkFile) { setImportMsg("Selecteer minimaal één Excel-bestand."); setImportStatus("err"); return; }
    if (!solverUrl?.trim()) { setImportMsg("Stel eerst de solver-URL in (via Dienstplanning)."); setImportStatus("err"); return; }
    setImportStatus("busy"); setImportMsg("Bezig met verwerken…");
    try {
      const fd = new FormData();
      if (okFile)  fd.append("ok_file",  okFile);
      if (pbkFile) fd.append("pbk_file", pbkFile);
      const resp = await fetch(solverUrl.trim().replace(/\/$/, "") + "/parse-requirements", { method:"POST", body:fd });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const data = await resp.json();
      /* Samenvoegen: alleen het geïmporteerde type (OK en/of PBK) vanaf deze
         week vervangen. Zo wist een losse OK-import niet de PBK-vereisten,
         en blijft de historie van eerdere weken staan. */
      const types = new Set([okFile && "OK", pbkFile && "PBK"].filter(Boolean));
      const d0 = new Date(); d0.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
      const from = `${d0.getFullYear()}-${String(d0.getMonth()+1).padStart(2,"0")}-${String(d0.getDate()).padStart(2,"0")}`;
      const merged = {};
      for (const [date, per] of Object.entries(requirements)) {
        const keep = (list) => date >= from ? (list || []).filter(t => !types.has(t)) : [...(list || [])];
        merged[date] = { AM: keep(per.AM), PM: keep(per.PM) };
      }
      for (const [date, per] of Object.entries(data.requirements)) {
        const cur = merged[date] || { AM: [], PM: [] };
        merged[date] = { AM: [...cur.AM, ...(per.AM || [])], PM: [...cur.PM, ...(per.PM || [])] };
      }
      for (const [date, per] of Object.entries(merged)) if (!per.AM.length && !per.PM.length) delete merged[date];
      setRequirements(merged);
      setImportStatus("ok");
      setImportMsg(`${data.count} vereisten geïmporteerd over ${Object.keys(data.requirements).length} datums.`);
    } catch (e) {
      setImportStatus("err");
      setImportMsg("Importeren mislukt. Draait de solver-service en klopt de URL?");
    }
  };

  const visActs = activities
    .filter(a => actCatFilter==="all" || a.cat===actCatFilter)
    .sort((a,b) => a.label.localeCompare(b.label, "nl"));

  const nextColorIdx = () => {
    const used = new Set(activities.map(a => a.colorIdx));
    for (let i = 0; i < ACTIVITY_COLORS.length; i++) if (!used.has(i)) return i;
    return activities.length % ACTIVITY_COLORS.length;
  };

  const actImpact = (a) => {
    const l = [];
    const u  = activityUsage(a.id);
    const st = activityStaff(a.id);
    if (u.length)  l.push(`Ingepland op ${u.length} dag(en). Die toewijzingen worden verwijderd.`);
    if (st.length) l.push(`Gekoppeld aan ${st.length} medewerker(s): ${st.map(x=>x.name).join(", ")}. Die koppeling vervalt.`);
    return l;
  };

  return (
    <div style={{ background:C.panel, minHeight:"100%", fontFamily:"ui-sans-serif, system-ui, sans-serif" }}>

      {/* header */}
      <div style={{ padding:"14px 22px 0" }}>
        <h1 style={{ fontWeight:700, fontSize:17, letterSpacing:-0.2, margin:0, color:C.ink }}>Beheer</h1>
        <p style={{ color:C.mute, fontSize:12.5, marginTop:2, marginBottom:0 }}>
          Activiteiten · masterdata
        </p>
      </div>

      <div style={{ padding:20, display:"flex", flexDirection:"column", gap:20 }}>

        {/* VEREISTEN IMPORTEREN */}
        <div style={{ borderRadius:12, background:C.white, border:`1px solid ${C.line}`, overflow:"hidden" }}>
          <div style={{ padding:"13px 18px", borderBottom:`1px solid ${C.line}`,
                        display:"flex", alignItems:"center", gap:8 }}>
            <Upload size={15} color={C.brand}/>
            <h2 style={{ fontWeight:700, fontSize:15, color:C.ink, margin:0 }}>
              Vereisten importeren
            </h2>
            {reqCount > 0 && (
              <span style={{ background:C.brandLt, color:C.brand, borderRadius:99,
                             padding:"1px 8px", fontSize:11.5, fontWeight:700 }}>
                {reqCount} actief
              </span>
            )}
          </div>
          <div style={{ padding:"16px 18px" }}>
            <p style={{ fontSize:12.5, color:C.sub, margin:"0 0 14px" }}>
              Upload het OK- en/of PBK-sessierooster (Excel). Doorgestreepte en overgedragen PLA-cellen
              worden automatisch uitgefilterd. De vereisten verschijnen als badges in de Dagplanning-koppen.
            </p>
            <div style={{ display:"flex", gap:12, flexWrap:"wrap", alignItems:"flex-end" }}>
              <FormField label="OK-sessierooster (.xlsx)">
                <label style={{ display:"inline-flex", alignItems:"center", gap:8, cursor:"pointer",
                                padding:"6px 12px", borderRadius:7, border:`1.5px dashed ${C.line}`,
                                background:C.panel, fontSize:12.5, color: okFile ? C.brand : C.mute }}>
                  <FileText size={14}/>
                  {okFile ? okFile.name : "Kies bestand…"}
                  <input type="file" accept=".xlsx" style={{ display:"none" }}
                    onChange={e => setOkFile(e.target.files?.[0] || null)}/>
                </label>
              </FormField>
              <FormField label="PBK-sessierooster (.xlsx)">
                <label style={{ display:"inline-flex", alignItems:"center", gap:8, cursor:"pointer",
                                padding:"6px 12px", borderRadius:7, border:`1.5px dashed ${C.line}`,
                                background:C.panel, fontSize:12.5, color: pbkFile ? C.brand : C.mute }}>
                  <FileText size={14}/>
                  {pbkFile ? pbkFile.name : "Kies bestand…"}
                  <input type="file" accept=".xlsx" style={{ display:"none" }}
                    onChange={e => setPbkFile(e.target.files?.[0] || null)}/>
                </label>
              </FormField>
              <Btn primary onClick={importStatus === "busy" ? undefined : handleImport} style={{ marginBottom:2, opacity: importStatus === "busy" ? .6 : 1 }}>
                {importStatus === "busy"
                  ? "Bezig…"
                  : <><Upload size={13}/> Verwerken &amp; importeren</>}
              </Btn>
              {reqCount > 0 && (
                <Btn danger onClick={() => { clearRequirements(); setImportStatus(null); setImportMsg(""); }}
                  style={{ marginBottom:2 }}>
                  <Trash2 size={13}/> Wis vereisten
                </Btn>
              )}
            </div>
            {importMsg && (
              <div style={{ display:"flex", alignItems:"center", gap:8, marginTop:12,
                            padding:"8px 12px", borderRadius:8,
                            background: importStatus==="ok" ? "#f0fdf4" : importStatus==="err" ? "#fef2f2" : C.brandLt,
                            border: `1px solid ${importStatus==="ok" ? "#bbf7d0" : importStatus==="err" ? "#fecaca" : "#bfdbfe"}` }}>
                {importStatus==="ok"  && <CheckCircle2 size={14} color="#16a34a"/>}
                {importStatus==="err" && <AlertCircle  size={14} color="#dc2626"/>}
                <span style={{ fontSize:12.5, color: importStatus==="ok" ? "#166534" : importStatus==="err" ? "#991b1b" : C.brand }}>
                  {importMsg}
                </span>
              </div>
            )}

            {/* test-knop: wis alle geplande OK/PBK/Poli */}
            <div style={{ marginTop:14, paddingTop:14, borderTop:`1px solid ${C.line}`,
                          display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
              <Btn danger onClick={() => {
                const removed = clearArtsPlanning();
                setClearMsg(`${removed} geplande arts-cel(len) verwijderd uit de Dagplanning.`);
              }}>
                <Trash2 size={13}/> Wis alle geplande OK / PBK / Poli
              </Btn>
              <span style={{ fontSize:11.5, color:C.mute }}>
                Verwijdert alle OK/PBK/Poli-toewijzingen uit de Dagplanning (voor testen).
              </span>
              {clearMsg && (
                <span style={{ fontSize:12, color:"#166534", display:"inline-flex", alignItems:"center", gap:4 }}>
                  <CheckCircle2 size={13}/> {clearMsg}
                </span>
              )}
            </div>

            {/* teruggeef-lijst */}
            {returnedReqs.length > 0 && (
              <div style={{ marginTop:14, padding:"10px 12px", borderRadius:8,
                            background:"#fef2f2", border:"1px solid #fecaca" }}>
                <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:6 }}>
                  <AlertCircle size={14} color="#dc2626"/>
                  <span style={{ fontSize:12.5, fontWeight:700, color:"#991b1b" }}>
                    Teruggegeven door artsentekort ({returnedReqs.length})
                  </span>
                </div>
                <div style={{ display:"flex", flexDirection:"column", gap:2, maxHeight:180, overflowY:"auto" }}>
                  {returnedReqs.map((r, i) => (
                    <div key={i} style={{ fontSize:12, color:"#7f1d1d", display:"flex", gap:8 }}>
                      <span style={{ fontWeight:700, minWidth:38 }}>{r.type}</span>
                      <span>{r.date.split("-").reverse().join("-")} · {r.period === "AM" ? "ochtend" : "middag"}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* DIENSTPLANNING NULSTELLEN */}
        <div style={{ borderRadius:12, background:C.white, border:`1px solid ${C.line}`, overflow:"hidden" }}>
          <div style={{ padding:"13px 18px", borderBottom:`1px solid ${C.line}`,
                        display:"flex", alignItems:"center", gap:8 }}>
            <Trash2 size={15} color={C.brand}/>
            <h2 style={{ fontWeight:700, fontSize:15, color:C.ink, margin:0 }}>
              Dienstplanning nulstellen
            </h2>
          </div>
          <div style={{ padding:"16px 18px", display:"flex", flexDirection:"column", gap:16 }}>

            {/* carry-in */}
            <div>
              <p style={{ fontSize:12.5, color:C.sub, margin:"0 0 10px" }}>
                Het startsaldo (carry-in) van de Dienstplanning-fairness staat los van de geplande
                diensten. Een leeg rooster kan toch een startsaldo tonen — wis dat hier voor testen.
              </p>
              <div style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
                <Btn danger onClick={() => {
                  clearDienstCarry();
                  setCarryMsg("Carry-in gewist — fairness-grafieken starten nu op 0.");
                }}>
                  <Trash2 size={13}/> Wis fairness carry-in
                </Btn>
                <span style={{ fontSize:11.5, color:C.mute }}>
                  Huidig: {Object.keys(dienstCarry.weekday||{}).length + Object.keys(dienstCarry.weekend||{}).length} startwaarden opgeslagen.
                </span>
                {carryMsg && (
                  <span style={{ fontSize:12, color:"#166534", display:"inline-flex", alignItems:"center", gap:4 }}>
                    <CheckCircle2 size={13}/> {carryMsg}
                  </span>
                )}
              </div>
            </div>

            {/* volledig jaar wissen */}
            <div style={{ paddingTop:16, borderTop:`1px solid ${C.line}` }}>
              <p style={{ fontSize:12.5, color:C.sub, margin:"0 0 10px" }}>
                De fairness-grafiek telt het <strong>hele jaar</strong>, terwijl de Dienstplanning-navigator
                maar een paar weken tegelijk toont. Toewijzingen buiten dat zichtbare venster tellen
                dus wél mee, ook als de weken die je hebt gecontroleerd leeg leken. Wis hier in één
                keer alle weekdienst- én weekenddienst-toewijzingen voor een heel jaar.
              </p>
              <div style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
                <select value={clearYear} onChange={e => setClearYear(e.target.value)}
                  style={{ borderRadius:6, border:`1px solid ${C.line}`, padding:"6px 10px",
                           fontSize:12.5, color:C.ink, background:"#fff" }}>
                  {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
                <Btn danger onClick={() => {
                  const { removedWd, removedWe } = clearDienstYear(clearYear);
                  setYearMsg(`${removedWd} weekdienst- en ${removedWe} weekenddienst-dagen gewist voor ${clearYear}.`);
                }}>
                  <Trash2 size={13}/> Wis heel jaar {clearYear}
                </Btn>
                {yearMsg && (
                  <span style={{ fontSize:12, color:"#166534", display:"inline-flex", alignItems:"center", gap:4 }}>
                    <CheckCircle2 size={13}/> {yearMsg}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* RUWE DATA — DIAGNOSE */}
        <div style={{ borderRadius:12, background:C.white, border:`1px solid ${C.line}`, overflow:"hidden" }}>
          <div style={{ padding:"13px 18px", borderBottom:`1px solid ${C.line}`,
                        display:"flex", alignItems:"center", gap:8, cursor:"pointer" }}
               onClick={() => setShowRaw(v => !v)}>
            <Search size={15} color={C.brand}/>
            <h2 style={{ fontWeight:700, fontSize:15, color:C.ink, margin:0 }}>
              Diagnose — ruwe dienst-toewijzingen
            </h2>
            <span style={{ marginLeft:"auto", fontSize:11.5, color:C.mute }}>
              {Object.keys(dienstWeekday).length + Object.keys(dienstWeekend).length} totaal · {showRaw ? "verberg" : "toon"}
            </span>
          </div>
          {showRaw && (
            <div style={{ padding:"14px 18px" }}>
              <p style={{ fontSize:12.5, color:C.sub, margin:"0 0 12px" }}>
                Dit is exact wat er in Firestore staat, ongeacht of de datum in een zichtbare
                kolom van de Dienstplanning-navigator valt. <span style={{ color:"#dc2626", fontWeight:600 }}>Rood</span> =
                datum valt niet op een geldige dag voor die tabel (weekdienst hoort ma–vr,
                weekenddienst hoort za/zo) — zo'n entry verschijnt <strong>nooit</strong> in het
                rooster maar telt wél mee in de fairness-som.
              </p>
              {(() => {
                const staffById = Object.fromEntries(staff.map(s => [s.id, s.name]));
                const wdRows = Object.entries(dienstWeekday).sort(([a],[b]) => a<b?-1:1);
                const weRows = Object.entries(dienstWeekend).sort(([a],[b]) => a<b?-1:1);
                const dow = (dateStr) => {
                  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return -1;
                  return new Date(dateStr + "T00:00:00").getDay();
                };
                const wdAnomaly = (d) => { const n=dow(d); return n===-1 || n===0 || n===6; };
                /* een doordeweekse feestdagdienst staat terecht in de weekendlijst */
                const weAnomaly = (d) => { const n=dow(d); return n===-1 || (n>=1 && n<=5 && !dienstWeekend[d]?.holiday); };
                const wdAnomalyCount = wdRows.filter(([d]) => wdAnomaly(d)).length;
                const weAnomalyCount = weRows.filter(([d]) => weAnomaly(d)).length;
                return (
                  <>
                    {(wdAnomalyCount > 0 || weAnomalyCount > 0) && (
                      <div style={{ marginBottom:12, padding:"8px 12px", borderRadius:8,
                                    background:"#fef2f2", border:"1px solid #fecaca",
                                    fontSize:12, color:"#991b1b" }}>
                        Gevonden: {wdAnomalyCount} weekdienst- en {weAnomalyCount} weekenddienst-entries
                        op een datum die nooit in het rooster wordt getoond. Dit verklaart
                        vermoedelijk de resterende fairness-getallen.
                      </div>
                    )}
                  <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16 }}>
                    <div>
                      <div style={{ fontSize:12, fontWeight:700, color:C.ink, marginBottom:6 }}>
                        Weekdienst ({wdRows.length})
                      </div>
                      <div style={{ maxHeight:260, overflowY:"auto", border:`1px solid ${C.line}`, borderRadius:6 }}>
                        {wdRows.length === 0 && (
                          <div style={{ padding:10, fontSize:12, color:C.mute }}>Geen entries.</div>
                        )}
                        {wdRows.map(([date, v]) => (
                          <div key={date} style={{ display:"flex", justifyContent:"space-between", gap:8,
                                                    padding:"5px 10px", fontSize:11.5,
                                                    borderBottom:`1px solid ${C.line}`,
                                                    background: wdAnomaly(date) ? "#fef2f2" : "transparent" }}>
                            <code style={{ color: wdAnomaly(date) ? "#dc2626" : C.sub }}>{date}</code>
                            <span style={{ color:C.ink }}>{staffById[v?.staffId] || v?.staffId || "?"}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize:12, fontWeight:700, color:C.ink, marginBottom:6 }}>
                        Weekenddienst ({weRows.length})
                      </div>
                      <div style={{ maxHeight:260, overflowY:"auto", border:`1px solid ${C.line}`, borderRadius:6 }}>
                        {weRows.length === 0 && (
                          <div style={{ padding:10, fontSize:12, color:C.mute }}>Geen entries.</div>
                        )}
                        {weRows.map(([date, v]) => (
                          <div key={date} style={{ display:"flex", justifyContent:"space-between", gap:8,
                                                    padding:"5px 10px", fontSize:11.5,
                                                    borderBottom:`1px solid ${C.line}`,
                                                    background: weAnomaly(date) ? "#fef2f2" : "transparent" }}>
                            <code style={{ color: weAnomaly(date) ? "#dc2626" : C.sub }}>{date}</code>
                            <span style={{ color:C.ink }}>{staffById[v?.staffId] || v?.staffId || "?"}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* AGENDA'S PUBLICEREN */}
        <div style={{ borderRadius:12, background:C.white, border:`1px solid ${C.line}`, overflow:"hidden" }}>
          <div style={{ padding:"13px 18px", borderBottom:`1px solid ${C.line}`,
                        display:"flex", alignItems:"center", gap:8 }}>
            <CalendarDays size={15} color={C.brand}/>
            <h2 style={{ fontWeight:700, fontSize:15, color:C.ink, margin:0 }}>
              Agenda's publiceren
            </h2>
          </div>
          <div style={{ padding:"16px 18px" }}>
            <p style={{ fontSize:12.5, color:C.sub, margin:"0 0 14px" }}>
              Publiceert voor elke medewerker een actuele .ics-link die een agenda-app (Outlook,
              Google Agenda, Apple Agenda) kan abonneren. Klik na elke roosterwijziging op
              publiceren zodat de agenda's up-to-date blijven — de link zelf verandert nooit.
            </p>
            <Btn primary onClick={async () => {
              const { ok, failed } = await publishAgendas();
              setPublishMsg(
                failed.length === 0
                  ? `${ok.length} agenda's gepubliceerd.`
                  : `${ok.length} gelukt, ${failed.length} mislukt (${failed.join(", ")}).`
              );
            }}>
              {publishStatus === "busy"
                ? <><Loader2 size={13}/> Bezig…</>
                : <><CalendarDays size={13}/> Publiceer alle agenda's</>}
            </Btn>
            {publishMsg && (
              <span style={{ marginLeft:10, fontSize:12, color: publishStatus==="err" ? "#991b1b" : "#166534",
                            display:"inline-flex", alignItems:"center", gap:4 }}>
                {publishStatus==="err" ? <AlertCircle size={13}/> : <CheckCircle2 size={13}/>} {publishMsg}
              </span>
            )}

            <div style={{ marginTop:16, display:"flex", flexDirection:"column", gap:4 }}>
              {staff.map(s => {
                const url = `${window.location.origin}/agenda/${s.id}.ics`;
                return (
                  <div key={s.id} style={{ display:"flex", alignItems:"center", gap:8,
                                           padding:"6px 10px", borderRadius:6, background:C.panel,
                                           fontSize:12.5 }}>
                    <span style={{ fontWeight:600, color:C.ink, minWidth:130 }}>{s.name}</span>
                    <code style={{ flex:1, color:C.sub, fontSize:11.5, overflow:"hidden",
                                   textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{url}</code>
                    <button onClick={() => navigator.clipboard?.writeText(url)}
                      title="Kopieer link"
                      style={{ background:"transparent", border:"none", cursor:"pointer",
                               color:C.brand, lineHeight:0, padding:2 }}>
                      <Copy size={13}/>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ACTIVITEITEN */}
        <Section
          icon={<CalendarClock size={15} color={C.brand}/>}
          title="Activiteiten" count={activities.length}
          filters={ACT_CATS} activeFilter={actCatFilter} onFilter={setActCat}
          filterColors={() => ({ bg:C.brandLt, ink:C.brand })}
          action={
            <Btn primary onClick={() => addActivity(emptyActivity(nextColorIdx()))}>
              <Plus size={13}/> Nieuwe activiteit
            </Btn>
          }
          footer="Activiteiten zijn de planbare blokken. Koppel ze per medewerker onder Personeel; een activiteit zonder koppelingen staat vrij voor iedereen. Soort 'Dienst' bepaalt de inzetbaarheid voor week-/weekenddienst."
        >
          <div style={{ overflowX:"auto" }}>
            <table style={{ width:"100%", borderCollapse:"collapse" }}>
              <thead>
                <tr style={{ borderBottom:`2px solid ${C.line}` }}>
                  <Th w="12%">CODE</Th>
                  <Th w="28%">NAAM</Th>
                  <Th w="16%">CATEGORIE</Th>
                  <Th w="12%">SOORT</Th>
                  <Th w="16%">GEKOPPELD</Th>
                  <Th w="16%"/>
                </tr>
              </thead>
              <tbody>
                {visActs.length===0 && (
                  <tr><td colSpan={6} style={{ padding:28, textAlign:"center", color:C.mute, fontSize:13 }}>
                    Geen activiteiten gevonden.
                  </td></tr>
                )}
                {visActs.map(a => (
                  <Fragment key={a.id}>
                    <ActivityCard activity={a} linkedStaff={activityStaff(a.id)}
                      onSave={updateActivity} onDelete={() => setToDelAct(a)}/>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        {/* SOLVER — BUSINESS RULES OVERZICHT (informatief, geen interactie) */}
        <div style={{ borderRadius:12, background:C.white, border:`1px solid ${C.line}`, overflow:"hidden" }}>
          <div style={{ padding:"13px 18px", borderBottom:`1px solid ${C.line}` }}>
            <h2 style={{ fontWeight:700, fontSize:15, color:C.ink, margin:0 }}>Solver — rekenregels</h2>
            <p style={{ fontSize:11.5, color:C.mute, margin:"3px 0 0" }}>
              Hoe de CP-SAT-solver knopen doorhakt. Puur ter info, niets hieronder is aanpasbaar.
            </p>
          </div>
          <div style={{ padding:"14px 18px" }}>
            <p style={{ fontSize:12, fontWeight:700, color:C.sub, margin:"0 0 6px" }}>Hard — altijd waar</p>
            <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12.5, marginBottom:16 }}>
              <tbody>
                {[
                  ["Vaste vrije dag / om-de-week vrij", "Nooit ingepland in de dagplanning. Week- en weekenddienst: alleen als laatste redmiddel, als alle anderen op vakantie of vrij zijn."],
                  ["Handmatige/geïmporteerde dienst", "Week- en weekenddienst: blijft staan bij genereren en telt mee in de verdeling; feestdagdiensten ook."],
                  ["VRIJ-cel (handmatig of automatisch)", "Telt even zwaar als een vaste vrije dag, per dagdeel — geen onderscheid in bron."],
                  ["Al ingevulde cel", "Een handmatige of andere activiteit in de dagplanning maakt de arts bezet voor dat dagdeel; een handmatig OK/PBK-blok telt als vervulde vereiste."],
                  ["Doordeweekse feestdag", "Feestdagdienst (via weekendlijst) vervangt de weekdienst; de solver plant die dag geen weekdienst."],
                  ["Afwezigheid (vakantie/scholing)", "Nooit ingepland tijdens de periode."],
                  ["Geen dienst voorkeur (Personeel)", "Geldt alleen voor diensten. Week- en weekenddienst: alleen als niemand anders kan; gaat wel vóór iemand met een vaste vrije dag (vakantie blijft hard). Dagplanning: geen effect."],
                  ["Activiteit-koppeling", "Iemand met specifieke koppelingen mag alleen die activiteiten doen."],
                  ["Bij tekort: PBK eerst terug, dan OK", "Poli wordt nooit teruggegeven — dat is de restcapaciteit."],
                ].map(([r,d]) => (
                  <tr key={r} style={{ borderTop:`1px solid ${C.line}` }}>
                    <td style={{ padding:"6px 10px 6px 0", fontWeight:600, color:C.ink, width:"38%" }}>{r}</td>
                    <td style={{ padding:"6px 0", color:C.sub }}>{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p style={{ fontSize:12, fontWeight:700, color:C.sub, margin:"0 0 6px" }}>Zacht — gewogen, hoger wint bij conflict</p>
            <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12.5 }}>
              <thead>
                <tr style={{ borderBottom:`1px solid ${C.line}` }}>
                  <th style={{ textAlign:"left", padding:"4px 10px 6px 0", color:C.mute, fontWeight:600 }}>Regel</th>
                  <th style={{ textAlign:"left", padding:"4px 0 6px", color:C.mute, fontWeight:600 }}>Betekenis</th>
                  <th style={{ textAlign:"right", padding:"4px 0 6px", color:C.mute, fontWeight:600 }}>Gewicht</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Dekking (partial coverage)", "Straf per onvervulde vereiste — domineert alles.", "1000 / slot"],
                  ["Dienst op vaste vrije dag", "Week- en weekenddienst: alleen als niemand anders kan; vakantie/cursus blijft hard uitgesloten.", "900"],
                  ["Dienst tijdens geen-dienstvoorkeur", "Week- en weekenddienst: lichter dan een vaste vrije dag, dus die arts gaat eerder.", "500"],
                  ["Weekend splitsen (za ≠ zo)", "Zaterdag en zondag liefst dezelfde arts, ook naast een handmatig ingevulde dag.", "300"],
                  ["Eerlijke verdeling weekend", "Verschil tussen hoogste en laagste jaartotaal (in dagen, incl. carry-in).", "20"],
                  ["Twee weekenden achter elkaar", "Liever niet dezelfde arts twee weekenden op rij.", "15"],
                  ["OK ochtend+middag → 1 persoon", "Boven fairness, dwingt de koppeling af.", "15"],
                  ["OK-verdeling binnen de week", "Voorkomt scheve OK-verdeling die jaar-fairness kan maskeren.", "12"],
                  ["Eerlijke verdeling (fairness)", "Spreiding van totale belasting over het jaar, incl. carry-in.", "10"],
                  ["Geen 2× Poli op één dag", "Wijkt voor fairness en de OK-regel als het niet anders kan.", "4"],
                  ["Voorkeur-vrij", "Zachte wens, licht gewicht.", "1"],
                  ["Continuïteit (weekdienst)", "Zelfde persoon meerdere dagen — uitgeschakeld voor dagplanning.", "0"],
                ].map(([r,d,w]) => (
                  <tr key={r} style={{ borderTop:`1px solid ${C.line}` }}>
                    <td style={{ padding:"6px 10px 6px 0", fontWeight:600, color:C.ink }}>{r}</td>
                    <td style={{ padding:"6px 10px 6px 0", color:C.sub }}>{d}</td>
                    <td style={{ padding:"6px 0", color:C.ink, fontWeight:700, textAlign:"right" }}>{w}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* SOLVER — ASSISTENTEN (voorbereiding, nog geen eigen regels) */}
        <div style={{ borderRadius:12, background:C.white, border:`1px solid ${C.line}`, overflow:"hidden" }}>
          <div style={{ padding:"13px 18px", borderBottom:`1px solid ${C.line}` }}>
            <h2 style={{ fontWeight:700, fontSize:15, color:C.ink, margin:0 }}>Solver — assistenten (voorbereiding)</h2>
            <p style={{ fontSize:11.5, color:C.mute, margin:"3px 0 0" }}>
              Nog geen assistent-specifieke business rules. Onderstaand is wat al actief staat
              via de gedeelde solver-infrastructuur; puur ter info.
            </p>
          </div>
          <div style={{ padding:"14px 18px" }}>
            <p style={{ fontSize:12, fontWeight:700, color:C.sub, margin:"0 0 6px" }}>Hard — altijd waar</p>
            <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12.5, marginBottom:16 }}>
              <tbody>
                {[
                  ["Vaste vrije dag / om-de-week vrij", "Nooit ingepland, ongeacht dekking."],
                  ["VRIJ-cel (handmatig of automatisch)", "Telt even zwaar als een vaste vrije dag."],
                  ["Afwezigheid (vakantie/scholing)", "Nooit ingepland tijdens de periode."],
                  ["Geen dienst voorkeur (Personeel)", "Geldt alleen voor diensten. Weekdienst: alleen als niemand anders kan; gaat wel vóór iemand met een vaste vrije dag (vakantie blijft hard). Dagplanning: geen effect."],
                ].map(([r,d]) => (
                  <tr key={r} style={{ borderTop:`1px solid ${C.line}` }}>
                    <td style={{ padding:"6px 10px 6px 0", fontWeight:600, color:C.ink, width:"38%" }}>{r}</td>
                    <td style={{ padding:"6px 0", color:C.sub }}>{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p style={{ fontSize:12, fontWeight:700, color:C.sub, margin:"0 0 6px" }}>Zacht — gewogen, hoger wint bij conflict</p>
            <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12.5, marginBottom:16 }}>
              <thead>
                <tr style={{ borderBottom:`1px solid ${C.line}` }}>
                  <th style={{ textAlign:"left", padding:"4px 10px 6px 0", color:C.mute, fontWeight:600 }}>Regel</th>
                  <th style={{ textAlign:"left", padding:"4px 0 6px", color:C.mute, fontWeight:600 }}>Betekenis</th>
                  <th style={{ textAlign:"right", padding:"4px 0 6px", color:C.mute, fontWeight:600 }}>Gewicht</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Dekking (partial coverage)", "Straf per onvervulde vereiste — domineert alles.", "1000 / slot"],
                  ["Eerlijke verdeling (fairness)", "Spreiding van totale belasting, incl. carry-in.", "10"],
                  ["Voorkeur-vrij", "Zachte wens, licht gewicht.", "1"],
                  ["Continuïteit", "Uitgeschakeld.", "0"],
                ].map(([r,d,w]) => (
                  <tr key={r} style={{ borderTop:`1px solid ${C.line}` }}>
                    <td style={{ padding:"6px 10px 6px 0", fontWeight:600, color:C.ink }}>{r}</td>
                    <td style={{ padding:"6px 10px 6px 0", color:C.sub }}>{d}</td>
                    <td style={{ padding:"6px 0", color:C.ink, fontWeight:700, textAlign:"right" }}>{w}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p style={{ fontSize:12, fontWeight:700, color:C.sub, margin:"0 0 6px" }}>Nog niet ingevuld</p>
            <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12.5 }}>
              <tbody>
                {[
                  ["Activiteit-koppelingen", "Welke taken altijd door dezelfde persoon (zoals OK-koppeling bij artsen)."],
                  ["Taak-spreiding per dag", "Bijv. niet twee keer dezelfde taak op één dag."],
                  ["Overig", "Eventuele andere assistent-specifieke regels."],
                ].map(([r,d]) => (
                  <tr key={r} style={{ borderTop:`1px solid ${C.line}` }}>
                    <td style={{ padding:"6px 10px 6px 0", fontWeight:600, color:C.mute, width:"38%" }}>{r}</td>
                    <td style={{ padding:"6px 0", color:C.mute, fontStyle:"italic" }}>{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={!!toDelAct}
        title="Activiteit verwijderen"
        description={toDelAct ? `Weet je zeker dat je "${toDelAct.label}" wilt verwijderen?` : ""}
        impact={toDelAct ? actImpact(toDelAct) : []}
        onConfirm={() => { deleteActivity(toDelAct.id); setToDelAct(null); }}
        onCancel={() => setToDelAct(null)}
      />
    </div>
  );
}

/* ================================================================
   GEDEELDE MICRO-COMPONENTS
   ================================================================ */

function Section({ icon, title, count, filters, activeFilter, onFilter,
                   filterColors, action, footer, children }) {
  return (
    <div style={{ borderRadius:12, overflow:"hidden", background:C.white, border:`1px solid ${C.line}` }}>
      <div style={{ padding:"13px 18px", borderBottom:`1px solid ${C.line}`,
                    display:"flex", alignItems:"center", justifyContent:"space-between",
                    flexWrap:"wrap", gap:10 }}>
        <div style={{ display:"flex", alignItems:"center", gap:8 }}>
          {icon}
          <h2 style={{ fontWeight:700, fontSize:15, color:C.ink, margin:0 }}>{title}</h2>
          <span style={{ background:C.brandLt, color:C.brand, borderRadius:99,
                         padding:"1px 8px", fontSize:11.5, fontWeight:700 }}>{count}</span>
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
          <div style={{ display:"flex", gap:3, padding:3, borderRadius:7,
                        background:C.panel, border:`1px solid ${C.line}` }}>
            <FilterBtn active={activeFilter==="all"} onClick={() => onFilter("all")}>Alle</FilterBtn>
            {filters.map(f => {
              const col = filterColors(f);
              return (
                <FilterBtn key={f} active={activeFilter===f} onClick={() => onFilter(f)}
                  activeBg={col.bg} activeInk={col.ink}>{f}</FilterBtn>
              );
            })}
          </div>
          {action}
        </div>
      </div>
      {children}
      {footer && (
        <div style={{ padding:"9px 16px", borderTop:`1px solid ${C.line}`, background:C.panel }}>
          <p style={{ fontSize:11.5, color:C.mute, margin:0 }}>{footer}</p>
        </div>
      )}
    </div>
  );
}

function FilterBtn({ active, onClick, children, activeBg, activeInk }) {
  return (
    <button onClick={onClick}
      style={{ padding:"3px 10px", borderRadius:5, fontSize:12, fontWeight:600,
               cursor:"pointer", border:"none",
               background: active ? (activeBg||C.brand) : "transparent",
               color:      active ? (activeInk||"#fff") : C.sub }}>
      {children}
    </button>
  );
}

function Btn({ children, onClick, primary, ok, danger, style:s }) {
  const bg  = primary ? C.brand : ok ? C.ok : danger ? C.err : "transparent";
  const col = (primary||ok||danger) ? "#fff" : C.sub;
  const bd  = danger ? "#fecaca" : C.line;
  return (
    <button onClick={onClick}
      style={{ display:"inline-flex", alignItems:"center", gap:5,
               borderRadius:6, padding:"5px 12px", fontSize:12, fontWeight:600,
               cursor:"pointer", background:bg, color:col,
               border:(primary||ok||danger) ? "none" : `1px solid ${bd}`, ...s }}>
      {children}
    </button>
  );
}

function Th({ children, w }) {
  return (
    <th style={{ textAlign:"left", padding:"8px 12px", fontSize:11.5,
                 fontWeight:700, color:C.mute, width:w }}>
      {children}
    </th>
  );
}

function CatBadge({ bg, ink, children }) {
  return (
    <span style={{ background:bg, color:ink, borderRadius:99,
                   padding:"2px 10px", fontSize:11.5, fontWeight:700 }}>
      {children}
    </span>
  );
}

function FormField({ label, children }) {
  return (
    <div>
      <label style={{ display:"block", fontSize:11.5, fontWeight:600,
                      color:C.sub, marginBottom:5 }}>{label}</label>
      {children}
    </div>
  );
}

const iStyle = {
  width:"100%", borderRadius:6, border:`1px solid ${C.line}`,
  padding:"7px 10px", fontSize:13, boxSizing:"border-box",
};
