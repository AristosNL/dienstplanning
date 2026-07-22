/**
 * Login.jsx — inlogscherm (gebruikersnaam + wachtwoord)
 *
 * Eén gedeeld account: gebruikersnaam "dreamteam", wachtwoord door de
 * beheerder ingesteld. Achter de schermen loopt dit nog steeds via een
 * echt Firebase Auth-account (nodig omdat de Firestore-regels toegang
 * afschermen op request.auth != null) — de gebruikersnaam wordt intern
 * vertaald naar het vaste backing-e-mailadres hieronder.
 *
 * EENMALIGE SETUP (door de beheerder, in de Firebase-console):
 * Authentication → Users → voeg een gebruiker toe met e-mailadres
 * dreamteam@afdelingsplan.local en het gewenste wachtwoord.
 * Bestaande persoonlijke accounts blijven ook werken (zie ERR_NL hieronder);
 * verwijder ze in de console als je alleen het gedeelde account wilt.
 */

import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "./firebase";
import { CalendarDays, LogIn, Loader2, AlertCircle } from "lucide-react";
import C from "./tokens";

const LOGIN_USERNAME = "dreamteam";
const LOGIN_EMAIL    = "dreamteam@afdelingsplan.local"; // vast backing-account, geen echte mailbox

const ERR_NL = {
  "auth/invalid-email":     "Gebruikersnaam of wachtwoord onjuist.",
  "auth/invalid-credential":"Gebruikersnaam of wachtwoord onjuist.",
  "auth/user-not-found":    "Gebruikersnaam of wachtwoord onjuist.",
  "auth/wrong-password":    "Gebruikersnaam of wachtwoord onjuist.",
  "auth/too-many-requests": "Te veel pogingen. Probeer het later opnieuw.",
};

export default function Login() {
  const [username, setUsername] = useState("");
  const [pw, setPw]             = useState("");
  const [busy, setBusy]         = useState(false);
  const [err, setErr]           = useState("");

  const submit = async () => {
    setErr("");
    if (!username || !pw) { setErr("Vul gebruikersnaam en wachtwoord in."); return; }
    setBusy(true);
    try {
      // gebruikersnaam "dreamteam" -> vast backing-e-mailadres; andere
      // waarden gaan er ongewijzigd doorheen (voor eventuele losse accounts)
      const loginEmail = username.trim().toLowerCase() === LOGIN_USERNAME
        ? LOGIN_EMAIL
        : username.trim();
      await signInWithEmailAndPassword(auth, loginEmail, pw);
      // onAuthStateChanged in App.jsx pikt de rest op
    } catch (e) {
      setErr(ERR_NL[e.code] || "Inloggen mislukt. Controleer je gegevens.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight:"100vh", display:"flex", alignItems:"center", justifyContent:"center",
                  background:`linear-gradient(160deg, ${C.sidebarBg} 0%, ${C.brand} 100%)`,
                  fontFamily:"ui-sans-serif, system-ui, sans-serif", padding:16 }}>
      <div style={{ width:"100%", maxWidth:380, background:"#fff", borderRadius:16,
                    boxShadow:"0 24px 60px rgba(0,0,0,0.25)", overflow:"hidden" }}>
        {/* kop */}
        <div style={{ padding:"28px 28px 18px", textAlign:"center" }}>
          <div style={{ display:"inline-flex", alignItems:"center", justifyContent:"center",
                        width:54, height:54, borderRadius:14, background:C.brand, marginBottom:12 }}>
            <CalendarDays size={26} color="#fff"/>
          </div>
          <h1 style={{ fontSize:20, fontWeight:800, color:C.ink, margin:0 }}>AfdelingsPlan</h1>
          <p style={{ fontSize:13, color:C.mute, marginTop:4 }}>Log in om verder te gaan</p>
        </div>

        {/* formulier */}
        <div style={{ padding:"0 28px 24px", display:"flex", flexDirection:"column", gap:12 }}>
          <div>
            <label style={lbl}>Gebruikersnaam</label>
            <input type="text" value={username} onChange={e=>setUsername(e.target.value)}
              onKeyDown={e=>e.key==="Enter"&&submit()} autoComplete="username"
              placeholder="dreamteam" style={inp}/>
          </div>
          <div>
            <label style={lbl}>Wachtwoord</label>
            <input type="password" value={pw} onChange={e=>setPw(e.target.value)}
              onKeyDown={e=>e.key==="Enter"&&submit()} autoComplete="current-password"
              placeholder="••••••••" style={inp}/>
          </div>

          {err && (
            <div style={{ display:"flex", alignItems:"center", gap:6, color:C.err, fontSize:12.5 }}>
              <AlertCircle size={14}/> {err}
            </div>
          )}

          <button onClick={submit} disabled={busy}
            style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", gap:8,
                     background:C.brand, color:"#fff", border:"none", borderRadius:9,
                     padding:"11px 16px", fontSize:14, fontWeight:700, cursor:"pointer",
                     opacity: busy ? .7 : 1, marginTop:4 }}>
            {busy ? <Loader2 size={16}/> : <LogIn size={16}/>}
            Inloggen
          </button>
        </div>
      </div>
    </div>
  );
}

const lbl = { display:"block", fontSize:12, fontWeight:600, color:C.sub, marginBottom:5 };
const inp = { width:"100%", borderRadius:9, border:`1px solid ${C.line}`, padding:"10px 12px",
              fontSize:14, boxSizing:"border-box", background:C.panel };
