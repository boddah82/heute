"use client";

import { useEffect, useState } from "react";
import { clearDraft, formatDraftTime, loadDraft } from "@/lib/erstbogenDraft";

// Hinweis "Entwurf vorhanden – weiter ausfüllen / verwerfen".
export default function DraftBanner({ draftKey, onResume }: { draftKey: string; onResume: () => void }) {
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    const read = () => setSavedAt(loadDraft(draftKey)?.savedAt ?? null);
    read();
    window.addEventListener("rrt-draft-change", read);
    return () => window.removeEventListener("rrt-draft-change", read);
  }, [draftKey]);

  if (!savedAt) return null;
  return (
    <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-3 space-y-2">
      <p className="text-sm text-amber-900 dark:text-amber-200">
        <span className="font-semibold">Angefangener Fragebogen</span> · zuletzt bearbeitet {formatDraftTime(savedAt)}
      </p>
      <div className="flex gap-2">
        <button onClick={onResume} className="flex-1 rounded-lg bg-brand-700 text-white font-semibold py-2 text-sm hover:bg-brand-800 transition">
          Weiter ausfüllen
        </button>
        {confirm ? (
          <button onClick={() => clearDraft(draftKey)} className="rounded-lg px-3 text-sm text-red-700 dark:text-red-400 border border-red-300 dark:border-red-700">
            Wirklich verwerfen
          </button>
        ) : (
          <button onClick={() => setConfirm(true)} className="rounded-lg px-3 text-sm text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-600">
            Verwerfen
          </button>
        )}
      </div>
    </div>
  );
}
