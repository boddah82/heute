"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { CheckIn, PDDMAssessment, TrainingPlan, PSFSGoal, PSFSRating, Patient, PatientRecord, HistoryBundle, QuestionnaireResult, LeadSymptom, LeadSymptomRating, SleepEntry } from "./types";

const THEME_KEY = "rrt.theme.v1";
const STORAGE_KEY = "rrt.checkins.v1";
const REGION_KEY = "rrt.activeRegion.v1";
const PDDM_KEY = "rrt.pddm.v1";
const PLAN_KEY = "rrt.plans.v1";
const PSFS_GOALS_KEY = "rrt.psfsGoals.v1";
const PSFS_RATINGS_KEY = "rrt.psfsRatings.v1";
const PATIENTS_KEY = "rrt.patients.v1";
const PATIENT_RECORDS_KEY = "rrt.patientRecords.v1";
const QUESTIONNAIRE_RESULTS_KEY = "rrt.questionnaireResults.v1";
const LEAD_SYMPTOMS_KEY = "rrt.leadSymptoms.v1";
const LEAD_RATINGS_KEY = "rrt.leadRatings.v1";
const SLEEP_KEY = "rrt.sleep.v1";

// Minimal external-store wrapper around localStorage so reads happen during
// render (via useSyncExternalStore) instead of in an effect, and writes from
// this tab notify subscribers immediately (localStorage's own "storage"
// event only fires in *other* tabs).
function createLocalStorageStore<T>(key: string, defaultValue: T) {
  let cache: T | undefined;
  const listeners = new Set<() => void>();

  function read(): T {
    if (typeof window === "undefined") return defaultValue;
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : defaultValue;
    } catch {
      return defaultValue;
    }
  }

  function getSnapshot(): T {
    if (cache === undefined) cache = read();
    return cache;
  }

  function set(value: T) {
    cache = value;
    window.localStorage.setItem(key, JSON.stringify(value));
    listeners.forEach((l) => l());
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function getServerSnapshot(): T {
    return defaultValue;
  }

  return { getSnapshot, getServerSnapshot, subscribe, set };
}

export type Theme = "light" | "dark";

function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

// Eigene, kleine Variante statt createLocalStorageStore: ohne gespeicherte
// Wahl soll die Systemeinstellung gelten, nicht ein fester Default.
function readTheme(): Theme {
  if (typeof window === "undefined") return "light";
  try {
    const raw = window.localStorage.getItem(THEME_KEY);
    if (raw) return JSON.parse(raw) as Theme;
  } catch {
    // ignorieren, auf Systemeinstellung zurückfallen
  }
  return systemPrefersDark() ? "dark" : "light";
}

let themeCache: Theme | undefined;
const themeListeners = new Set<() => void>();

function applyThemeClass(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}

export function useTheme() {
  const theme = useSyncExternalStore<Theme>(
    (listener) => {
      themeListeners.add(listener);
      return () => themeListeners.delete(listener);
    },
    () => {
      if (themeCache === undefined) themeCache = readTheme();
      return themeCache;
    },
    () => "light"
  );

  useEffect(() => {
    applyThemeClass(theme);
  }, [theme]);

  const setTheme = useCallback((t: Theme) => {
    themeCache = t;
    try {
      window.localStorage.setItem(THEME_KEY, JSON.stringify(t));
    } catch {
      // Speichern fehlgeschlagen (z. B. privater Modus) – Auswahl gilt
      // trotzdem für diese Sitzung, da themeCache gesetzt ist.
    }
    themeListeners.forEach((l) => l());
  }, []);

  return { theme, setTheme };
}

const checkInsStore = createLocalStorageStore<CheckIn[]>(STORAGE_KEY, []);
const regionStore = createLocalStorageStore<string | null>(REGION_KEY, null);
const pddmStore = createLocalStorageStore<PDDMAssessment[]>(PDDM_KEY, []);
const planStore = createLocalStorageStore<TrainingPlan[]>(PLAN_KEY, []);
const psfsGoalsStore = createLocalStorageStore<PSFSGoal[]>(PSFS_GOALS_KEY, []);
const psfsRatingsStore = createLocalStorageStore<PSFSRating[]>(PSFS_RATINGS_KEY, []);
const patientsStore = createLocalStorageStore<Patient[]>(PATIENTS_KEY, []);
const patientRecordsStore = createLocalStorageStore<PatientRecord[]>(PATIENT_RECORDS_KEY, []);
const questionnaireResultsStore = createLocalStorageStore<QuestionnaireResult[]>(QUESTIONNAIRE_RESULTS_KEY, []);
const leadSymptomsStore = createLocalStorageStore<LeadSymptom[]>(LEAD_SYMPTOMS_KEY, []);
const leadRatingsStore = createLocalStorageStore<LeadSymptomRating[]>(LEAD_RATINGS_KEY, []);
const sleepStore = createLocalStorageStore<SleepEntry[]>(SLEEP_KEY, []);

