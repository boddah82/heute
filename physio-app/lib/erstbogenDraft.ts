// Entwurf für den Erstbogen: jede Eingabe wird sofort im Browser gespeichert,
// damit man später weiter ausfüllen kann. Erst "Übertragen & auswerten"
// bzw. "Fertig – speichern" legt die Auswertung an und löscht den Entwurf.
// Nur auf diesem Gerät/Browser (localStorage), kann fehlen oder gesperrt sein.

export interface ErstbogenDraft<T = unknown> {
  savedAt: string; // ISO timestamp
  data: T;
}

export function draftKeyFor(patientId: string | null): string {
  return patientId ? `rrt.erstbogenDraft.patient.${patientId}` : "rrt.erstbogenDraft.own";
}

export function loadDraft<T>(key: string): ErstbogenDraft<T> | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as ErstbogenDraft<T>) : null;
  } catch {
    return null;
  }
}

export function saveDraft<T>(key: string, data: T) {
  try {
    window.localStorage.setItem(key, JSON.stringify({ savedAt: new Date().toISOString(), data }));
    window.dispatchEvent(new Event("rrt-draft-change"));
  } catch {
    // Speicher voll oder gesperrt: Formular funktioniert trotzdem, nur ohne Entwurf.
  }
}

export function clearDraft(key: string) {
  try {
    window.localStorage.removeItem(key);
    window.dispatchEvent(new Event("rrt-draft-change"));
  } catch {
    // ignorieren
  }
}

export function formatDraftTime(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}, ${d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`;
}
