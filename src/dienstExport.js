/**
 * dienstExport.js — Excel-export van week- en weekenddiensten
 *
 * Tabbladen:
 *   Rooster  — per week één rij: ma–vr (weekdienst), za, zo, feestdag doordeweeks
 *   Lijst    — één rij per dienstdag (filterbaar/sorteerbaar)
 *   Totalen  — per arts: aantal weekdiensten, weekend-/feestdagdagen, gewogen totaal
 *
 * exceljs wordt pas bij het klikken geladen, zodat de app zelf niet groter wordt.
 */

const DAYS = ["zo", "ma", "di", "wo", "do", "vr", "za"];
const addDays = (iso, n) => {
  const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const isoWeek = (iso) => {
  const d = new Date(iso + "T00:00:00"), t = new Date(d.valueOf()), n = (d.getDay() + 6) % 7;
  t.setDate(t.getDate() - n + 3); const f = new Date(t.getFullYear(), 0, 4);
  return 1 + Math.round(((t - f) / 86400000 - 3 + ((f.getDay() + 6) % 7)) / 7);
};
const asDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const SRC = { auto: "automatisch", manual: "handmatig", import: "import" };

const BRAND = "FF6C2A7D", HEAD_BG = "FFF5EEF8", LINE = "FFE8E0ED", HOL = "FF6D28D9", HOL_BG = "FFEDE9FE";

/**
 * @param {object} o
 * @param {string[]} o.weekStarts    maandagen (ISO) van de te exporteren weken
 * @param {object}   o.dienstWeekday {datum: {staffId, source}}
 * @param {object}   o.dienstWeekend {datum: {staffId, source, holiday?}}
 * @param {object[]} o.staff         personeel (voor namen en groep)
 * @param {string}   o.title         titel bovenaan het rooster
 * @param {string}   o.fileName
 */
export async function exportDienstenExcel({ weekStarts, dienstWeekday, dienstWeekend, staff, title, fileName }) {
  const { default: ExcelJS } = await import("exceljs");
  const name = (id) => staff.find(s => s.id === id)?.name || id || "";
  const wb = new ExcelJS.Workbook();
  wb.creator = "AfdelingsPlan"; wb.created = new Date();
  const thin = { style: "thin", color: { argb: LINE } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  const headStyle = (cell) => {
    cell.font = { bold: true, color: { argb: BRAND } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_BG } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = border;
  };

  /* ── Rooster ─────────────────────────────────────────────── */
  const ro = wb.addWorksheet("Rooster", {
    views: [{ state: "frozen", ySplit: 3, xSplit: 2 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  ro.columns = [{ width: 7 }, { width: 11 }, ...Array(5).fill({ width: 20 }), { width: 20 }, { width: 20 }, { width: 30 }];
  ro.mergeCells(1, 1, 1, 10);
  ro.getCell(1, 1).value = title;
  ro.getCell(1, 1).font = { bold: true, size: 14, color: { argb: BRAND } };
  ro.getRow(2).values = ["", "", "Weekdienst", "", "", "", "", "Weekenddienst", "", ""];
  ro.mergeCells(2, 3, 2, 7); ro.mergeCells(2, 8, 2, 9);
  ro.getRow(3).values = ["Week", "Maandag", "ma", "di", "wo", "do", "vr", "za", "zo", "Feestdag doordeweeks"];
  for (const r of [2, 3]) ro.getRow(r).eachCell({ includeEmpty: true }, (c, col) => { if (col <= 10 && (r === 3 || col >= 3)) headStyle(c); });

  for (const mon of weekStarts) {
    const days = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(mon, i));
    const holidays = days.slice(0, 5).filter(d => dienstWeekend[d])
      .map(d => `${dienstWeekend[d].holiday || "Feestdag"} ${DAYS[new Date(d + "T00:00:00").getDay()]} ${d.slice(8)}-${d.slice(5, 7)}: ${name(dienstWeekend[d].staffId)}`);
    const row = ro.addRow([
      isoWeek(mon), asDate(mon),
      ...days.slice(0, 5).map(d => name(dienstWeekday[d]?.staffId)),
      ...days.slice(5).map(d => {
        const a = dienstWeekend[d];
        return a ? name(a.staffId) + (a.holiday ? ` (${a.holiday})` : "") : "";
      }),
      holidays.join("\n"),
    ]);
    row.getCell(2).numFmt = "dd-mm-yyyy";
    row.eachCell({ includeEmpty: true }, (c, col) => {
      if (col > 10) return;
      c.border = border;
      c.alignment = { vertical: "middle", horizontal: col <= 2 ? "center" : "left", wrapText: true };
    });
    // doordeweekse feestdag in de weekdienst-kolom aangeven
    days.slice(0, 5).forEach((d, i) => {
      if (!dienstWeekend[d]) return;
      const c = row.getCell(3 + i);
      c.value = `${dienstWeekend[d].holiday || "Feestdag"}: ${name(dienstWeekend[d].staffId)}`;
      c.font = { color: { argb: HOL }, italic: true };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HOL_BG } };
    });
    if (holidays.length) row.getCell(10).font = { color: { argb: HOL } };
  }

  /* ── Lijst ───────────────────────────────────────────────── */
  const li = wb.addWorksheet("Lijst", { views: [{ state: "frozen", ySplit: 1 }] });
  li.columns = [
    { header: "Datum", key: "date", width: 12, style: { numFmt: "dd-mm-yyyy" } },
    { header: "Dag", key: "dag", width: 6 },
    { header: "Week", key: "wk", width: 7 },
    { header: "Dienst", key: "soort", width: 14 },
    { header: "Arts", key: "arts", width: 26 },
    { header: "Feestdag", key: "hol", width: 18 },
    { header: "Bron", key: "bron", width: 13 },
  ];
  li.getRow(1).eachCell(headStyle);
  for (const mon of weekStarts) {
    for (let i = 0; i < 7; i++) {
      const d = addDays(mon, i);
      const wd = dienstWeekday[d], we = dienstWeekend[d];
      const base = { date: asDate(d), dag: DAYS[new Date(d + "T00:00:00").getDay()], wk: isoWeek(d) };
      if (wd && i < 5) li.addRow({ ...base, soort: "Weekdienst", arts: name(wd.staffId), hol: "", bron: SRC[wd.source] || "" });
      if (we) li.addRow({ ...base, soort: we.holiday ? "Feestdagdienst" : "Weekenddienst", arts: name(we.staffId), hol: we.holiday || "", bron: SRC[we.source] || "" });
    }
  }
  li.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 7 } };

  /* ── Totalen ─────────────────────────────────────────────── */
  const to = wb.addWorksheet("Totalen");
  to.columns = [
    { header: "Arts", key: "arts", width: 26 },
    { header: "Weekdiensten", key: "wd", width: 14 },
    { header: "Weekend-/feestdagen", key: "we", width: 20 },
    { header: "Gewogen totaal (weekend = 0,5)", key: "tot", width: 30 },
  ];
  to.getRow(1).eachCell(headStyle);
  const cnt = {};
  for (const mon of weekStarts) for (let i = 0; i < 7; i++) {
    const d = addDays(mon, i);
    if (i < 5 && dienstWeekday[d]?.staffId) (cnt[dienstWeekday[d].staffId] ||= { wd: 0, we: 0 }).wd++;
    if (dienstWeekend[d]?.staffId) (cnt[dienstWeekend[d].staffId] ||= { wd: 0, we: 0 }).we++;
  }
  const ids = Object.keys(cnt).sort((a, b) => name(a).localeCompare(name(b)));
  ids.forEach((id, i) => {
    const r = i + 2;
    to.addRow({ arts: name(id), wd: cnt[id].wd, we: cnt[id].we, tot: { formula: `B${r}+C${r}*0.5` } });
  });
  if (ids.length) {
    const r = ids.length + 2;
    const tr = to.addRow({ arts: "Totaal", wd: { formula: `SUM(B2:B${r - 1})` }, we: { formula: `SUM(C2:C${r - 1})` }, tot: { formula: `SUM(D2:D${r - 1})` } });
    tr.font = { bold: true };
  }
  to.getColumn(4).numFmt = "0.0";

  /* ── downloaden ──────────────────────────────────────────── */
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Alleen de weekend- en feestdagdiensten van een selectie artsen (bv. de dienst-artsen).
 * Dagen van andere artsen blijven leeg. Totalen tonen alle geselecteerde artsen, ook met 0.
 *
 * @param {object} o
 * @param {string[]} o.weekStarts
 * @param {object}   o.dienstWeekend
 * @param {object[]} o.doctors       de artsen die in de export horen
 * @param {string}   o.title
 * @param {string}   o.fileName
 */
export async function exportWeekendSelectieExcel({ weekStarts, dienstWeekend, doctors, title, fileName }) {
  const { default: ExcelJS } = await import("exceljs");
  const ids = new Set(doctors.map(d => d.id));
  const name = (id) => doctors.find(s => s.id === id)?.name || id || "";
  const mine = (d) => (dienstWeekend[d]?.staffId && ids.has(dienstWeekend[d].staffId)) ? dienstWeekend[d] : null;
  const wb = new ExcelJS.Workbook();
  wb.creator = "AfdelingsPlan"; wb.created = new Date();
  const thin = { style: "thin", color: { argb: LINE } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  const headStyle = (cell) => {
    cell.font = { bold: true, color: { argb: BRAND } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_BG } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = border;
  };

  /* ── Rooster: per weekend één rij ───────────────────────── */
  const ro = wb.addWorksheet("Weekendrooster", {
    views: [{ state: "frozen", ySplit: 2 }],
    pageSetup: { orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  ro.columns = [{ width: 7 }, { width: 13 }, { width: 24 }, { width: 13 }, { width: 24 }, { width: 34 }];
  ro.mergeCells(1, 1, 1, 6);
  ro.getCell(1, 1).value = title;
  ro.getCell(1, 1).font = { bold: true, size: 14, color: { argb: BRAND } };
  ro.getRow(2).values = ["Week", "Zaterdag", "Arts", "Zondag", "Arts", "Feestdag doordeweeks"];
  ro.getRow(2).eachCell(headStyle);
  for (const mon of weekStarts) {
    const sat = addDays(mon, 5), sun = addDays(mon, 6);
    const a = mine(sat), b = mine(sun);
    const hols = [0, 1, 2, 3, 4].map(i => addDays(mon, i)).filter(d => mine(d))
      .map(d => `${dienstWeekend[d].holiday || "Feestdag"} ${DAYS[new Date(d + "T00:00:00").getDay()]} ${d.slice(8)}-${d.slice(5, 7)}: ${name(dienstWeekend[d].staffId)}`);
    const lbl = (x) => x ? name(x.staffId) + (x.holiday ? ` (${x.holiday})` : "") : "";
    const row = ro.addRow([isoWeek(mon), asDate(sat), lbl(a), asDate(sun), lbl(b), hols.join("\n")]);
    row.getCell(2).numFmt = "dd-mm-yyyy"; row.getCell(4).numFmt = "dd-mm-yyyy";
    row.eachCell({ includeEmpty: true }, (c, col) => {
      if (col > 6) return;
      c.border = border;
      c.alignment = { vertical: "middle", horizontal: [1, 2, 4].includes(col) ? "center" : "left", wrapText: true };
    });
    if (hols.length) row.getCell(6).font = { color: { argb: HOL } };
    for (const [x, col] of [[a, 3], [b, 5]]) if (x?.holiday) {
      row.getCell(col).font = { color: { argb: HOL } };
      row.getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: HOL_BG } };
    }
  }

  /* ── Lijst ───────────────────────────────────────────────── */
  const li = wb.addWorksheet("Lijst", { views: [{ state: "frozen", ySplit: 1 }] });
  li.columns = [
    { header: "Datum", key: "date", width: 12, style: { numFmt: "dd-mm-yyyy" } },
    { header: "Dag", key: "dag", width: 6 },
    { header: "Week", key: "wk", width: 7 },
    { header: "Dienst", key: "soort", width: 15 },
    { header: "Arts", key: "arts", width: 26 },
    { header: "Feestdag", key: "hol", width: 18 },
  ];
  li.getRow(1).eachCell(headStyle);
  const cnt = Object.fromEntries(doctors.map(d => [d.id, 0]));
  for (const mon of weekStarts) for (let i = 0; i < 7; i++) {
    const d = addDays(mon, i), x = mine(d);
    if (!x) continue;
    cnt[x.staffId]++;
    li.addRow({ date: asDate(d), dag: DAYS[new Date(d + "T00:00:00").getDay()], wk: isoWeek(d),
                soort: x.holiday ? "Feestdagdienst" : "Weekenddienst", arts: name(x.staffId), hol: x.holiday || "" });
  }
  li.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 6 } };

  /* ── Totalen ─────────────────────────────────────────────── */
  const to = wb.addWorksheet("Totalen");
  to.columns = [
    { header: "Arts", key: "arts", width: 26 },
    { header: "Weekend-/feestdagen", key: "we", width: 20 },
    { header: "Weekenden (= dagen × 0,5)", key: "tot", width: 26 },
  ];
  to.getRow(1).eachCell(headStyle);
  const sorted = [...doctors].sort((a, b) => a.name.localeCompare(b.name));
  sorted.forEach((d, i) => to.addRow({ arts: d.name, we: cnt[d.id], tot: { formula: `B${i + 2}*0.5` } }));
  if (sorted.length) {
    const r = sorted.length + 2;
    to.addRow({ arts: "Totaal", we: { formula: `SUM(B2:B${r - 1})` }, tot: { formula: `SUM(C2:C${r - 1})` } }).font = { bold: true };
  }
  to.getColumn(3).numFmt = "0.0";

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = fileName;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
