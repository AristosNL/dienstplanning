import { useState, useEffect } from "react";
import {
  Users, Settings, CalendarRange, Clock, LayoutDashboard,
  Cloud, CloudOff, Loader2, LogOut, CalendarDays,
  PanelLeftClose, PanelLeftOpen,
} from "lucide-react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { AppProvider, useApp } from "./AppContext";
import { auth, firebaseReady } from "./firebase";
import T from "./tokens";
import Login from "./Login";
import Personeel from "./Personeel";
import DienstPlanning from "./DienstPlanning";
import DagPlanning from "./DagPlanning";
import Urencheck from "./Urencheck";
import Dashboard from "./Dashboard";
import Admin from "./Admin";

/* Planning tabs (dagelijks gebruik) */
const NAV_MAIN = [
  { id:"dag",       label:"Dagplanning",    Icon:CalendarRange },
  { id:"dienst",    label:"Dienstplanning", Icon:CalendarDays  },
  { id:"dashboard", label:"Dashboard",      Icon:LayoutDashboard },
  { id:"uren",      label:"Urencheck",      Icon:Clock },
];
/* Beheer tabs (minder frequent) */
const NAV_ADMIN = [
  { id:"personeel", label:"Personeel", Icon:Users    },
  { id:"admin",     label:"Beheer",    Icon:Settings },
];

function CloudBadge({ collapsed }) {
  const { cloud, loaded } = useApp();
  const map = {
    verbonden: { Icon:Cloud,    txt:"Opgeslagen", col:"#86efac" },
    verbinden: { Icon:Loader2,  txt:"Verbinden…", col:"#b07bba" },
    fout:      { Icon:CloudOff, txt:"Cloud-fout", col:"#fca5a5" },
    lokaal:    { Icon:CloudOff, txt:"Lokaal",      col:T.sidebarMute },
  };
  const s = map[cloud] || map.lokaal;
  const label = loaded ? s.txt : "Laden…";
  if (collapsed) {
    return <span title={label} style={{ color:s.col, display:"flex" }}><s.Icon size={14}/></span>;
  }
  return (
    <span style={{ display:"inline-flex", alignItems:"center", gap:6,
                   color:s.col, fontSize:T.szXxs, fontWeight:600 }}>
      <s.Icon size={12}/> {label}
    </span>
  );
}

function SidebarItem({ item, active, onClick, muted, collapsed }) {
  const { Icon, label } = item;
  return (
    <button onClick={onClick} title={collapsed ? label : undefined}
      style={{
        display:"flex", alignItems:"center", gap:10,
        width:"100%", padding: collapsed ? "10px 0" : "10px 14px",
        justifyContent: collapsed ? "center" : "flex-start",
        margin:"1px 0",
        background: active ? T.sidebarActive : "transparent",
        color: active ? "#fff" : muted ? T.sidebarMute : T.sidebarItem,
        borderLeft: active ? `3px solid ${T.sidebarAccent}` : "3px solid transparent",
        border:"none", borderRadius:0, cursor:"pointer",
        fontSize:T.szSm, fontWeight: active ? 600 : 400,
        textAlign:"left", transition:"background .12s",
      }}>
      <Icon size={16} style={{ flexShrink:0 }}/>
      {!collapsed && label}
    </button>
  );
}

