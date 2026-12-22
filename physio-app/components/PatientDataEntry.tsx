"use client";

import { useState } from "react";
import {
  usePatientCheckIns,
  usePatientOtherRegionsWithEntries,
  usePatientPDDMAssessments,
  usePatientPSFSGoals,
  usePatientPSFSRatings,
  usePatientQuestionnaireResults,
  usePatientRecord,
  useLeadSymptoms,
  applyErstbogenEdit,
  usePatients,
} from "@/lib/storage";
import RegionSelector from "./RegionSelector";
import CheckInForm from "./CheckInForm";
import OpenFollowUpsBanner from "./OpenFollowUpsBanner";
import PDDMForm from "./PDDMForm";
import PDDMResultCard from "./PDDMResultCard";
import PSFSPanel from "./PSFSPanel";
import GoalActionSummary from "./GoalActionSummary";
import QuestionnairePanel from "./QuestionnairePanel";
import ActivityReliability from "./ActivityReliability";
import LoadProgress from "./LoadProgress";
import LeadSymptomPanel from "./LeadSymptomPanel";
import { PDDMAssessment } from "@/lib/types";
import { getRegion } from "@/lib/regions";
import ErstbogenForm from "./ErstbogenForm";
import DraftBanner from "./DraftBanner";
import PaperTrackerImport from "./PaperTrackerImport";
import PainTrendChart from "./PainTrendChart";
import CheckInTable from "./CheckInTable";
import VerlaufPrintable from "./VerlaufPrintable";
import { draftKeyFor } from "@/lib/erstbogenDraft";
import HypothesisCard from "./HypothesisCard";

type DataTab = "heute" | "verlauf" | "leitsymptom" | "pddm" | "ziele" | "fragebogen";

