"use client";

import { Fragment, useMemo, useState } from "react";
import { CheckIn, TrafficLight } from "@/lib/types";
import { assess, LIGHT_COLORS, LIGHT_HEX } from "@/lib/trafficLight";
import EntryCard from "./EntryCard";

// Kompakte Übersicht aller Check-ins eines Bereichs: eine Zeile pro Eintrag
// (wie der Papierbogen). Klick auf eine Zeile klappt die ausführliche Karte auf.

export function sortCheckIns(entries: CheckIn[]): CheckIn[] {
  return [...entries].sort((a, b) =>
    a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date < b.date ? -1 : 1
  );
}

export function Dot({ light, title }: { light: TrafficLight; title?: string }) {
  return (
    <span
      title={title ?? LIGHT_COLORS[light].label}
      className="inline-block w-3 h-3 rounded-full align-middle"
      style={{ backgroundColor: LIGHT_HEX[light] }}
    />
  );
}

function val(n: number | undefined) {
  return n === undefined ? "–" : String(n);
}

export default function CheckInTable({
  entries,
  onUpdate,
  onDelete,
}: {
  entries: CheckIn[];
  onUpdate: (id: string, patch: Partial<CheckIn>) => void;
  onDelete: (id: string) => void;
}) {
  // Neueste oben, wie bisher bei den Karten.
  const rows = useMemo(() => sortCheckIns(entries).reverse(), [entries]);
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
      <div className="px-3 pt-3 pb-1 flex items-baseline justify-between">
        <h3 className="font-semibold text-slate-900 dark:text-slate-100">Alle Einträge</h3>
        <span className="text-xs text-slate-400">Zeile antippen = Details</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
              <th className="text-left font-medium px-2 py-1.5">Datum</th>
              <th className="text-left font-medium px-1 py-1.5">Belastung</th>
              <th className="font-medium px-1">Min</th>
              <th className="font-medium px-1">vor</th>
              <th className="font-medium px-1">nach</th>
              <th className="font-medium px-1">24h</th>
              <th className="font-medium px-1">48h</th>
              <th className="font-medium px-2">Ampel</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const a = assess(e);
              const isOpen = open === e.id;
              return (
                <Fragment key={e.id}>
                  <tr
                    onClick={() => setOpen(isOpen ? null : e.id)}
                    className={`cursor-pointer border-b border-slate-100 dark:border-slate-700/60 ${
                      isOpen ? "bg-slate-50 dark:bg-slate-700/40" : "hover:bg-slate-50 dark:hover:bg-slate-700/30"
                    }`}
                  >
                    <td className="px-2 py-1.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                      {new Date(e.date).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}
                    </td>
                    <td className="px-1 py-1.5 text-slate-900 dark:text-slate-100 max-w-[9rem] truncate" title={e.activity}>
                      {e.activity}
                    </td>
                    <td className="text-center text-slate-500">{val(e.durationMin)}</td>
                    <td className="text-center">{e.painBefore}</td>
                    <td className="text-center">{e.painAfter}</td>
                    <td className="text-center">{val(e.pain24h)}</td>
                    <td className="text-center">{val(e.pain48h)}</td>
                    <td className="px-2 text-center whitespace-nowrap">
                      <Dot light={a.overall} title={`Gesamt: ${LIGHT_COLORS[a.overall].label}`} />
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={8} className="p-2 bg-slate-50 dark:bg-slate-900/40">
                        <EntryCard entry={e} onUpdate={onUpdate} onDelete={onDelete} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
