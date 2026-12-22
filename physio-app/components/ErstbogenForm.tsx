"use client";

import { useEffect, useRef, useState } from "react";
import { clearDraft, loadDraft, saveDraft } from "@/lib/erstbogenDraft";
import T from "@/lib/erstbogen.json";
import { IntakeCourse, IntakeData, IntakeDuration, PDDMAssessment } from "@/lib/types";
import { PDDM_QUESTIONS, PDDM_DOMAINS, PDDM_DOMAIN_HINTS, PDDM_GENERAL_NOTE_ID, evaluatePDDM } from "@/lib/pddm";
import { RED_FLAG_QUESTIONS, answerSeverity } from "@/lib/intake";
import { REGIONS } from "@/lib/regions";

// Erstbogen ("Fragebogen zu Ihren Beschwerden") als EINE Maske, Punkt für
// Punkt wie der Papierbogen: gleiche Reihenfolge, gleiche Überschriften,
// gleiche Wörter (Texte aus lib/erstbogen.json, PDDM-Fragen aus lib/pddm.ts).
// Unter jedem Punkt ein freies Textfeld für Anmerkungen/Randnotizen.
// Zwei Modi: transcribe = Therapeut überträgt den Papierbogen (mit Datum),
// sonst füllt der Patient selbst aus.

export const PAIN_NOTE_ID = "pain";

// Texte aus erstbogen.json dürfen <b>…</b> enthalten (wie auf dem Papier fett).
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(<b>.*?<\/b>)/g).map((part, i) =>
        part.startsWith("<b>") ? <strong key={i}>{part.slice(3, -4)}</strong> : <span key={i}>{part}</span>
      )}
    </>
  );
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

const box = "bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 p-4 space-y-3";
const h2 = "text-base font-semibold text-brand-800 dark:text-brand-200 border-b-2 border-brand-700 dark:border-brand-400 pb-1";
const h3 = "text-sm font-semibold text-slate-900 dark:text-slate-100";
const q = "text-sm text-slate-700 dark:text-slate-300";
const sub = "text-xs text-slate-500 dark:text-slate-400";
const input = "w-full rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm bg-white dark:bg-slate-900";
const chip = (on: boolean) =>
  `rounded-md px-3 py-1.5 text-sm border ${
    on
      ? "bg-brand-700 text-white border-brand-700 dark:border-brand-400"
      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
  }`;

function Choice({ options, value, onChange }: { options: readonly string[]; value?: string; onChange: (v: string | undefined) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onChange(value === o ? undefined : o)} className={chip(value === o)}>
          {o}
        </button>
      ))}
    </div>
  );
}

// Wie Choice, aber zwei Antworten markierbar ("dazwischen / schwankt"):
// zweite Antwort antippen = beide markiert; nächster Tipp = wieder eine.
function ChoiceBetween({
  options,
  value,
  onChange,
}: {
  options: readonly string[];
  value?: string | [string, string];
  onChange: (v: string | [string, string] | undefined) => void;
}) {
  // Normal: Tippen wählt bzw. ersetzt die Antwort. "Dazwischen" aktivieren,
  // dann wird die nächste getippte Antwort zusätzlich markiert.
  const [pairMode, setPairMode] = useState(false);
  function pick(o: string) {
    if (pairMode && typeof value === "string" && value !== o) {
      setPairMode(false);
      return onChange([value, o].sort((a, b) => options.indexOf(a) - options.indexOf(b)) as [string, string]);
    }
    setPairMode(false);
    if (value === o) return onChange(undefined);
    onChange(o);
  }
  const on = (o: string) => (Array.isArray(value) ? value.includes(o) : value === o);
  return (
    <div>
      <div className="flex flex-wrap gap-2 items-center">
        {options.map((o) => (
          <button key={o} type="button" onClick={() => pick(o)} className={chip(on(o))}>
            {o}
          </button>
        ))}
        {typeof value === "string" && (
          <button
            type="button"
            onClick={() => setPairMode((m) => !m)}
            className={`text-[11px] px-2 py-1 rounded-md border border-dashed ${
              pairMode ? "border-brand-700 text-brand-700 dark:border-brand-400 dark:text-brand-300" : "border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400"
            }`}
          >
            {pairMode ? "zweite Antwort antippen …" : "+ dazwischen"}
          </button>
        )}
      </div>
      {Array.isArray(value) && (
        <p className="text-[11px] font-medium text-brand-700 dark:text-brand-300 mt-1">
          Dazwischen: {value[0]} bis {value[1]} (schwankt) · zum Ändern eine Antwort antippen
        </p>
      )}
    </div>
  );
}

