/**
 * WeekendImport.jsx — importeer weekend- en feestdagdiensten uit Excel
 *
 * Stap 1: bestand → solver-endpoint /parse-weekendlist (tabbladen
 *         "Weekendlijst" en "Feestdagen").
 * Stap 2: afkortingen koppelen aan medewerkers. De koppeling wordt bewaard
 *         op de medewerker (staff.initials), dus de volgende keer staat hij klaar.
 * Stap 3: voorbeeld (nieuw / gewijzigd / gelijk) → importeren.
 * Feestdagen komen in dienstWeekend met een holiday-naam; doordeweekse
 * feestdagen tellen zo mee als weekenddag (0,5) in de fairness.
 */
import { useMemo, useState } from "react";
import { Upload, X, Loader2, AlertCircle, CheckCircle2, AlertTriangle } from "lucide-react";
import { useApp, ACT_WEEKEND } from "./AppContext";
import C from "./tokens";

const DAYN = ["zo", "ma", "di", "wo", "do", "vr", "za"];
const fmt = (iso) => iso.split("-").reverse().join("-");
const dow = (iso) => new Date(iso + "T00:00:00").getDay();

/* achternaam-letter: "Dr. Macaré van Maurik" → "M" (laatste woord) */
const surnameLetter = (name) => {
  const words = String(name || "").replace(/^\s*(dr|drs|mr|mevr|dhr)\.?\s+/i, "").trim().split(/\s+/);
  return (words.at(-1) || "").charAt(0).toUpperCase();
};

