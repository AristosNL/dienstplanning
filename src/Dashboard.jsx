/**
 * Dashboard.jsx — v1  ·  "wie werkt waar"
 *
 * Twee leesfilters over de dagplanning:
 *   - Per medewerker : iemands hele week in één oogopslag
 *   - Per activiteit : wie zit deze week waar (bv. wie doet Poli)
 *
 * Bewerken gebeurt op de Dagplanning-pagina; dit is puur overzicht.
 * Dienst (week/weekend) zit nog niet in de gedeelde state en telt hier
 * dus nog niet mee — volgt zodra die slice verhuist naar de context.
 */

import { useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, ReferenceLine, LabelList, Cell, ResponsiveContainer,
} from "recharts";
import {
  ChevronLeft, ChevronRight, User, Layers, Sun, Sunset, Stethoscope,
  FileImage, FileText,
} from "lucide-react";
import { useApp, ACTIVITY_COLORS, activityColor, GROUPS } from "./AppContext";
import C from "./tokens";

const VERSION = "v1";


const DAYS    = ["Maandag","Dinsdag","Woensdag","Donderdag","Vrijdag"];
const PERIODS = [["AM","Ochtend",Sun],["PM","Middag",Sunset]];
const STATUS  = {
  VRIJ:{ code:"Vrij", bg:"#ecfdf5", ink:"#047857", border:"#a7f3d0" },
  X:   { code:"x",    bg:C.panel, ink:C.mute, border:C.line },
};

