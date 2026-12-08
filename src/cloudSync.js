/**
 * cloudSync.js — live synchronisatie met Firestore (per veld, per week)
 *
 * Opslag:
 *   appdata/masterdata_v2   staff.{id}, staffOrder, activities.{id}, activitiesOrder
 *   appdata/planmeta        dienstCarry, migratedV2
 *   appdata/settings        solverUrl
 *   appdata/requirements    requirements.{datum}
 *   planweeks/{maandag}     cells.{dagplanning-sleutel}, notes, wd.{datum}, we.{datum}, free.{sleutel}
 *
 * Werking:
 *   - Live luisteren (onSnapshot) op alle documenten hierboven.
 *   - "base" = wat we denken dat de server heeft, per veld (als stabiele JSON).
 *   - Lokale wijziging  → alleen velden die afwijken van base worden geschreven.
 *   - Externe wijziging → per veld toegepast, behalve als dat veld lokaal nog
 *     een onverzonden wijziging heeft (dan wint de lokale, die volgt direct).
 *   - Oude documenten (appdata/planning, appdata/masterdata) worden bij de
 *     eerste start eenmalig overgezet en daarna NIET aangeraakt (= back-up).
 */

export const COLL_WEEKS = "planweeks";
const APP = "appdata";
const MASTER = "masterdata_v2", META = "planmeta", SETTINGS = "settings", REQS = "requirements";
const SEP = "\u0001";

/* ── hulpfuncties ─────────────────────────────────────────────── */
function sortDeep(v) {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v).sort()) if (v[k] !== undefined) o[k] = sortDeep(v[k]);
    return o;
  }
  return v;
}
export const stable = (v) => JSON.stringify(sortDeep(v));
export const fk = (coll, id, path) => [coll, id, ...path].join(SEP);
export const parseFk = (k) => { const [coll, id, ...path] = k.split(SEP); return { coll, id, path }; };
const docKey = (coll, id) => coll + SEP + id + SEP;