// Direkte Dateneingabe für einen Mandanten durch die Therapeutin/den
// Therapeuten (z. B. Erstanamnese im Termin) – schreibt direkt in den
// Mandanten-Datensatz (siehe usePatientCheckIns & Co. in lib/storage.ts),
// unabhängig vom eigenen Tracking-Stand dieses Geräts.
export default function PatientDataEntry({ patientId }: { patientId: string }) {
  // Startet in der Region mit den meisten Einträgen (z. B. Demo-Mandanten
  // "Ellbogen"), sonst Knie.
  const { record } = usePatientRecord(patientId);
  const [regionId, setRegionId] = useState(() => {
    const counts = new Map<string, number>();
    const regionIds = [
      ...(record?.checkIns ?? []).map((c) => c.regionId),
      ...(record?.pddm ?? []).map((a) => a.regionId),
      ...(record?.leadRatings ?? []).map((r) => r.regionId),
    ];
    for (const r of regionIds) counts.set(r, (counts.get(r) ?? 0) + 1);
    let best = "knie";
    let bestCount = 0;
    counts.forEach((n, r) => {
      if (n > bestCount) {
        best = r;
        bestCount = n;
      }
    });
    return best;
  });
  const [pddmMode, setPddmMode] = useState<null | "live" | "paper" | "erstbogen">(null);
  const [editing, setEditing] = useState<PDDMAssessment | null>(null);
  const [viewing, setViewing] = useState<PDDMAssessment | null>(null);
  const [printingVerlauf, setPrintingVerlauf] = useState(false);
  const { patients } = usePatients();
  const patientLabel = patients.find((p) => p.id === patientId)?.name ?? "";
  // Alle gespeicherten Erstbögen dieses Mandanten – egal unter welchem Bereich
  // gespeichert, damit "Bearbeiten" immer auffindbar ist.
  const savedIntakes = [...(record?.pddm ?? [])]
    .filter((a) => a.intake)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const { entries, updateEntry, deleteEntry, addEntry } = usePatientCheckIns(patientId, regionId);
  const otherRegionIds = usePatientOtherRegionsWithEntries(patientId, regionId);
  const { assessments, addAssessment, deleteAssessment } = usePatientPDDMAssessments(patientId, regionId);
  // Nach Ausfülldatum sortiert (neueste zuerst) – ein nachträglich
  // übertragener Papierbogen kann älter sein als eine schon erfasste Einschätzung.
  const sortedAssessments = [...assessments].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const { goals, addGoal, deleteGoal, updateGoal } = usePatientPSFSGoals(patientId, regionId);
  const { ratings, addRating } = usePatientPSFSRatings(patientId, regionId);
  const { results, addResult, deleteResult } = usePatientQuestionnaireResults(patientId, regionId);
  const lead = useLeadSymptoms(patientId, regionId);

  // Sanfte Führung: erst Bestandsaufnahme (Bereiche), dann Ziele, erst
  // danach das laufende Tracking – frei änderbar, sobald einmal geladen.
  const [tab, setTab] = useState<DataTab>(() => {
    if (assessments.length === 0) return "pddm";
    if (goals.length === 0) return "ziele";
    return "heute";
  });

  return (
    <div className="space-y-3">
      <RegionSelector value={regionId} onChange={setRegionId} />

      <nav className="flex gap-2 overflow-x-auto">
        {[
          { id: "pddm" as DataTab, label: "Bereiche" },
          { id: "ziele" as DataTab, label: "Ziele" },
          { id: "heute" as DataTab, label: "Heute" },
          { id: "verlauf" as DataTab, label: `Verlauf (${entries.length})` },
          { id: "leitsymptom" as DataTab, label: "Leitsymptom" },
          { id: "fragebogen" as DataTab, label: "Fragebögen" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium shrink-0 border ${
              tab === t.id ? "bg-brand-700 text-white border-brand-700 dark:border-brand-400" : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "heute" && (
        <div className="space-y-2">
          {entries.length === 0 && assessments.length > 0 && goals.length > 0 && (
            <p className="text-xs font-medium text-brand-700 dark:text-brand-300 uppercase tracking-wide">
              Schritt 3 von 3 – Laufendes Tracking
            </p>
          )}
          <OpenFollowUpsBanner entries={entries} onUpdate={updateEntry} onDelete={deleteEntry} />
          <CheckInForm regionId={regionId} otherRegionIds={otherRegionIds} onSubmit={addEntry} />
        </div>
      )}

      {tab === "verlauf" && (
        <div className="mb-3">
          <PaperTrackerImport regionId={regionId} regionLabel={getRegion(regionId).label} onAdd={addEntry} />
        </div>
      )}
      {tab === "verlauf" &&
        (entries.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-6">Noch keine Check-ins für diesen Bereich.</p>
        ) : (
          <div className="space-y-3">
            <button
              onClick={() => {
                setPrintingVerlauf(true);
                requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
              }}
              className="w-full rounded-lg bg-brand-700 text-white font-semibold py-2.5 text-sm"
            >
              🖨 Verlauf für Patienten drucken / als PDF
            </button>
            <PainTrendChart entries={entries} />
            <CheckInTable entries={entries} onUpdate={updateEntry} onDelete={deleteEntry} />
            <LoadProgress entries={entries} />
            <ActivityReliability entries={entries} />
            {printingVerlauf && (
              <div className="hidden print:block">
                <VerlaufPrintable entries={entries} patientLabel={patientLabel} regionLabel={getRegion(regionId).label} />
              </div>
            )}
          </div>
        ))}

      {tab === "pddm" &&
        (viewing ? (
          <ErstbogenForm
            key={`view-${viewing.id}`}
            editOf={viewing}
            readOnly
            draftKey={`${draftKeyFor(patientId)}.view.${viewing.id}`}
            transcribe
            regionId={viewing.regionId}
            onRegionChange={() => {}}
            onCancel={() => setViewing(null)}
            onEditRequest={() => {
              setRegionId(viewing.regionId);
              setEditing(viewing);
              setViewing(null);
            }}
            onSubmit={() => {}}
          />
        ) : editing ? (
          <ErstbogenForm
            key={`edit-${editing.id}`}
            editOf={editing}
            draftKey={`${draftKeyFor(patientId)}.edit.${editing.id}`}
            transcribe
            regionId={regionId}
            onRegionChange={setRegionId}
            onCancel={() => setEditing(null)}
            onSubmit={({ assessment, intake }) => {
              applyErstbogenEdit(patientId, editing, { ...assessment, source: editing.source ?? assessment.source, intake });
              setEditing(null);
            }}
          />
        ) : pddmMode === "erstbogen" ? (
          <ErstbogenForm
            draftKey={draftKeyFor(patientId)}
            transcribe
            regionId={regionId}
            onRegionChange={setRegionId}
            onCancel={() => setPddmMode(null)}
            onSubmit={({ assessment, intake }) => {
              addAssessment({ ...assessment, intake });
              // Erstbogen-Angaben zusätzlich als laufende Verläufe anlegen.
              if (intake.leadSymptom) {
                const sid = lead.addSymptom(intake.leadSymptom);
                if (intake.leadValue !== undefined) lead.rate(sid, assessment.date, intake.leadValue, intake.leadStartupMin);
              }
              for (const g of intake.goals) {
                const gid = addGoal(g.label);
                if (g.value !== undefined) addRating(gid, g.value, assessment.date);
              }
              if (intake.rested !== undefined) lead.rateSleep(assessment.date, intake.rested);
              setPddmMode(null);
            }}
          />
        ) : pddmMode ? (
          <PDDMForm
            key={pddmMode}
            regionId={regionId}
            transcribe={pddmMode === "paper"}
            onSubmit={(a) => {
              addAssessment(a);
              setPddmMode(null);
            }}
            onDone={() => setPddmMode(null)}
          />
        ) : (
          <div className="space-y-3">
            {assessments.length === 0 && (
              <p className="text-xs font-medium text-brand-700 dark:text-brand-300 uppercase tracking-wide">
                Schritt 1 von 3 – Bestandsaufnahme
              </p>
            )}
            {savedIntakes.length > 0 && (
              <div className="rounded-lg border-2 border-emerald-500 dark:border-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 p-3 space-y-2">
                <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  Gespeicherter Erstbogen {savedIntakes.length > 1 ? `(${savedIntakes.length})` : ""}
                </p>
                {savedIntakes.map((a) => (
                  <div key={a.id} className="space-y-1">
                    <p className="text-xs text-emerald-900 dark:text-emerald-200">
                      Erstbogen vom {new Date(a.date).toLocaleDateString("de-DE")} · Bereich {getRegion(a.regionId).label}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => setViewing(a)}
                        className="rounded-lg border border-emerald-700 dark:border-emerald-500 bg-white dark:bg-slate-800 text-emerald-800 dark:text-emerald-200 font-semibold py-2.5 px-3 text-sm"
                      >
                        👁 Ansehen
                      </button>
                      <button
                        onClick={() => {
                          setRegionId(a.regionId);
                          setEditing(a);
                        }}
                        className="rounded-lg bg-emerald-700 text-white font-semibold py-2.5 px-3 text-sm hover:bg-emerald-800 transition"
                      >
                        ✎ Bearbeiten
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <DraftBanner draftKey={draftKeyFor(patientId)} onResume={() => setPddmMode("erstbogen")} />
            <button
              onClick={() => setPddmMode("erstbogen")}
              className={
                savedIntakes.length > 0
                  ? "w-full rounded-lg border border-brand-700 dark:border-brand-400 text-brand-700 dark:text-brand-300 bg-white dark:bg-slate-800 font-semibold py-2.5 text-sm"
                  : "w-full rounded-lg bg-brand-800 text-white font-semibold py-2.5 text-sm hover:bg-brand-900 transition"
              }
            >
              {savedIntakes.length > 0 ? "+ Neuen (leeren) Erstbogen übertragen" : "Erstbogen übertragen (mit Arbeitshypothese)"}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setPddmMode("live")}
                className="rounded-lg bg-brand-700 text-white font-semibold py-2.5 text-sm hover:bg-brand-800 transition"
              >
                Im Termin ausfüllen
              </button>
              <button
                onClick={() => setPddmMode("paper")}
                className="rounded-lg border border-brand-700 dark:border-brand-400 text-brand-700 dark:text-brand-300 bg-white dark:bg-slate-800 font-semibold py-2.5 text-sm hover:bg-brand-50 dark:hover:bg-slate-700 transition"
              >
                Papierbogen übertragen
              </button>
            </div>
            {assessments.length > 0 && goals.length === 0 && (
              <div className="bg-brand-50 dark:bg-brand-900/40 border border-brand-200 dark:border-brand-700 rounded-lg p-3 flex items-center justify-between gap-3">
                <p className="text-sm text-brand-900 dark:text-brand-100">
                  Nächster Schritt: Ziele festlegen – damit werden die Empfehlungen oben konkreter.
                </p>
                <button
                  onClick={() => setTab("ziele")}
                  className="shrink-0 rounded-md bg-brand-700 text-white text-xs font-medium px-3 py-1.5 hover:bg-brand-800 transition"
                >
                  Zu den Zielen
                </button>
              </div>
            )}
            {sortedAssessments[0] && <HypothesisCard assessment={sortedAssessments[0]} />}
            {sortedAssessments.map((a) => (
              <PDDMResultCard
                key={a.id}
                assessment={a}
                onDelete={deleteAssessment}
                onEdit={(x) => {
                  setRegionId(x.regionId);
                  setEditing(x);
                }}
              />
            ))}
          </div>
        ))}

      {tab === "leitsymptom" && (
        <LeadSymptomPanel
          regionId={regionId}
          symptoms={lead.symptoms}
          ratings={lead.ratings}
          sleep={lead.sleep}
          checkIns={entries}
          onAddSymptom={lead.addSymptom}
          onDeleteSymptom={lead.deleteSymptom}
          onRate={lead.rate}
          onRateSleep={lead.rateSleep}
        />
      )}

      {tab === "ziele" && (
        <div className="space-y-2">
          {goals.length === 0 && (
            <p className="text-xs font-medium text-brand-700 dark:text-brand-300 uppercase tracking-wide">
              Schritt 2 von 3 – Ziele festlegen
            </p>
          )}
          <GoalActionSummary latestAssessment={sortedAssessments[0]} goals={goals} />
          <PSFSPanel goals={goals} ratings={ratings} onAddGoal={addGoal} onDeleteGoal={deleteGoal} onRate={addRating} onUpdateGoal={updateGoal} />
        </div>
      )}

      {tab === "fragebogen" && (
        <QuestionnairePanel regionId={regionId} results={results} onSubmit={addResult} onDelete={deleteResult} />
      )}
    </div>
  );
}