export default function WeekendImport({ onClose }) {
  const { staff, updateStaff, dienstWeekend, setWeekendDuty, solverUrl } = useApp();
  const [status, setStatus] = useState(null);   // {state, msg}
  const [parsed, setParsed] = useState(null);   // {year, entries, warnings}
  const [map, setMap]       = useState({});     // initialen -> staffId | ""
  const [pick, setPick]     = useState({});     // datum -> gekozen afkorting bij meerdere
  const [done, setDone]     = useState(null);

  const docs = useMemo(() => {
    const wk = staff.filter(s => s.activityIds?.includes(ACT_WEEKEND) || s.group === "Dienst-artsen");
    return wk.length ? wk : staff.filter(s => s.role === "dokter");
  }, [staff]);
  const nameById = Object.fromEntries(staff.map(s => [s.id, s.name]));

  const suggest = (ini) => {
    const saved = staff.find(s => (s.initials || "").toUpperCase() === ini);
    if (saved) return saved.id;
    const hits = docs.filter(s => surnameLetter(s.name) === ini.slice(-1));
    return hits.length === 1 ? hits[0].id : "";
  };

  const readFile = async (file) => {
    if (!file) return;
    if (!solverUrl.trim()) { setStatus({ state:"err", msg:"Vul eerst de solver-URL in (bij Weekdienst)." }); return; }
    setStatus({ state:"busy", msg:"Bestand lezen…" }); setParsed(null); setDone(null);
    try {
      const fd = new FormData(); fd.append("file", file);
      const resp = await fetch(solverUrl.trim().replace(/\/$/, "") + "/parse-weekendlist", { method:"POST", body:fd });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.detail || "HTTP " + resp.status);
      const inis = [...new Set(data.entries.flatMap(e => e.initials))].sort();
      setMap(Object.fromEntries(inis.map(i => [i, suggest(i)])));
      setPick({});
      setParsed(data);
      setStatus(null);
    } catch (e) {
      setStatus({ state:"err", msg: e.message?.startsWith("HTTP") || e.message === "Failed to fetch"
        ? "Kon het bestand niet laten lezen. Draait de solver-service en klopt de URL?" : e.message });
    }
  };

  /* voorbeeldregels */
  const rows = useMemo(() => {
    if (!parsed) return [];
    return parsed.entries.map(e => {
      const ini = e.initials.length > 1 ? (pick[e.date] || e.initials[0]) : e.initials[0];
      const staffId = map[ini] || "";
      const cur = dienstWeekend[e.date];
      const state = !staffId ? "skip"
        : !cur ? "new"
        : cur.staffId === staffId && (cur.holiday || "") === (e.holiday || "") ? "same" : "change";
      const st = staff.find(s => s.id === staffId);
      const hits = (st?.absences || []).filter(a => a.from && a.to && a.from <= e.date && e.date <= a.to);
      const conflict = hits.find(a => a.type !== "geendienst") || hits[0] || null;
      return { ...e, ini, staffId, cur, state, conflict };
    });
  }, [parsed, map, pick, dienstWeekend, staff]);

  const count = (s) => rows.filter(r => r.state === s).length;
  const unmapped = Object.entries(map).filter(([, v]) => !v).map(([k]) => k);
  const daysPer = (ini) => rows.filter(r => r.ini === ini).length;

  const apply = () => {
    for (const r of rows) {
      if (r.state === "skip" || r.state === "same") continue;
      setWeekendDuty(r.date, { staffId: r.staffId, source: "import", ...(r.holiday ? { holiday: r.holiday } : {}) });
    }
    // koppeling bewaren op de medewerker
    for (const [ini, sid] of Object.entries(map)) {
      if (!sid) continue;
      const s = staff.find(x => x.id === sid);
      if (s && (s.initials || "") !== ini) updateStaff({ ...s, initials: ini });
    }
    setDone({ n: count("new") + count("change"), skip: count("skip") });
  };

  const tag = {
    new:    ["nieuw",       "#dcfce7", "#166534"],
    change: ["wijzigt",     "#ffedd5", "#9a3412"],
    same:   ["gelijk",      "#f1f5f9", "#64748b"],
    skip:   ["overslaan",   "#fee2e2", "#991b1b"],
  };

  return (
    <div onClick={onClose} style={{ position:"fixed", inset:0, zIndex:1000, background:"rgba(26,16,23,0.45)",
                                    display:"flex", alignItems:"center", justifyContent:"center", padding:16 }}>
      <div onClick={e => e.stopPropagation()}
        style={{ background:"#fff", borderRadius:14, width:"100%", maxWidth:760, maxHeight:"90vh",
                 display:"flex", flexDirection:"column", boxShadow:"0 20px 60px rgba(0,0,0,0.18)" }}>
        {/* kop */}
        <div style={{ padding:"16px 20px", borderBottom:`1px solid ${C.line}`, display:"flex", alignItems:"center", gap:10 }}>
          <Upload size={17} color={C.brand}/>
          <h2 style={{ margin:0, fontSize:15, fontWeight:700, color:C.ink }}>Weekenddiensten importeren</h2>
          <button onClick={onClose} style={{ marginLeft:"auto", lineHeight:0, color:C.sub, background:"none", border:"none", cursor:"pointer" }}>
            <X size={18}/>
          </button>
        </div>

        <div style={{ padding:"14px 20px", overflowY:"auto", flex:1 }}>
          {/* stap 1 */}
          <p style={{ fontSize:12.5, color:C.sub, margin:"0 0 8px" }}>
            Kies het Excel-dienstrooster. Gelezen worden de tabbladen <b>Weekendlijst</b> en <b>Feestdagen</b>.
          </p>
          <input type="file" accept=".xlsx,.xlsm" onChange={e => readFile(e.target.files?.[0])}
            style={{ fontSize:12.5 }}/>
          {status && (
            <div style={{ display:"flex", alignItems:"center", gap:6, marginTop:10, fontSize:12.5,
                          color: status.state === "err" ? C.err : C.mute }}>
              {status.state === "err" ? <AlertCircle size={14}/> : <Loader2 size={14}/>} {status.msg}
            </div>
          )}

          {parsed && !done && (
            <>
              {/* stap 2: koppeling */}
              <h3 style={{ fontSize:13, fontWeight:700, color:C.ink, margin:"18px 0 6px" }}>
                Afkortingen koppelen <span style={{ fontWeight:400, color:C.mute }}>· jaar {parsed.year}</span>
              </h3>
              <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(220px, 1fr))", gap:8 }}>
                {Object.keys(map).map(ini => (
                  <label key={ini} style={{ display:"flex", alignItems:"center", gap:8, padding:"6px 8px",
                                            border:`1px solid ${map[ini] ? C.line : C.errBd}`, borderRadius:8,
                                            background: map[ini] ? "#fff" : C.errBg }}>
                    <span style={{ fontWeight:700, fontSize:12.5, width:38, color:C.ink }}>{ini}</span>
                    <select value={map[ini]} onChange={e => setMap(m => ({ ...m, [ini]: e.target.value }))}
                      style={{ flex:1, fontSize:12.5, padding:"3px 4px", borderRadius:5, border:`1px solid ${C.line}` }}>
                      <option value="">— overslaan —</option>
                      {docs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                    <span style={{ fontSize:11, color:C.mute, width:42, textAlign:"right" }}>{daysPer(ini)} d</span>
                  </label>
                ))}
              </div>

              {/* meerdere artsen op één dag */}
              {parsed.entries.filter(e => e.initials.length > 1).map(e => (
                <div key={e.date} style={{ marginTop:10, fontSize:12.5, color:C.sub, display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                  <AlertTriangle size={14} color={C.warn}/>
                  {e.holiday || "Dag"} {fmt(e.date)} heeft {e.initials.join(" + ")}; de app plant één arts. Gebruik:
                  <select value={pick[e.date] || e.initials[0]} onChange={ev => setPick(p => ({ ...p, [e.date]: ev.target.value }))}
                    style={{ fontSize:12.5, padding:"2px 4px", borderRadius:5, border:`1px solid ${C.line}` }}>
                    {e.initials.map(i => <option key={i} value={i}>{i}{map[i] ? ` (${nameById[map[i]]})` : ""}</option>)}
                  </select>
                </div>
              ))}

              {parsed.warnings.length > 0 && (
                <ul style={{ margin:"10px 0 0", padding:"8px 10px 8px 26px", background:C.warnLt, border:`1px solid ${C.warnBd}`,
                             borderRadius:8, fontSize:12, color:"#78350f" }}>
                  {parsed.warnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              )}

              {/* stap 3: voorbeeld */}
              <h3 style={{ fontSize:13, fontWeight:700, color:C.ink, margin:"18px 0 6px" }}>
                Voorbeeld · {rows.length} dagen
                <span style={{ fontWeight:400, color:C.mute }}>
                  {" "}· {count("new")} nieuw · {count("change")} wijzigt · {count("same")} gelijk · {count("skip")} overslaan
                </span>
              </h3>
              <div style={{ border:`1px solid ${C.line}`, borderRadius:8, maxHeight:280, overflowY:"auto" }}>
                <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
                  <thead>
                    <tr style={{ background:C.panel, position:"sticky", top:0 }}>
                      {["Datum", "Feestdag", "Afk.", "Wordt", "Was", ""].map(h => (
                        <th key={h} style={{ textAlign:"left", padding:"5px 8px", color:C.sub, fontWeight:700, borderBottom:`1px solid ${C.line}` }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => {
                      const [lbl, bg, ink] = tag[r.state];
                      return (
                        <tr key={r.date} style={{ borderBottom:`1px solid ${C.lineLt}` }}>
                          <td style={{ padding:"4px 8px", whiteSpace:"nowrap" }}>{DAYN[dow(r.date)]} {fmt(r.date)}</td>
                          <td style={{ padding:"4px 8px", color:"#7c3aed" }}>{r.holiday || ""}</td>
                          <td style={{ padding:"4px 8px", fontWeight:600 }}>{r.ini}</td>
                          <td style={{ padding:"4px 8px" }}>
                            {r.staffId ? nameById[r.staffId] : "—"}
                            {r.conflict && (
                              <span style={{ marginLeft:6, fontSize:10.5, fontWeight:700, borderRadius:4, padding:"0 5px",
                                             background: r.conflict.type === "geendienst" ? "#ffedd5" : "#fee2e2",
                                             color: r.conflict.type === "geendienst" ? "#9a3412" : "#991b1b" }}>
                                ⚠ {r.conflict.type === "geendienst" ? "geen dienst" : r.conflict.type === "cursus" ? "cursus" : "vakantie"}
                              </span>
                            )}
                          </td>
                          <td style={{ padding:"4px 8px", color:C.mute }}>{r.cur ? nameById[r.cur.staffId] || r.cur.staffId : ""}</td>
                          <td style={{ padding:"4px 8px" }}>
                            <span style={{ background:bg, color:ink, borderRadius:4, padding:"1px 6px", fontSize:11, fontWeight:600 }}>{lbl}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {done && (
            <div style={{ display:"flex", alignItems:"center", gap:8, marginTop:16, fontSize:13, color:C.ok }}>
              <CheckCircle2 size={16}/> {done.n} dagen geïmporteerd{done.skip ? `, ${done.skip} overgeslagen (niet gekoppeld)` : ""}.
            </div>
          )}
        </div>

        {/* voet */}
        <div style={{ padding:"12px 20px", borderTop:`1px solid ${C.line}`, display:"flex", gap:10, justifyContent:"flex-end", alignItems:"center" }}>
          {parsed && !done && unmapped.length > 0 && (
            <span style={{ fontSize:12, color:C.err, marginRight:"auto" }}>
              Niet gekoppeld: {unmapped.join(", ")} — die dagen worden overgeslagen
            </span>
          )}
          <button onClick={onClose}
            style={{ padding:"7px 16px", borderRadius:8, fontSize:13, fontWeight:600, border:`1px solid ${C.line}`,
                     color:C.sub, background:"#fff", cursor:"pointer" }}>
            {done ? "Sluiten" : "Annuleren"}
          </button>
          {parsed && !done && (
            <button onClick={apply} disabled={count("new") + count("change") === 0}
              style={{ padding:"7px 16px", borderRadius:8, fontSize:13, fontWeight:600, border:"none",
                       background:C.brand, color:"#fff", cursor:"pointer",
                       opacity: count("new") + count("change") === 0 ? .5 : 1 }}>
              Importeer {count("new") + count("change")} dagen
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