export function mondayOf(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), dy = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dy}`;
}

/* ── lokale state → platte veldenlijst ────────────────────────── */
export function stateToFlat(s) {
  const f = new Map();
  const put = (coll, id, path, v) => { if (v !== undefined) f.set(fk(coll, id, path), stable(v)); };
  if (s.staff) {
    for (const x of s.staff) put(APP, MASTER, ["staff", x.id], x);
    put(APP, MASTER, ["staffOrder"], s.staff.map(x => x.id));
  }
  if (s.activities) {
    for (const x of s.activities) put(APP, MASTER, ["activities", x.id], x);
    put(APP, MASTER, ["activitiesOrder"], s.activities.map(x => x.id));
  }
  for (const [k, v] of Object.entries(s.dagplanning || {})) put(COLL_WEEKS, k.split("__")[0], ["cells", k], v);
  for (const [wk, v] of Object.entries(s.notes || {}))      put(COLL_WEEKS, wk, ["notes"], v);
  for (const [d, v] of Object.entries(s.dienstWeekday || {})) put(COLL_WEEKS, mondayOf(d), ["wd", d], v);
  for (const [d, v] of Object.entries(s.dienstWeekend || {})) put(COLL_WEEKS, mondayOf(d), ["we", d], v);
  for (const [k, v] of Object.entries(s.freeDayOverrides || {})) put(COLL_WEEKS, mondayOf(k.split("__")[1]), ["free", k], v);
  if (s.dienstCarry !== undefined) put(APP, META, ["dienstCarry"], s.dienstCarry);
  if (s.solverUrl !== undefined)   put(APP, SETTINGS, ["solverUrl"], s.solverUrl);
  for (const [d, v] of Object.entries(s.requirements || {})) put(APP, REQS, ["requirements", d], v);
  return f;
}

/* ── Firestore-document → platte veldenlijst ──────────────────── */
export function docToFlat(coll, id, data) {
  const f = new Map();
  if (!data) return f;
  const put = (path, v) => { if (v !== undefined && v !== null) f.set(fk(coll, id, path), stable(v)); };
  const map = (name) => { for (const [k, v] of Object.entries(data[name] || {})) put([name, k], v); };
  if (coll === COLL_WEEKS) { map("cells"); map("wd"); map("we"); map("free"); put(["notes"], data.notes); }
  else if (id === MASTER) { map("staff"); map("activities"); put(["staffOrder"], data.staffOrder); put(["activitiesOrder"], data.activitiesOrder); }
  else if (id === META) put(["dienstCarry"], data.dienstCarry);
  else if (id === SETTINGS) put(["solverUrl"], data.solverUrl);
  else if (id === REQS) map("requirements");
  return f;
}

/* ── veldwijzigingen toepassen op state-slices ────────────────── */
/* entries: [{coll,id,path,value}] (value undefined = verwijderd).
   Retourneert {sliceName: (prev) => next}. */
export function sliceUpdaters(entries) {
  const by = {};
  const add = (slice, e) => (by[slice] ||= []).push(e);
  for (const e of entries) {
    const [p0] = e.path;
    if (e.coll === COLL_WEEKS) {
      add({ cells:"dagplanning", notes:"notes", wd:"dienstWeekday", we:"dienstWeekend", free:"freeDayOverrides" }[p0], e);
    } else if (e.id === MASTER) add(p0.startsWith("staff") ? "staff" : "activities", e);
    else if (e.id === META) add("dienstCarry", e);
    else if (e.id === SETTINGS) add("solverUrl", e);
    else if (e.id === REQS) add("requirements", e);
  }
  const out = {};
  const objUpd = (list, keyOf) => (prev) => {
    const n = { ...(prev || {}) };
    for (const e of list) { const k = keyOf(e); if (e.value === undefined) delete n[k]; else n[k] = e.value; }
    return n;
  };
  const listUpd = (list, orderName) => (prev) => {
    let arr = [...(prev || [])];
    let order = null;
    for (const e of list) {
      if (e.path[0] === orderName) { order = e.value; continue; }
      const id = e.path[1], i = arr.findIndex(x => x.id === id);
      if (e.value === undefined) { if (i >= 0) arr.splice(i, 1); }
      else if (i >= 0) arr[i] = e.value; else arr.push(e.value);
    }
    if (Array.isArray(order)) {
      const pos = Object.fromEntries(order.map((id, i) => [id, i]));
      arr = arr.map((x, i) => [x, pos[x.id] ?? order.length + i]).sort((a, b) => a[1] - b[1]).map(a => a[0]);
    }
    return arr;
  };
  for (const [slice, list] of Object.entries(by)) {
    if (slice === "staff")            out.staff = listUpd(list, "staffOrder");
    else if (slice === "activities")  out.activities = listUpd(list, "activitiesOrder");
    else if (slice === "notes")       out.notes = objUpd(list, e => e.id);
    else if (slice === "dienstCarry") out.dienstCarry = () => list.at(-1).value ?? { weekday:{}, weekend:{} };
    else if (slice === "solverUrl")   out.solverUrl = () => list.at(-1).value ?? "";
    else                              out[slice] = objUpd(list, e => e.path[1]);
  }
  return out;
}

/* ── de sync-motor ────────────────────────────────────────────── */
export class CloudSync {
  /* api: { db, doc, collection, getDoc, onSnapshot, writeBatch, FieldPath, deleteField }
     opts: { getSlices, update(slice, fn), onStatus(str), onLoaded(), seed:{...}, migrateStaff, migrateActivities } */
  constructor(api, opts) {
    this.api = api; this.o = opts;
    this.base = new Map();          // fk -> json
    this.docIdx = new Map();        // docKey -> Set<fk>
    this.unsubs = []; this.timer = null; this.loaded = false; this.writing = Promise.resolve();
  }

  _baseSet(k, json) {
    const { coll, id } = parseFk(k), dk = docKey(coll, id);
    if (json === undefined) { this.base.delete(k); this.docIdx.get(dk)?.delete(k); return; }
    this.base.set(k, json);
    if (!this.docIdx.has(dk)) this.docIdx.set(dk, new Set());
    this.docIdx.get(dk).add(k);
  }

  async start() {
    this.o.onStatus?.("verbinden");
    try { await this._migrate(); }
    catch (e) { console.error("Migratie mislukt:", e); this.o.onStatus?.("fout"); return; }
    const { db, doc, collection, onSnapshot } = this.api;
    const scopes = [[APP, MASTER], [APP, META], [APP, SETTINGS], [APP, REQS], [COLL_WEEKS, null]];
    let pending = scopes.length;
    const firstDone = () => { if (--pending === 0) { this.loaded = true; this.o.onStatus?.("verbonden"); this.o.onLoaded?.(); } };
    const onErr = (e) => { console.error("Live-verbinding mislukt:", e); this.o.onStatus?.("fout"); };
    for (const [coll, id] of scopes) {
      let first = true;
      if (id) {
        this.unsubs.push(onSnapshot(doc(db, coll, id), (snap) => {
          this._handle([{ coll, id, data: snap.exists() ? snap.data() : null }], first ? [docKey(coll, id)] : null);
          if (first) { first = false; firstDone(); }
        }, onErr));
      } else {
        this.unsubs.push(onSnapshot(collection(db, coll), (qs) => {
          const changes = qs.docChanges().map(c => ({ coll, id: c.doc.id, data: c.type === "removed" ? null : c.doc.data() }));
          this._handle(changes, first ? [coll + SEP] : null);
          if (first) { first = false; firstDone(); }
        }, onErr));
      }
    }
  }

  stop() { this.unsubs.forEach(u => u()); this.unsubs = []; clearTimeout(this.timer); }

  /* initialPrefixes: bij de eerste snapshot vervangt de server de lokale
     (demo)state volledig binnen die scope — lokale waarden tellen dan niet als "nog te verzenden". */
  _handle(docs, initialPrefixes) {
    const local = stateToFlat(this.o.getSlices());
    const entries = [];
    const push = (k, json) => { const p = parseFk(k); entries.push({ ...p, value: json === undefined ? undefined : JSON.parse(json) }); };
    if (initialPrefixes) {
      for (const pre of initialPrefixes) {
        const remote = new Map();
        for (const d of docs) for (const [k, v] of docToFlat(d.coll, d.id, d.data)) remote.set(k, v);
        for (const k of local.keys()) if (k.startsWith(pre) && !remote.has(k)) push(k, undefined);
        for (const [k, v] of remote) { if (local.get(k) !== v) push(k, v); this._baseSet(k, v); }
      }
    } else {
      for (const d of docs) {
        const remote = docToFlat(d.coll, d.id, d.data);
        const keys = new Set([...(this.docIdx.get(docKey(d.coll, d.id)) || []), ...remote.keys()]);
        for (const k of keys) {
          const r = remote.get(k), b = this.base.get(k);
          if (r === b) continue;
          if (local.get(k) === b) push(k, r);   // lokaal ongewijzigd → externe wijziging overnemen
          this._baseSet(k, r);                   // anders wint lokaal; wordt bij flush geschreven
        }
      }
    }
    if (!entries.length) return;
    for (const [slice, fn] of Object.entries(sliceUpdaters(entries))) this.o.update(slice, fn);
  }

  /* aanroepen na elke lokale state-wijziging */
  schedule(delay = 300) {
    if (!this.loaded) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), delay);
  }

  flush() {
    if (!this.loaded) return Promise.resolve();
    clearTimeout(this.timer);
    const local = stateToFlat(this.o.getSlices());
    const changed = [];
    for (const [k, v] of local) if (this.base.get(k) !== v) changed.push([k, v]);
    for (const k of this.base.keys()) if (!local.has(k)) changed.push([k, undefined]);
    if (!changed.length) return this.writing;
    const prev = changed.map(([k]) => [k, this.base.get(k)]);
    for (const [k, v] of changed) this._baseSet(k, v);   // optimistisch
    this.writing = this.writing
      .then(() => this._write(changed))
      .then(() => this.o.onStatus?.("verbonden"))
      .catch((e) => {
        console.error("Opslaan mislukt:", e);
        for (const [k, v] of prev) this._baseSet(k, v);   // volgende flush probeert opnieuw
        this.o.onStatus?.("fout");
      });
    return this.writing;
  }

  /* changed: [[fk, json|undefined]] → batched updates per document */
  async _write(changed) {
    const { db, doc, writeBatch, FieldPath, deleteField } = this.api;
    const byDoc = new Map();
    for (const [k, v] of changed) {
      const { coll, id, path } = parseFk(k);
      const dk = coll + "/" + id;
      if (!byDoc.has(dk)) byDoc.set(dk, { coll, id, pairs: [] });
      byDoc.get(dk).pairs.push(new FieldPath(...path), v === undefined ? deleteField() : JSON.parse(v));
    }
    const list = [...byDoc.values()];
    for (let i = 0; i < list.length; i += 200) {
      const batch = writeBatch(db);
      for (const d of list.slice(i, i + 200)) {
        const ref = doc(db, d.coll, d.id);
        batch.set(ref, {}, { merge: true });     // maakt document aan als het nog niet bestaat
        batch.update(ref, ...d.pairs);
      }
      await batch.commit();
    }
  }

  /* eenmalige overzetting van het oude formaat; oude documenten blijven staan als back-up */
  async _migrate() {
    const { db, doc, getDoc } = this.api;
    const seed = this.o.seed || {};
    const writeAll = async (slices) => {
      const flat = stateToFlat(slices);
      if (flat.size) await this._write([...flat]);
    };
    const meta = await getDoc(doc(db, APP, META));
    if (!meta.exists() || !meta.data().migratedV2) {
      const old = await getDoc(doc(db, APP, "planning"));
      const d = old.exists() ? old.data() : seed;
      await writeAll({
        dagplanning: d.dagplanning || {}, notes: d.notes || {},
        dienstWeekday: d.dienstWeekday || {}, dienstWeekend: d.dienstWeekend || {},
        freeDayOverrides: d.freeDayOverrides || {},
        dienstCarry: d.dienstCarry || seed.dienstCarry || { weekday:{}, weekend:{} },
      });
      await this._write([[fk(APP, META, ["migratedV2"]), stable({ at: new Date().toISOString(), from: old.exists() ? "appdata/planning" : "seed" })]]);
    }
    const md = await getDoc(doc(db, APP, MASTER));
    if (!md.exists()) {
      const old = await getDoc(doc(db, APP, "masterdata"));
      const d = old.exists() ? old.data() : {};
      const ms = this.o.migrateStaff || (x => x), ma = this.o.migrateActivities || (x => x);
      await writeAll({
        staff: d.staff ? ms(d.staff) : seed.staff || [],
        activities: d.activities ? ma(d.activities) : seed.activities || [],
      });
    }
  }
}