const iso=(d)=>{const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),dy=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${dy}`;};
const addDays=(s,n)=>{const d=new Date(s+"T00:00:00");d.setDate(d.getDate()+n);return iso(d);};
const fmtNL=(s)=>s.split("-").reverse().join("-");
const fmtShort=(s)=>{const[,m,d]=s.split("-");return `${d}-${m}`;};
function mondayOf(s){const d=new Date(s+"T00:00:00");const wd=(d.getDay()+6)%7;d.setDate(d.getDate()-wd);return iso(d);}
function isoWeek(s){const d=new Date(s+"T00:00:00"),t=new Date(d.valueOf());const n=(d.getDay()+6)%7;t.setDate(t.getDate()-n+3);const f=new Date(t.getFullYear(),0,4);return 1+Math.round(((t-f)/86400000-3+((f.getDay()+6)%7))/7);}

export default function Dashboard() {
  const { staff, activities, dagplanning, dienstWeekday, dienstWeekend } = useApp();
  const [weekStart, setWeekStart] = useState(mondayOf(iso(new Date())));
  const [mode, setMode] = useState("staff"); // staff | activity
  const [selStaffRaw, setSelStaff] = useState("");
  const [selActRaw, setSelAct]     = useState("");
  /* na laden uit de cloud kunnen de id's anders zijn dan bij de eerste render */
  const selStaff = staff.some(s => s.id === selStaffRaw) ? selStaffRaw : (staff[0]?.id || "");
  const selAct   = activities.some(a => a.id === selActRaw) ? selActRaw : (activities[0]?.id || "");

  const weekKey = weekStart;
  const actById = Object.fromEntries(activities.map(a => [a.id, a]));
  const get = (sid, dayIdx, period) => dagplanning[`${weekKey}__${sid}__${dayIdx}__${period}`];

  /* Bouwt een zelfstandige, print-vriendelijke HTML-tabel van de hele
     week-dagplanning (alle medewerkers × 5 dagen × 2 dagdelen). */
  const esc = (s) => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;")
                     .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  const buildPrintHTML = () => {
    const grouped = GROUPS
      .filter(g => g !== "Dienst-artsen")
      .map(g => ({ group:g, members: staff.filter(s => s.group === g) }))
      .filter(g => g.members.length > 0);

    const cell = (sid, dayIdx, period) => {
      const a = get(sid, dayIdx, period);
      if (!a?.activityId) return "";
      if (a.activityId === "VRIJ") return `<span style="color:#15803d;font-weight:600">vrij</span>`;
      if (a.activityId === "X") return "";
      const act = actById[a.activityId];
      const col = activityColor(act);
      const label = act?.code || act?.label || "?";
      return `<span style="background:${col.bg};color:${col.ink};border:1px solid ${col.border};border-radius:4px;padding:1px 6px;font-weight:600;font-size:11px">${esc(label)}</span>`;
    };

    const weekNo = (() => { const d=new Date(weekStart+"T00:00:00");const t=new Date(d);t.setDate(t.getDate()+3-((d.getDay()+6)%7));const f=new Date(t.getFullYear(),0,4);return 1+Math.round(((t-f)/864e5-3+((f.getDay()+6)%7))/7); })();

    let rows = "";
    for (const { group, members } of grouped) {
      rows += `<tr><td colspan="11" style="background:#f3e8f8;color:#6c2a7d;font-weight:700;font-size:11px;padding:4px 8px;text-transform:uppercase;letter-spacing:.4px">${esc(group)}</td></tr>`;
      for (const s of members) {
        let tds = `<td style="font-weight:600;padding:5px 8px;border:1px solid #e8e0ed;white-space:nowrap">${esc(s.name)}</td>`;
        for (let d=0; d<5; d++) for (const [pid] of PERIODS)
          tds += `<td style="text-align:center;padding:4px;border:1px solid #e8e0ed">${cell(s.id,d,pid)}</td>`;
        rows += `<tr>${tds}</tr>`;
      }
    }

    const dayHdr = DAYS.map((day,i) =>
      `<th colspan="2" style="border:1px solid #e8e0ed;padding:5px;background:#faf7fb">${day}<br><span style="font-weight:400;color:#9287a0;font-size:10px">${fmtShort(addDays(weekStart,i))}</span></th>`
    ).join("");
    const perHdr = DAYS.map(()=>`<th style="border:1px solid #e8e0ed;padding:3px;background:#faf7fb;font-size:10px;color:#9287a0">Mo</th><th style="border:1px solid #e8e0ed;padding:3px;background:#faf7fb;font-size:10px;color:#9287a0">Mi</th>`).join("");

    return `<!doctype html><html><head><meta charset="utf-8"><title>Dagplanning week ${weekNo}</title>
      <style>*{box-sizing:border-box}body{font-family:ui-sans-serif,system-ui,sans-serif;margin:0;padding:20px;color:#1a1017}
      h1{font-size:16px;margin:0 0 2px}p{font-size:12px;color:#9287a0;margin:0 0 14px}
      table{border-collapse:collapse;width:100%}
      @media print{@page{size:landscape;margin:10mm}body{padding:0}}</style></head>
      <body><h1>Dagplanning — week ${weekNo}</h1><p>${fmtNL(weekStart)} t/m ${fmtNL(addDays(weekStart,4))}</p>
      <table><thead>
        <tr><th rowspan="2" style="border:1px solid #e8e0ed;padding:5px;background:#faf7fb;text-align:left">Medewerker</th>${dayHdr}</tr>
        <tr>${perHdr}</tr>
      </thead><tbody>${rows}</tbody></table>
      <p style="margin-top:12px;font-size:10px;color:#c0b5c8">Gegenereerd via AfdelingsPlan · SKB Winterswijk</p>
      </body></html>`;
  };

  const exportPDF = () => {
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(buildPrintHTML());
    w.document.close();
    /* onload vuurt niet betrouwbaar na document.write — kort wachten werkt overal */
    setTimeout(() => { w.focus(); w.print(); }, 300);
  };

  const exportJPEG = async () => {
    // html2canvas dynamisch laden (houdt de bundle schoon)
    let holder = null, canvas;
    try {
      if (!window.html2canvas) {
        await new Promise((res, rej) => {
          const s = document.createElement("script");
          s.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
          s.onload = res; s.onerror = rej; document.head.appendChild(s);
        });
      }
      holder = document.createElement("div");
      holder.style.cssText = "position:fixed;left:-9999px;top:0;width:1100px;background:#fff";
      holder.innerHTML = buildPrintHTML().replace(/<!doctype[\s\S]*?<body>/i,"").replace("</body></html>","");
      document.body.appendChild(holder);
      canvas = await window.html2canvas(holder, { scale:2, backgroundColor:"#fff" });
    } catch (e) {
      console.error("JPEG-export mislukt:", e);
      alert("JPEG maken lukte niet (geen internetverbinding?). Gebruik PDF / print.");
      return;
    } finally {
      if (holder?.parentNode) holder.parentNode.removeChild(holder);
    }
    const link = document.createElement("a");
    link.download = `dagplanning_${weekStart}.jpg`;
    link.href = canvas.toDataURL("image/jpeg", 0.92);
    link.click();
  };

  /* Fairness OK/PBK — tel per arts alle OK- resp. PBK-dagdelen over het
     huidige jaar uit de dagplanning. Sleutel = weekMaandag__staffId__dayIdx__period. */
  const artsen = staff.filter(s => s.group === "Artsen" || s.group === "Dienst-artsen");
  const artColor = (i) => ACTIVITY_COLORS[i % ACTIVITY_COLORS.length];
  const colorById = Object.fromEntries(artsen.map((s,i) => [s.id, artColor(i)]));
  const yrStr = String(new Date().getFullYear());

  const countByAct = (actId) => {
    const c = Object.fromEntries(artsen.map(s => [s.id, 0]));
    for (const [key, val] of Object.entries(dagplanning)) {
      if (val?.activityId !== actId) continue;
      const [wkMon, sid, dayIdxStr] = key.split("__");
      if (!(sid in c)) continue;
      if (!addDays(wkMon, parseInt(dayIdxStr)).startsWith(yrStr)) continue;
      c[sid]++;
    }
    return artsen.map(s => ({ id:s.id, name:s.name, total:c[s.id] }));
  };
  const okData  = countByAct("act_ok");
  const pbkData = countByAct("act_pbk");

  return (
    <div style={{ background:C.panel, minHeight:"100%", fontFamily:"ui-sans-serif, system-ui, sans-serif" }}>
      {/* header */}
      <div style={{ padding:"14px 22px 0", display:"flex", alignItems:"flex-start", justifyContent:"space-between", gap:12 }}>
        <div>
          <h1 style={{ fontWeight:700, fontSize:17, letterSpacing:-0.2, margin:0, color:C.ink }}>Dashboard</h1>
          <p style={{ color:C.mute, fontSize:12.5, marginTop:2, marginBottom:0 }}>
            Wie werkt waar — per medewerker of per activiteit
          </p>
        </div>
        <div style={{ display:"flex", gap:8, flexShrink:0 }}>
          <button onClick={exportJPEG}
            style={{ display:"inline-flex", alignItems:"center", gap:6, borderRadius:7,
                     padding:"7px 12px", fontSize:12.5, fontWeight:600, cursor:"pointer",
                     background:"#fff", color:C.sub, border:`1px solid ${C.line}` }}>
            <FileImage size={14}/> JPEG
          </button>
          <button onClick={exportPDF}
            style={{ display:"inline-flex", alignItems:"center", gap:6, borderRadius:7,
                     padding:"7px 12px", fontSize:12.5, fontWeight:600, cursor:"pointer",
                     background:C.brand, color:"#fff", border:"none" }}>
            <FileText size={14}/> PDF / print
          </button>
        </div>
      </div>

      <div style={{ padding:20 }}>
        {/* besturing */}
        <div style={{ display:"flex", alignItems:"center", gap:14, marginBottom:16, flexWrap:"wrap" }}>
          <div style={{ display:"flex", alignItems:"center", gap:10 }}>
            <button onClick={()=>setWeekStart(addDays(weekStart,-7))} style={navBtn}><ChevronLeft size={16}/></button>
            <div style={{ textAlign:"center", minWidth:210 }}>
              <div style={{ fontWeight:700, fontSize:15, color:C.ink }}>{weekStart.slice(0,4)} — week {isoWeek(weekStart)}</div>
              <div style={{ fontSize:12, color:C.mute }}>{fmtNL(weekStart)} t/m {fmtNL(addDays(weekStart,4))}</div>
            </div>
            <button onClick={()=>setWeekStart(addDays(weekStart,7))} style={navBtn}><ChevronRight size={16}/></button>
            <button onClick={()=>setWeekStart(mondayOf(iso(new Date())))}
              style={{ ...navBtn, padding:"4px 36px", fontSize:12, fontWeight:600 }}>
              Deze week
            </button>
          </div>

          {/* modus-toggle */}
          <div style={{ marginLeft:"auto", display:"flex", gap:3, padding:3, borderRadius:8,
                        background:C.white, border:`1px solid ${C.line}` }}>
            <Toggle active={mode==="staff"}    onClick={()=>setMode("staff")}    Icon={User}>Per medewerker</Toggle>
            <Toggle active={mode==="activity"} onClick={()=>setMode("activity")} Icon={Layers}>Per activiteit</Toggle>
          </div>
        </div>

        {/* selector */}
        {mode==="staff" ? (
          <div style={{ marginBottom:14 }}>
            <select value={selStaff} onChange={e=>setSelStaff(e.target.value)}
              style={{ borderRadius:8, border:`1px solid ${C.line}`, padding:"8px 12px",
                       fontSize:14, fontWeight:600, color:C.ink, background:C.white, minWidth:220 }}>
              {GROUPS.map(g => {
                const members = staff.filter(s=>s.group===g);
                if (!members.length) return null;
                return (
                  <optgroup key={g} label={g}>
                    {members.map(s => <option key={s.id} value={s.id}>{s.name||"—"}</option>)}
                  </optgroup>
                );
              })}
            </select>
          </div>
        ) : (
          <div style={{ marginBottom:14, display:"flex", flexWrap:"wrap", gap:6 }}>
            {activities.map(a => {
              const col = activityColor(a);
              const on = selAct===a.id;
              return (
                <button key={a.id} onClick={()=>setSelAct(a.id)}
                  style={{ display:"inline-flex", alignItems:"center", gap:6,
                           borderRadius:7, padding:"5px 11px", fontSize:12.5, fontWeight:700, cursor:"pointer",
                           background: on ? col.bg : C.white,
                           color: on ? col.ink : C.sub,
                           border:`1px solid ${on ? col.ink : C.line}` }}>
                  <span style={{ width:10, height:10, borderRadius:3, background:col.bg,
                                 border:`1.5px solid ${col.ink}` }}/>
                  {a.code || a.label}
                </button>
              );
            })}
          </div>
        )}

        {/* 5 dagkaarten */}
        <div style={{ display:"grid", gap:10, gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))" }}>
          {DAYS.map((day, dayIdx) => (
            <div key={day} style={{ background:C.white, border:`1px solid ${C.line}`, borderRadius:11, overflow:"hidden" }}>
              <div style={{ background:C.panel, borderBottom:`1px solid ${C.line}`, padding:"7px 12px" }}>
                <div style={{ fontWeight:700, fontSize:13, color:C.ink }}>{day}</div>
                <div style={{ fontSize:11, color:C.mute }}>{fmtShort(addDays(weekStart,dayIdx))}</div>
              </div>
              <div style={{ padding:"8px 10px", display:"flex", flexDirection:"column", gap:8 }}>
                {PERIODS.map(([pid, plabel, PIcon]) => (
                  <div key={pid}>
                    <div style={{ display:"flex", alignItems:"center", gap:4, fontSize:10.5,
                                  color:C.mute, fontWeight:600, marginBottom:3 }}>
                      <PIcon size={11}/> {plabel}
                    </div>
                    {mode==="staff"
                      ? <StaffCell asg={get(selStaff, dayIdx, pid)} actById={actById}/>
                      : <ActivityCell
                          names={staff.filter(s => get(s.id, dayIdx, pid)?.activityId === selAct).map(s=>s.name)}/>}
                  </div>
                ))}
                {mode==="staff" && dienstWeekday[addDays(weekStart,dayIdx)]?.staffId === selStaff && (
                  <div style={{ display:"flex", alignItems:"center", gap:5, marginTop:2,
                                background:"#eef2ff", color:"#4338ca", border:"1px solid #c7d2fe",
                                borderRadius:6, padding:"3px 8px", fontSize:11, fontWeight:700 }}>
                    <Stethoscope size={12}/> Weekdienst
                  </div>
                )}
                {mode==="staff" && dienstWeekend[addDays(weekStart,dayIdx)]?.staffId === selStaff && (
                  <div style={{ display:"flex", alignItems:"center", gap:5, marginTop:2,
                                background:"#ede9fe", color:"#6d28d9", border:"1px solid #ddd6fe",
                                borderRadius:6, padding:"3px 8px", fontSize:11, fontWeight:700 }}>
                    <Stethoscope size={12}/> {dienstWeekend[addDays(weekStart,dayIdx)].holiday || "Feestdag"}dienst
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <YearAbsence staff={staff}/>

        {/* fairness OK / PBK — beide apart, per arts over het huidige jaar */}
        {artsen.length > 0 && (
          <div style={{ marginTop:20 }}>
            <h2 style={{ fontWeight:700, fontSize:15, color:C.ink, margin:"0 0 4px" }}>
              Fairness OK / PBK · {yrStr}
            </h2>
            <p style={{ color:C.mute, fontSize:12, margin:"0 0 12px" }}>
              Aantal ingeplande OK- en PBK-dagdelen per arts dit jaar.
            </p>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16 }}>
              <FairnessChart title="OK-diensten"  data={okData}  colorById={colorById}/>
              <FairnessChart title="PBK-diensten" data={pbkData} colorById={colorById}/>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* fairness-staafdiagram per arts, zelfde stijl als Dienstplanning */
function FairnessChart({ title, data, colorById }) {
  if (!data.length) return null;
  const avg = data.reduce((a,b)=>a+b.total,0)/data.length;
  const spread = Math.max(...data.map(d=>d.total)) - Math.min(...data.map(d=>d.total));
  return (
    <div style={{ borderRadius:12, padding:16, background:"#fff", border:`1px solid ${C.line}` }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", marginBottom:2 }}>
        <h3 style={{ color:C.ink, fontWeight:700, fontSize:14, margin:0 }}>{title}</h3>
        <span style={{ color: spread<=1 ? "#16a34a" : "#d97706", fontSize:12, fontWeight:600 }}>spread {spread}</span>
      </div>
      <p style={{ color:C.mute, fontSize:11, marginBottom:8 }}>aantal dagdelen dit jaar · gemiddelde {avg.toFixed(1)}</p>
      <ResponsiveContainer width="100%" height={150}>
        <BarChart data={data} margin={{ top:14, right:8, left:-18, bottom:0 }}>
          <XAxis dataKey="name" tick={{ fontSize:11, fill:C.mute }} axisLine={false} tickLine={false} interval={0}/>
          <YAxis tick={{ fontSize:11, fill:C.mute }} axisLine={false} tickLine={false} allowDecimals={false}/>
          <ReferenceLine y={avg} stroke={C.mute} strokeDasharray="4 4"/>
          <Bar dataKey="total" radius={[5,5,0,0]}>
            <LabelList dataKey="total" position="top" style={{ fontSize:11, fill:C.ink, fontWeight:600 }}/>
            {data.map(d => { const c=colorById[d.id]; return <Cell key={d.id} fill={c.bg} stroke={c.ink} strokeWidth={1}/>; })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* cel in 'per medewerker': de activiteit van die persoon dat dagdeel */
function StaffCell({ asg, actById }) {
  if (!asg) return <Empty/>;
  if (asg.activityId==="VRIJ" || asg.activityId==="X") {
    const st = asg.activityId==="VRIJ" ? STATUS.VRIJ : STATUS.X;
    return <Pill bg={st.bg} ink={st.ink} border={st.border}>{st.code}</Pill>;
  }
  const a = actById[asg.activityId];
  if (!a) return <Empty/>;
  const col = activityColor(a);
  return (
    <Pill bg={col.bg} ink={col.ink} border={col.border}>
      <strong>{a.code}</strong>
      <span style={{ fontWeight:500, opacity:.85, marginLeft:4, fontSize:11 }}>{a.label}</span>
    </Pill>
  );
}

/* cel in 'per activiteit': wie doet deze activiteit dat dagdeel */
function ActivityCell({ names }) {
  if (!names.length) return <Empty/>;
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:3 }}>
      {names.map((n,i) => (
        <span key={i} style={{ background:C.brandLt, color:C.brand, borderRadius:5,
                               padding:"3px 8px", fontSize:12, fontWeight:600 }}>{n}</span>
      ))}
    </div>
  );
}

function Pill({ bg, ink, border, children }) {
  return (
    <div style={{ background:bg, color:ink, border:`1px solid ${border}`, borderRadius:6,
                  padding:"4px 8px", fontSize:12.5, display:"flex", alignItems:"baseline" }}>
      {children}
    </div>
  );
}
function Empty() {
  return <div style={{ border:`1.5px dashed ${C.line}`, borderRadius:6, padding:"4px 8px",
                       fontSize:12, color:"#cbd5e1" }}>—</div>;
}
function Toggle({ active, onClick, Icon, children }) {
  return (
    <button onClick={onClick}
      style={{ display:"inline-flex", alignItems:"center", gap:6, padding:"6px 12px",
               borderRadius:6, fontSize:12.5, fontWeight:600, cursor:"pointer", border:"none",
               background: active ? C.brand : "transparent", color: active ? "#fff" : C.sub }}>
      <Icon size={14}/> {children}
    </button>
  );
}

const navBtn = {
  display:"inline-flex", alignItems:"center", justifyContent:"center",
  width:34, height:34, borderRadius:8, border:`1px solid ${C.line}`,
  background:C.white, color:C.sub, cursor:"pointer",
};


/* ── Jaaroverzicht vakantie / cursus: medewerkers × ISO-weken ───────── */
const ABS_COL = { vakantie:  { bg:"#93c5fd", ink:"#1e40af", lbl:"Vakantie" },
                  cursus:    { bg:"#fde047", ink:"#854d0e", lbl:"Cursus" },
                  geendienst:{ bg:"#fdba74", ink:"#9a3412", lbl:"Geen dienst" } };
const absType = (t) => t === "cursus" ? "cursus" : t === "geendienst" ? "geendienst" : "vakantie";

function YearAbsence({ staff }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [grp, setGrp]   = useState("Alle");
  const groups = ["Alle", ...GROUPS.filter(g => staff.some(s => s.group === g))];

  // alle ISO-weken (maandagen) die in dit jaar vallen
  const weeks = [];
  let m = new Date(year, 0, 1);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  while (m.getFullYear() <= year) {
    const wk = new Date(m); weeks.push(wk);
    m = new Date(m); m.setDate(m.getDate() + 7);
    if (m.getFullYear() > year && m.getDate() > 7) break;
  }
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;

  const rows = staff.filter(s => grp === "Alle" || s.group === grp).map(s => {
    const tot = { vakantie:0, cursus:0, geendienst:0 };
    const cells = weeks.map(mon => {
      const cnt = { vakantie:0, cursus:0, geendienst:0 };
      for (let i = 0; i < 5; i++) {
        const d = new Date(mon); d.setDate(d.getDate() + i);
        if (d.getFullYear() !== year) continue;
        const key = ymd(d);
        /* echte afwezigheid gaat voor een geen-dienstvoorkeur op dezelfde dag */
        const hits = (s.absences || []).filter(a => a.from && a.to && a.from <= key && key <= a.to);
        const ab = hits.find(a => a.type !== "geendienst") || hits[0];
        if (ab) { const t = absType(ab.type); cnt[t]++; tot[t]++; }
      }
      const n = cnt.vakantie + cnt.cursus + cnt.geendienst;
      if (!n) return null;
      const type = Object.keys(cnt).reduce((a, b) => cnt[b] > cnt[a] ? b : a);
      return { type, n, away: cnt.vakantie + cnt.cursus, cnt, mon };
    });
    return { s, cells, tot };
  });

  // aantal artsen/medewerkers tegelijk weg per week (voor de onderste rij)
  const perWeek = weeks.map((_, wi) => rows.filter(r => r.cells[wi]?.away).length);   // geen-dienst telt niet als weg
  const maxAway = Math.max(0, ...perWeek);
  const fmt = (d) => `${d.getDate()}-${d.getMonth()+1}`;

  return (
    <div style={{ marginTop:20 }}>
      <div style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap", marginBottom:4 }}>
        <h2 style={{ fontWeight:700, fontSize:15, color:C.ink, margin:0 }}>Jaaroverzicht vakantie / cursus / geen dienst · {year}</h2>
        <button onClick={() => setYear(y => y-1)} style={navBtn}><ChevronLeft size={14}/></button>
        <button onClick={() => setYear(y => y+1)} style={navBtn}><ChevronRight size={14}/></button>
        <select value={grp} onChange={e => setGrp(e.target.value)}
          style={{ border:`1px solid ${C.line}`, borderRadius:6, padding:"3px 8px", fontSize:12, color:C.ink, background:"#fff" }}>
          {groups.map(g => <option key={g}>{g}</option>)}
        </select>
        <span style={{ display:"inline-flex", gap:10, fontSize:11, color:C.sub, marginLeft:"auto" }}>
          {Object.values(ABS_COL).map(c => (
            <span key={c.lbl} style={{ display:"inline-flex", alignItems:"center", gap:4 }}>
              <span style={{ width:10, height:10, borderRadius:2, background:c.bg, border:`1px solid ${c.ink}` }}/>{c.lbl}
            </span>
          ))}
        </span>
      </div>
      <p style={{ color:C.mute, fontSize:12, margin:"0 0 10px" }}>
        Per ISO-week; hoe voller de kleur, hoe meer werkdagen die week. Totalen in werkdagen (ma–vr).
      </p>
      <div style={{ overflowX:"auto", border:`1px solid ${C.line}`, borderRadius:12, background:"#fff" }}>
        <table style={{ borderCollapse:"separate", borderSpacing:0, fontSize:11, minWidth:900, width:"100%" }}>
          <thead>
            <tr>
              <th style={{ ...yth, textAlign:"left", position:"sticky", left:0, zIndex:2, minWidth:120 }}>Medewerker</th>
              {weeks.map(w => <th key={+w} style={{ ...yth, padding:"3px 0", fontWeight:500, color:C.mute, fontSize:9.5 }}>{isoWeek(ymd(new Date(w.getFullYear(), w.getMonth(), w.getDate()+3)))}</th>)}
              <th style={{ ...yth, color:"#1e40af" }}>Vak.</th>
              <th style={{ ...yth, color:"#854d0e" }}>Curs.</th>
              <th style={{ ...yth, color:"#9a3412" }} title="Geen dienst voorkeur">G.d.</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, cells, tot }) => (
              <tr key={s.id}>
                <td style={{ padding:"4px 10px", fontWeight:600, color:C.ink, whiteSpace:"nowrap", position:"sticky", left:0,
                             background:"#fff", borderBottom:`1px solid ${C.lineLt}`, borderRight:`1px solid ${C.line}` }}>{s.name}</td>
                {cells.map((c, i) => (
                  <td key={i} style={{ padding:0, borderBottom:`1px solid ${C.lineLt}`, borderLeft:`1px solid ${C.lineLt}`, height:22 }}
                      title={c ? `${ABS_COL[c.type].lbl}: ${c.n} werkdag(en), week van ${fmt(c.mon)}` : ""}>
                    {c && <div style={{ height:"100%", background:ABS_COL[c.type].bg, opacity:.35 + .65*c.n/5 }}/>}
                  </td>
                ))}
                <td style={{ ...ytot, color:"#1e40af" }}>{tot.vakantie || ""}</td>
                <td style={{ ...ytot, color:"#854d0e" }}>{tot.cursus || ""}</td>
                <td style={{ ...ytot, color:"#9a3412" }}>{tot.geendienst || ""}</td>
              </tr>
            ))}
            <tr>
              <td style={{ padding:"4px 10px", fontWeight:700, color:C.sub, position:"sticky", left:0, background:C.panel }}>Tegelijk weg</td>
              {perWeek.map((n, i) => (
                <td key={i} style={{ textAlign:"center", background: n && n === maxAway && n > 1 ? "#fee2e2" : C.panel,
                                     color: n ? C.ink : C.mute, fontWeight:600, fontSize:10 }}>{n || ""}</td>
              ))}
              <td style={{ background:C.panel }}/><td style={{ background:C.panel }}/><td style={{ background:C.panel }}/>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
const yth = { background:C.panel, borderBottom:`1px solid ${C.line}`, padding:"5px 6px", fontSize:11, fontWeight:700, color:C.sub };
const ytot = { textAlign:"center", fontWeight:700, padding:"0 8px", borderBottom:`1px solid ${C.lineLt}`, borderLeft:`1px solid ${C.line}` };
