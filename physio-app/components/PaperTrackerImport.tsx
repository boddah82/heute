"use client";

import { useMemo, useState } from "react";
import { CheckIn } from "@/lib/types";

// Papier-Tracker (Reiz-Reaktions-Bogen) zeilenweise übertragen.
// Eine Zeile pro Eintrag, Felder mit Semikolon getrennt:
//   Datum; Belastung; Minuten; davor; danach; 24h; 48h; Notiz
// Leere Felder sind erlaubt (z. B. "–" oder nichts zwischen zwei ";").

type Row = Omit<CheckIn, "id" | "createdAt">;

function parseDate(s: string, now = new Date()): string | null {
  const m = s.trim().match(/^(\d{1,2})\.(\d{1,2})\.?(\d{2,4})?$/);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  let y = m[3] ? Number(m[3]) : now.getFullYear();
  if (m[3] && m[3].length === 2) y += 2000;
  // Ohne Jahr: liegt der Monat nach dem aktuellen, ist das Vorjahr gemeint.
  if (!m[3] && mo > now.getMonth() + 1) y -= 1;
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function num(s: string | undefined): number | undefined {
  if (s === undefined) return undefined;
  const t = s.trim().replace(",", ".");
  if (!t || t === "-" || t === "–") return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

function pain(s: string | undefined): number | undefined {
  const n = num(s);
  if (n === undefined) return undefined;
  return Math.max(0, Math.min(10, Math.round(n)));
}

export function parsePaperTracker(text: string, regionId: string, now = new Date()): { rows: Row[]; errors: string[] } {
  const rows: Row[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.trim().startsWith("#")) return;
    const f = line.split(";");
    const date = parseDate(f[0] ?? "", now);
    const activity = (f[1] ?? "").trim();
    const before = pain(f[3]);
    const after = pain(f[4]);
    if (!date || !activity || before === undefined || after === undefined) {
      errors.push(`Zeile ${i + 1}: Datum, Belastung, davor und danach werden gebraucht – „${line.trim()}“`);
      return;
    }
    const row: Row = { regionId, date, activity, painBefore: before, painAfter: after };
    const dur = num(f[2]);
    if (dur !== undefined) row.durationMin = Math.round(dur);
    const p24 = pain(f[5]);
    if (p24 !== undefined) row.pain24h = p24;
    const p48 = pain(f[6]);
    if (p48 !== undefined) row.pain48h = p48;
    const note = f.slice(7).join(";").trim();
    if (note) row.notes = note;
    rows.push(row);
  });
  return { rows, errors };
}

export default function PaperTrackerImport({
  regionLabel,
  regionId,
  onAdd,
}: {
  regionLabel: string;
  regionId: string;
  onAdd: (entry: Row) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [done, setDone] = useState<number | null>(null);
  const { rows, errors } = useMemo(() => parsePaperTracker(text, regionId), [text, regionId]);

  if (!open) {
    return (
      <button
        onClick={() => {
          setOpen(true);
          setDone(null);
        }}
        className="w-full rounded-lg border border-brand-700 dark:border-brand-400 text-brand-700 dark:text-brand-300 bg-white dark:bg-slate-800 font-semibold py-2.5 text-sm"
      >
        📄 Papier-Tracker übertragen (mehrere Zeilen)
        {done !== null && <span className="ml-2 text-emerald-700 dark:text-emerald-300">✓ {done} übernommen</span>}
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2">
      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Papier-Tracker übertragen · Bereich {regionLabel}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Eine Zeile pro Eintrag, Felder mit Semikolon trennen:
        <br />
        <code>Datum; Belastung; Minuten; davor; danach; 24h; 48h; Notiz</code>
        <br />
        Beispiel: <code>9.12.; Latzug; 15; 3; 6; 3; ; Schulter/Arm</code> – leere Felder einfach weglassen.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        aria-label="Papier-Tracker Zeilen"
        className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-900"
      />
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-500">
                <th className="text-left">Datum</th>
                <th className="text-left">Belastung</th>
                <th>Min</th>
                <th>davor</th>
                <th>danach</th>
                <th>24h</th>
                <th>48h</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-slate-100 dark:border-slate-700">
                  <td>{new Date(r.date).toLocaleDateString("de-DE")}</td>
                  <td>{r.activity}</td>
                  <td className="text-center">{r.durationMin ?? "–"}</td>
                  <td className="text-center">{r.painBefore}</td>
                  <td className="text-center">{r.painAfter}</td>
                  <td className="text-center">{r.pain24h ?? "–"}</td>
                  <td className="text-center">{r.pain48h ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {errors.map((e) => (
        <p key={e} className="text-xs text-red-600 dark:text-red-400">
          {e}
        </p>
      ))}
      <div className="flex gap-2">
        <button
          disabled={rows.length === 0 || errors.length > 0}
          onClick={() => {
            // Älteste zuerst speichern, damit die Liste danach richtig sortiert ist.
            [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).forEach(onAdd);
            setDone(rows.length);
            setText("");
            setOpen(false);
          }}
          className="flex-1 rounded-lg bg-brand-700 text-white font-semibold py-2.5 text-sm disabled:opacity-40"
        >
          {rows.length} Einträge übernehmen
        </button>
        <button onClick={() => setOpen(false)} className="rounded-lg px-3 text-sm text-slate-500 dark:text-slate-400">
          Abbrechen
        </button>
      </div>
    </div>
  );
}