function Scale({ value, onChange, ends, label }: { value?: SV; onChange: (v: SV | undefined) => void; ends: string[]; label: string }) {
  // Normal: Tippen wählt bzw. ersetzt die Zahl. "Spanne" aktivieren, dann
  // setzt die nächste getippte Zahl das andere Ende (z. B. 7–10).
  const [rangeMode, setRangeMode] = useState(false);
  function pick(v: number) {
    if (rangeMode && typeof value === "number" && value !== v) {
      setRangeMode(false);
      return onChange([Math.min(value, v), Math.max(value, v)]);
    }
    setRangeMode(false);
    if (value === v) return onChange(undefined);
    onChange(v);
  }
  const inRange = (v: number) => (Array.isArray(value) ? v >= value[0] && v <= value[1] : value === v);
  const isEnd = (v: number) => (Array.isArray(value) ? v === value[0] || v === value[1] : value === v);
  return (
    <div>
      <div className="grid grid-cols-11 gap-1" role="group" aria-label={label}>
        {Array.from({ length: 11 }, (_, v) => (
          <button
            key={v}
            type="button"
            onClick={() => pick(v)}
            className={`rounded-full aspect-square text-xs font-medium border ${
              isEnd(v)
                ? "bg-brand-700 text-white border-brand-700 dark:border-brand-400"
                : inRange(v)
                ? "bg-brand-100 dark:bg-brand-900/60 text-brand-900 dark:text-brand-100 border-brand-300 dark:border-brand-700"
                : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600"
            }`}
          >
            {v}
          </button>
        ))}
      </div>
      <div className="flex justify-between items-center mt-0.5 gap-2">
        <span className="text-[11px] text-slate-500 dark:text-slate-400">{ends[0]}</span>
        {Array.isArray(value) ? (
          <span className="text-[11px] font-medium text-brand-700 dark:text-brand-300">Spanne {value[0]}–{value[1]}</span>
        ) : typeof value === "number" ? (
          <button
            type="button"
            onClick={() => setRangeMode((m) => !m)}
            className={`text-[11px] px-2 py-0.5 rounded-md border border-dashed ${
              rangeMode ? "border-brand-700 text-brand-700 dark:border-brand-400 dark:text-brand-300" : "border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400"
            }`}
          >
            {rangeMode ? "zweite Zahl antippen …" : "+ Spanne"}
          </button>
        ) : null}
        <span className="text-[11px] text-slate-500 dark:text-slate-400">{ends[1]}</span>
      </div>
    </div>
  );
}

// Freitext unter einem Punkt. Bleibt sichtbar, damit Randnotizen vom Bogen
// ohne Extra-Klick eingetragen werden können.
function Note({ id, value, onChange, transcribe }: { id: string; value?: string; onChange: (id: string, v: string) => void; transcribe: boolean }) {
  return (
    <textarea
      rows={1}
      value={value ?? ""}
      onChange={(e) => onChange(id, e.target.value)}
      placeholder={transcribe ? "Anmerkung / Randnotiz vom Bogen" : "Anmerkung (optional)"}
      aria-label={`Anmerkung ${id}`}
      className="w-full rounded-md border border-dashed border-slate-300 dark:border-slate-600 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 resize-y"
    />
  );
}