export function useCheckIns(regionId: string) {
  const all = useSyncExternalStore(
    checkInsStore.subscribe,
    checkInsStore.getSnapshot,
    checkInsStore.getServerSnapshot
  );

  const entries = useMemo(() => all.filter((e) => e.regionId === regionId), [all, regionId]);

  const addEntry = useCallback((entry: Omit<CheckIn, "id" | "createdAt">) => {
    const newEntry: CheckIn = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    checkInsStore.set([newEntry, ...checkInsStore.getSnapshot()]);
  }, []);

  const updateEntry = useCallback((id: string, patch: Partial<CheckIn>) => {
    checkInsStore.set(
      checkInsStore.getSnapshot().map((e) => (e.id === id ? { ...e, ...patch } : e))
    );
  }, []);

  const deleteEntry = useCallback((id: string) => {
    checkInsStore.set(checkInsStore.getSnapshot().filter((e) => e.id !== id));
  }, []);

  return { entries, addEntry, updateEntry, deleteEntry };
}

// Für das optionale "Hängt das zusammen?"-Feld im Check-in: welche anderen
// Regionen haben überhaupt schon Einträge, zu denen ein Zusammenhang
// überhaupt sinnvoll angeboten werden kann.
export function useOtherRegionsWithEntries(regionId: string): string[] {
  const all = useSyncExternalStore(
    checkInsStore.subscribe,
    checkInsStore.getSnapshot,
    checkInsStore.getServerSnapshot
  );
  return useMemo(
    () => Array.from(new Set(all.filter((e) => e.regionId !== regionId).map((e) => e.regionId))),
    [all, regionId]
  );
}