function Shell({ user }) {
  const [page, setPage] = useState("dag");
  const { flushCloud } = useApp();
  /* eerst openstaande wijzigingen opslaan; na uitloggen mag dat niet meer */
  const logout = async () => {
    try { await flushCloud(); } catch {}
    signOut(auth);
  };
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem("sidebarCollapsed") === "1"; } catch { return false; }
  });
  const toggleCollapsed = () => setCollapsed(c => {
    try { localStorage.setItem("sidebarCollapsed", c ? "0" : "1"); } catch {}
    return !c;
  });
  const sidebarW = collapsed ? 56 : 200;

  return (
    <div style={{ display:"flex", height:"100vh", overflow:"hidden",
                  fontFamily:T.fontBody, background:T.panel }}>

      {/* ── SIDEBAR ─────────────────────────────────────────── */}
      <nav style={{ width:sidebarW, flexShrink:0, background:T.sidebarBg,
                    display:"flex", flexDirection:"column",
                    position:"sticky", top:0, height:"100vh",
                    transition:"width .15s ease" }}>

        {/* Logo + inklap-knop */}
        <div style={{ padding: collapsed ? "16px 8px 12px" : "18px 16px 14px",
                      borderBottom:`1px solid ${T.sidebarBd}`,
                      display:"flex", alignItems:"center",
                      justifyContent: collapsed ? "center" : "space-between" }}>
          {!collapsed && (
            <div>
              <div style={{ fontSize:13, fontWeight:700, color:"#e9d5ef",
                            letterSpacing:.3 }}>AfdelingsPlan</div>
              <div style={{ fontSize:T.szXxs, color:T.sidebarMute, marginTop:2 }}>
                SKB Winterswijk
              </div>
            </div>
          )}
          <button onClick={toggleCollapsed}
            title={collapsed ? "Menu uitklappen" : "Menu inklappen"}
            style={{ background:"transparent", border:"none", cursor:"pointer",
                     color:T.sidebarMute, padding:6, borderRadius:6,
                     display:"flex", alignItems:"center", flexShrink:0 }}
            onMouseEnter={e=>e.currentTarget.style.color="#fff"}
            onMouseLeave={e=>e.currentTarget.style.color=T.sidebarMute}>
            {collapsed ? <PanelLeftOpen size={16}/> : <PanelLeftClose size={16}/>}
          </button>
        </div>

        {/* Planning navigatie */}
        <div style={{ padding:"10px 0", flex:1 }}>
          {NAV_MAIN.map(item => (
            <SidebarItem key={item.id} item={item} collapsed={collapsed}
              active={page===item.id} onClick={() => setPage(item.id)}/>
          ))}

          {/* Separator */}
          <div style={{ height:1, background:T.sidebarBd, margin:"10px 14px" }}/>

          {/* Beheer navigatie */}
          {NAV_ADMIN.map(item => (
            <SidebarItem key={item.id} item={item} collapsed={collapsed}
              active={page===item.id} onClick={() => setPage(item.id)} muted/>
          ))}
        </div>

        {/* Footer */}
        <div style={{ padding: collapsed ? "12px 8px" : "12px 14px",
                      borderTop:`1px solid ${T.sidebarBd}`,
                      display:"flex", flexDirection:"column", alignItems: collapsed ? "center" : "stretch", gap:8 }}>
          <CloudBadge collapsed={collapsed}/>
          {user && !collapsed && (
            <>
              <div style={{ fontSize:T.szXxs, color:T.sidebarMute,
                            overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                {user.email}
              </div>
              <button onClick={logout}
                style={{ display:"inline-flex", alignItems:"center", gap:6,
                         background:"transparent", border:`1px solid ${T.sidebarBd}`,
                         color:T.sidebarItem, borderRadius:T.radius,
                         padding:"5px 10px", fontSize:T.szXxs, fontWeight:500,
                         cursor:"pointer", width:"100%" }}>
                <LogOut size={12}/> Uitloggen
              </button>
            </>
          )}
          {user && collapsed && (
            <button onClick={logout} title={`Uitloggen (${user.email})`}
              style={{ background:"transparent", border:`1px solid ${T.sidebarBd}`,
                       color:T.sidebarItem, borderRadius:T.radius, padding:6,
                       cursor:"pointer", display:"flex" }}>
              <LogOut size={13}/>
            </button>
          )}
        </div>
      </nav>

      {/* ── MAIN CONTENT ────────────────────────────────────── */}
      <div style={{ flex:1, overflow:"auto", minWidth:0 }}>
        {page==="dashboard" && <Dashboard/>}
        {page==="dag"       && <DagPlanning/>}
        {page==="dienst"    && <DienstPlanning/>}
        {page==="uren"      && <Urencheck/>}
        {page==="personeel" && <Personeel/>}
        {page==="admin"     && <Admin/>}
      </div>
    </div>
  );
}

function Splash() {
  return (
    <div style={{ minHeight:"100vh", display:"flex", alignItems:"center",
                  justifyContent:"center", background:T.sidebarBg }}>
      <Loader2 size={28} color={T.brandMid}/>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    if (!firebaseReady) { setUser(null); return; }
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return unsub;
  }, []);

  if (!firebaseReady) return <AppProvider><Shell user={null}/></AppProvider>;
  if (user === undefined) return <Splash/>;
  if (!user) return <Login/>;
  return <AppProvider><Shell user={user}/></AppProvider>;
}