// Gespeicherten Bogen zurück in Formular-Daten übersetzen (zum Bearbeiten).
function fromAssessment(a: PDDMAssessment): DraftData {
  const i = a.intake;
  const r = i?.ranges ?? {};
  const sv = (key: string, v: number | undefined): SV | undefined => r[key] ?? v;
  const painSrc = i?.pain ?? a.painBaseline;
  const answers: Record<string, string | [string, string]> = { ...a.answers };
  for (const [k, pair] of Object.entries(a.between ?? {})) answers[k] = pair;
  const notes: Record<string, string> = { ...(a.notes ?? {}), ...(i?.notes ?? {}) };
  if (notes[PAIN_NOTE_ID]) {
    // automatisch erzeugten Teil "Schmerzwerte unvollständig: …" nicht doppelt übernehmen
    const rest = notes[PAIN_NOTE_ID].replace(/^Schmerzwerte unvollständig: [^·]*(· )?/, "").trim();
    if (rest) notes[PAIN_NOTE_ID] = rest;
    else delete notes[PAIN_NOTE_ID];
  }
  const goals: { label: string; value?: SV }[] = (i?.goals ?? []).map((g, idx) => ({ label: g.label, value: sv(`goal${idx + 1}`, g.value) }));
  while (goals.length < 3) goals.push({ label: "" });
  const minRange = r["leadStartupMin"];
  return {
    regionId: a.regionId,
    date: a.date,
    regionOther: i?.regionOther ?? "",
    selected: i?.regions ?? [],
    duration: i?.duration,
    course: i?.course,
    lead: i?.leadSymptom ?? "",
    leadValue: sv("lead", i?.leadValue),
    leadMin: minRange ? `${minRange[0]}-${minRange[1]}` : i?.leadStartupMin !== undefined ? String(i.leadStartupMin) : "",
    goals,
    rested: sv("rested", i?.rested),
    redFlags: i?.redFlags ?? {},
    own: i?.ownExplanation ?? "",
    told: i?.toldSoFar ?? "",
    expect: i?.expectation ?? "",
    meds: i?.medications ?? "",
    pain: {
      current: sv("pain.current", painSrc?.current),
      maxLoad: sv("pain.maxLoad", painSrc?.maxLoad),
      afterMaxLoad: sv("pain.afterMaxLoad", painSrc?.afterMaxLoad),
    },
    answers,
    notes,
  };
}

export interface ErstbogenResult {
  assessment: Omit<PDDMAssessment, "id" | "createdAt">;
  intake: IntakeData;
}

// Skalenwert: eine Zahl oder eine Spanne [von, bis], z. B. "7–10" vom Bogen.
type SV = number | [number, number];

function svMid(v: SV | undefined): number | undefined {
  if (v === undefined) return undefined;
  return Array.isArray(v) ? (v[0] + v[1]) / 2 : v;
}

function svRange(v: SV | undefined): [number, number] | undefined {
  return Array.isArray(v) ? v : undefined;
}

// "30-60", "30 bis 60", "45" -> Spanne oder Zahl
function parseMinutes(text: string): SV | undefined {
  const nums = (text.match(/\d+/g) ?? []).map(Number);
  if (nums.length === 0) return undefined;
  if (nums.length === 1) return nums[0];
  const a = Math.min(nums[0], nums[1]);
  const b = Math.max(nums[0], nums[1]);
  return a === b ? a : [a, b];
}

interface DraftData {
  regionId: string;
  date: string;
  regionOther: string;
  selected: string[];
  duration?: string;
  course?: string;
  lead: string;
  leadValue?: SV;
  leadMin: string;
  goals: { label: string; value?: SV }[];
  rested?: SV;
  redFlags: Record<string, "Ja" | "Nein">;
  own: string;
  told: string;
  expect: string;
  meds?: string;
  pain: { current?: SV; maxLoad?: SV; afterMaxLoad?: SV };
  answers: Record<string, string | [string, string]>;
  notes: Record<string, string>;
}

