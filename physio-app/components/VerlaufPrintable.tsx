"use client";

import { CheckIn } from "@/lib/types";
import { assess, LIGHT_COLORS, LIGHT_HEX } from "@/lib/trafficLight";
import { sortCheckIns } from "./CheckInTable";

// Druckseite "Mein Verlauf" zum Mitgeben an den Patienten.
// Eigenes, einfaches SVG ohne Dark-Mode-Klassen, damit es auf Papier sicher
// schwarz auf weiß erscheint (Prinzip wie PDDMResultPrintable).

const W = 720;
const H = 230;
const L = 34;
const R = 12;
const T = 12;
const B = 46;

function Chart({ rows }: { rows: CheckIn[] }) {
  const n = rows.length;
  const x = (i: number) => (n === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + ((10 - v) * (H - T - B)) / 10;
  const line = (pick: (c: CheckIn) => number | undefined) => {
    const segs: string[][] = [];
    let cur: string[] = [];
    rows.forEach((c, i) => {
      const v = pick(c);
      if (v === undefined) {
        if (cur.length) segs.push(cur);
        cur = [];
      } else cur.push(`${x(i)},${y(v)}`);
    });
    if (cur.length) segs.push(cur);
    return segs;
  };
  const series: { key: string; label: string; color: string; dash?: string; pick: (c: CheckIn) => number | undefined }[] = [
    { key: "vor", label: "davor", color: "#94a3b8", dash: "5 4", pick: (c) => c.painBefore },
    { key: "nach", label: "danach", color: "#1e40af", pick: (c) => c.painAfter },
    { key: "24", label: "nach 24 h", color: "#c2410c", pick: (c) => c.pain24h },
  ];
  const labelEvery = Math.max(1, Math.ceil(n / 14));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }}>
      {/* erlaubter Bereich bis 4 */}
      <rect x={L} y={y(4)} width={W - L - R} height={y(0) - y(4)} fill="#ecfdf5" />
      {[0, 2, 4, 6, 8, 10].map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
          <text x={L - 6} y={y(v) + 4} fontSize="11" textAnchor="end" fill="#475569">
            {v}
          </text>
        </g>
      ))}
      {series.map((s) =>
        line(s.pick).map((seg, j) => (
          <g key={`${s.key}-${j}`}>
            <polyline points={seg.join(" ")} fill="none" stroke={s.color} strokeWidth={2.2} strokeDasharray={s.dash} />
            {seg.map((p) => {
              const [cx, cy] = p.split(",").map(Number);
              return <circle key={p} cx={cx} cy={cy} r={3} fill={s.color} />;
            })}
          </g>
        ))
      )}
      {rows.map((c, i) => (
        <g key={c.id}>
          <circle cx={x(i)} cy={H - B + 14} r={5} fill={LIGHT_HEX[assess(c).overall]} />
          {i % labelEvery === 0 && (
            <text x={x(i)} y={H - 6} fontSize="10" textAnchor="middle" fill="#475569">
              {new Date(c.date).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}
            </text>
          )}
        </g>
      ))}
      {series.map((s, i) => (
        <g key={`lg-${s.key}`} transform={`translate(${L + 8 + i * 110}, ${T + 4})`}>
          <line x1={0} x2={18} y1={6} y2={6} stroke={s.color} strokeWidth={2.2} strokeDasharray={s.dash} />
          <text x={24} y={10} fontSize="11" fill="#0f172a">
            {s.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

export default function VerlaufPrintable({
  entries,
  patientLabel,
  regionLabel,
}: {
  entries: CheckIn[];
  patientLabel: string;
  regionLabel: string;
}) {
  const rows = sortCheckIns(entries);
  const first = rows[0];
  const last = rows[rows.length - 1];
  const fmt = (d: string) => new Date(d).toLocaleDateString("de-DE");
  const lastA = last ? assess(last) : null;
  return (
    <div id="printable-questionnaire" className="p-8 text-black bg-white" style={{ fontSize: "11pt" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 8 }}>
        <div>
          <h1 style={{ fontSize: "18pt", fontWeight: 700, margin: 0 }}>Mein Verlauf</h1>
          <div style={{ color: "#334155" }}>Bereich: {regionLabel}</div>
        </div>
        <div style={{ textAlign: "right", color: "#334155" }}>
          Nr.: {patientLabel}
          <br />
          {first && last ? `${fmt(first.date)} – ${fmt(last.date)}` : ""} · {rows.length} Einträge
        </div>
      </div>

      <Chart rows={rows} />
      <p style={{ fontSize: "9pt", color: "#475569", margin: "2px 0 10px" }}>
        Grüne Fläche = erlaubter Bereich während der Belastung (bis 4 von 10). Punkte unten = Ampel je Eintrag.
      </p>

      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "9.5pt" }}>
        <thead>
          <tr style={{ background: "#e2e8f0" }}>
            {["Datum", "Belastung", "Min", "davor", "danach", "24 h", "48 h", "Ampel", "Notiz"].map((h) => (
              <th key={h} style={{ border: "1px solid #94a3b8", padding: "3px 4px", textAlign: h === "Belastung" || h === "Notiz" ? "left" : "center" }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const a = assess(c);
            const td = { border: "1px solid #cbd5e1", padding: "3px 4px", textAlign: "center" as const };
            return (
              <tr key={c.id} style={{ breakInside: "avoid" }}>
                <td style={td}>{new Date(c.date).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}</td>
                <td style={{ ...td, textAlign: "left" }}>{c.activity}</td>
                <td style={td}>{c.durationMin ?? "–"}</td>
                <td style={td}>{c.painBefore}</td>
                <td style={td}>{c.painAfter}</td>
                <td style={td}>{c.pain24h ?? "–"}</td>
                <td style={td}>{c.pain48h ?? "–"}</td>
                <td style={td}>
                  <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 5, background: LIGHT_HEX[a.overall], marginRight: 4, verticalAlign: "middle" }} />
                  {LIGHT_COLORS[a.overall].label}
                </td>
                <td style={{ ...td, textAlign: "left", fontSize: "8.5pt" }}>{c.notes ?? ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div style={{ marginTop: 12, border: "1.5px solid #1f3a50", borderRadius: 6, padding: "8px 10px", fontSize: "10pt", breakInside: "avoid" }}>
        <b>So lesen Sie die Ampel</b>
        <div>🟢 <b>Grün</b> = passt – beim nächsten Mal darf eine Stellschraube etwas mehr werden.</div>
        <div>🟡 <b>Gelb</b> = auf diesem Niveau bleiben, noch nicht steigern.</div>
        <div>🔴 <b>Rot</b> = beim nächsten Mal etwas zurücknehmen – nicht ganz aufhören.</div>
        <div>⚪ <b>Offen</b> = Wert nach 24 h fehlt noch.</div>
        {lastA && (
          <div style={{ marginTop: 6 }}>
            <b>Letzter Eintrag ({fmt(last.date)}, {last.activity}):</b> {lastA.recommendation}
          </div>
        )}
      </div>
      <p style={{ fontSize: "8.5pt", color: "#475569", marginTop: 8 }}>
        Neu auftretende Beschwerden (z. B. Schwellung, Taubheit, deutlicher Kraftverlust) bitte immer mit Ihrem Therapeuten besprechen.
      </p>
    </div>
  );
}