export function usePDDMAssessments(regionId: string) {
  const all = useSyncExternalStore(
    pddmStore.subscribe,
    pddmStore.getSnapshot,
    pddmStore.getServerSnapshot
  );

  const assessments = useMemo(() => all.filter((a) => a.regionId === regionId), [all, regionId]);

  const addAssessment = useCallback((assessment: Omit<PDDMAssessment, "id" | "createdAt">) => {
    const newAssessment: PDDMAssessment = {
      ...assessment,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    pddmStore.set([newAssessment, ...pddmStore.getSnapshot()]);
  }, []);

  const deleteAssessment = useCallback((id: string) => {
    pddmStore.set(pddmStore.getSnapshot().filter((a) => a.id !== id));
  }, []);

  return { assessments, addAssessment, deleteAssessment };
}

// Ersetzt alle Einträge einer Region durch die übergebenen Demo-Datensätze.
// Bewusst außerhalb eines Hooks: reine Schreiboperation auf die Stores, alle
// über useSyncExternalStore angebundenen Komponenten aktualisieren sich automatisch.
export function seedDemoData(
  regionId: string,
  checkIns: Omit<CheckIn, "id" | "createdAt">[],
  pddm: Omit<PDDMAssessment, "id" | "createdAt">
) {
  const now = new Date().toISOString();

  const newCheckIns: CheckIn[] = checkIns.map((c) => ({
    ...c,
    id: crypto.randomUUID(),
    createdAt: now,
  }));
  const otherCheckIns = checkInsStore.getSnapshot().filter((e) => e.regionId !== regionId);
  checkInsStore.set([...newCheckIns, ...otherCheckIns]);

  const newAssessment: PDDMAssessment = { ...pddm, id: crypto.randomUUID(), createdAt: now };
  const otherAssessments = pddmStore.getSnapshot().filter((a) => a.regionId !== regionId);
  pddmStore.set([newAssessment, ...otherAssessments]);
}

// Roh-Zugriff auf alle Daten (alle Regionen), z. B. für den Export.
export function getAllData(): { checkIns: CheckIn[]; pddm: PDDMAssessment[] } {
  return { checkIns: checkInsStore.getSnapshot(), pddm: pddmStore.getSnapshot() };
}

// Kompletter Trackingstand dieses Geräts (alle Regionen), für den
// Verlauf-Link an den Therapeuten (siehe lib/historyLink.ts).
export function buildHistoryBundle(): HistoryBundle {
  return {
    checkIns: checkInsStore.getSnapshot(),
    pddm: pddmStore.getSnapshot(),
    psfsGoals: psfsGoalsStore.getSnapshot(),
    psfsRatings: psfsRatingsStore.getSnapshot(),
    questionnaireResults: questionnaireResultsStore.getSnapshot(),
    leadSymptoms: leadSymptomsStore.getSnapshot(),
    leadRatings: leadRatingsStore.getSnapshot(),
    sleep: sleepStore.getSnapshot(),
    exportedAt: new Date().toISOString(),
  };
}

export function useQuestionnaireResults(regionId: string) {
  const all = useSyncExternalStore(
    questionnaireResultsStore.subscribe,
    questionnaireResultsStore.getSnapshot,
    questionnaireResultsStore.getServerSnapshot
  );

  const results = useMemo(() => all.filter((r) => r.regionId === regionId), [all, regionId]);

  const addResult = useCallback(
    (result: Omit<QuestionnaireResult, "id" | "createdAt">) => {
      const newResult: QuestionnaireResult = {
        ...result,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };
      questionnaireResultsStore.set([newResult, ...questionnaireResultsStore.getSnapshot()]);
    },
    []
  );

  const deleteResult = useCallback((id: string) => {
    questionnaireResultsStore.set(questionnaireResultsStore.getSnapshot().filter((r) => r.id !== id));
  }, []);

  return { results, addResult, deleteResult };
}

export function usePlan(regionId: string) {
  const all = useSyncExternalStore(planStore.subscribe, planStore.getSnapshot, planStore.getServerSnapshot);

  const plan = useMemo(() => all.find((p) => p.regionId === regionId), [all, regionId]);

  const setPlan = useCallback((next: TrainingPlan) => {
    const others = planStore.getSnapshot().filter((p) => p.regionId !== next.regionId);
    planStore.set([next, ...others]);
  }, []);

  const clearPlan = useCallback((forRegionId: string) => {
    planStore.set(planStore.getSnapshot().filter((p) => p.regionId !== forRegionId));
  }, []);

  return { plan, setPlan, clearPlan };
}

// Importiert einen von einem Plan-Link gelesenen Plan direkt in den Store
// (außerhalb eines Hooks, analog zu seedDemoData).
export function importPlan(plan: TrainingPlan) {
  const others = planStore.getSnapshot().filter((p) => p.regionId !== plan.regionId);
  planStore.set([plan, ...others]);
}

export function usePSFSGoals(regionId: string) {
  const all = useSyncExternalStore(
    psfsGoalsStore.subscribe,
    psfsGoalsStore.getSnapshot,
    psfsGoalsStore.getServerSnapshot
  );

  const goals = useMemo(() => all.filter((g) => g.regionId === regionId), [all, regionId]);

  const addGoal = useCallback(
    (label: string) => {
      const goal: PSFSGoal = { id: crypto.randomUUID(), regionId, label, createdAt: new Date().toISOString() };
      psfsGoalsStore.set([goal, ...psfsGoalsStore.getSnapshot()]);
      return goal.id;
    },
    [regionId]
  );

  const deleteGoal = useCallback((id: string) => {
    psfsGoalsStore.set(psfsGoalsStore.getSnapshot().filter((g) => g.id !== id));
    psfsRatingsStore.set(psfsRatingsStore.getSnapshot().filter((r) => r.goalId !== id));
  }, []);

  const updateGoal = useCallback((id: string, patch: Partial<PSFSGoal>) => {
    psfsGoalsStore.set(psfsGoalsStore.getSnapshot().map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }, []);

  return { goals, addGoal, deleteGoal, updateGoal };
}

export function usePSFSRatings(regionId: string) {
  const all = useSyncExternalStore(
    psfsRatingsStore.subscribe,
    psfsRatingsStore.getSnapshot,
    psfsRatingsStore.getServerSnapshot
  );

  const ratings = useMemo(() => all.filter((r) => r.regionId === regionId), [all, regionId]);

  const addRating = useCallback(
    (goalId: string, value: number, date?: string) => {
      const rating: PSFSRating = {
        id: crypto.randomUUID(),
        regionId,
        goalId,
        date: date ?? new Date().toISOString().slice(0, 10),
        value,
        createdAt: new Date().toISOString(),
      };
      psfsRatingsStore.set([rating, ...psfsRatingsStore.getSnapshot()]);
    },
    [regionId]
  );

  const deleteRating = useCallback((id: string) => {
    psfsRatingsStore.set(psfsRatingsStore.getSnapshot().filter((r) => r.id !== id));
  }, []);

  return { ratings, addRating, deleteRating };
}

// Mandantenverwaltung (Therapeuten-Bereich). Ein Patient hat selbst keine
// Trackingdaten in diesem Store – die kommen per importPatientRecord aus
// einem Verlauf-Link (siehe lib/historyLink.ts).
export function usePatients() {
  const patients = useSyncExternalStore(
    patientsStore.subscribe,
    patientsStore.getSnapshot,
    patientsStore.getServerSnapshot
  );

  const addPatient = useCallback((name: string) => {
    const patient: Patient = { id: crypto.randomUUID(), name, createdAt: new Date().toISOString() };
    patientsStore.set([patient, ...patientsStore.getSnapshot()]);
    return patient;
  }, []);

  const deletePatient = useCallback((id: string) => {
    patientsStore.set(patientsStore.getSnapshot().filter((p) => p.id !== id));
    patientRecordsStore.set(patientRecordsStore.getSnapshot().filter((r) => r.patientId !== id));
  }, []);

  return { patients, addPatient, deletePatient };
}

export function usePatientRecord(patientId: string | null) {
  const all = useSyncExternalStore(
    patientRecordsStore.subscribe,
    patientRecordsStore.getSnapshot,
    patientRecordsStore.getServerSnapshot
  );

  const record = useMemo(() => all.find((r) => r.patientId === patientId), [all, patientId]);

  return { record };
}

// Importiert einen per Verlauf-Link erhaltenen Datenstand für einen Patienten
// (außerhalb eines Hooks, analog zu importPlan). Ersetzt den bisherigen
// Stand für diesen Patienten komplett.
export function importPatientRecord(patientId: string, bundle: HistoryBundle) {
  const record: PatientRecord = {
    patientId,
    checkIns: bundle.checkIns,
    pddm: bundle.pddm,
    psfsGoals: bundle.psfsGoals,
    psfsRatings: bundle.psfsRatings,
    questionnaireResults: bundle.questionnaireResults,
    leadSymptoms: bundle.leadSymptoms ?? [],
    leadRatings: bundle.leadRatings ?? [],
    sleep: bundle.sleep ?? [],
    importedAt: new Date().toISOString(),
  };
  const others = patientRecordsStore.getSnapshot().filter((r) => r.patientId !== patientId);
  patientRecordsStore.set([record, ...others]);
}

function emptyPatientRecord(patientId: string): PatientRecord {
  return {
    patientId,
    checkIns: [],
    pddm: [],
    psfsGoals: [],
    psfsRatings: [],
    questionnaireResults: [],
    importedAt: new Date().toISOString(),
  };
}

function getOrCreatePatientRecord(patientId: string): PatientRecord {
  const existing = patientRecordsStore.getSnapshot().find((r) => r.patientId === patientId);
  if (existing) return existing;
  const created = emptyPatientRecord(patientId);
  patientRecordsStore.set([created, ...patientRecordsStore.getSnapshot()]);
  return created;
}

function updatePatientRecord(patientId: string, patch: Partial<PatientRecord>) {
  const record = getOrCreatePatientRecord(patientId);
  const updated = { ...record, ...patch };
  patientRecordsStore.set(patientRecordsStore.getSnapshot().map((r) => (r.patientId === patientId ? updated : r)));
}

// Direkte Dateneingabe für einen Mandanten durch die Therapeutin/den
// Therapeuten selbst (z. B. Erstanamnese im Termin), unabhängig vom eigenen
// Tracking-Stand dieses Geräts. Analog zu den persönlichen Hooks oben, aber
// auf patientRecordsStore statt der eigenen Stores.
export function usePatientCheckIns(patientId: string, regionId: string) {
  const all = useSyncExternalStore(
    patientRecordsStore.subscribe,
    patientRecordsStore.getSnapshot,
    patientRecordsStore.getServerSnapshot
  );
  const record = useMemo(() => all.find((r) => r.patientId === patientId), [all, patientId]);
  const entries = useMemo(
    () => (record?.checkIns ?? []).filter((c) => c.regionId === regionId),
    [record, regionId]
  );

  const addEntry = useCallback(
    (entry: Omit<CheckIn, "id" | "createdAt">) => {
      const rec = getOrCreatePatientRecord(patientId);
      const newEntry: CheckIn = { ...entry, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
      updatePatientRecord(patientId, { checkIns: [newEntry, ...rec.checkIns] });
    },
    [patientId]
  );

  const updateEntry = useCallback(
    (id: string, patch: Partial<CheckIn>) => {
      const rec = getOrCreatePatientRecord(patientId);
      updatePatientRecord(patientId, { checkIns: rec.checkIns.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
    },
    [patientId]
  );

  const deleteEntry = useCallback(
    (id: string) => {
      const rec = getOrCreatePatientRecord(patientId);
      updatePatientRecord(patientId, { checkIns: rec.checkIns.filter((c) => c.id !== id) });
    },
    [patientId]
  );

  return { entries, addEntry, updateEntry, deleteEntry };
}

export function usePatientOtherRegionsWithEntries(patientId: string, regionId: string): string[] {
  const all = useSyncExternalStore(
    patientRecordsStore.subscribe,
    patientRecordsStore.getSnapshot,
    patientRecordsStore.getServerSnapshot
  );
  const record = useMemo(() => all.find((r) => r.patientId === patientId), [all, patientId]);
  return useMemo(
    () =>
      Array.from(
        new Set((record?.checkIns ?? []).filter((e) => e.regionId !== regionId).map((e) => e.regionId))
      ),
    [record, regionId]
  );
}

export function usePatientPDDMAssessments(patientId: string, regionId: string) {
  const all = useSyncExternalStore(
    patientRecordsStore.subscribe,
    patientRecordsStore.getSnapshot,
    patientRecordsStore.getServerSnapshot
  );
  const record = useMemo(() => all.find((r) => r.patientId === patientId), [all, patientId]);
  const assessments = useMemo(
    () => (record?.pddm ?? []).filter((a) => a.regionId === regionId),
    [record, regionId]
  );

  const addAssessment = useCallback(
    (assessment: Omit<PDDMAssessment, "id" | "createdAt">) => {
      const rec = getOrCreatePatientRecord(patientId);
      const newAssessment: PDDMAssessment = { ...assessment, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
      updatePatientRecord(patientId, { pddm: [newAssessment, ...rec.pddm] });
    },
    [patientId]
  );

  const deleteAssessment = useCallback(
    (id: string) => {
      const rec = getOrCreatePatientRecord(patientId);
      updatePatientRecord(patientId, { pddm: rec.pddm.filter((a) => a.id !== id) });
    },
    [patientId]
  );

  return { assessments, addAssessment, deleteAssessment };
}

export function usePatientPSFSGoals(patientId: string, regionId: string) {
  const all = useSyncExternalStore(
    patientRecordsStore.subscribe,
    patientRecordsStore.getSnapshot,
    patientRecordsStore.getServerSnapshot
  );
  const record = useMemo(() => all.find((r) => r.patientId === patientId), [all, patientId]);
  const goals = useMemo(() => (record?.psfsGoals ?? []).filter((g) => g.regionId === regionId), [record, regionId]);

  const addGoal = useCallback(
    (label: string) => {
      const rec = getOrCreatePatientRecord(patientId);
      const goal: PSFSGoal = { id: crypto.randomUUID(), regionId, label, createdAt: new Date().toISOString() };
      updatePatientRecord(patientId, { psfsGoals: [goal, ...rec.psfsGoals] });
      return goal.id;
    },
    [patientId, regionId]
  );

  const deleteGoal = useCallback(
    (id: string) => {
      const rec = getOrCreatePatientRecord(patientId);
      updatePatientRecord(patientId, {
        psfsGoals: rec.psfsGoals.filter((g) => g.id !== id),
        psfsRatings: rec.psfsRatings.filter((r) => r.goalId !== id),
      });
    },
    [patientId]
  );

  const updateGoal = useCallback(
    (id: string, patch: Partial<PSFSGoal>) => {
      const rec = getOrCreatePatientRecord(patientId);
      updatePatientRecord(patientId, {
        psfsGoals: rec.psfsGoals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
      });
    },
    [patientId]
  );

  return { goals, addGoal, deleteGoal, updateGoal };
}

export function usePatientPSFSRatings(patientId: string, regionId: string) {
  const all = useSyncExternalStore(
    patientRecordsStore.subscribe,
    patientRecordsStore.getSnapshot,
    patientRecordsStore.getServerSnapshot
  );
  const record = useMemo(() => all.find((r) => r.patientId === patientId), [all, patientId]);
  const ratings = useMemo(
    () => (record?.psfsRatings ?? []).filter((r) => r.regionId === regionId),
    [record, regionId]
  );

  const addRating = useCallback(
    (goalId: string, value: number, date?: string) => {
      const rec = getOrCreatePatientRecord(patientId);
      const rating: PSFSRating = {
        id: crypto.randomUUID(),
        regionId,
        goalId,
        date: date ?? new Date().toISOString().slice(0, 10),
        value,
        createdAt: new Date().toISOString(),
      };
      updatePatientRecord(patientId, { psfsRatings: [rating, ...rec.psfsRatings] });
    },
    [patientId, regionId]
  );

  return { ratings, addRating };
}

export function usePatientQuestionnaireResults(patientId: string, regionId: string) {
  const all = useSyncExternalStore(
    patientRecordsStore.subscribe,
    patientRecordsStore.getSnapshot,
    patientRecordsStore.getServerSnapshot
  );
  const record = useMemo(() => all.find((r) => r.patientId === patientId), [all, patientId]);
  const results = useMemo(
    () => (record?.questionnaireResults ?? []).filter((r) => r.regionId === regionId),
    [record, regionId]
  );

  const addResult = useCallback(
    (result: Omit<QuestionnaireResult, "id" | "createdAt">) => {
      const rec = getOrCreatePatientRecord(patientId);
      const newResult: QuestionnaireResult = { ...result, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
      updatePatientRecord(patientId, { questionnaireResults: [newResult, ...rec.questionnaireResults] });
    },
    [patientId]
  );

  const deleteResult = useCallback(
    (id: string) => {
      const rec = getOrCreatePatientRecord(patientId);
      updatePatientRecord(patientId, { questionnaireResults: rec.questionnaireResults.filter((r) => r.id !== id) });
    },
    [patientId]
  );

  return { results, addResult, deleteResult };
}

export function useActiveRegion(defaultRegion: string) {
  const stored = useSyncExternalStore(
    regionStore.subscribe,
    regionStore.getSnapshot,
    regionStore.getServerSnapshot
  );

  const select = useCallback((id: string) => {
    regionStore.set(id);
  }, []);

  return { regionId: stored ?? defaultRegion, select };
}

// Legt einen Demo-Mandanten samt fertigem Datensatz an (Therapeuten-Bereich,
// "Testvorschau"). Ein schon vorhandener Mandant mit demselben Namen wird
// ersetzt, damit wiederholtes Laden keine Dubletten erzeugt.
export function seedDemoPatient(name: string, bundle: Omit<HistoryBundle, "exportedAt">): string {
  const existing = patientsStore.getSnapshot().find((p) => p.name === name);
  const patient: Patient = existing ?? { id: crypto.randomUUID(), name, createdAt: new Date().toISOString() };
  if (!existing) patientsStore.set([patient, ...patientsStore.getSnapshot()]);
  importPatientRecord(patient.id, { ...bundle, exportedAt: new Date().toISOString() });
  return patient.id;
}

// ---------------------------------------------------------------------------
// Leitsymptom + Schlaf. Ein Hook für beide Orte: eigenes Gerät (patientId
// null) oder Mandanten-Datensatz im Therapeuten-Bereich (patientId gesetzt).
// ---------------------------------------------------------------------------
type LeadData = { symptoms: LeadSymptom[]; ratings: LeadSymptomRating[]; sleep: SleepEntry[] };

function readLead(patientId: string | null): LeadData {
  if (!patientId) {
    return { symptoms: leadSymptomsStore.getSnapshot(), ratings: leadRatingsStore.getSnapshot(), sleep: sleepStore.getSnapshot() };
  }
  const rec = patientRecordsStore.getSnapshot().find((r) => r.patientId === patientId);
  return { symptoms: rec?.leadSymptoms ?? [], ratings: rec?.leadRatings ?? [], sleep: rec?.sleep ?? [] };
}

function writeLead(patientId: string | null, patch: Partial<LeadData>) {
  if (!patientId) {
    if (patch.symptoms) leadSymptomsStore.set(patch.symptoms);
    if (patch.ratings) leadRatingsStore.set(patch.ratings);
    if (patch.sleep) sleepStore.set(patch.sleep);
    return;
  }
  updatePatientRecord(patientId, {
    ...(patch.symptoms ? { leadSymptoms: patch.symptoms } : {}),
    ...(patch.ratings ? { leadRatings: patch.ratings } : {}),
    ...(patch.sleep ? { sleep: patch.sleep } : {}),
  });
}

export function useLeadSymptoms(patientId: string | null, regionId: string) {
  const ownSymptoms = useSyncExternalStore(leadSymptomsStore.subscribe, leadSymptomsStore.getSnapshot, leadSymptomsStore.getServerSnapshot);
  const ownRatings = useSyncExternalStore(leadRatingsStore.subscribe, leadRatingsStore.getSnapshot, leadRatingsStore.getServerSnapshot);
  const ownSleep = useSyncExternalStore(sleepStore.subscribe, sleepStore.getSnapshot, sleepStore.getServerSnapshot);
  const records = useSyncExternalStore(patientRecordsStore.subscribe, patientRecordsStore.getSnapshot, patientRecordsStore.getServerSnapshot);

  const data = useMemo<LeadData>(() => {
    if (!patientId) return { symptoms: ownSymptoms, ratings: ownRatings, sleep: ownSleep };
    const rec = records.find((r) => r.patientId === patientId);
    return { symptoms: rec?.leadSymptoms ?? [], ratings: rec?.leadRatings ?? [], sleep: rec?.sleep ?? [] };
  }, [patientId, ownSymptoms, ownRatings, ownSleep, records]);

  const symptoms = useMemo(() => data.symptoms.filter((s) => s.regionId === regionId), [data, regionId]);
  const ratings = useMemo(() => data.ratings.filter((r) => r.regionId === regionId), [data, regionId]);

  const addSymptom = useCallback(
    (label: string) => {
      const cur = readLead(patientId);
      const s: LeadSymptom = { id: crypto.randomUUID(), regionId, label, createdAt: new Date().toISOString() };
      writeLead(patientId, { symptoms: [s, ...cur.symptoms] });
      return s.id;
    },
    [patientId, regionId]
  );

  const deleteSymptom = useCallback(
    (id: string) => {
      const cur = readLead(patientId);
      writeLead(patientId, {
        symptoms: cur.symptoms.filter((s) => s.id !== id),
        ratings: cur.ratings.filter((r) => r.symptomId !== id),
      });
    },
    [patientId]
  );

  // Eine Bewertung pro Leitsymptom und Tag: ein zweiter Eintrag am selben
  // Tag ersetzt den ersten.
  const rate = useCallback(
    (symptomId: string, date: string, value: number, startupMin?: number) => {
      const cur = readLead(patientId);
      const r: LeadSymptomRating = {
        id: crypto.randomUUID(),
        regionId,
        symptomId,
        date,
        value,
        ...(startupMin !== undefined ? { startupMin } : {}),
        createdAt: new Date().toISOString(),
      };
      writeLead(patientId, {
        ratings: [r, ...cur.ratings.filter((x) => !(x.symptomId === symptomId && x.date === date))],
      });
    },
    [patientId, regionId]
  );

  const rateSleep = useCallback(
    (date: string, rested: number) => {
      const cur = readLead(patientId);
      const e: SleepEntry = { id: crypto.randomUUID(), date, rested, createdAt: new Date().toISOString() };
      writeLead(patientId, { sleep: [e, ...cur.sleep.filter((x) => x.date !== date)] });
    },
    [patientId]
  );

  return { symptoms, ratings, sleep: data.sleep, addSymptom, deleteSymptom, rate, rateSleep };
}

// Legt immer einen NEUEN Mandanten an und übernimmt den eingefügten Verlauf
// (im Gegensatz zu seedDemoPatient wird nichts Bestehendes ersetzt).
export function importIntoNewPatient(name: string, bundle: HistoryBundle): string {
  const patient: Patient = { id: crypto.randomUUID(), name, createdAt: new Date().toISOString() };
  patientsStore.set([patient, ...patientsStore.getSnapshot()]);
  importPatientRecord(patient.id, bundle);
  return patient.id;
}

// Gespeicherten Erstbogen nachträglich bearbeiten (Therapeuten-Bereich).
// Ersetzt die Einschätzung und überschreibt die beim Erstbogen angelegten
// Verlaufswerte (Leitsymptom, Ziele, Schlaf) am Erstbogen-Datum. Spätere
// Verlaufseinträge bleiben unverändert.
export function applyErstbogenEdit(
  patientId: string,
  old: PDDMAssessment,
  next: Omit<PDDMAssessment, "id" | "createdAt">
) {
  const rec = getOrCreatePatientRecord(patientId);
  const now = new Date().toISOString();
  const oi = old.intake;
  const ni = next.intake;
  const dates = new Set([old.date, next.date]);

  const pddm = rec.pddm.map((a) => (a.id === old.id ? { ...a, ...next } : a));

  // Leitsymptom
  let leadSymptoms = [...(rec.leadSymptoms ?? [])];
  let leadRatings = [...(rec.leadRatings ?? [])];
  if (ni?.leadSymptom) {
    let sym = oi?.leadSymptom ? leadSymptoms.find((s) => s.regionId === old.regionId && s.label === oi.leadSymptom) : undefined;
    if (sym) {
      const updated = { ...sym, label: ni.leadSymptom, regionId: next.regionId };
      leadSymptoms = leadSymptoms.map((s) => (s.id === sym!.id ? updated : s));
      sym = updated;
    } else {
      sym = { id: crypto.randomUUID(), regionId: next.regionId, label: ni.leadSymptom, createdAt: now };
      leadSymptoms = [sym, ...leadSymptoms];
    }
    const sid = sym.id;
    leadRatings = leadRatings
      .filter((r) => !(r.symptomId === sid && dates.has(r.date)))
      .map((r) => (r.symptomId === sid ? { ...r, regionId: next.regionId } : r));
    if (ni.leadValue !== undefined) {
      leadRatings = [
        {
          id: crypto.randomUUID(),
          regionId: next.regionId,
          symptomId: sid,
          date: next.date,
          value: ni.leadValue,
          ...(ni.leadStartupMin !== undefined ? { startupMin: ni.leadStartupMin } : {}),
          createdAt: now,
        },
        ...leadRatings,
      ];
    }
  }

  // Ziele (PSFS): Ziel i des alten Bogens wird zu Ziel i des neuen Bogens.
  let psfsGoals = [...rec.psfsGoals];
  let psfsRatings = [...rec.psfsRatings];
  (ni?.goals ?? []).forEach((g, i) => {
    const oldLabel = oi?.goals[i]?.label;
    let goal = oldLabel ? psfsGoals.find((x) => x.regionId === old.regionId && x.label === oldLabel) : undefined;
    if (goal) {
      const updated = { ...goal, label: g.label, regionId: next.regionId };
      psfsGoals = psfsGoals.map((x) => (x.id === goal!.id ? updated : x));
      goal = updated;
    } else {
      goal = { id: crypto.randomUUID(), regionId: next.regionId, label: g.label, createdAt: now };
      psfsGoals = [goal, ...psfsGoals];
    }
    const gid = goal.id;
    psfsRatings = psfsRatings
      .filter((r) => !(r.goalId === gid && dates.has(r.date)))
      .map((r) => (r.goalId === gid ? { ...r, regionId: next.regionId } : r));
    if (g.value !== undefined) {
      psfsRatings = [{ id: crypto.randomUUID(), regionId: next.regionId, goalId: gid, date: next.date, value: g.value, createdAt: now }, ...psfsRatings];
    }
  });

  // Schlaf
  let sleep = [...(rec.sleep ?? [])];
  if (ni?.rested !== undefined || oi?.rested !== undefined) {
    sleep = sleep.filter((s) => !dates.has(s.date));
    if (ni?.rested !== undefined) sleep = [{ id: crypto.randomUUID(), date: next.date, rested: ni.rested, createdAt: now }, ...sleep];
  }

  updatePatientRecord(patientId, { pddm, leadSymptoms, leadRatings, psfsGoals, psfsRatings, sleep });
}