export default function ErstbogenForm({
  regionId,
  onRegionChange,
  transcribe = false,
  onSubmit,
  onCancel,
  draftKey,
  editOf,
  readOnly = false,
  onEditRequest,
}: {
  // Nur ansehen: alle Felder gesperrt, kein Entwurf, kein Speichern.
  readOnly?: boolean;
  onEditRequest?: () => void;
  // Gespeicherten Bogen bearbeiten: Formular startet mit dessen Werten.
  editOf?: PDDMAssessment;
  // Speicherort für den automatischen Entwurf (siehe lib/erstbogenDraft.ts).
  draftKey: string;
  regionId: string;
  onRegionChange: (id: string) => void;
  transcribe?: boolean;
  onSubmit: (r: ErstbogenResult) => void;
  onCancel: () => void;
}) {
  // Entwurf einmalig beim Öffnen laden (Formular wird nur im Browser gezeigt).
  const [d0] = useState<DraftData | undefined>(() =>
    readOnly && editOf
      ? fromAssessment(editOf)
      : ((typeof window !== "undefined" ? loadDraft<DraftData>(draftKey)?.data : undefined) ?? (editOf ? fromAssessment(editOf) : undefined))
  );
  const [date, setDate] = useState(d0?.date ?? today());
  const [regionOther, setRegionOther] = useState(d0?.regionOther ?? "");
  const [selected, setSelected] = useState<string[]>(d0?.selected ?? []);
  const [duration, setDuration] = useState<string | undefined>(d0?.duration);
  const [course, setCourse] = useState<string | undefined>(d0?.course);
  const [lead, setLead] = useState(d0?.lead ?? "");
  const [leadValue, setLeadValue] = useState<SV | undefined>(d0?.leadValue);
  const [leadMin, setLeadMin] = useState(d0?.leadMin ?? "");
  const [goals, setGoals] = useState<{ label: string; value?: SV }[]>(d0?.goals ?? [{ label: "" }, { label: "" }, { label: "" }]);
  const [rested, setRested] = useState<SV | undefined>(d0?.rested);
  const [redFlags, setRedFlags] = useState<Record<string, "Ja" | "Nein">>(d0?.redFlags ?? {});
  const [own, setOwn] = useState(d0?.own ?? "");
  const [told, setTold] = useState(d0?.told ?? "");
  const [expect, setExpect] = useState(d0?.expect ?? "");
  const [meds, setMeds] = useState(d0?.meds ?? "");
  const [pain, setPain] = useState<{ current?: SV; maxLoad?: SV; afterMaxLoad?: SV }>(d0?.pain ?? {});
  const [answers, setAnswers] = useState<Record<string, string | [string, string]>>(d0?.answers ?? {});
  const [notes, setNotes] = useState<Record<string, string>>(d0?.notes ?? {});
  const submitted = useRef(false);
  const firstRun = useRef(true);

  // Beim Fortsetzen den Bereich des Entwurfs wieder wählen.
  useEffect(() => {
    if (d0?.regionId && d0.regionId !== regionId) onRegionChange(d0.regionId);
    // nur beim Öffnen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Jede Änderung sofort als Entwurf speichern (nicht schon beim bloßen Öffnen).
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (submitted.current || readOnly) return;
    saveDraft<DraftData>(draftKey, {
      regionId, date, regionOther, selected, duration, course, lead, leadValue, leadMin, goals, rested,
      redFlags, own, told, expect, meds, pain, answers, notes,
    });
  }, [readOnly, draftKey, regionId, date, regionOther, selected, duration, course, lead, leadValue, leadMin, goals, rested, redFlags, own, told, expect, meds, pain, answers, notes]);

  // Mehrfachauswahl wie auf dem Zettel. Gespeichert wird die Auswertung unter
  // dem Bereich, der oben in der App gewählt ist; ist genau ein Bereich
  // angekreuzt, wird dieser automatisch gewählt. Keine Zusatzfrage im Bogen.
  function toggleRegion(id: string) {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    setSelected(next);
    if (next.length === 1) onRegionChange(next[0]);
  }

  const setNote = (id: string, v: string) => setNotes((p) => ({ ...p, [id]: v }));
  const setAnswer = (id: string, v: string | [string, string] | undefined) =>
    setAnswers((p) => {
      const n = { ...p };
      if (v === undefined) delete n[id];
      else n[id] = v;
      return n;
    });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    submitted.current = true;
    clearDraft(draftKey);
    const clean = (o: Record<string, string>): Record<string, string> =>
      Object.fromEntries(
        Object.entries(o)
          .map(([k, v]) => [k, v.trim()] as [string, string])
          .filter(([, v]) => v)
      );
    const all = clean(notes);
    const aNotes: Record<string, string> = Object.fromEntries(Object.entries(all).filter(([k]) => /^A\d$/.test(k)));
    const bNotes: Record<string, string> = Object.fromEntries(Object.entries(all).filter(([k]) => !/^A\d$/.test(k)));
    // "Zwischen zwei Antworten": für die Auswertung zählt die auffälligere.
    const flatAnswers: Record<string, string> = {};
    const between: Record<string, [string, string]> = {};
    for (const [k, v] of Object.entries(answers)) {
      if (Array.isArray(v)) {
        between[k] = v;
        flatAnswers[k] = answerSeverity(v[1]) >= answerSeverity(v[0]) ? v[1] : v[0];
      } else if (v.trim()) {
        flatAnswers[k] = v;
      }
    }
    const pc = svMid(pain.current);
    const pm = svMid(pain.maxLoad);
    const pa = svMid(pain.afterMaxLoad);
    const complete = pc !== undefined && pm !== undefined && pa !== undefined;
    const fmt = (v: SV | undefined) => (Array.isArray(v) ? `${v[0]}–${v[1]}` : `${v}`);
    if (!complete && (pc !== undefined || pm !== undefined || pa !== undefined)) {
      const parts = [
        pain.current !== undefined ? `aktuell ${fmt(pain.current)}` : null,
        pain.maxLoad !== undefined ? `max. Belastung ${fmt(pain.maxLoad)}` : null,
        pain.afterMaxLoad !== undefined ? `danach ${fmt(pain.afterMaxLoad)}` : null,
      ].filter(Boolean);
      bNotes[PAIN_NOTE_ID] = [`Schmerzwerte unvollständig: ${parts.join(", ")}`, bNotes[PAIN_NOTE_ID]].filter(Boolean).join(" · ");
    }
    const minutes = parseMinutes(leadMin);
    const ranges: Record<string, [number, number]> = {};
    const addRange = (k: string, v: SV | undefined) => {
      const r = svRange(v);
      if (r) ranges[k] = r;
    };
    addRange("lead", leadValue);
    addRange("rested", rested);
    addRange("pain.current", pain.current);
    addRange("pain.maxLoad", pain.maxLoad);
    addRange("pain.afterMaxLoad", pain.afterMaxLoad);
    addRange("leadStartupMin", minutes);
    goals.filter((g) => g.label.trim()).forEach((g, i) => addRange(`goal${i + 1}`, g.value));
    const intake: IntakeData = {
      duration: duration as IntakeDuration | undefined,
      course: course as IntakeCourse | undefined,
      redFlags,
      leadSymptom: lead.trim() || undefined,
      leadValue: svMid(leadValue),
      leadStartupMin: svMid(minutes),
      goals: goals.filter((g) => g.label.trim()).map((g) => ({ label: g.label.trim(), value: svMid(g.value) })),
      rested: svMid(rested),
      ...(Object.keys(ranges).length ? { ranges } : {}),
      ownExplanation: own.trim() || undefined,
      toldSoFar: told.trim() || undefined,
      expectation: expect.trim() || undefined,
      medications: meds.trim() || undefined,
      ...(pc !== undefined || pm !== undefined || pa !== undefined ? { pain: { current: pc, maxLoad: pm, afterMaxLoad: pa } } : {}),
      regionOther: regionOther.trim() || undefined,
      ...(selected.length ? { regions: selected } : {}),
      ...(Object.keys(aNotes).length ? { notes: aNotes } : {}),
    };
    onSubmit({
      intake,
      assessment: {
        regionId,
        date: transcribe ? date : today(),
        answers: flatAnswers,
        results: evaluatePDDM(flatAnswers),
        ...(Object.keys(between).length ? { between } : {}),
        painBaseline: complete ? { current: pc!, maxLoad: pm!, afterMaxLoad: pa! } : undefined,
        ...(Object.keys(bNotes).length ? { notes: bNotes } : {}),
        ...(transcribe ? { source: "paper" as const } : {}),
      },
    });
  }

  const regionOptions = REGIONS.filter((r) => r.id !== "individuell");

  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={readOnly} className="space-y-4 min-w-0 border-0 p-0 m-0">
      <div className={box}>
        <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">{T.title}</p>
        {readOnly ? (
          <p className="text-xs font-medium text-sky-700 dark:text-sky-300">Nur ansehen – nichts wird verändert</p>
        ) : (
          editOf && <p className="text-xs font-medium text-amber-700 dark:text-amber-300">Bearbeiten des gespeicherten Bogens</p>
        )}
        <p className={sub}>{transcribe ? "Papierbogen Punkt für Punkt übertragen. Leer lassen, was nicht ausgefüllt ist." : T.subtitle}</p>
        {!readOnly && (
          <p className="text-xs text-emerald-700 dark:text-emerald-300">
            Wird automatisch zwischengespeichert – Sie können jederzeit aufhören und später weitermachen.
          </p>
        )}
        <p className={sub}>Spanne (z. B. 7–10) oder zwischen zwei Antworten angekreuzt: erst eine wählen, dann „+ Spanne“ bzw. „+ dazwischen“ und die zweite antippen.</p>
        {transcribe && (
          <div className="flex items-center gap-2">
            <label htmlFor="eb-date" className={q}>
              Datum
            </label>
            <input id="eb-date" type="date" value={date} max={today()} required onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-600 px-2 py-1 text-sm bg-white dark:bg-slate-900" />
          </div>
        )}
        {!transcribe && <p className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 rounded-md p-2.5"><Rich text={T.intro} /></p>}
      </div>

      {/* ------------------------- Teil A ------------------------- */}
      <div className={box}>
        <p className={h2}>{T.partA}</p>

        <div className="space-y-2">
          <p className={h3}>{T.where}</p>
          <div className="flex flex-wrap gap-2">
            {regionOptions.map((r) => (
              <button key={r.id} type="button" aria-pressed={selected.includes(r.id)} onClick={() => toggleRegion(r.id)} className={chip(selected.includes(r.id))}>
                {selected.includes(r.id) ? "✓ " : ""}
                {r.label}
              </button>
            ))}
            <button type="button" aria-pressed={selected.includes("individuell")} onClick={() => toggleRegion("individuell")} className={chip(selected.includes("individuell"))}>
              {selected.includes("individuell") ? "✓ " : ""}
              {T.other}
            </button>
          </div>
          {selected.includes("individuell") && <input className={input} value={regionOther} onChange={(e) => setRegionOther(e.target.value)} placeholder="Wo genau?" aria-label="andere Region" />}
          <p className={q}>{T.since}</p>
          <Choice options={T.sinceOptions} value={duration} onChange={setDuration} />
          <p className={q}>{T.course}</p>
          <Choice options={T.courseOptions} value={course} onChange={setCourse} />
          <Note id="A1" value={notes.A1} onChange={setNote} transcribe={transcribe} />
        </div>

        <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-700">
          <p className={h3}>{T.leadTitle}</p>
          <p className={sub}>{T.leadSub}</p>
          <input className={input} value={lead} onChange={(e) => setLead(e.target.value)} aria-label="Leitsymptom" />
          <p className={q}>{T.leadPain}</p>
          <Scale value={leadValue} onChange={setLeadValue} ends={T.scales.pain} label="Schmerz im Leitsymptom" />
          <p className={`${q} flex flex-wrap items-center gap-1.5`}>
            {T.leadMinBefore}
            <input type="text" inputMode="text" placeholder="z. B. 30 oder 30–60" value={leadMin} onChange={(e) => setLeadMin(e.target.value)} className="w-36 rounded-lg border border-slate-300 dark:border-slate-600 px-2 py-1 text-sm bg-white dark:bg-slate-900" aria-label="Minuten bis besser" />
            {T.leadMinAfter}
          </p>
          <Note id="A2" value={notes.A2} onChange={setNote} transcribe={transcribe} />
        </div>

        <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-700">
          <p className={h3}>{T.goalsTitle}</p>
          <p className={sub}><Rich text={T.goalsSub} /></p>
          {goals.map((g, i) => (
            <div key={i} className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className={q}>{i + 1}.</span>
                <input className={input} value={g.label} onChange={(e) => setGoals((p) => p.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} aria-label={`Ziel ${i + 1}`} />
              </div>
              <Scale value={g.value} onChange={(v) => setGoals((p) => p.map((x, j) => (j === i ? { ...x, value: v } : x)))} ends={T.scales.goal} label={`Ziel ${i + 1} Bewertung`} />
            </div>
          ))}
          <Note id="A3" value={notes.A3} onChange={setNote} transcribe={transcribe} />
        </div>

        <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-700">
          <p className={h3}>{T.sleepTitle}</p>
          <p className={q}>{T.sleepQ}</p>
          <Scale value={rested} onChange={setRested} ends={T.scales.sleep} label="Schlaf" />
          <Note id="A4" value={notes.A4} onChange={setNote} transcribe={transcribe} />
        </div>

        <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-700">
          <p className={h3}>{T.safetyTitle}</p>
          <p className={sub}>{T.safetySub}</p>
          {RED_FLAG_QUESTIONS.map((rq) => (
            <div key={rq.id} className="flex items-start justify-between gap-3 py-1 border-b border-slate-100 dark:border-slate-700 last:border-b-0">
              <p className={q}>{rq.text}</p>
              <div className="flex gap-1 shrink-0">
                {(["Ja", "Nein"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() =>
                      setRedFlags((p) => {
                        const n = { ...p };
                        if (n[rq.id] === v) delete n[rq.id];
                        else n[rq.id] = v;
                        return n;
                      })
                    }
                    className={
                      redFlags[rq.id] === v && v === "Ja"
                        ? "rounded-md px-3 py-1.5 text-sm border bg-red-600 text-white border-red-600"
                        : chip(redFlags[rq.id] === v)
                    }
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <Note id="A5" value={notes.A5} onChange={setNote} transcribe={transcribe} />
        </div>

        <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-700">
          <p className={h3}>{T.viewTitle}</p>
          <label className={q} htmlFor="eb-own">{T.viewOwn}</label>
          <textarea id="eb-own" rows={2} className={input} value={own} onChange={(e) => setOwn(e.target.value)} />
          <label className={q} htmlFor="eb-told">{T.viewTold}</label>
          <textarea id="eb-told" rows={2} className={input} value={told} onChange={(e) => setTold(e.target.value)} />
          <label className={q} htmlFor="eb-exp">{T.viewExpect}</label>
          <textarea id="eb-exp" rows={2} className={input} value={expect} onChange={(e) => setExpect(e.target.value)} />
          <Note id="A6" value={notes.A6} onChange={setNote} transcribe={transcribe} />
        </div>
      </div>

      {/* ------------------------- Teil B ------------------------- */}
      <div className={box}>
        <p className={h2}>{T.partB}</p>
        {(
          [
            ["current", T.painCurrent],
            ["maxLoad", T.painMax],
            ["afterMaxLoad", T.painAfter],
          ] as const
        ).map(([k, label]) => (
          <div key={k} className="space-y-1">
            <p className={q}>
              <Rich text={label} />
            </p>
            <Scale value={pain[k]} onChange={(v) => setPain((p) => ({ ...p, [k]: v }))} ends={T.scales.pain} label={label.replace(/<\/?b>/g, "")} />
          </div>
        ))}
        <Note id={PAIN_NOTE_ID} value={notes[PAIN_NOTE_ID]} onChange={setNote} transcribe={transcribe} />

        {PDDM_DOMAINS.map((domain, i) => (
          <div key={domain} className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-700">
            <div>
              <p className={h3}>
                B{i + 1}. {T.domains[domain]}
              </p>
              <p className={sub}>{PDDM_DOMAIN_HINTS[domain]}</p>
            </div>
            {PDDM_QUESTIONS.filter((x) => x.domain === domain).map((x) => (
              <div key={x.id} className="space-y-1.5">
                <p className={q}>
                  {x.text}
                  {x.type === "text" && x.id.endsWith("Details") ? " (optional)" : ""}
                </p>
                {x.hint && <p className="text-xs italic text-slate-500 dark:text-slate-400">{x.hint}</p>}
                {x.type === "text" ? (
                  <textarea rows={2} className={input} value={typeof answers[x.id] === "string" ? (answers[x.id] as string) : ""} onChange={(e) => setAnswer(x.id, e.target.value)} aria-label={x.text} />
                ) : (
                  <>
                    {x.type === "boolean" ? (
                      <Choice options={["Ja", "Nein"]} value={answers[x.id] as string | undefined} onChange={(v) => setAnswer(x.id, v)} />
                    ) : (
                      <ChoiceBetween options={x.scaleLabels ?? []} value={answers[x.id]} onChange={(v) => setAnswer(x.id, v)} />
                    )}
                    <Note id={x.id} value={notes[x.id]} onChange={setNote} transcribe={transcribe} />
                  </>
                )}
              </div>
            ))}
            {domain === "comorbidities" && (
              <div className="space-y-1.5">
                <label className={q} htmlFor="eb-meds">
                  {T.medsQ}
                </label>
                <textarea id="eb-meds" rows={2} className={input} value={meds} onChange={(e) => setMeds(e.target.value)} />
                <Note id="meds" value={notes.meds} onChange={setNote} transcribe={transcribe} />
              </div>
            )}
          </div>
        ))}

        <div className="space-y-1.5 pt-3 border-t border-slate-100 dark:border-slate-700">
          <label className={h3} htmlFor="eb-final">
            {T.finalQ}
          </label>
          <textarea id="eb-final" rows={3} className={input} value={notes[PDDM_GENERAL_NOTE_ID] ?? ""} onChange={(e) => setNote(PDDM_GENERAL_NOTE_ID, e.target.value)} />
        </div>
      </div>

      {transcribe && selected.length > 1 && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Hinweis für dich (nicht Teil des Bogens): Die Auswertung wird unter dem oben gewählten Bereich „
          {REGIONS.find((r) => r.id === regionId)?.label ?? regionId}“ gespeichert. Alle angekreuzten Bereiche bleiben vermerkt.
        </p>
      )}
      </fieldset>
      {readOnly ? (
        <div className="flex gap-2">
          {onEditRequest && (
            <button type="button" onClick={onEditRequest} className="flex-1 rounded-lg bg-emerald-700 text-white font-semibold py-2.5 text-sm hover:bg-emerald-800 transition">
              ✎ Bearbeiten
            </button>
          )}
          <button type="button" onClick={onCancel} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 py-2.5 text-sm text-slate-700 dark:text-slate-200">
            Schließen
          </button>
        </div>
      ) : (
      <div className="flex gap-2">
        <button type="submit" className="flex-1 rounded-lg bg-brand-700 text-white font-semibold py-2.5 text-sm hover:bg-brand-800 transition">
          {editOf ? "Änderungen speichern & neu auswerten" : transcribe ? "Übertragen & auswerten" : "Fertig – speichern"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg px-3 text-sm text-slate-500 dark:text-slate-400">
          Abbrechen
        </button>
      </div>
      )}
      <p className="text-[11px] text-slate-400 dark:text-slate-500">{T.footer}</p>
    </form>
  );
}
