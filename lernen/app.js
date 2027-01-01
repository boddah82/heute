'use strict';

// ---------- Konstanten ----------
const LANGS = {
  it: { name: 'Italienisch', flag: '🇮🇹' },
  en: { name: 'Englisch', flag: '🇬🇧' },
};
const STEPS = [
  { key: 'vocab', title: 'Vokabeln mit Eselsbrücken', goal: 15 },
  { key: 'review', title: 'Sätze wiederholen', goal: 5 },
  { key: 'listen', title: 'Hören', goal: 5 },
  { key: 'shadow', title: 'Shadowing', goal: 10 },
  { key: 'islands', title: 'Sprachinseln erstellen', goal: 5 },
];
const goalMin = () => settings.dailyGoal || 30; // Tagesziel in Minuten (einstellbar)
const IDLE_MS = 120000; // ohne Eingabe wird nach 2 Minuten keine Zeit mehr gezählt
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// ---------- Speicher ----------
function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
}
function save(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { toast('Speichern fehlgeschlagen'); }
}

const settings = Object.assign(
  { lang: 'it', newWords: 30, newSentences: 10, rate: 0.9, enVariant: 'en-GB', voices: {}, voiceGender: {}, sentRep: 3, bite: 15, goalWords: 0, goalDate: '', autoTempo: true, talkModel: 'claude-opus-5-5', teen: false, dailyGoal: 30 },
  load('sl.settings', {})
);
settings.profile = Object.assign({ name: '', gender: 'm', origin: 'de', city: '', ts: 0 }, settings.profile);
function saveSettings() { save('sl.settings', settings); }
// Eltern-Sperre: KI-Gespräche aus, Jugend-Modus fest an; nur mit PIN aufzuheben (nur auf diesem Gerät, nicht im Sync)
function talkLocked() { return !!(settings.lock && settings.lock.pin); }
async function pinHash(pin) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sl-lock|' + pin));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function applyLock() {
  const tab = document.querySelector('.tabs a[data-tab="talk"]');
  if (tab) tab.hidden = talkLocked();
  const bar = document.querySelector('.tabs');
  if (bar) bar.style.gridTemplateColumns = `repeat(${talkLocked() ? 6 : 7}, 1fr)`;
}

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function dayOf(ts) { const d = new Date(ts); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); }
function today() {
  const d = new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}
function splitPair(line) {
  for (const sep of ['|', '\t', ';']) {
    const i = line.indexOf(sep);
    if (i > 0) return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
  }
  return null;
}
function parseLines(text) {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(splitPair).filter(p => p && p[0] && p[1]);
}

const starterCache = {};
function starterWords(lang) {
  if (!starterCache[lang]) {
    const seen = new Set();
    starterCache[lang] = parseLines(window.STARTER[lang].words + '\n' + (window.STARTER[lang].more || ''))
      .map(([t, d]) => ({ id: 'w:' + t, t, d }))
      .filter(w => !seen.has(w.id) && seen.add(w.id));
  }
  return starterCache[lang];
}

// Vorlagen-Inseln bekommen feste IDs, damit sie sich zwischen Geräten nicht verdoppeln.
function starterIslands(lang) {
  return window.STARTER[lang].islands.map((isl, i) => ({
    id: `st-${lang}-${i}`,
    title: isl.title,
    ts: 0,
    sentences: parseLines(isl.sentences).map(([t, d], j) => ({ id: `s:st-${lang}-${i}-${j}`, t, d, ts: 0 })),
  }));
}
function stateKey(lang) { return 'sl.data.' + lang; }
function emptyState() {
  return { words: [], islands: [], srs: {}, notes: {}, noteTs: {}, overrides: {}, log: {}, deleted: {}, builderVerbs: [], resetAt: 0, level: null, talkAdjust: 0, texts: [], grammar: {}, weekTests: {}, books: [], examples: {}, rest: {} };
}
function loadState(lang) {
  let s = load(stateKey(lang), null);
  if (!s) {
    s = emptyState();
    s.islands = starterIslands(lang);
    save(stateKey(lang), s);
    return s;
  }
  s = Object.assign(emptyState(), s);
  // Alte Version: Vorlagen-Inseln hatten zufällige IDs -> auf feste IDs umstellen
  starterIslands(lang).forEach((st, i) => {
    const isl = s.islands[i];
    if (!isl || isl.id === st.id || isl.title !== st.title || s.islands.some(x => x.id === st.id)) return;
    isl.id = st.id;
    isl.sentences.forEach((sen, j) => {
      const ref = st.sentences[j];
      if (!ref || sen.t !== ref.t || sen.id === ref.id) return;
      if (s.srs[sen.id]) { s.srs[ref.id] = s.srs[sen.id]; delete s.srs[sen.id]; }
      sen.id = ref.id;
    });
  });
  return s;
}
let state = loadState(settings.lang);
function persist() { save(stateKey(settings.lang), state); }

function dayLog() {
  const k = today();
  if (!state.log[k]) state.log[k] = { sec: {}, newWords: 0, newSent: 0, reviews: 0, extraNew: 0 };
  return state.log[k];
}
function minutesToday(step) {
  const l = state.log[today()];
  if (!l) return 0;
  const sec = step ? (l.sec[step] || 0) : Object.values(l.sec).reduce((a, b) => a + b, 0);
  return Math.floor(sec / 60);
}
function dayMinutes(day) {
  const l = state.log[day];
  return l ? Object.values(l.sec || {}).reduce((a, b) => a + b, 0) / 60 : 0;
}
function weekStart(day) { return day - ((new Date(day * 86400000).getUTCDay() + 6) % 7); } // Montag
// Serie mit Jokern: bis zu 2 verpasste Tage pro Woche (Mo–So) halten die Serie, zählen aber nicht mit.
const JOKERS_PER_WEEK = 2;
function streakInfo() {
  let d = today();
  if (dayMinutes(d) < goalMin()) d--; // heute zählt erst, wenn das Ziel erreicht ist
  let n = 0;
  const used = {};
  for (let k = 0; k < 400; k++, d--) {
    if (dayMinutes(d) >= goalMin()) { n++; continue; }
    const w = weekStart(d);
    if (n > 0 && (used[w] || 0) < JOKERS_PER_WEEK) { used[w] = (used[w] || 0) + 1; continue; }
    break;
  }
  const thisWeek = weekStart(today());
  return { days: n, jokersLeft: JOKERS_PER_WEEK - (used[thisWeek] || 0) };
}
function streak() { return streakInfo().days; }

// ---------- Punkte, Ränge, Abzeichen ----------
// Punkte: fürs Abrufen, Sprechen und Üben (+1 je Lernminute, +20 für erreichtes Tagesziel)
function addXP(n) {
  const l = dayLog();
  l.xp = (l.xp || 0) + n;
  checkBadges();
}
function dayXP(day) {
  const l = state.log[day];
  if (!l) return 0;
  const mins = Math.floor(dayMinutes(day));
  return (l.xp || 0) + mins + (mins >= goalMin() ? 20 : 0);
}
function totalXP() { return Object.keys(state.log).reduce((a, d) => a + dayXP(Number(d)), 0); }
const RANKS = [
  { min: 0, name: '🌱 Neuling' }, { min: 200, name: '🧭 Entdecker' }, { min: 600, name: '📘 Lernende(r)' },
  { min: 1500, name: '🗣️ Sprecher(in)' }, { min: 3000, name: '🎭 Erzähler(in)' }, { min: 6000, name: '🏆 Profi' },
  { min: 10000, name: '👑 Meister(in)' },
];
function rankOf(xp) {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1].min) i++;
  return { cur: RANKS[i], next: RANKS[i + 1] || null };
}
function sumLog(key) { return Object.values(state.log).reduce((a, l) => a + (l[key] || 0), 0); }
function sumSec(key) { return Object.values(state.log).reduce((a, l) => a + ((l.sec || {})[key] || 0), 0); }
const BADGES = [
  { id: 'w10', icon: '🌱', name: 'Erste Wörter', desc: '10 Wörter im Training', ok: () => Object.keys(state.srs).filter(isWordId).length >= 10 },
  { id: 'w100', icon: '📗', name: '100 Wörter', desc: '100 Wörter im Training', ok: () => Object.keys(state.srs).filter(isWordId).length >= 100 },
  { id: 'w500', icon: '📚', name: '500 Wörter', desc: '500 Wörter im Training', ok: () => Object.keys(state.srs).filter(isWordId).length >= 500 },
  { id: 'w1000', icon: '🏛️', name: '1000 Wörter', desc: '1000 Wörter im Training', ok: () => Object.keys(state.srs).filter(isWordId).length >= 1000 },
  { id: 's20', icon: '💬', name: '20 Sätze', desc: '20 Sätze im Training', ok: () => Object.keys(state.srs).filter(id => id.startsWith('s:')).length >= 20 },
  { id: 's100', icon: '🗨️', name: '100 Sätze', desc: '100 Sätze im Training', ok: () => Object.keys(state.srs).filter(id => id.startsWith('s:')).length >= 100 },
  { id: 'goal', icon: '🎯', name: 'Tagesziel', desc: 'Einmal das Tagesziel geschafft', ok: () => Object.keys(state.log).some(d => dayMinutes(Number(d)) >= goalMin()) },
  { id: 'streak7', icon: '🔥', name: '7 Tage', desc: '7 Tage Serie', ok: () => streakInfo().days >= 7 },
  { id: 'streak30', icon: '☄️', name: '30 Tage', desc: '30 Tage Serie', ok: () => streakInfo().days >= 30 },
  { id: 'talk1', icon: '🎙️', name: 'Erstes Gespräch', desc: 'Ein Gespräch mit Auswertung beendet', ok: () => sumLog('talks') >= 1 },
  { id: 'talk10', icon: '🤝', name: '10 Gespräche', desc: '10 Gespräche beendet', ok: () => sumLog('talks') >= 10 },
  { id: 'shadow60', icon: '🗣️', name: 'Schattenläufer', desc: '60 Minuten Shadowing', ok: () => sumSec('shadow') >= 3600 },
  { id: 'listen120', icon: '🎧', name: 'Gute Ohren', desc: '2 Stunden Hören', ok: () => sumSec('listen') >= 7200 },
  { id: 'drill50', icon: '🧱', name: 'Baumeister', desc: '50 Sätze im Drill gebildet', ok: () => sumLog('drill') >= 50 },
  { id: 'test', icon: '📈', name: 'Eingestuft', desc: 'Einstufungstest gemacht', ok: () => !!state.level },
  { id: 'text', icon: '📄', name: 'Textforscher', desc: 'Einen eigenen Text übersetzt', ok: () => (state.texts || []).some(t => t.lines.length && t.lines.every(l => l.de)) },
];
let badgeCheckAt = 0;
function checkBadges(force) {
  if (!force && Date.now() - badgeCheckAt < 3000) return; // nicht bei jedem Klick alles zählen
  badgeCheckAt = Date.now();
  state.badges = state.badges || {};
  const fresh = BADGES.filter(b => !state.badges[b.id] && b.ok());
  fresh.forEach(b => { state.badges[b.id] = Date.now(); });
  if (fresh.length) { persist(); toast(`🏅 Neues Abzeichen: ${fresh.map(b => b.icon + ' ' + b.name).join(', ')}`); }
}

// Wochenwerte (Mo–So) für Rückblick und Teilen
function weekStats(start) {
  const out = { minutes: 0, days: 0, xp: 0, newWords: 0, reviews: 0, wok: 0, wfail: 0, talks: 0, newSent: 0, missionDone: 0 };
  for (let d = start; d < start + 7 && d <= today(); d++) {
    const l = state.log[d];
    if (!l) continue;
    const m = dayMinutes(d);
    out.minutes += m;
    if (m >= 1) out.days++;
    out.xp += dayXP(d);
    ['newWords', 'reviews', 'wok', 'wfail', 'talks', 'newSent', 'missionDone'].forEach(k => { out[k] += l[k] || 0; });
  }
  out.acc = out.wok + out.wfail ? Math.round(out.wok / (out.wok + out.wfail) * 100) : null;
  return out;
}
function fmtMin(m) { m = Math.round(m); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; }
function fmtDay(day) { return new Date(day * 86400000).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' }); }

// Jugend-Modus: Vorlage-Inseln für Jugendliche in beiden Sprachen ergänzen (feste IDs → kein Doppeln im Sync)
function ensureTeenIslands() {
  let added = 0;
  Object.keys(LANGS).forEach(lang => {
    const st = lang === settings.lang ? state : loadState(lang);
    window.TEEN.islands[lang].forEach((isl, i) => {
      const id = `teen-${lang}-${i}`;
      if (st.islands.some(x => x.id === id) || (st.deleted && st.deleted[id])) return;
      st.islands.push({ id, title: isl.title, ts: Date.now(), sentences: parseLines(isl.sentences).map(([t, d], j) => ({ id: `s:teen-${lang}-${i}-${j}`, t, d, ts: Date.now() })) });
      added++;
    });
    if (lang === settings.lang) persist(); else save(stateKey(lang), st);
  });
  return added;
}

// ---------- Inhalte ----------
function allWords() {
  return starterWords(settings.lang).concat(state.words).map(w => {
    const o = state.overrides[w.id];
    return o ? Object.assign({}, w, { t: o.t || w.t, d: o.d || w.d, fixed: true }) : w;
  });
}
function markDeleted(id) { state.deleted[id] = Date.now(); }
function setNote(id, text) {
  if ((state.notes[id] || '') === text) return;
  if (text) state.notes[id] = text; else delete state.notes[id];
  state.noteTs[id] = Date.now();
}
// Übersetzung eines Worts korrigieren (auch mitgelieferte Wörter)
function correctWord(id, done) {
  const w = wordById(id);
  if (!w) return;
  const t = prompt(LANGS[settings.lang].name + ':', w.t);
  if (t === null) return;
  const d = prompt('Deutsch:', w.d);
  if (d === null) return;
  if (id.startsWith('u:')) {
    const own = state.words.find(x => x.id === id);
    own.t = t.trim() || own.t; own.d = d.trim() || own.d; own.ts = Date.now();
  } else {
    state.overrides[id] = { t: t.trim(), d: d.trim(), ts: Date.now() };
  }
  persist();
  toast('Korrigiert');
  done && done();
}
function wordById(id) { return allWords().find(w => w.id === id); }
function allSentences() {
  const out = [];
  state.islands.forEach(isl => isl.sentences.forEach(s => out.push(Object.assign({ island: isl.id }, s))));
  return out;
}
function isWordId(id) { return id.startsWith('w:') || id.startsWith('u:'); }
function dueIds(filter) {
  const t = today();
  const rest = restingIds();
  return Object.keys(state.srs)
    .filter(id => filter(id) && state.srs[id].due <= t && !rest.has(id.replace(/^r:/, '')))
    .sort((a, b) => state.srs[a].due - state.srs[b].due);
}

// ---------- Niveau ----------
const STAGES = [
  { id: 'A0', min: 0, text: 'Einstieg – erste Wörter und feste Sätze' },
  { id: 'A1', min: 100, text: 'Einfache Sätze über dich und den Alltag' },
  { id: 'A2', min: 500, text: 'Alltagsgespräche zu vertrauten Themen' },
  { id: 'B1', min: 1000, text: 'Du kommst in den meisten Alltagssituationen zurecht' },
  { id: 'B2', min: 2000, text: 'Fließende Gespräche zu vielen Themen' },
];
// „Sichere“ Wörter: mehrfach richtig abgerufen oder im Test als bekannt bestätigt
function secureWordCount() {
  return Object.entries(state.srs).filter(([id, c]) => isWordId(id) && c.iv >= 3).length;
}
function accuracy(days) {
  let ok = 0, fail = 0;
  for (let d = today() - days + 1; d <= today(); d++) {
    const l = state.log[d];
    if (l) { ok += l.wok || 0; fail += l.wfail || 0; }
  }
  return { ok, fail, total: ok + fail, rate: ok + fail ? ok / (ok + fail) : null };
}
function levelInfo() {
  const words = secureWordCount();
  let i = 0;
  while (i + 1 < STAGES.length && words >= STAGES[i + 1].min) i++;
  const next = STAGES[i + 1];
  return {
    stage: STAGES[i], idx: i, words, next,
    progress: next ? (words - STAGES[i].min) / (next.min - STAGES[i].min) : 1,
    acc: accuracy(7),
  };
}
// Neue Wörter pro Tag an die Trefferquote und den Rückstand anpassen
function newWordTempo() {
  const base = settings.newWords;
  if (!settings.autoTempo) return { n: base, reason: '' };
  const acc = accuracy(7);
  const backlog = dueIds(isWordId).length;
  let f = 1, reason = '';
  if (backlog > 150) { f = 0.5; reason = `${backlog} Wörter sind fällig – erst wiederholen`; }
  else if (acc.total >= 30 && acc.rate < 0.6) { f = 0.5; reason = `Trefferquote ${Math.round(acc.rate * 100)} % in 7 Tagen`; }
  else if (acc.total >= 30 && acc.rate < 0.75) { f = 0.75; reason = `Trefferquote ${Math.round(acc.rate * 100)} % in 7 Tagen`; }
  else if (acc.total >= 30 && acc.rate > 0.9 && backlog < 20) { f = 1.3; reason = `Trefferquote ${Math.round(acc.rate * 100)} % – du schaffst mehr`; }
  return { n: Math.max(5, Math.min(80, Math.round(base * f))), reason };
}

// Ältere Karten ohne Gut-Serie: Abstand ≥ 3 Tage heißt mindestens zweimal an verschiedenen Tagen gewusst (Schätzung)
function goodStreak(c) { return c.ok !== undefined ? c.ok : c.iv >= 3 ? 2 : 0; }
// Wiederholungsplanung nach SM-2 (Intervalle in Tagen), ohne Seiteneffekte – auch für die Vorschau unter den Knöpfen.
function nextCard(c0, r, t, fuzz) {
  const c = Object.assign({ iv: 0, ef: 2.5, reps: 0, lapses: 0, due: t }, c0);
  // Gut-Serie: „Gut“/„Leicht“ hintereinander, höchstens eins pro Tag (ok, Tag okd); „Nochmal“/„Schwer“ setzt auf 0
  c.ok = goodStreak(c);
  if (r >= 2) { if (c.okd !== t) { c.ok++; c.okd = t; } } else { c.ok = 0; delete c.okd; }
  if (r === 0) { c.iv = 0; c.ef = Math.max(1.3, c.ef - 0.2); c.lapses++; c.due = t; return c; }
  // Zu spät, aber noch gewusst: die tatsächliche Pause zählt mit (Gut halb, Leicht ganz)
  const late = c.iv >= 3 ? Math.max(0, t - c.due) : 0;
  if (r === 1) { c.iv = Math.max(1, Math.round(c.iv * 1.2)); c.ef = Math.max(1.3, c.ef - 0.15); }
  else if (r === 2) c.iv = c.iv < 1 ? 1 : c.iv < 3 ? 3 : Math.round((c.iv + late / 2) * c.ef);
  else { c.iv = c.iv < 1 ? 3 : Math.round((Math.max(c.iv, 3) + late) * c.ef * 1.3); c.ef += 0.15; }
  // ±10 % Streuung, damit nicht alle Karten einer Runde am selben Tag wiederkommen
  if (fuzz && c.iv >= 3) c.iv = Math.max(3, Math.round(c.iv * (0.9 + Math.random() * 0.2)));
  c.reps++; c.due = t + c.iv;
  return c;
}
function logReview(id, r, isNew) {
  const l = dayLog();
  l.reviews++;
  if (isWordId(id)) { if (r === 0) l.wfail = (l.wfail || 0) + 1; else l.wok = (l.wok || 0) + 1; }
  if (isNew && id.startsWith('s:')) l.newSent++;
  // Punkte fürs Abrufen – gleich für jede Bewertung, damit sich ehrliches „Nochmal“ nicht rächt
  addXP(isWordId(id) || id.startsWith('r:') ? 2 : 3);
}
function grade(id, r) {
  const isNew = !state.srs[id];
  const wasSecure = !isNew && state.srs[id].iv >= 3;
  const c = nextCard(state.srs[id], r, today(), true);
  c.ts = Date.now();
  if (!driveRun) c.seen = today(); // heute normal geübt → Auto-Modus fragt es heute nicht nochmal
  else if (state.srs[id] && state.srs[id].seen) c.seen = state.srs[id].seen;
  state.srs[id] = c;
  if (isWordId(id) && !wasSecure && c.iv >= 3) { const l = dayLog(); l.secured = (l.secured || 0) + 1; }
  logReview(id, r, isNew);
  persist();
}
// Lernschritte: Neue Karten kommen in der Runde nach LEARN_GAP anderen Karten wieder, bis sie zweimal
// gewusst wurden (vergessene: einmal) – erst dann gilt der Abstand in Tagen. „Leicht“ überspringt das.
const LEARN_GAP = 4;
function learnSteps() {
  const need = {};
  const step = (id, r) => { // Schritt ohne neuen Abstand: Karte bleibt heute fällig
    const isNew = !state.srs[id];
    if (isNew) state.srs[id] = { iv: 0, ef: 2.5, reps: 0, lapses: 0, due: today(), ts: Date.now() };
    if (!driveRun) state.srs[id] = Object.assign({}, state.srs[id], { seen: today(), ts: Date.now() });
    logReview(id, r, isNew);
    persist();
    return true;
  };
  const days = n => n < 1 ? 'gleich' : n < 3 ? `${n} T` : n < 60 ? `~${n} T` : `~${Math.round(n / 30)} Mon`;
  return {
    begin(id) { const c = state.srs[id]; if (!(id in need) && (!c || c.iv === 0)) need[id] = c && c.reps > 0 ? 1 : 2; },
    // Vorschau: wann kommt die Karte bei Nochmal/Schwer/Gut/Leicht wieder?
    labels(id) {
      const c = state.srs[id], t = today(), iv = r => days(nextCard(c, r, t).iv);
      if (id in need) return ['gleich', 'gleich', need[id] > 1 ? 'gleich' : iv(2), iv(3)];
      return ['gleich', iv(1), iv(2), iv(3)];
    },
    // true = Karte kommt in dieser Runde wieder
    rate(id, r) {
      if (!(id in need)) {
        grade(id, r);
        if (r === 0) { need[id] = 1; return true; }
        return false;
      }
      if (r === 0) { grade(id, 0); need[id] = state.srs[id].reps > 0 ? 1 : 2; return true; }
      if (r === 3) { delete need[id]; grade(id, 3); return false; }
      if (r === 1) return step(id, r); // Schwer: Schritt wiederholen
      if (--need[id] > 0) return step(id, r);
      delete need[id];
      grade(id, r);
      return false;
    },
  };
}
function rateButtons(lb) {
  return `<div class="rate">
          <button class="btn again" data-r="0">Nochmal<small>${lb[0]}</small></button>
          <button class="btn hard" data-r="1">Schwer<small>${lb[1]}</small></button>
          <button class="btn good" data-r="2">Gut<small>${lb[2]}</small></button>
          <button class="btn easy" data-r="3">Leicht<small>${lb[3]}</small></button>
        </div>`;
}

// ---------- Zeitmessung ----------
let activeStep = null;
let lastInput = Date.now();
let listening = false;
['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true }));
let tick = 0;
setInterval(() => {
  if (!activeStep) return;
  const busy = listening || (!document.hidden && Date.now() - lastInput < IDLE_MS);
  if (!busy) return;
  const l = dayLog();
  l.sec[activeStep] = (l.sec[activeStep] || 0) + 1;
  if (++tick % 10 === 0) persist();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });

// ---------- Sprachausgabe ----------
let voices = [];
function refreshVoices() { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
if (window.speechSynthesis) {
  refreshVoices();
  speechSynthesis.onvoiceschanged = () => { refreshVoices(); if (location.hash.startsWith('#settings') || location.hash === '#home' || location.hash === '#listen/stories' || !location.hash) route(); };
}
function langCode(lang = settings.lang) { return lang === 'it' ? 'it-IT' : settings.enVariant; }
function voicesFor(prefix) { return voices.filter(v => v.lang.toLowerCase().replace('_', '-').startsWith(prefix)); }
function pickVoice(lang) {
  const chosen = voices.find(v => v.name === settings.voices[lang]);
  if (chosen) return chosen;
  const code = langCode(lang).toLowerCase();
  return voices.find(v => v.lang.toLowerCase().replace('_', '-') === code) || voicesFor(lang)[0] || null;
}
let currentUtterance = null; // Referenz halten, sonst feuert onend in Chrome manchmal nicht
// Jedes Vorlesen stoppen (Handy-Stimme und Google-Ton)
let speakSeq = 0;
function stopSpeech() { speakSeq++; if (window.speechSynthesis) speechSynthesis.cancel(); gttsStop(); bookStop(); }
function speak(text, opts = {}) {
  stopSpeech();
  // Klammerzusätze nicht vorlesen, „a / b“ als kurze Pause statt „Schrägstrich“
  const clean = text.replace(/\(.*?\)/g, '').replace(/\s*\/\s*/g, ', ').trim();
  // Rückmeldung 24.12.2026: Wörter und Sätze der Lernsprache mit Google-Stimme, wenn ein Schlüssel da ist
  if (gttsOn() && clean && !opts.voice && !opts.pitch) { speakGoogle(clean, opts, speakSeq); return; }
  speakDevice(clean, opts);
}
// Google-Ton abspielen; bei Fehler, ohne Netz (und nicht gespeichert) oder zu langsam: Handy-Stimme
const GTTS_WAIT_MS = 2500;
let gttsWarned = false;
// Eine feste Stimme für Wörter und Sätze (dieselbe wie der Erzähler der Geschichten)
async function gttsWordVoice() { const vs = await gttsVoices(); return vs.m.find(n => /Charon/.test(n)) || vs.m[0]; }
// Deutsch (Ansagen, Bedeutungen) seit 27.12.2026 auch mit Google – Rückmeldung Ricky: Handy-Stimme „monoton, genervt“.
// Chirp-3-HD-Stimme „Achird“ (bei Google als freundlich beschrieben), sonst „Sulafat“ (warm), sonst die erste männliche.
const GTTS_DE_PREF = ['Achird', 'Sulafat', 'Puck'];
async function gttsDeVoice() { const vs = await gttsVoices('de-DE'); const all = vs.m.concat(vs.f); return GTTS_DE_PREF.map(n => all.find(x => x.includes(n))).find(Boolean) || vs.m[0]; }
async function speakGoogle(text, opts, seq) {
  let finished = false;
  const done = () => { if (!finished) { finished = true; opts.onend && opts.onend(); } };
  const fallback = msg => {
    if (seq !== speakSeq) return done();
    if (msg && !gttsWarned) { gttsWarned = true; toast(msg + ' – ich nehme die Handy-Stimme.'); }
    speakDevice(text, opts);
  };
  let url;
  try {
    url = await Promise.race([(opts.lang === 'de' ? gttsDeVoice() : gttsWordVoice()).then(v => gttsClip(text, v)), wait(GTTS_WAIT_MS).then(() => null)]);
  } catch (e) { return fallback(e.message); }
  if (!url) return fallback(''); // zu langsam: diesmal Handy-Stimme, der Ton lädt im Hintergrund weiter und ist beim nächsten Mal da
  if (seq !== speakSeq) return done();
  const a = new Audio(url);
  gttsAudio = a;
  a.playbackRate = opts.rate || settings.rate || 1;
  let started = false;
  a.onplaying = () => { if (!started) { started = true; opts.onstart && opts.onstart(); } };
  a.onended = a.onpause = done; // pause = gestoppt (stopSpeech)
  a.onerror = () => { if (gttsAudio === a) gttsAudio = null; if (!started) fallback(''); else done(); };
  a.play().catch(() => { if (!started && !finished) { a.onerror = a.onpause = null; if (gttsAudio === a) gttsAudio = null; fallback(''); } });
  setTimeout(done, 8000 + text.length * 150); // Sicherheitsnetz wie bei der Handy-Stimme
}
function speakDevice(text, opts = {}) {
  if (!window.speechSynthesis || !text) { opts.onend && opts.onend(); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (opts.lang === 'de') {
    u.lang = 'de-DE';
    const v = voicesFor('de')[0];
    if (v) u.voice = v;
  } else if (opts.voice) {
    u.voice = opts.voice;
    u.lang = opts.voice.lang;
  } else {
    u.lang = langCode();
    const v = pickVoice(settings.lang);
    if (v) u.voice = v;
  }
  u.rate = opts.rate || settings.rate;
  if (opts.pitch) u.pitch = opts.pitch;
  let finished = false;
  const done = () => { if (!finished) { finished = true; opts.onend && opts.onend(); } };
  u.onend = done;
  u.onerror = e => { if (opts.onfail && !finished && !/^(canceled|interrupted)$/.test((e && e.error) || '')) { finished = true; opts.onfail(); } else done(); };
  if (opts.onstart) u.onstart = opts.onstart;
  if (opts.onboundary) u.onboundary = opts.onboundary;
  currentUtterance = u;
  speechSynthesis.speak(u);
  // Fallback, falls der Browser onend nicht meldet
  setTimeout(done, 4000 + text.length * 150 / u.rate);
}
function speakP(text, opts = {}) { return new Promise(res => speak(text, Object.assign({}, opts, { onend: res }))); }
function wait(ms) { return new Promise(res => setTimeout(res, ms)); }
// Einen Satz mehrmals hintereinander (settings.sentRep, 0 = endlos), dazwischen Zeit zum Nachsprechen
const SENT_REPS = [1, 3, 5, 0];
function sentRepSelect(id) {
  return `<label class="inline small" style="margin:0 0 8px">🔊 Einzelner Satz: <select id="${id}" style="width:auto;padding:4px 6px">${SENT_REPS.map(n => `<option value="${n}" ${n === settings.sentRep ? 'selected' : ''}>${n ? n + '× hintereinander' : 'endlos (bis Stopp)'}</option>`).join('')}</select></label>`;
}
async function repeatSentence(text, opts, token) {
  const n = settings.sentRep;
  for (let r = 0; (!n || r < n) && !token.stop; r++) {
    await speakP(text, opts);
    if (!token.stop && (!n || r < n - 1)) await wait(Math.min(6000, 1200 + text.length * 50));
  }
}

// ---------- Spracherkennung & Vergleich ----------
// Diktat ohne automatisches Ende: Pausen zum Nachdenken sind erlaubt. Die Browser-Erkennung
// beendet sich bei Stille oft selbst – dann wird sie neu gestartet, bis der Nutzer „Fertig“ tippt.
const DICTATION_MAX_MS = 180000;
function dictation(onUpdate, lang, maxMs) {
  let done = [];          // Text aus bereits beendeten Erkennungs-Sitzungen
  let parts = [];         // endgültige Teile der laufenden Sitzung
  let stopped = false, cancelled = false, rec = null, resolveFn, rejectFn;
  const promise = new Promise((res, rej) => { resolveFn = res; rejectFn = rej; });
  const text = (interim = '') => done.concat(parts, interim ? [interim] : []).join(' ').replace(/\s+/g, ' ').trim();
  const finish = () => resolveFn(cancelled ? '' : text());
  const start = () => {
    parts = [];
    rec = new SR();
    rec.lang = lang || langCode();
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = e => {
      // Aus allen Ergebnissen neu aufbauen; manche Android-Versionen liefern kumulative Ergebnisse doppelt
      const fin = [];
      let interim = '';
      for (let i = 0; i < e.results.length; i++) {
        const t = e.results[i][0].transcript.trim();
        if (!t) continue;
        if (e.results[i].isFinal) {
          const last = fin[fin.length - 1];
          if (last && t.toLowerCase().startsWith(last.toLowerCase())) fin[fin.length - 1] = t; else fin.push(t);
        } else interim += (interim ? ' ' : '') + t;
      }
      parts = fin;
      onUpdate && onUpdate(text(interim));
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { stopped = true; rejectFn(new Error('Mikrofon nicht erlaubt')); }
      else if (e.error === 'network') { stopped = true; rejectFn(new Error('Spracherkennung braucht Internet')); }
      // no-speech / aborted: einfach weitermachen (onend startet neu)
    };
    rec.onend = () => {
      done = done.concat(parts);
      parts = [];
      if (stopped) { finish(); return; }
      try { start(); } catch (err) { stopped = true; finish(); }
    };
    rec.start();
  };
  try { start(); } catch (err) { rejectFn(err); }
  const timer = setTimeout(() => ctl.stop(), maxMs || DICTATION_MAX_MS);
  const ctl = {
    done: promise,
    stop() { if (stopped) return; stopped = true; clearTimeout(timer); try { rec.stop(); } catch (err) { finish(); } },
    cancel() { cancelled = true; this.cancelledByUser = true; this.stop(); },
  };
  return ctl;
}
let activeDictation = null;
function cancelDictation() { if (activeDictation) { activeDictation.cancel(); activeDictation = null; } }
// Mikrofon-Knopf: 1. Tippen startet, 2. Tippen („✓ Fertig“) beendet und liefert den Text
function micToggle(btn, idleLabel, onText, onLive, lang) {
  btn.onclick = async () => {
    if (activeDictation && activeDictation.btn === btn) { activeDictation.stop(); return; }
    cancelDictation();
    stopSpeech();
    const d = dictation(onLive, lang);
    d.btn = btn;
    activeDictation = d;
    btn.textContent = '✓ Fertig';
    btn.classList.add('rec');
    let text = '';
    try { text = await d.done; } catch (e) { toast(e.message); }
    if (activeDictation === d) activeDictation = null;
    btn.textContent = idleLabel;
    btn.classList.remove('rec');
    if (!text) { if (!d.cancelledByUser) toast('Nichts erkannt'); return; }
    onText(text);
  };
}
// ---------- Eigene Fotos (nur auf diesem Gerät, IndexedDB) ----------
const photoDB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('sl-photos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('p');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const tx = db.transaction('p', mode);
      const req = fn(tx.objectStore('p'));
      tx.oncomplete = () => res(req ? req.result : undefined);
      tx.onerror = () => rej(tx.error);
    });
  };
  return {
    get: k => run('readonly', st => st.get(k)),
    put: (k, v) => run('readwrite', st => st.put(v, k)),
    del: k => run('readwrite', st => st.delete(k)),
  };
})();
function photoKey(id) { return settings.lang + '|' + id; }
// Emoji für konkrete Wörter (data/emoji.js), Schlüssel = deutsche Bedeutung → gilt für alle Sprachen; abschaltbar
function emojiKey(d) { return String(d || '').split(' / ')[0].replace(/\(.*?\)/g, '').trim().toLowerCase(); }
// Foto-Jagd: Wörter, die immer wieder vergessen werden, bekommen den Vorschlag, sie draußen zu fotografieren
const PHOTO_LAPSES = 2;
function problemWords() { return allWords().filter(w => isWordId(w.id) && (state.srs[w.id] || {}).lapses >= PHOTO_LAPSES); }
async function hasPhoto(id) { try { return !!(await photoDB.get(photoKey(id))); } catch (e) { return false; } }
async function photoHunt(max = 5) {
  const out = [];
  for (const w of problemWords().sort((a, b) => state.srs[b.id].lapses - state.srs[a.id].lapses)) {
    if (!(await hasPhoto(w.id))) out.push(w);
    if (out.length >= max) break;
  }
  return out;
}
function isConcrete(w) { return !!window.EMOJI_CONCRETE && window.EMOJI_CONCRETE.has(emojiKey(w.d)); }
function wordEmoji(id) {
  if (settings.emoji === false || !window.EMOJI || !id) return '';
  const w = wordById(id.replace(/^r:/, ''));
  return w ? window.EMOJI[emojiKey(w.d)] || '' : '';
}
// Foto verkleinern (max. 720 px) und als JPEG-Daten-URL speichern
function resizeImage(file, max = 720) {
  return new Promise((res, rej) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const f = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * f);
      c.height = Math.round(img.height * f);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Bild nicht lesbar')); };
    img.src = url;
  });
}
// Platzhalter <img data-photo="id"> mit gespeicherten Fotos füllen
async function fillPhotos(root) {
  for (const img of $$('img[data-photo]', root)) {
    try {
      const src = await photoDB.get(photoKey(img.dataset.photo));
      if (src) { img.src = src; img.hidden = false; }
      const del = $(`[data-photo-del="${CSS.escape(img.dataset.photo)}"]`, root);
      if (del) del.hidden = !src;
    } catch (e) { /* IndexedDB nicht verfügbar – ohne Foto weiter */ }
  }
}
function photoEditor(id, withImg = true) {
  return `<div class="photo-edit">
    ${withImg ? `<img data-photo="${esc(id)}" class="photo" hidden alt="">` : ''}
    <div class="row" style="justify-content:center">
      <label class="btn small" style="margin:0;color:var(--text);font-size:14px">📷 Foto<input type="file" accept="image/*" data-photo-in="${esc(id)}" hidden></label>
      <button class="btn small danger" data-photo-del="${esc(id)}" hidden>✕ Foto</button>
    </div>
  </div>`;
}
function bindPhotoEditors(root) {
  $$('[data-photo-in]', root).forEach(inp => {
    inp.onchange = async () => {
      const file = inp.files[0];
      if (!file) return;
      try {
        await photoDB.put(photoKey(inp.dataset.photoIn), await resizeImage(file));
        fillPhotos(root);
      } catch (e) { toast('Foto konnte nicht gespeichert werden: ' + e.message); }
    };
  });
  $$('[data-photo-del]', root).forEach(b => {
    b.onclick = async () => {
      await photoDB.del(photoKey(b.dataset.photoDel)).catch(() => {});
      const img = $(`img[data-photo="${CSS.escape(b.dataset.photoDel)}"]`, root);
      if (img) { img.hidden = true; img.removeAttribute('src'); }
      b.hidden = true;
    };
  });
  fillPhotos(root);
}

function normWords(s) {
  return s.toLowerCase().replace(/[’`]/g, "'").replace(/[.,!?;:¿¡"«»()…—–-]/g, ' ').split(/\s+/).filter(Boolean);
}
// Wortweiser Abgleich über die längste gemeinsame Teilfolge
// Zahlen ausschreiben (0–9999), ohne Claude – alte Karten haben oft nur Ziffern („40“)
function numberWords(n, lang) {
  if (!(n >= 0 && n < 10000)) return '';
  if (lang === 'it') {
    const u = 'zero uno due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove'.split(' ');
    const t = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];
    const lt100 = x => { if (x < 20) return u[x]; const d = t[Math.floor(x / 10)], r = x % 10; if (!r) return d; return (r === 1 || r === 8 ? d.slice(0, -1) : d) + (r === 3 ? 'tré' : u[r]); };
    const lt1000 = x => { const h = Math.floor(x / 100), r = x % 100; return (h ? (h > 1 ? u[h] : '') + 'cento' : '') + (r || !h ? lt100(r) : ''); };
    const k = Math.floor(n / 1000), r = n % 1000;
    return (k ? (k === 1 ? 'mille' : lt1000(k) + 'mila') : '') + (r || !k ? lt1000(r) : '');
  }
  if (lang === 'en') {
    const u = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
    const t = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    const lt100 = x => x < 20 ? u[x] : t[Math.floor(x / 10)] + (x % 10 ? '-' + u[x % 10] : '');
    const lt1000 = x => { const h = Math.floor(x / 100), r = x % 100; return h ? u[h] + ' hundred' + (r ? ' and ' + lt100(r) : '') : lt100(r); };
    const k = Math.floor(n / 1000), r = n % 1000;
    return k ? lt100(k) + ' thousand' + (r ? (r < 100 ? ' and ' : ' ') + lt1000(r) : '') : lt1000(r);
  }
  const u = 'null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn'.split(' ');
  const t = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
  const one = x => x === 1 ? 'ein' : u[x];
  const lt100 = x => x < 20 ? u[x] : (x % 10 ? one(x % 10) + 'und' : '') + t[Math.floor(x / 10)];
  const lt1000 = x => { const h = Math.floor(x / 100), r = x % 100; return (h ? one(h) + 'hundert' : '') + (r || !h ? lt100(r) : ''); };
  const k = Math.floor(n / 1000), r = n % 1000;
  return (k ? one(k) + 'tausend' : '') + (r || !k ? lt1000(r) : '');
}
// Ziffern im Satz (Zielsprache) ausschreiben: „Ho 40 anni“ → „Ho quaranta anni“. Nur Anzeige/Vorlesen, gespeichert bleibt das Original.
// Uhrzeiten, Kommazahlen, Daten (8:30, 3,5, 19.10.) und die 1 (un/una/uno je nach Wort) bleiben, wie sie sind.
function numText(t) {
  return (t || '').replace(/\d+/g, (m, i, str) => {
    const before = str[i - 1] || '', after = str[i + m.length] || '', after2 = str[i + m.length + 1] || '';
    if (m.length > 4 || m === '1' || /[\d.,:\/]/.test(before) && /\d/.test(str[i - 2] || '') || /[.,:\/]/.test(after) && /\d/.test(after2) || /\w/.test(before) || /[A-Za-zÀ-ÿ°%€$]/.test(after)) return m;
    return numberWords(Number(m), settings.lang) || m;
  });
}
// Karte, auf der nur eine Zahl steht: vorne/hinten ausgeschrieben, Ziffern in Klammern
function numberCard(it) {
  const m = /^\s*(\d{1,4})\s*$/.exec(it.t || '');
  if (!m) return it;
  const n = Number(m[1]);
  const de = /[a-zäöüß]/i.test(it.d || '') ? it.d : numberWords(n, 'de') + ` (${n})`;
  return Object.assign({}, it, { t: numberWords(n, settings.lang), d: /\d/.test(de) ? de : `${de} (${n})` });
}
function compareWords(target, attempt) {
  const T = numText(target).split(/\s+/).filter(Boolean);
  const Tn = T.map(w => normWords(w).join(' '));
  const A = normWords(numText(attempt));
  const dp = Array.from({ length: T.length + 1 }, () => new Array(A.length + 1).fill(0));
  for (let i = T.length - 1; i >= 0; i--) {
    for (let j = A.length - 1; j >= 0; j--) {
      dp[i][j] = Tn[i] === A[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const hit = new Array(T.length).fill(false);
  let i = 0, j = 0;
  while (i < T.length && j < A.length) {
    if (Tn[i] === A[j]) { hit[i] = true; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const counted = Tn.filter(Boolean).length || 1;
  const score = Math.round(100 * hit.filter(Boolean).length / counted);
  const html = T.map((w, k) => `<span class="${hit[k] ? 'word-ok' : 'word-miss'}">${esc(w)}</span>`).join(' ');
  return { html, score };
}

// ---------- UI-Helfer ----------
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}
function voiceNotice() {
  if (!window.speechSynthesis) return `<div class="notice warn">Dieser Browser unterstützt keine Sprachausgabe.</div>`;
  if (voices.length && !voicesFor(settings.lang).length) {
    return `<div class="notice warn">Auf diesem Gerät ist keine ${LANGS[settings.lang].name.toLowerCase()}e Stimme installiert.
      Android: Einstellungen → Text-in-Sprache-Ausgabe. iPhone: Einstellungen → Bedienungshilfen → Gesprochene Inhalte → Stimmen.</div>`;
  }
  return '';
}
// Sätze, die in der Satz-Abfrage noch nicht sitzen – schlechteste zuerst (für Hören & Shadowing).
// „Gut gekonnt“ = SENT_KNOWN-mal hintereinander „Gut“/„Leicht“ an verschiedenen Tagen → fällt raus, alte Fehler zählen dann nicht mehr.
// Kommt in der Satz-Abfrage wieder „Nochmal“/„Schwer“, ist der Satz wieder dabei.
const SENT_KNOWN = 2;
function sentenceWeakness(c) {
  return (c.lapses || 0) * 2 + Math.max(0, 2.5 - c.ef) * 6 + (c.iv < 3 ? 2 : c.iv < 7 ? 1 : 0) + (c.due <= today() ? 1 : 0);
}
function weakSentences() {
  return allSentences()
    .filter(s => state.srs[s.id])
    .map(s => ({ s, c: state.srs[s.id] }))
    .filter(x => x.c.iv < 21 && goodStreak(x.c) < SENT_KNOWN) // gut Gekonntes bleibt draußen
    .map(x => ({ s: x.s, w: sentenceWeakness(x.c) }))
    .filter(x => x.w > 0)
    .sort((a, b) => b.w - a.w)
    .map(x => x.s);
}
function islandSelect(id, selected, withAll, weakCount) {
  return `<select id="${id}">
    ${weakCount !== undefined ? `<option value="weak" ${selected === 'weak' ? 'selected' : ''}>⭐ Schwierige Sätze (${weakCount})</option>` : ''}
    ${withAll ? `<option value="all" ${selected === 'all' ? 'selected' : ''}>Alle Inseln</option>` : ''}
    ${state.islands.map(i => `<option value="${i.id}" ${i.id === selected ? 'selected' : ''}>${esc(i.title)} (${i.sentences.length})</option>`).join('')}
  </select>`;
}
let keyHandler = null;
document.addEventListener('keydown', e => { if (keyHandler) keyHandler(e); });

// ---------- Abfrage (Active Recall) ----------
// Zeigt die deutsche Seite, der Nutzer produziert die Antwort (sprechen/tippen/denken), deckt auf und bewertet.
// Häppchen: kleine Portionen mit Zwischenstand – lieber oft kurz als selten ein Berg
// Hochrechnung: „Wenn du jeden Tag so lernst wie heute …“. Tempo = sichere Wörter pro Tag (Schnitt 2 Wochen),
// skaliert mit dem heutigen Einsatz im Vergleich zum Schnitt (Abfragen, im groben Modus neue Wörter).
// Mehr Einsatz bringt nicht 1:1 mehr sichere Wörter – deshalb auf das 0,5- bis 1,5-Fache begrenzt.
// Motivation: immer ein NAHES Ziel zeigen (nächste Marke, notfalls die nächsten 25 Wörter); große Stufen nur,
// wenn sie höchstens NEAR_DAYS entfernt sind – „in mehr als einem Jahr“ bremst mehr, als es hilft (Rückmeldung 02.11.2026).
const NEAR_DAYS = 60, NEAR_STEP = 25, EXTRA_MIN = 10;
const clampF = x => Math.max(0.5, Math.min(1.5, x));
function nearGoal(sec, rate) {
  const marks = [...new Set(MILESTONES.concat(STAGES.map(x => x.min)))].sort((a, b) => a - b);
  let n = marks.find(x => x > sec), prev = marks.filter(x => x <= sec).pop() || 0;
  const far = () => !n || (rate > 0 && (n - sec) / rate > NEAR_DAYS);
  const step = k => { n = Math.floor(sec / k) * k + k; prev = n - k; };
  if (far()) step(NEAR_STEP);
  if (far()) step(10); // sehr langsames Tempo: lieber kleine Schritte als ferne Zahlen
  return { n, prev, left: n - sec, days: rate > 0 ? Math.ceil((n - sec) / rate) : null };
}
// Durchschnittliche Lernminuten pro Lerntag (2 Wochen) – für „Mit 10 Minuten mehr pro Tag …“
function avgMinutes() {
  let sum = 0, n = 0;
  for (let d = today() - 13; d <= today(); d++) { const m = dayMinutes(d); if (m >= 1) { sum += m; n++; } }
  return n ? sum / n : 0;
}
function projection() {
  const sec = secureWordCount(), tg = nextTarget(sec), tempo = secureTempo();
  if (!tempo || tempo.rate <= 0) return null;
  const t = today(), l = dayLog(), key = tempo.rough ? 'newWords' : 'reviews';
  let sum = 0;
  for (let d = t - 13; d <= t; d++) sum += (state.log[d] || {})[key] || 0;
  const avg = sum / 14, mine = l[key] || 0;
  const todayF = mine && avg ? clampF(mine / avg) : 1;
  const rate = tempo.rate * todayF;
  const near = nearGoal(sec, rate);
  const stageDays = Math.ceil((tg.n - sec) / rate);
  // Hebel: 10 Minuten mehr pro Tag (grobe Schätzung, gleiche Begrenzung)
  const am = avgMinutes();
  const faster = am ? Math.ceil(near.left / (tempo.rate * clampF(todayF * (am + EXTRA_MIN) / am))) : null;
  return { sec, tg, near, stageDays, saved: faster !== null && near.days - faster >= 1 ? near.days - faster : 0, rough: tempo.rough, fromToday: !!mine };
}
// Heute sicher gewordene Wörter als Steinchen – sichtbar, was der Tag gebracht hat
function todayStones() {
  const n = dayLog().secured || 0;
  if (!n) return '';
  return `<div class="stones" title="Heute sicher gewordene Wörter">${'🟢'.repeat(Math.min(n, 12))}${n > 12 ? ` <b>+${n - 12}</b>` : ''} <span class="small">heute ${n} ${n === 1 ? 'Wort' : 'Wörter'} sicher</span></div>`;
}
function nearBar(g) {
  const pct = Math.max(3, Math.min(100, (g.n - g.prev - g.left) / (g.n - g.prev) * 100));
  return `<div class="progress" style="margin:6px 0"><div style="width:${pct}%"></div></div>`;
}
function cheer() {
  const l = dayLog();
  const praise = ['Stark!', 'Sehr gut!', 'Weiter so!', 'Klasse!'][(l.bites || 0) % 4];
  const todayLine = `Heute bis jetzt: <b>${l.reviews}</b> Abfragen · <b>${l.newWords || 0}</b> neue Wörter${minutesToday() ? ` · ${minutesToday()} Min.` : ''}`;
  const pr = projection();
  if (!pr) {
    // Noch kein messbares Tempo (z. B. nur Wiederholungen): Wenn-dann-Rechnung mit dem Tagesziel neuer Wörter, auf das nahe Ziel
    const sec = secureWordCount(), n = newWordTempo().n, g = nearGoal(sec, n);
    return `<p class="small">💪 ${praise} ${todayLine}</p>${todayStones()}
      <p class="small">🎯 Nächstes Ziel: <b>${g.n} sichere Wörter</b> – noch ${g.left}.</p>${nearBar(g)}
      <p class="small">Mit ${n} neuen Wörtern pro Tag – wenn sie sitzen – ${g.days <= 1 ? '<b>schon morgen</b>' : `in ca. <b>${g.days} Tagen</b>`}.
      ${l.newWords ? '' : '<br>Heute ist noch kein neues Wort dabei – neue Wörter bringen dich zum nächsten Ziel.'}</p>`;
  }
  const g = pr.near, days = d => d <= 1 ? 'morgen' : `ca. ${d} Tagen`;
  return `<p class="small">💪 ${praise} ${todayLine}</p>${todayStones()}
    <p class="small" style="margin-bottom:0">🎯 Nächstes Ziel: <b>${g.n} sichere Wörter</b> – noch ${g.left}. ${pr.fromToday ? 'Wenn du jeden Tag so lernst wie heute' : 'Bei deinem Tempo'}: in <b>${days(g.days)}</b> (≈ ${fmtDate(today() + g.days)}).</p>
    ${nearBar(g)}
    ${pr.stageDays <= NEAR_DAYS && pr.tg.n !== g.n ? `<p class="small">Danach in Reichweite: <b>${pr.tg.label}</b> in ca. ${pr.stageDays} Tagen${pr.tg.text ? ` – <span class="muted">„${esc(pr.tg.text)}“</span>` : ''}</p>` : pr.tg.n === g.n && pr.tg.text ? `<p class="small muted">${pr.tg.label}: „${esc(pr.tg.text)}“</p>` : ''}
    ${pr.saved ? `<p class="small">⏱ Mit <b>${EXTRA_MIN} Minuten mehr pro Tag</b>: ${pr.saved} Tag${pr.saved > 1 ? 'e' : ''} früher.</p>` : ''}
    <p class="small muted">Grobe Hochrechnung aus deinen letzten 2 Wochen.</p>`;
}
// 70 % Wiederholung, 30 % neu: neue Karten gleichmäßig einstreuen (etwa jede 3.–4. Karte)
const NEW_SHARE = 0.3;
function mixNew(due, fresh) {
  const out = [];
  let i = 0, j = 0;
  while (i < due.length || j < fresh.length) {
    if (j < fresh.length && (i >= due.length || (j + 1) / (out.length + 1) <= NEW_SHARE)) out.push(fresh[j++]);
    else out.push(due[i++]);
  }
  return out;
}
// „⏭ Später“: Karte 3 Tage zurückstellen, ohne Bewertung (Abstand bleibt)
function postpone(id, days = 3) {
  const c = state.srs[id];
  if (c) { c.due = today() + days; c.ts = Date.now(); }
  const s = id.startsWith('s:') && findSentence(id);
  if (s) { s.later = today() + days; s.ts = Date.now(); }
  persist();
  return c || s ? `Kommt in ${days} Tagen wieder` : 'Heute nicht mehr';
}
function laterOk(s) { return !(s.later > today()); }
function newWordsLeft() { const l = dayLog(); return Math.max(0, newWordTempo().n + (l.extraNew || 0) - l.newWords); }
function biteCounter(size) {
  let n = 0, ok = 0, no = 1, xp0 = totalXP();
  return {
    head: isNew => `<div class="row between muted small"><span>Häppchen ${no} · Karte ${n + 1} von ${size}</span>${isNew ? '<span class="pill">neu</span>' : ''}</div>
      <div class="progress" style="margin:4px 0 10px"><div style="width:${n / size * 100}%"></div></div>`,
    rated(r) { n++; if (r > 0) ok++; return n >= size; },
    pause(root, left, quitHref, more) {
      const xp = totalXP() - xp0;
      const bites = Math.ceil(left / size);
      const dl = dayLog(); dl.bites = (dl.bites || 0) + 1; persist();
      root.innerHTML = `<div class="card flash"><div class="target">✓</div><p><b>Häppchen ${no} geschafft!</b></p>
          <p class="small">${ok} von ${n} gewusst · +${xp} Punkte</p>
          ${cheer()}
          <p class="muted small">${bites === 1 ? 'Noch 1 Häppchen' : `Noch ${bites} Häppchen`} in dieser Runde – oder später weiter. Pausen helfen dem Gedächtnis.</p></div>
        <div class="row"><a class="btn grow" href="${quitHref || '#home'}">Für jetzt reicht's</a><button class="btn primary grow" id="bite-more">Noch ein Häppchen</button></div>`;
      n = 0; ok = 0; no++; xp0 = totalXP();
      $('#bite-more', root).onclick = more;
      keyHandler = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); more(); } };
    },
  };
}
function recallSession(root, ids, cfg) {
  const queue = ids.slice();
  const steps = learnSteps();
  const bite = cfg.bite ? biteCounter(cfg.bite) : null;
  let done = 0;
  function show() {
    keyHandler = null;
    cancelDictation();
    if (!queue.length) {
      // Challenge: Runde aus einem Kapitel beendet (oder nichts zu üben) → Schritt „Üben“ erledigt
      if (cfg.pathCh && !cfg.pathCh.ch.drill && (done || !ids.length)) { cfg.pathCh.ch.drill = Date.now(); cfg.pathCh.book.ts = Date.now(); persist(); }
      root.innerHTML = `<div class="card flash"><div class="target">🎉</div>
        <p>${done ? `Fertig – ${done} Abfragen.` : cfg.emptyText}</p>${done && bite ? cheer() : ''}</div>${typeof cfg.doneExtra === 'function' ? cfg.doneExtra() : (cfg.doneExtra || '')}${done || cfg.pathCh ? (cfg.pathCh ? pathNextLink(cfg.pathCh.book, cfg.pathCh.ch) || `<a class="btn primary big" href="${cfg.quitHref}" style="display:block;margin-top:10px;text-align:center">‹ Zurück zu „${esc(cfg.pathCh.ch.title)}“</a>` : pathNextLink()) : ''}`;
      cfg.onDone && cfg.onDone(root);
      return;
    }
    const id = queue[0];
    // Vokabel, die die Satz-Hilfe in eine Satz-Runde eingeschoben hat
    const helpW = isWordId(id) && cfg.big !== 'target' && !cfg.rev;
    const big = helpW ? 'target' : cfg.big;
    const raw = helpW ? (w => w && { t: w.t, d: w.d, note: state.notes[id], isNew: !state.srs[id] })(wordById(id)) : cfg.get(id);
    if (!raw) { queue.shift(); show(); return; }
    const it = big === 'target' ? numberCard(raw) : Object.assign({}, raw, { t: numText(raw.t) });
    const cx = !helpW && cfg.ctx && cfg.ctx(id);
    steps.begin(id);
    const m = big === 'target' ? splitMeaning(it.d, id) : { de: it.d, ctx: it.why || '' }; // why: Lehrer-Erklärung (Sätze aus „Sprechen“)
    const emo = big === 'target' ? wordEmoji(id) : ''; // im Hören (rev) erst auf der Lösung, sonst verrät es die Antwort
    root.innerHTML = `
      ${bite ? bite.head(it.isNew) : `<div class="row between muted small"><span>${queue.length} übrig</span>${it.isNew ? '<span class="pill">neu</span>' : ''}</div>`}
      <div class="card flash">
        <img data-photo="${esc(id)}" class="photo" hidden alt="">
        ${!cfg.rev && emo ? `<div class="emoji-big" aria-hidden="true">${emo}</div>` : ''}
        ${cfg.rev ? `<div class="${big}">${esc(it.t)}</div><button class="btn small" id="q-say">🔊</button>` : `<div class="native">${esc(m.de)}</div>`}
        ${it.note ? `<button class="btn small" id="hint" style="margin-top:8px">💡 Eselsbrücke</button><div class="hint" id="hint-t" hidden>${esc(it.note)}</div>` : ''}
        ${cx ? `<button class="btn small" id="cx-b" style="margin-top:8px">📖 Satz zeigen</button><div class="small muted" id="cx-f" hidden style="margin-top:6px">${cx.front}</div>` : ''}
        <div id="answer" hidden>${cfg.rev ? `${emo ? `<div class="emoji-big" aria-hidden="true">${emo}</div>` : ''}<div class="native">${esc(m.de)}</div>` : `<div class="${big}">${esc(it.t)}</div>`}<div id="mx">${meaningExtra(m)}</div><div id="cmp" class="small"></div><div id="wordhelp"></div>${cx ? `<div style="margin-top:8px">${cx.back}</div>` : ''}</div>
      </div>
      ${cfg.rev ? '<p class="muted small">Laut sagen, was es auf Deutsch heißt → aufdecken.</p>' : ''}
      ${cfg.typing && !cfg.rev ? `<input type="text" id="typed" placeholder="Antwort tippen (optional)" autocomplete="off" autocapitalize="off" spellcheck="false">` : ''}
      <div class="row" id="pre" style="margin-top:8px">
        ${SR && !cfg.rev ? '<button class="btn" id="say">🎙 Sprechen</button>' : ''}
        ${cfg.later ? '<button class="btn" id="later" title="Diese Karte erst in 3 Tagen">⏭ Später</button>' : ''}
        <button class="btn primary grow" id="reveal">Aufdecken</button>
      </div>
      <div id="post" hidden class="stack">
        <div class="row"><button class="btn" id="cover" title="Lösung wieder verstecken, dann ohne Hilfe nochmal sagen">🙈 Zudecken</button><button class="btn grow" id="replay">🔊 Nochmal hören</button>${cfg.correct && !helpW ? '<button class="btn" id="fix">✎ Korrigieren</button>' : ''}${cfg.check && !helpW && talkCfg.key ? '<button class="btn" id="chk" title="Mit Claude prüfen (≈ 1–3 Cent)">🔍 Prüfen</button>' : ''}${cfg.split && talkCfg.key && canSplit(id) ? '<button class="btn" id="split" title="Langen Satz in Teile zerlegen (≈ 1–3 Cent)">✂️ Aufteilen</button>' : ''}</div>
        <div id="chk-out"></div>
        ${rateButtons(steps.labels(id))}
        <p class="muted small">Laut nachsprechen, dann ehrlich bewerten. Tasten 1–4 gehen auch. Zum Einprägen: 🙈 zudecken und ohne Lösung nochmal sagen.</p>
        <details class="card" id="memo" style="margin-top:4px">
          <summary><b>🧠 ${it.note ? 'Eselsbrücke & Foto bearbeiten' : 'Eselsbrücke & Foto hinzufügen'}</b></summary>
          <div class="row between" style="margin-top:8px"><span class="muted small">Welches Bild, welche Geschichte verbindet Klang und Bedeutung?</span>
            ${SR ? '<button class="btn small" id="memo-mic">🎙 Einsprechen</button>' : ''}</div>
          <textarea id="memo-t" placeholder="z. B. eine absurde Szene – je lustiger oder emotionaler, desto besser">${esc(it.note || '')}</textarea>
          ${photoEditor(id, false)}
        </details>
      </div>`;
    let said = '';
    let revealed = false;
    fillPhotos(root);
    // Eselsbrücke/Foto auch bei bekannten Karten anlegen oder ändern
    const memo = $('#memo-t', root);
    const saveMemo = () => { setNote(cfg.noteId ? cfg.noteId(id) : id, memo.value.trim()); it.note = memo.value.trim(); persist(); };
    memo.onchange = saveMemo;
    bindPhotoEditors(root);
    if ($('#memo-mic', root)) {
      let base = null;
      micToggle($('#memo-mic', root), '🎙 Einsprechen', text => {
        memo.value = ((base || '') + ' ' + text).trim();
        base = null;
        saveMemo();
        toast('Eselsbrücke gespeichert');
      }, live => { if (base === null) base = memo.value.trim(); memo.value = (base + ' ' + live).trim(); }, 'de-DE');
    }
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      $('#answer', root).hidden = false;
      $('#pre', root).hidden = true;
      $('#post', root).hidden = false;
      const typed = cfg.typing && !cfg.rev ? $('#typed', root).value.trim() : '';
      const attempt = said || typed;
      if (attempt) {
        const c = compareWords(it.t, attempt);
        $('#cmp', root).innerHTML = `<p>${said ? 'Gesagt' : 'Getippt'}: „${esc(attempt)}“</p><p>${c.html} <b>${c.score}%</b></p>`;
      }
      // Wörter des Satzes, die noch nicht sicher sitzen – damit man nicht an einem unbekannten Wort hängen bleibt
      const gl = !helpW && cfg.gloss && cfg.gloss(id);
      if (gl) $('#wordhelp', root).innerHTML = `<div class="muted small" style="margin-top:8px">Wort für Wort (geprüft)</div>${glossRow(gl, false)}`;
      else if (cfg.wordHelp && !helpW) {
        const ws = wordsInSentence(it.t).map(wid => wordById(wid)).filter(w => w && !(state.srs[w.id] && state.srs[w.id].iv >= 3));
        if (ws.length) $('#wordhelp', root).innerHTML = `<div class="wordhelp">${ws.map(w => `<span><b>${esc(w.t)}</b> – ${esc(w.d)}${state.srs[w.id] ? '' : ' <span class="pill">neu</span>'}</span>`).join('')}</div><div class="muted small">aus der Wortliste – im Satz kann ein Wort etwas anderes heißen${talkCfg.key ? ' (🔍 Prüfen)' : ''}</div>`;
      }
      if (!cfg.rev) speak(it.t);
      // Klemmt das Wort? Eigenes Foto vorschlagen (nur einmal pro Karte, nur ohne Foto)
      if (big === 'target' && isWordId(id) && (state.srs[id] || {}).lapses >= PHOTO_LAPSES && !$('#photo-tip', root)) hasPhoto(id).then(has => {
        if (has || !revealed || $('#photo-tip', root) || !$('#post', root)) return;
        $('#post', root).insertAdjacentHTML('afterbegin', `<div class="notice small" id="photo-tip">📷 Dieses Wort klemmt (${state.srs[id].lapses}× vergessen). Mach ein Foto davon, wenn du ${emo || 'es'} das nächste Mal siehst – ein eigenes Bild bleibt besser hängen. <button class="btn small" id="photo-go">Foto hinzufügen</button></div>`);
        $('#photo-go', root).onclick = () => { const d = $('#memo', root); d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
      });
    };
    // Lösung wieder verstecken: einprägen, zudecken, ohne Hilfe nochmal sagen, erneut aufdecken
    const cover = () => {
      if (!revealed) return;
      revealed = false;
      said = '';
      cancelDictation();
      stopSpeech();
      $('#answer', root).hidden = true;
      $('#post', root).hidden = true;
      $('#pre', root).hidden = false;
      $('#cmp', root).innerHTML = '';
      if ($('#typed', root)) $('#typed', root).value = '';
    };
    if (cfg.rev) { speak(it.t); $('#q-say', root).onclick = () => speak(it.t); }
    const rate = async r => {
      if (helpW) { if (it.isNew) dayLog().newWords++; } else cfg.onRate && cfg.onRate(id, r, it.isNew);
      const again = steps.rate(id, r);
      done++;
      queue.shift();
      if (again) queue.splice(Math.min(LEARN_GAP, queue.length), 0, id);
      // Satz klemmt: erst seine Wörter, beim nächsten Mal in Teile
      const h = r === 0 && id.startsWith('s:') && !cfg.rev ? sentenceHelp(id) : null;
      if (h) {
        keyHandler = null;
        $$('.rate .btn', root).forEach(x => { x.disabled = true; });
        applySentenceHelp(id, h, queue);
        toast(`Der Satz klemmt – erst ${h.ids.length === 1 ? 'ein Wort' : h.ids.length + ' Wörter'} daraus`);
      }
      if (bite && bite.rated(r) && queue.length) { keyHandler = null; bite.pause(root, new Set(queue).size, cfg.quitHref, show); return; }
      show();
    };
    const setMeaning = d => {
      const n = big === 'target' ? splitMeaning(d, id) : { de: d };
      $('.native', root).textContent = n.de;
      $('#mx', root).innerHTML = meaningExtra(n);
    };
    $('#reveal', root).onclick = reveal;
    $('#replay', root).onclick = () => speak(it.t);
    $('#cover', root).onclick = cover;
    if ($('#chk', root) && !helpW) $('#chk', root).onclick = () => cfg.check(id, $('#chk', root), $('#chk-out', root), n => {
      it.t = n.t; it.d = n.d;
      $('#answer .' + big, root).textContent = n.t;
      setMeaning(n.d);
    });
    // Teile kommen sofort dran, der ganze Satz danach
    if ($('#split', root)) $('#split', root).onclick = async () => {
      const parts = await splitSentenceUI(id, $('#split', root));
      if (!parts) return;
      queue.shift();
      parts.forEach(p => { const k = queue.indexOf(p); if (k >= 0) queue.splice(k, 1); });
      // Erst die Teile – der ganze Satz kommt in einer späteren Runde, wenn alle Teile gelernt sind
      queue.unshift(...parts);
      show();
    };
    if (cfg.correct && !helpW) $('#fix', root).onclick = () => cfg.correct(id, () => { const n = cfg.get(id); if (n) { it.t = n.t; it.d = n.d; $$('.flash .' + big, root).forEach(e => { e.textContent = n.t; }); setMeaning(n.d); } });
    $$('.rate .btn', root).forEach(b => { b.onclick = () => rate(Number(b.dataset.r)); });
    if ($('#hint', root)) $('#hint', root).onclick = () => { $('#hint-t', root).hidden = false; };
    if ($('#cx-b', root)) $('#cx-b', root).onclick = () => { $('#cx-f', root).hidden = false; $('#cx-b', root).hidden = true; };
    if ($('#say', root)) micToggle($('#say', root), '🎙 Sprechen', t => { said = t; reveal(); }, t => { if (cfg.typing) $('#typed', root).value = t; });
    if (cfg.typing && !cfg.rev) {
      $('#typed', root).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); reveal(); } });
    }
    keyHandler = e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); reveal(); }
      else if (revealed && ['1', '2', '3', '4'].includes(e.key)) rate(Number(e.key) - 1);
    };
    if ($('#later', root)) $('#later', root).onclick = () => {
      toast(cfg.later(id));
      for (let k = queue.length - 1; k >= 0; k--) if (queue[k] === id) queue.splice(k, 1);
      show();
    };
    // Neue Karte: erst ansehen und einprägen – abgefragt wird sie nach ein paar Karten (Lernschritte)
    if (cfg.introNew && it.isNew && !cfg.rev) {
      reveal();
      $('#post', root).insertAdjacentHTML('afterbegin', '<div class="notice small">🆕 Neu: anschauen, laut nachsprechen, Eselsbrücke ausdenken. Gleich kommt die Karte nochmal – dann aus dem Kopf.</div>');
    }
  }
  show();
}

// ---------- Ansichten ----------
const views = {};
views.locked = function (root) {
  root.innerHTML = `<h1>💬 Reden</h1><div class="card"><p>Gespräche mit Claude sind auf diesem Gerät gesperrt (Eltern-Sperre).</p>
    <p class="muted small">Freischalten unter Einstellungen → Eltern-Sperre, mit PIN.</p></div>`;
};

// ---------- 🏁 Geschichte als Challenge (24.12.2026, ersetzt „Deine Lernzeit heute“) ----------
// Rickys Wunsch: kein Tages- oder Minutenziel, sondern ein Spiel mit Ziel. Eine Geschichte hat ein festes Ende
// (STORY_GOAL Kapitel), jedes Kapitel vier Schritte nach Paul Nations „vier Stränge“: Lesen → Nacherzählen →
// Üben → 4-3-2. Anzeige: „Kapitel 2 von 5 · Schritt 3 von 4“. Tempo bestimmt Ricky selbst, nichts ist an Tage gebunden.
// Erledigt-Merker liegen am Kapitel: readTs, retell.fb/retell.ok, drill, retell.rounds.
const STORY_GOAL = 5;
const RETELL_MIN_WORDS = 15; // „3 kurze Sätze reichen“ – danach ist Nacherzählen geschafft, alles Weitere Bonus
// Video-Geschichten (book.video, eigener Thread) haben genau ihre Kapitel, nichts wird dazugeschrieben
function bookGoal(b) { return b.video ? Math.max(1, b.chapters.length) : b.goal || Math.max(STORY_GOAL, b.chapters.length + 1); }
const CH_STEPS = [
  { key: 'read', icon: '📖', title: 'Lesen', why: c => `„${c.title}“ lesen oder hören, dann 3 Fragen`, done: c => !!c.readTs, mode: '' },
  { key: 'speak', icon: '🗣', title: 'Nacherzählen', why: () => '3 kurze Sätze reichen – alles Weitere ist Bonus', done: c => !!(c.retell && (c.retell.fb || c.retell.ok)), mode: '~retell' },
  { key: 'cards', icon: '🃏', title: 'Üben', why: () => 'eine Wörter-Runde aus dem Kapitel (Sätze-Runde als Bonus)', done: c => !!c.drill, mode: '~cards' },
  { key: 'flow', icon: '⏱', title: 'Flüssig: 4-3-2', why: () => 'dasselbe Kapitel in 4, 3 und 2 Minuten erzählen', done: c => !!(c.retell && c.retell.rounds && c.retell.rounds.length), mode: '~flow' },
];
function chapterSteps(b, c) { return CH_STEPS.map(s => ({ key: s.key, icon: s.icon, title: s.title, why: s.why(c), done: s.done(c), href: `#read/${b.id}~${c.n}${s.mode}` })); }
function chapterDone(c) { return CH_STEPS.every(s => s.done(c)); }
// Wo steht die Geschichte? Aktuelles Kapitel = zuletzt gelesenes, solange dort noch Schritte offen sind, sonst das nächste ungelesene.
// Alte Kapitel mit offenen Schritten bremsen nicht (eigenes Tempo).
function storyState(b) {
  const goal = bookGoal(b);
  const read = b.chapters.filter(c => c.readTs);
  const lastRead = read[read.length - 1];
  const cur = lastRead && !chapterDone(lastRead) ? lastRead : b.chapters.find(c => !c.readTs && (!lastRead || c.n > lastRead.n)) || null;
  const finished = !cur && b.chapters.length >= goal;
  const n = cur ? cur.n : Math.min(goal, b.chapters.length + 1);
  const steps = cur ? chapterSteps(b, cur) : [];
  const stepsDone = steps.filter(s => s.done).length;
  const doneTotal = finished ? goal * 4 : (n - 1) * 4 + stepsDone;
  let next = steps.find(s => !s.done) || null;
  if (!next && !finished) next = { key: 'write', icon: '✍️', title: n === goal ? `Letztes Kapitel ${n} schreiben` : `Kapitel ${n} schreiben`, why: n === goal ? 'das Finale – die Geschichte bekommt ihr Ende' : 'Claude schreibt es, grob 10–20 Cent', href: `#read/${b.id}~new` };
  return { book: b, goal, cur, n, steps, stepsDone, finished, pct: Math.round(doneTotal / (goal * 4) * 100), next };
}
function activeBook() {
  // Zuletzt geöffnete Geschichte (pro Gerät), sonst die zuletzt geänderte
  // Häppchen-Reihen (book.bites) sind keine Geschichte im Wegweiser, sie haben ihre eigene Karte (bitesCard)
  const list = books().filter(x => !x.bites);
  return list.find(x => x.id === load('sl.readcur', '') && x.chapters.length) || list.slice().sort((x, y) => (y.ts || 0) - (x.ts || 0))[0] || null;
}
function learningPath() {
  const learnedWords = Object.keys(state.srs).filter(isWordId).length;
  if (!talkCfg.key || talkLocked() || (!learnedWords && !state.level)) return null;
  const b = activeBook();
  const plan = todayPlan();
  const cardStep = plan.steps.find(x => /^#(vocab|review|grammar|week)/.test(x.href));
  if (!b || !b.chapters.length) return { story: null, cardStep, next: { key: 'start', icon: '📖', title: 'Geschichte beginnen', why: 'eine Geschichte auf deinem Niveau, ' + STORY_GOAL + ' Kapitel', href: b ? `#read/${b.id}~new` : '#read' } };
  const st = storyState(b);
  return { story: st, cardStep, next: st.next };
}
function chapterDots(st) {
  return Array.from({ length: st.goal }, (_, i) => {
    const c = st.book.chapters[i];
    const cls = st.finished || (c && c.readTs && chapterDone(c)) || (st.cur && i + 1 < st.cur.n && c && c.readTs) ? 'done' : st.n === i + 1 ? 'on' : '';
    const label = cls === 'done' ? '✓' : i + 1 === st.goal ? (i + 1) + ' 🏆' : String(i + 1);
    return `<span class="chip ${cls === 'on' ? 'on' : ''}" data-ch="${i + 1}" style="min-width:32px;justify-content:center${cls === 'done' ? ';opacity:.6' : ''}">${label}</span>`;
  }).join('');
}
// „▶ Weiter“ am Ende eines Schritts: nächster offener Schritt dieses Kapitels; ist das Kapitel komplett: „Kapitel geschafft“.
// Altes Kapitel, das jemand nochmal übt, bleibt bei sich (keine Sprünge zum neuesten).
function pathNextLink(book, ch) {
  const p = learningPath();
  if (!p) return '';
  if (book && ch) {
    const open = chapterSteps(book, ch).find(s => !s.done);
    if (open) return `<a class="btn primary big" id="path-next" href="${open.href}" style="display:block;margin-top:10px;text-align:center">▶ Weiter: ${open.icon} ${esc(open.title)} <span class="small">(Schritt ${CH_STEPS.findIndex(s => s.key === open.key) + 1} von 4)</span></a>`;
    if (probeNeeded(ch) === 'post') return `<a class="btn primary big" id="path-next" href="#read/${book.id}~${ch.n}~probe" style="display:block;margin-top:10px;text-align:center">▶ Weiter: 👂 Hör-Probe nachher <span class="small">(1 Min. – wie viel verstehst du jetzt?)</span></a>`;
    const st = storyState(book);
    if (st.finished) return storyDoneCard(st);
    return `<div class="card" id="path-next" style="margin-top:10px"><b>🎉 Kapitel ${ch.n} von ${st.goal} geschafft!</b><p class="small" style="margin:4px 0 0">Alle vier Schritte erledigt. Weiter, wann du willst.</p>${st.next ? `<a class="btn primary big" href="${st.next.href}" style="display:block;margin-top:8px;text-align:center">▶ Weiter: ${st.next.icon} ${esc(st.next.title)}</a>` : ''}</div>`;
  }
  if (!p.next) return p.story && p.story.finished ? storyDoneCard(p.story) : '';
  return `<a class="btn primary big" id="path-next" href="${p.next.href}" style="display:block;margin-top:10px;text-align:center">▶ Weiter: ${p.next.icon} ${esc(p.next.title)}</a>`;
}
function storyDoneCard(st) {
  return `<div class="card" id="story-done" style="margin-top:10px;text-align:center"><div style="font-size:40px">🏆</div><b>Geschichte geschafft!</b>
    <p class="small" style="margin:4px 0 8px">„${esc(st.book.title || 'Geschichte')}“ – ${st.goal > 1 ? `alle ${st.goal} Kapitel` : 'alles'} gelesen, erzählt und geübt.</p>
    <a class="btn primary big" href="#read" style="display:block">➕ Neue Geschichte beginnen</a>
    ${st.book.video ? '' : `<button class="btn small" data-sequel="${st.book.id}" style="margin-top:8px">Fortsetzung mit denselben Personen (${STORY_GOAL} neue Kapitel)</button>`}</div>`;
}
// Fortsetzung: Ziel um STORY_GOAL Kapitel erhöhen (Knopf in storyDoneCard, überall per Delegation)
document.addEventListener('click', e => {
  const btn = e.target.closest && e.target.closest('[data-sequel]');
  if (!btn) return;
  const b = books().find(x => x.id === btn.dataset.sequel);
  if (!b) return;
  b.sequelFrom = b.chapters.length; b.goal = b.chapters.length + STORY_GOAL; b.ts = Date.now(); persist();
  location.hash = `#read/${b.id}~new`;
});
function pathCard(p) {
  const nx = p.next, st = p.story;
  if (!st) return `<div class="card plan" id="path"><b>🏁 Deine Geschichte</b>
    <p class="small" style="margin:4px 0 0">Eine Geschichte hat ${STORY_GOAL} Kapitel und ein richtiges Ende. Jedes Kapitel: lesen, nacherzählen, üben, 4-3-2. Dein Tempo.</p>
    <a class="btn primary big" id="path-go" href="${nx.href}" style="display:block;margin-top:10px;text-align:center">▶ ${esc(nx.title)}</a></div>`;
  if (st.finished) return `<div class="card plan" id="path"><div class="row between"><b>🏁 ${esc(st.book.title || 'Geschichte')}</b><a class="muted small" href="#read" id="path-books">📚 Geschichten</a></div>
    <div class="chips" style="margin:6px 0">${chapterDots(st)}</div>${storyDoneCard(st)}</div>`;
  return `<div class="card plan" id="path">
    <div class="row between"><b>🏁 ${esc(st.book.title || 'Deine Geschichte')}</b><span class="small"><b>Kapitel ${st.n} von ${st.goal}</b></span></div>
    <div class="chips" style="margin:6px 0">${chapterDots(st)}</div>
    <div class="progress" style="margin:4px 0 2px"><div style="width:${st.pct}%"></div></div>
    <p class="muted small" style="margin:0 0 6px">${st.pct} % der Geschichte${st.cur ? ` · Kapitel ${st.n}: Schritt ${Math.min(4, st.stepsDone + 1)} von 4` : ''}</p>
    ${st.steps.map((s, i) => `<a class="plan-step${s.done ? ' done' : ''}" href="${s.href}"><span class="num">${s.done ? '✓' : '①②③④'[i]}</span><span class="grow"><b>${s.icon} ${esc(s.title)}</b><span class="meta">${esc(s.why)}</span></span><span>›</span></a>`).join('')}
    ${nx ? `<a class="btn primary big" id="path-go" href="${nx.href}" style="display:block;margin-top:10px;text-align:center">▶ Weiter: ${nx.icon} ${esc(nx.title)}</a>${nx.key === 'write' ? `<p class="muted small" style="margin:4px 0 0">${esc(nx.why)}</p>` : ''}` : ''}
    ${(() => { const c = st.book.chapters.find(x => probeNeeded(x) === 'post'); return c ? `<a class="small" id="path-probe" href="#read/${st.book.id}~${c.n}~probe" style="display:block;margin-top:8px">👂 Kapitel ${c.n}: Hör-Probe nachher (1 Min.) – vorher ${probePct(c.probe.pre)} %</a>` : ''; })()}
    ${p.cardStep ? `<a class="small" id="path-due" href="${p.cardStep.href}" style="display:block;margin-top:8px">🃏 Nebenbei: ${esc(p.cardStep.title)} – ${esc(p.cardStep.why)}</a>` : ''}
    <a class="small" id="path-books" href="#read" style="display:block;margin-top:6px">📚 Andere Geschichte / neue Geschichte</a>
    <p class="muted small" style="margin:8px 0 0">Kein Tagesziel: mach so viel oder so wenig, wie du magst. Ein Kapitel ist geschafft, wenn alle vier Schritte erledigt sind. Nach Kapitel ${st.goal} ist die Geschichte zu Ende.</p>
  </div>`;
}

// ---------- 👂 Hör-Probe + 📈 Fortschritt (28.12.2026) ----------
// Ricky: „gefühlt geht nichts vorwärts … keine Referenz“. Messen, was man spürt: Wie viel verstehe ich beim Hören?
// Pro Kapitel PROBE_N Sätze nur hören und selbst einschätzen (2 = verstanden, 1 = halb, 0 = kaum):
// vorher (vor dem ersten Lesen, frischer Text = echtes Hörverstehen) und nachher (nach den vier Schritten).
// Gespeichert am Kapitel: ch.probe = { idx: [Satz-Nr.], pre: { ts, pts, max, r }, post: {…}, skip }.
// Dazu Sprechen: Wörter beim Nacherzählen (ch.retell.firstWords bzw. said) und bester 4-3-2-Durchgang. Kostenlos, ohne Claude.
const PROBE_N = 6;
function probeIdx(ch) {
  const all = ch.sentences.map((s, i) => i);
  const long = all.filter(i => (ch.sentences[i].t || '').split(/\s+/).length >= 3);
  return (long.length >= PROBE_N ? long : all).slice(0, PROBE_N);
}
function probePct(x) { return x && x.max ? Math.round(x.pts / x.max * 100) : null; }
// 'pre' = vor dem Lesen anbieten, 'post' = nach den vier Schritten, sonst null
function probeNeeded(ch) {
  const p = ch.probe || {};
  if (settings.probe !== false && !ch.readTs && !ch.opened && !p.pre && !p.skip && ch.sentences.length >= 2) return 'pre';
  if (p.pre && !p.post && chapterDone(ch)) return 'post';
  return null;
}
function countWords(t) { return (t || '').replace(/\[DE:[^\]]*\]/g, ' ').split(/\s+/).filter(w => /\p{L}/u.test(w)).length; }
function progressRows() {
  const rows = [];
  books().forEach(b => b.chapters.forEach(c => {
    const p = c.probe || {}, r = c.retell || {};
    const said = r.firstWords || (r.said ? countWords(r.said) : 0);
    const flow = Math.max(0, ...(r.rounds || []).map(x => x.words || 0));
    if (!p.pre && !p.post && !said && !flow) return;
    rows.push({ b, c, ts: (p.pre && p.pre.ts) || r.ts || c.readTs || c.ts || 0, pre: probePct(p.pre), post: probePct(p.post), said, flow });
  }));
  return rows.sort((x, y) => x.ts - y.ts);
}
function progressSummary(rows = progressRows()) {
  const pre = rows.filter(x => x.pre !== null), both = rows.filter(x => x.pre !== null && x.post !== null), sp = rows.filter(x => x.said);
  const lines = [];
  if (pre.length >= 2) lines.push(`👂 Verstehen beim ersten Hören: <b>${pre[0].pre} %</b> → <b>${pre[pre.length - 1].pre} %</b> <span class="muted">(${pre.length} Kapitel)</span>`);
  else if (pre.length) lines.push(`👂 Verstehen beim ersten Hören: <b>${pre[0].pre} %</b> <span class="muted">(ab dem nächsten Kapitel mit Vergleich)</span>`);
  if (both.length) { const x = both[both.length - 1]; lines.push(`📖 „${esc(x.c.title)}“: vorher <b>${x.pre} %</b> → nachher <b>${x.post} %</b>`); }
  if (sp.length >= 2) lines.push(`🗣 Nacherzählen: <b>${sp[0].said}</b> → <b>${sp[sp.length - 1].said}</b> Wörter`);
  else if (sp.length) lines.push(`🗣 Nacherzählen: <b>${sp[0].said}</b> Wörter`);
  const st = speakTestLine(); if (st) lines.unshift(st);
  return lines;
}
function progressHomeCard() {
  const lines = progressSummary();
  if (!lines.length && !learningPath()) return '';
  return `<a class="card" id="home-progress" href="#progress" style="display:block;text-decoration:none;color:var(--text)">
    <div class="row between"><b>📈 Dein Fortschritt</b><span class="muted small">Verlauf ›</span></div>
    ${lines.length ? lines.map(l => `<p class="small" style="margin:4px 0 0">${l}</p>`).join('') : '<p class="small" style="margin:4px 0 0">Noch keine Messung. Beim nächsten neuen Kapitel startet die 👂 Hör-Probe (1 Minute) – dann hast du deinen Startwert.</p>'}
  </a>`;
}
views.progress = function (root) {
  const rows = progressRows(), lines = progressSummary(rows);
  const bar = (v, cls) => v === null ? '' : `<div class="progress" style="margin:2px 0;height:8px"><div style="width:${v}%${cls ? ';opacity:.45' : ''}"></div></div>`;
  root.innerHTML = `<h1>📈 Dein Fortschritt</h1>
    <div class="card">${lines.length ? lines.map(l => `<p style="margin:4px 0">${l}</p>`).join('') : '<p>Noch keine Messung. Beim nächsten neuen Kapitel startet die 👂 Hör-Probe automatisch, vor dem Lesen. Nach den vier Schritten kommt sie nochmal.</p>'}</div>
    ${errCard()}
    ${rows.length ? `<div class="card"><b>Pro Kapitel</b>
      <ul class="list" style="margin-top:6px">${rows.map(x => `<li style="display:block"><div class="small"><b>${esc(x.c.title)}</b> <span class="muted">· ${esc(x.b.title || '')} · ${new Date(x.ts).toLocaleDateString('de-DE')}</span></div>
        ${x.pre !== null ? `<div class="small">👂 vorher ${x.pre} %${x.post !== null ? ` → nachher <b>${x.post} %</b>` : ''}</div>${bar(x.pre, true)}${bar(x.post)}` : ''}
        ${x.said || x.flow ? `<div class="small">${x.said ? `🗣 ${x.said} Wörter nacherzählt` : ''}${x.said && x.flow ? ' · ' : ''}${x.flow ? `⏱ 4-3-2: bis ${x.flow} Wörter` : ''}</div>` : ''}</li>`).join('')}</ul></div>` : ''}
    <div class="card"><p class="small" style="margin:0">Wichtig ist die Richtung über mehrere Kapitel, nicht ein einzelner Wert: Manche Kapitel sind schwerer als andere. Die Hör-Probe ist deine eigene Einschätzung – sei ehrlich, dann stimmt die Kurve.</p>
      <p class="small" style="margin:6px 0 0">Außerdem: ${secureWordCount()} Wörter sicher · <a href="#week">📅 Wochen-Check</a></p>
      <label class="small" style="display:block;margin-top:8px"><input type="checkbox" id="pg-probe" ${settings.probe === false ? '' : 'checked'}> 👂 Hör-Probe bei neuen Kapiteln anbieten</label></div>`;
  $('#pg-probe', root).onchange = e => { settings.probe = e.target.checked; saveSettings(); };
};
function probeView(root, book, ch) {
  const p = ch.probe = ch.probe || {};
  const which = p.pre ? 'post' : 'pre'; // „vorher“ nur einmal (danach kennt man den Text)
  if (!p.idx || !p.idx.length) p.idx = probeIdx(ch);
  const idx = p.idx.filter(i => ch.sentences[i]);
  const back = `#read/${book.id}~${ch.n}`;
  let i = 0, rated = null;
  const r = [];
  const play = () => speak(ch.sentences[idx[i]].t);
  function finish() {
    const pts = r.reduce((a, x) => a + x, 0);
    p[which] = { ts: Date.now(), pts, max: idx.length * 2, r };
    delete p.skip;
    addXP(3);
    persist();
    const pct = probePct(p[which]);
    const earlier = progressRows().filter(x => x.c !== ch && x.pre !== null).slice(-3);
    root.innerHTML = `<a href="${back}" class="small">‹ ${esc(ch.title)}</a>
      ${which === 'pre'
        ? `<div class="card flash" id="pb-result"><div class="target">${pct} %</div><p>So viel verstehst du beim ersten Hören.</p>
            ${earlier.length ? `<p class="small">Frühere Kapitel beim ersten Hören: ${earlier.map(x => x.pre + ' %').join(', ')}</p>` : '<p class="small">Das ist dein Startwert. Jedes neue Kapitel bekommt so eine Probe – so siehst du, ob es vorwärtsgeht.</p>'}
            <p class="small">Nach den vier Schritten kommen dieselben ${idx.length} Sätze nochmal.</p></div>
          <a class="btn primary big" id="pb-read" href="${back}" style="display:block;text-align:center">▶ Jetzt lesen</a>`
        : `<div class="card flash" id="pb-result"><div class="target">${probePct(p.pre)} % → ${pct} %</div><p>${pct > probePct(p.pre) ? `Vorher ${probePct(p.pre)} %, jetzt ${pct} %. Das hast du in diesem Kapitel dazugewonnen.` : 'Gleich geblieben – auch das ist eine ehrliche Messung. Wörter-Runde oder Mitsprechen helfen beim nächsten Mal.'}</p></div>
          ${pathNextLink(book, ch)}`}
      <a class="small" href="#progress" style="display:block;margin-top:10px">📈 Ganzer Verlauf</a>`;
  }
  function show() {
    if (i >= idx.length) { finish(); return; }
    const s = ch.sentences[idx[i]];
    root.innerHTML = `<div class="row between small"><a href="${back}">‹ ${esc(ch.title)}</a><span>${i + 1} / ${idx.length}</span></div>
      <h1 style="margin-bottom:4px">👂 Hör-Probe ${which === 'pre' ? 'vorher' : 'nachher'}</h1>
      <p class="muted small" style="margin:0 0 8px">Nur hören, kein Text. Wie viel verstehst du? Ehrlich sein – das ist deine Messlatte.</p>
      <div class="progress" style="margin:0 0 12px"><div style="width:${i / idx.length * 100}%"></div></div>
      <div class="card flash"><button class="btn big" id="pb-play">🔊 Nochmal hören</button>
        ${rated !== null ? `<div class="sentence" style="margin-top:10px">${esc(s.t)}</div><div class="native">${esc(s.de || s.d || '')}</div>` : ''}</div>
      ${rated === null ? `<div class="row rate" id="pb-rate">
        <button class="btn grow again" data-r="0">❌ Kaum</button>
        <button class="btn grow hard" data-r="1">〰️ Halb</button>
        <button class="btn grow good" data-r="2">✅ Verstanden</button></div>`
      : `<button class="btn primary big" id="pb-next" style="width:100%">${i + 1 < idx.length ? 'Weiter ›' : 'Ergebnis ›'}</button>`}`;
    $('#pb-play', root).onclick = play;
    if (rated === null) {
      $$('#pb-rate [data-r]', root).forEach(b => { b.onclick = () => { rated = Number(b.dataset.r); r.push(rated); show(); }; });
    } else $('#pb-next', root).onclick = () => { stopSpeech(); i++; rated = null; show(); if (i < idx.length) play(); };
  }
  show();
  play();
}
function probeIntro(root, book, ch) {
  root.innerHTML = `<div class="row between small"><a href="#read/${book.id}">‹ ${esc(book.title)}</a><a href="#progress">📈 Fortschritt</a></div>
    <h1 style="margin-bottom:4px">${esc(ch.title)}</h1>
    <div class="card plan" id="pb-intro"><b>👂 Erst nur hören (1 Minute)</b>
      <p class="small" style="margin:6px 0">Bevor du den Text siehst: ${probeIdx(ch).length} Sätze aus dem Kapitel anhören und sagen, wie viel du verstehst. Nach den vier Schritten kommt dieselbe Probe nochmal – so siehst du schwarz auf weiß, was das Kapitel gebracht hat.</p>
      <a class="btn primary big" id="pb-start" href="#read/${book.id}~${ch.n}~probe" style="display:block;text-align:center">▶ Hör-Probe starten</a>
      <button class="btn small" id="pb-skip" style="margin-top:8px">Diesmal überspringen, gleich lesen</button></div>`;
  $('#pb-skip', root).onclick = () => { ch.probe = Object.assign(ch.probe || {}, { skip: true }); persist(); readChapter(root, book, ch); };
}

// ---------- „Heute zuerst“: lerngerechte Empfehlung nach festen Regeln ----------
const REVIEW_CAP = 50; // Wort-Wiederholungen pro Tag – nach Pausen den Rückstand verteilen statt alles nachzuholen
function wordBudget() { const l = dayLog(); return Math.max(0, REVIEW_CAP - (l.wok || 0) - (l.wfail || 0)); }
function bitesText(n) { const b = Math.ceil(n / settings.bite); return b === 1 ? '1 Häppchen' : `${b} Häppchen`; }
function daysSince(key) {
  for (let d = today(); d >= today() - 60; d--) {
    const l = state.log[d];
    if (l && l.sec && (l.sec[key] || 0) >= 60) return today() - d;
  }
  return null; // in den letzten 60 Tagen nie (mind. 1 Min.)
}
function pauseDays() {
  for (let d = today() - 1; d >= today() - 60; d--) {
    const l = state.log[d];
    if (l && Object.values(l.sec || {}).reduce((a, b) => a + b, 0) >= 60) return today() - d - 1;
  }
  return null;
}
function sinceText(n) { return n === null ? 'länger nicht gemacht' : n === 1 ? 'seit gestern nicht gemacht' : `seit ${n} Tagen nicht gemacht`; }
function todayPlan() {
  const l = dayLog();
  const steps = [];
  const learnedWords = Object.keys(state.srs).filter(isWordId).length;
  if (!learnedWords && !state.level) {
    steps.push({ href: '#level/test', title: 'Einstufungstest (5 Min.)', why: 'damit die App weiß, was du schon kannst' });
    steps.push({ href: '#builder/modal', title: 'Satzbaukasten', why: 'erste eigene Sätze über dich' });
    steps.push({ href: '#vocab/new', title: 'Erste neue Wörter', why: 'die häufigsten Wörter zuerst' });
    return { steps, pause: null };
  }
  const dueW = dueIds(isWordId).length;
  const dueS = dueIds(id => id.startsWith('s:')).length;
  // Sprech-Schritte: welcher wurde am längsten nicht gemacht?
  const output = [
    { key: 'review', href: '#review', title: 'Sätze wiederholen', extra: dueS ? `${dueS} fällig` : '' },
    { key: 'shadow', href: '#shadow', title: 'Shadowing', extra: '' },
  ];
  if (talkCfg.key && !talkLocked()) output.push({ key: 'talk', href: '#talk', title: 'Gespräch führen', extra: '' });
  output.forEach(o => { o.days = daysSince(o.key); o.score = o.days === null ? 99 : o.days; });
  const neglected = output.filter(o => (l.sec[o.key] || 0) < 60).sort((a, b) => b.score - a.score)[0];
  const neglectedStep = neglected && neglected.score >= 2
    ? { href: neglected.href, title: neglected.title, why: [sinceText(neglected.days), neglected.extra].filter(Boolean).join(' · ') + ' – Sprechen ist dein Ziel' }
    : null;
  const todayW = Math.min(dueW, wordBudget());
  const newW = Math.min(newWordsLeft(), newWordPool().pool.length);
  const reviewStep = todayW + newW
    ? { href: '#vocab/recall', title: `Wörter: ${bitesText(todayW + newW)}`, why: `${newW ? `${newW} neue + ` : ''}${todayW} Wiederholungen gemischt (≈ 70 % festigen, 30 % neu) – je ${settings.bite} Karten` }
    : null;
  // Lange Vernachlässigtes (≥ 3 Tage) zuerst, sonst gilt: fällige Wiederholungen vor allem anderen
  if (neglectedStep && neglected.score >= 3) { steps.push(neglectedStep); if (reviewStep) steps.push(reviewStep); }
  else { if (reviewStep) steps.push(reviewStep); if (neglectedStep) steps.push(neglectedStep); }
  // Neue Wörter stecken in den gemischten Häppchen (70/30) – kein eigener Schritt mehr
  // Rückrichtung (hören → Deutsch) nur ohne großen Rückstand in der Hauptrichtung
  const hearN = hearQueue().length;
  if (hearN && dueW <= REVIEW_CAP) steps.push({ href: '#vocab/hear', title: `${hearN} Wörter verstehen`, why: 'hören → Bedeutung sagen' });
  // Lücken auffüllen, falls noch nichts empfohlen ist
  if (steps.length < 2 && dueS && !steps.some(x => x.href === '#review')) steps.push({ href: '#review', title: 'Sätze wiederholen', why: `${dueS} fällig` });
  if (steps.length < 2 && (l.sec.listen || 0) < 300) steps.push({ href: '#listen/words', title: 'Gelernte Wörter anhören', why: 'nebenbei, ohne Bildschirm' });
  // Wochen-Check ab Samstag, wenn diese Woche noch keiner gemacht wurde
  const wk = weekStart(today());
  if (steps.length < 3 && today() - wk >= 5 && !(state.weekTests || {})[wk] && learnedWords >= 20) steps.push({ href: '#week/test', title: 'Wochen-Check (≈ 5 Min.)', why: 'was sitzt nach dieser Woche?' });
  // Grammatik: alle paar Tage eine Regel, wenn noch Platz ist
  const ng = nextGrammar();
  if (steps.length < 3 && ng && learnedWords >= 30 && grammarDaysSince() >= 3 && (talkCfg.key || (grammarState()[ng.id] || {}).lesson)) steps.push({ href: '#grammar/' + ng.id, title: 'Grammatik: ' + ng.title, why: 'eine Regel, ca. 10 Minuten' });
  return { steps: steps.slice(0, 3), pause: pauseDays() };
}

// ---------- Tagesauftrag: jeden Tag eine kleine Aufgabe draußen im echten Leben ----------
// Im Log nur Zahlen (Sync nimmt pro Feld das Maximum): missionK = gewählte Art + 1, missionDone = 1.
// Inhalte werden pro Tag fest ausgelost (gleicher Tag → gleicher Auftrag), „🔄 Anderer Auftrag“ wechselt die Art.
const MISSIONS = ['spot', 'here', 'self', 'photo'];
const SELF_SITUATIONS = ['Beim Kochen', 'Beim Autofahren', 'Beim Zähneputzen', 'Auf dem Weg zur Arbeit', 'Beim Spazierengehen', 'Beim Aufräumen', 'Im Fitnessstudio'];
function seeded(seed) { let x = Math.abs(Math.floor(seed)) % 2147483646 + 1; return () => (x = x * 16807 % 2147483647) / 2147483647; }
function seededPick(arr, n, seed) {
  const r = seeded(seed), a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}
function missionData(kind, seed) {
  if (kind === 'spot') {
    // Dinge mit Bild, die schon sitzen (sonst wenigstens im Training) – draußen entdecken und laut sagen
    const withEmo = allWords().filter(w => state.srs[w.id] && wordEmoji(w.id) && isConcrete(w));
    const sure = withEmo.filter(w => state.srs[w.id].iv >= 3);
    const pool = sure.length >= 5 ? sure : withEmo;
    return pool.length >= 3 ? { words: seededPick(pool, 5, seed) } : null;
  }
  if (kind === 'here') {
    const isls = state.islands.filter(i => i.sentences.some(x => state.srs[x.id]));
    const withWhere = isls.filter(i => i.where);
    const pool = withWhere.length ? withWhere : isls;
    return pool.length ? { isl: seededPick(pool, 1, seed)[0] } : null;
  }
  if (kind === 'self') {
    const sits = allSentences().filter(x => !x.partOf && sentenceSits(state.srs[x.id]));
    return sits.length >= 3 ? { sents: seededPick(sits, 3, seed), when: seededPick(SELF_SITUATIONS, 1, seed + 1)[0] } : null;
  }
  if (kind === 'photo') {
    const pw = problemWords();
    return pw.length ? { words: seededPick(pw, 3, seed) } : null;
  }
  return null;
}
function missionOptions() {
  const t = today();
  return MISSIONS.map((k, i) => ({ k, i, d: missionData(k, t * 7 + i) })).filter(x => x.d);
}
function todayMission() {
  const l = dayLog(), avail = missionOptions();
  if (!avail.length) return null;
  let idx = l.missionK ? avail.findIndex(x => x.i === l.missionK - 1) : -1;
  if (idx < 0) idx = today() % avail.length;
  return Object.assign({ done: !!l.missionDone, others: avail.length > 1 }, avail[idx]);
}
function missionNext() {
  const l = dayLog(), avail = missionOptions(), cur = todayMission();
  if (!cur || avail.length < 2) return;
  const k = avail.findIndex(x => x.i === cur.i);
  l.missionK = avail[(k + 1) % avail.length].i + 1;
  persist();
}
function missionDone() {
  const l = dayLog();
  if (l.missionDone) return;
  l.missionDone = 1;
  addXP(5);
  persist();
}
// Erledigt sich von selbst, wenn man die passende Funktion nutzt (z. B. „📍 Ich bin hier“)
function missionCheck(kind) { const m = todayMission(); if (m && m.k === kind) missionDone(); }
function missionCard() {
  const m = todayMission();
  if (!m) return '';
  if (m.done) return `<div class="card mission done"><b>🌍 Tagesauftrag erledigt</b> <span class="muted small">– stark, genau so kommt die Sprache raus in den Alltag.</span></div>`;
  const wordChip = w => `<button class="chip" data-say="${esc(w.t)}">${wordEmoji(w.id) || '🔹'} <b>${esc(w.t)}</b> <span class="muted">${esc(splitMeaning(w.d, w.id).de)}</span></button>`;
  let head = '', body = '', act = '<button class="btn primary" id="ms-done">✅ Geschafft</button>';
  if (m.k === 'spot') {
    head = '🔎 Wörter-Jagd';
    body = `<p class="small">Entdecke diese Dinge heute im Alltag. Wenn du eins siehst: Wort laut sagen.</p><div class="chips">${m.d.words.map(wordChip).join('')}</div>`;
  } else if (m.k === 'here') {
    const i = m.d.isl;
    head = `📍 Ort-Auftrag: ${islandIcon(i)} ${esc(i.title)}`;
    body = `<p class="small">${i.where ? `Wenn du heute <b>${esc(i.where)}</b> bist` : 'Wenn du heute in dieser Situation bist'}: tipp dort auf „📍 Ich bin hier“ und sag die Sätze.${i.where ? '' : ` <a href="#islands/${i.id}">Ort eintragen</a>`}</p>`;
    act = `<a class="btn primary" href="#here/${i.id}">📍 Ich bin hier</a>`;
  } else if (m.k === 'self') {
    head = '🗣️ Selbstgespräch';
    body = `<p class="small"><b>${esc(m.d.when)}</b>: Erzähl dir auf ${LANGS[settings.lang].name}, was du gerade machst – mindestens 3 Sätze, gern holprig. Diese Sätze kannst du schon:</p>
      <ul class="list">${m.d.sents.map(x => `<li><button class="btn small" data-say="${esc(x.t)}">🔊</button><div class="grow"><div class="t">${esc(numText(x.t))}</div><div class="d">${esc(x.d)}</div></div></li>`).join('')}</ul>`;
  } else if (m.k === 'photo') {
    head = '📷 Foto-Jagd';
    body = `<p class="small">Diese Wörter klemmen. Fotografiere sie heute draußen – das Foto erscheint dann auf der Karte.</p>
      ${m.d.words.map(w => `<div class="row between" style="margin:6px 0">${wordChip(w)}<span class="ms-ph" data-ph="${esc(w.id)}"></span>${photoEditor(w.id, false)}</div>`).join('')}`;
  }
  return `<div class="card mission" id="mission">
    <div class="row between"><b>🌍 Tagesauftrag · ${head}</b></div>
    ${body}
    <div class="row" style="margin-top:8px">${act}${m.others ? '<button class="btn" id="ms-next">🔄 Anderer Auftrag</button>' : ''}</div>
  </div>`;
}
function bindMission(root) {
  const box = $('#mission', root);
  if (!box) return;
  const redraw = () => { box.outerHTML = missionCard(); bindMission(root); };
  $$('[data-say]', box).forEach(b => { b.onclick = () => speak(b.dataset.say); });
  if ($('#ms-done', box)) $('#ms-done', box).onclick = () => { missionDone(); toast('Tagesauftrag geschafft! +5 Punkte'); redraw(); };
  if ($('#ms-next', box)) $('#ms-next', box).onclick = () => { missionNext(); redraw(); };
  if ($('.ms-ph', box)) {
    bindPhotoEditors(box);
    // Foto-Jagd: erledigt, sobald alle Wörter ein Foto haben
    const check = async () => {
      let all = true;
      for (const el of $$('.ms-ph', box)) { const has = await hasPhoto(el.dataset.ph); el.textContent = has ? '✅' : ''; all = all && has; }
      if (all) { missionDone(); redraw(); }
    };
    $$('[data-photo-in]', box).forEach(inp => { const prev = inp.onchange; inp.onchange = async () => { await prev(); check(); }; });
    check();
  }
}

// ---------- Fortschritt: Etappenziel, Prognose, Woche, Verlauf ----------
// Sichere Wörter (Abstand ≥ 3 Tage) werden täglich im Log notiert (l.secure) – daraus Woche, Tempo und Meilensteine.
const MILESTONES = [50, 100, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000];
function secureAt(day) { // letzter bekannter Stand an oder vor diesem Tag
  let best = null;
  Object.entries(state.log).forEach(([d, l]) => { if (Number(d) <= day && l.secure !== undefined && (best === null || Number(d) > best.d)) best = { d: Number(d), n: l.secure }; });
  return best;
}
function noteSecure() {
  const sec = secureWordCount();
  const l = dayLog();
  if (l.secure === sec) return sec;
  const before = secureAt(today() - 1);
  l.secure = sec;
  // Meilenstein neu erreicht? Dann den ganzen Tag feiern
  const m = MILESTONES.filter(x => sec >= x && (!before || before.n < x)).pop();
  if (m && before) l.mile = m;
  persist();
  return sec;
}
// Tempo: sichere Wörter pro Tag aus den Notizen (≥ 7 Tage Abstand), sonst grob aus neu gestarteten Wörtern
function secureTempo() {
  const t = today(), now = secureAt(t);
  // ältester Stand der letzten 4 Wochen
  const old = Object.entries(state.log).filter(([d, l]) => Number(d) >= t - 28 && l.secure !== undefined).map(([d, l]) => ({ d: Number(d), n: l.secure })).sort((a, b) => a.d - b.d)[0];
  if (now && old && now.d - old.d >= 7) return { rate: Math.max(0, (now.n - old.n) / (now.d - old.d)), rough: false };
  let started = 0, active = 0;
  for (let d = t - 13; d <= t; d++) { const l = state.log[d]; if (l && l.newWords) { started += l.newWords; active++; } }
  return active >= 3 ? { rate: started / 14, rough: true } : null;
}
function fmtDate(day) { return new Date(day * 86400000).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', timeZone: 'UTC' }); }
function nextTarget(sec) {
  const st = STAGES.find(x => x.min > sec);
  const prevStage = STAGES.filter(x => x.min <= sec).pop();
  if (st) return { n: st.min, prev: prevStage ? prevStage.min : 0, label: `Stufe ${st.id}`, text: st.text };
  const n = Math.floor(sec / 1000) * 1000 + 1000;
  return { n, prev: n - 1000, label: `${n.toLocaleString('de-DE')} sichere Wörter`, text: '' };
}
// Abfragen der letzten 30 Tage als kleine Balken (eine Reihe, ohne Legende)
function activityBars() {
  const t = today(), days = [];
  for (let d = t - 29; d <= t; d++) days.push({ d, n: (state.log[d] || {}).reviews || 0 });
  const max = Math.max(10, ...days.map(x => x.n));
  const w = 300, h = 44, bw = w / 30;
  return `<svg viewBox="0 0 ${w} ${h + 2}" class="bars" role="img" aria-label="Abfragen pro Tag, letzte 30 Tage">
    ${days.map((x, i) => { const bh = x.n ? Math.max(3, x.n / max * h) : 1; return `<rect x="${i * bw + 1}" y="${h - bh}" width="${bw - 2}" height="${bh}" rx="2" class="${x.n ? '' : 'zero'}"><title>${fmtDay(x.d)}: ${x.n} Abfragen</title></rect>`; }).join('')}
  </svg>`;
}
function progressCard() {
  const sec = noteSecure();
  const l = dayLog();
  const tg = nextTarget(sec);
  const tempo = secureTempo();
  const rate = tempo ? tempo.rate : 0;
  const g = nearGoal(sec, rate);
  const stageDays = rate > 0 ? Math.ceil((tg.n - sec) / rate) : null;
  const wk = weekStart(today()), ws = weekStats(wk), atWk = secureAt(wk - 1);
  const weekLine = atWk ? `<b>+${Math.max(0, sec - atWk.n)}</b> sichere Wörter diese Woche` : `<b>${ws.newWords}</b> neue Wörter diese Woche`;
  let goal = '';
  if (settings.goalWords > sec && settings.goalDate) {
    const end = Math.floor(Date.parse(settings.goalDate) / 86400000);
    const days = end - today();
    if (days > 0) {
      const need = Math.ceil((settings.goalWords - sec) / days);
      const have = tempo ? Math.round(tempo.rate * 10) / 10 : null;
      goal = `<p class="small" style="margin-top:8px">🎯 Dein Ziel: ${settings.goalWords.toLocaleString('de-DE')} bis ${fmtDate(end)} → dafür ≈ <b>${need}</b> Wörter pro Tag sicher machen${have !== null ? ` (dein Schnitt: ${have})` : ''}.${have !== null && need > Math.max(2 * have, 1) ? ' Das ist mehr als doppelt so viel wie jetzt – ein späteres Datum wäre realistischer.' : ''}</p>`;
    }
  }
  return `${l.mile ? `<div class="card celebrate"><div class="target">🎉</div><p><b>${l.mile.toLocaleString('de-DE')} sichere Wörter!</b></p><p class="small">${(STAGES.find(x => x.min === l.mile) || {}).text || 'Stark – jedes davon hast du dir mehrfach selbst abgerufen.'}</p></div>` : ''}
    <a class="card" href="#level" style="display:block;text-decoration:none;color:var(--text)">
      <div class="row between"><b>🎯 Nächstes Ziel: ${g.n} sichere Wörter</b><span class="muted small">${sec} / ${g.n}</span></div>
      ${nearBar(g)}
      <p class="small" style="margin:8px 0 0">Noch <b>${g.left}</b>${g.days ? ` · bei deinem Tempo in ca. <b>${g.days} Tag${g.days > 1 ? 'en' : ''}</b> (≈ ${fmtDate(today() + g.days)})${tempo.rough ? ' – grob geschätzt' : ''}` : ''}</p>
      ${todayStones()}
      <p class="small" style="margin:4px 0 0">${tg.n === g.n ? `Das ist <b>${tg.label}</b>${tg.text ? `: ${esc(tg.text)}` : ''}.` : `Danach: <b>${tg.label}</b> bei ${tg.n}${stageDays && stageDays <= NEAR_DAYS ? ` – in ca. ${stageDays} Tagen in Reichweite` : ''}.`}</p>
      <p class="small" style="margin:4px 0 0">${weekLine} · ${ws.reviews} Abfragen · ${ws.days} Lerntage</p>
      ${goal}
      ${activityBars()}
      <p class="muted small" style="margin:0">Abfragen pro Tag, letzte 30 Tage · „sicher“ = kommt erst in 3 Tagen oder später wieder</p>
    </a>`;
}

views.home = function (root) {
  bergWake();
  const l = dayLog();
  const total = minutesToday();
  const learnedWords = Object.keys(state.srs).filter(isWordId).length;
  const sentencesInTraining = Object.keys(state.srs).filter(id => id.startsWith('s:')).length;
  const dueW = dueIds(isWordId).length;
  const dueS = dueIds(id => id.startsWith('s:')).length;
  const sentCount = allSentences().length;
  const info = {
    vocab: `${l.newWords}/${newWordTempo().n} neu · heute ${bitesText(Math.min(dueW, wordBudget())).replace(/^0 .*/, 'nichts')} wiederholen · ${hearQueue().length} verstehen`,
    review: `${dueS} fällig · bis zu ${Math.max(0, settings.newSentences - l.newSent)} neue`,
    listen: 'so viel wie möglich',
    shadow: '5–15 Minuten',
    islands: `${state.islands.length} Inseln · ${sentCount} Sätze`,
  };
  const path = learningPath();
  root.innerHTML = `
    <h1>${LANGS[settings.lang].flag} Heute</h1>
    ${voiceNotice()}
    ${keyNotice()}
    ${losCard()}
    ${progressHomeCard()}
    ${speakTestHomeCard()}
    ${talkLocked() ? '' : `<a class="btn primary big speak-btn" href="#speak">🎙 Sprechen<span>${talkCfg.key ? 'kurzes Alltagsgespräch mit Claude' : 'einmal einrichten, dann einfach loslegen'}</span></a>`}
    ${talkLocked() ? '' : `<a class="btn big speak-btn" id="home-coach" href="#coach" style="margin-top:-4px;font-size:20px;padding:14px">🧭 Was jetzt?<span>sag, wo du bist und was los ist – ich sag dir, was jetzt hilft</span></a>`}
    <!-- 01.01.2027: Häppchen-Karte unter „Heute dran“ und Sprechen gerückt (Ricky: oben nur das eine, was dran ist) -->
    ${(() => {
      // 30.12.2026: Häppchen zuerst (Ricky: große Kapitel bleiben auf der Strecke); die Geschichte bleibt mit einem Tipp erreichbar
      const bc = bitesCard();
      if (!bc) return path ? pathCard(path) : '';
      const st = path && path.story;
      return bc + (path ? `<a class="card step" id="path-mini" href="${st && st.cur ? `#read/${st.book.id}~${st.cur.n}` : path.next ? path.next.href : '#read'}"><div class="num">🏁</div><div class="grow"><b>${esc(st ? st.book.title || 'Deine Geschichte' : 'Geschichte')}</b><div class="meta">${st ? `Kapitel ${st.n} von ${st.goal}` : 'große Geschichte, wenn du magst'}</div></div><div>›</div></a>` : '');
    })()}
    <a class="card step" href="#drive">
      <div class="num">🚗</div>
      <div class="grow"><b>Auto-Modus</b><div class="meta">${(() => { const n = Math.min(dueW, wordBudget()) + dueS + hearQueue().length; const nn = settings.driveNew === false ? 0 : Math.min(newWordsLeft(), newWordPool().pool.length); return n ? `${n} Karten${nn ? ` + ${nn} neue Wörter` : ''} – nur per Sprache` : nn ? `${nn} neue Wörter – nur per Sprache` : 'nichts fällig'; })()}</div></div>
      <div>›</div></a>
    <!-- 01.01.2027 (Ricky: „Entferne alles Überflüssige“): Startseite nur noch mit dem, was der 4-Wochen-Plan braucht.
         Entfernt von der Startseite: Punkte/Abzeichen, Wochenrückblick, „Heute zuerst“, Tagesauftrag, Ziel-Karte, Zahlen,
         Niveau, 💬 Gespräch führen (doppelt zu 🎙 Sprechen), Mitsprechen-Karte (steckt in Häppchen und Geschichte),
         Satzbaukasten, Grammatik, Tagesablauf mit Minuten, Methode. Code und Daten bleiben, die Seiten sind per Adresse erreichbar. -->
    <a class="card step" href="#read">
      <div class="num">📖</div>
      <div class="grow"><b>Lesen</b><div class="meta">${(() => { const b = books().filter(x => !x.bites); const open = b.reduce((n, x) => n + x.chapters.filter(c => !c.readTs).length, 0); return b.length ? `${b.length} Geschichte${b.length > 1 ? 'n' : ''}${open ? ` · ${open} Kapitel ungelesen` : ''}` : 'Geschichten auf deinem Niveau'; })()}</div></div>
      <div>›</div></a>
    ${dialoge().length ? `<a class="card step" href="#dialog">
      <div class="num">🗣️</div>
      <div class="grow"><b>Gespräche üben</b><div class="meta">anhören oder mitsprechen, auch im Auto, kostenlos</div></div>
      <div>›</div></a>` : ''}
    <div class="row"><a class="btn grow" href="#settings">⚙️ Einstellungen & Backup</a></div>`;
};

views.method = function (root) {
  root.innerHTML = `
    <h1>Die Methode</h1>
    <div class="card stack">
      <p><b>Start: Satzbaukasten.</b> Für die ersten Wochen: wenige feste Muster über dich selbst – „Voglio / Posso / Devo / Cerco di + Infinitiv“, „Sono …“, „Mi piace …“ und Grundfragen mit Rückfrage („E tu?“). Jedes neue Verb im Infinitiv passt sofort in jedes Muster. So entstehen hunderte einfache Sätze, mit denen du erste Gespräche führen kannst.</p>
      <p><b>1. Vokabeln zuerst.</b> 30+ neue Wörter pro Tag. Zu jedem Wort ein eigenes, möglichst absurdes Bild ausdenken, das Klang und Bedeutung verbindet, und als Eselsbrücke notieren.</p>
      <p><b>2. Active Recall.</b> Du siehst Deutsch und produzierst die Fremdsprache selbst – laut, getippt oder im Kopf. Erst dann aufdecken. Die Anstrengung beim Erinnern ist der Lerneffekt.</p>
      <p><b>3. Hören.</b> Die eigenen Sprachinseln in Schleife hören, dazu echte Inhalte (Podcasts, Serien) – Zeit dafür unter „Hören“ eintragen.</p>
      <p><b>4. Shadowing.</b> Satz anhören und sofort laut nachsprechen, Rhythmus und Betonung kopieren. Aufnehmen und mit dem Original vergleichen.</p>
      <p><b>5. Sprachinseln.</b> 10–20 Sätze pro Thema, die du wirklich sagen wirst: wer du bist, was du machst, was du magst. Keine Grammatikübungen – Grammatik kommt über korrekte Sätze.</p>
    </div>
    <p class="muted small">Wichtig: Die Aussprache kommt aus der Sprachausgabe deines Geräts (keine Muttersprachler-Aufnahmen). Selbst übersetzte Sätze vor dem Lernen prüfen lassen – Fehler lernt man sonst mit.</p>`;
};

let vocabExtra = false; // „Freiwillig noch ein Häppchen“ über die Tagesportion hinaus
views.vocab = function (root, arg) {
  const mode = arg || 'new';
  bergWake();
  root.innerHTML = `
    <h1>🧠 Wörter</h1>
    ${voiceNotice()}
    <div class="seg">
      <button data-m="new" class="${mode === 'new' ? 'on' : ''}">Neu</button>
      <button data-m="recall" class="${mode === 'recall' ? 'on' : ''}">Abfragen (${Math.min(dueIds(isWordId).length, wordBudget()) + Math.min(newWordsLeft(), newWordPool().pool.length)})</button>
      <button data-m="hear" class="${mode === 'hear' ? 'on' : ''}">Verstehen (${hearQueue().length})</button>
      <button data-m="own" class="${mode === 'own' ? 'on' : ''}">Eigene</button>
    </div>
    ${mode === 'recall' ? bergNotice() : ''}
    <div id="pane"></div>`;
  $$('.seg button', root).forEach(b => { b.onclick = () => { location.hash = '#vocab/' + b.dataset.m; }; });
  const pane = $('#pane', root);
  if (mode === 'recall') {
    const due = dueIds(isWordId);
    const extra = vocabExtra; vocabExtra = false;
    const budget = wordBudget();
    // Freiwilliges Häppchen: ≈ 70 % Fälliges, Rest neu – ist kaum etwas fällig, füllen neue Wörter das Häppchen auf
    const dueN = extra ? Math.min(due.length, Math.round(settings.bite * (1 - NEW_SHARE))) : budget;
    const fresh = newWordPool().pool.slice(0, extra ? settings.bite - dueN : newWordsLeft()).map(w => w.id);
    const ids = mixNew(due.slice(0, dueN), fresh);
    const l = dayLog();
    if (extra) { l.extraNew = (l.extraNew || 0) + Math.max(0, fresh.length - newWordsLeft()); persist(); }
    recallSession(pane, ids, {
      big: 'target',
      bite: settings.bite,
      introNew: true,
      later: postpone,
      onRate: (id, r, isNew) => { if (isNew) l.newWords++; },
      emptyText: due.length ? '✓ Deine Wörter für heute sind geschafft. Der Rest verteilt sich auf die nächsten Tage.' : 'Keine Wörter fällig und dein Tagesziel neuer Wörter ist erreicht.',
      doneExtra: () => {
        const rest = dueIds(isWordId).length;
        const hear = hearQueue().length;
        const open = newWordPool().pool.length;
        return (rest || open ? `<div class="card"><p class="muted small">${rest ? 'Weitere Wörter kommen in den nächsten Tagen dran.' : 'Alles Fällige geschafft.'} Lust auf mehr? Jedes freiwillige Häppchen bringt ${rest ? 'etwa ein Drittel' : 'nur'} neue Wörter.</p><button class="btn" onclick="vocabExtra = true; views.vocab($('#view'), 'recall')">Freiwillig: noch ein Häppchen mit neuen Wörtern</button></div>` : '')
          + (hear ? `<a class="btn big" href="#vocab/hear">Weiter: ${hear} Wörter verstehen (hören)</a>` : '');
      },
      correct: correctWord,
      check: checkWordUI,
      get: id => { const w = wordById(id); return w && { t: w.t, d: w.d, note: state.notes[id], isNew: !state.srs[id] }; },
      // Beispielsatz: vorne nur Deutsch (sonst steht die Lösung da), hinten der Satz mit markiertem Wort
      ctx: id => { const ex = exampleFor(id); return ex && { front: esc(ex.d), back: `<div class="small muted">${markWord(numText(ex.t), ex.w)}<br>${esc(ex.d)}</div>` }; },
    });
  } else if (mode === 'hear') {
    hearSession(pane);
  } else if (mode === 'own') {
    vocabOwn(pane);
  } else {
    vocabNew(pane);
  }
};

// ---------- Rückrichtung: Wort hören → Bedeutung auf Deutsch ----------
// Eigene Planung unter 'r:<Wort-ID>'. Ein Wort kommt erst dazu, wenn es in der Hauptrichtung
// (Deutsch → Zielsprache) sitzt (Abstand ≥ 3 Tage) – sonst verdoppelt sich die Abfragemenge.
const HEAR_NEW = 15; // neue Wörter in der Rückrichtung pro Tag
const HEAR_CAP = 30; // Wiederholungen pro Runde
function hearQueue() {
  const words = new Map(allWords().map(w => [w.id, w]));
  const due = dueIds(id => id.startsWith('r:') && words.has(id.slice(2))).slice(0, HEAR_CAP);
  const l = dayLog();
  const room = Math.max(0, Math.min(HEAR_NEW - (l.newHear || 0), HEAR_CAP - due.length));
  const fresh = room ? allWords()
    .filter(w => state.srs[w.id] && state.srs[w.id].iv >= 3 && !state.srs['r:' + w.id])
    .slice(0, room).map(w => 'r:' + w.id) : [];
  return due.concat(fresh);
}
function hearSession(pane) {
  const queue = hearQueue();
  const steps = learnSteps();
  const bite = biteCounter(settings.bite);
  let done = 0;
  function show() {
    keyHandler = null;
    if (!queue.length) {
      pane.innerHTML = `<div class="card flash"><div class="target">🎉</div><p>${done ? `Fertig – ${done} Wörter.` : 'Nichts zu tun. Wörter kommen hierher, sobald sie in der Abfrage sitzen (ab 3 Tagen Abstand).'}</p>${done ? cheer() : ''}</div>`;
      return;
    }
    const id = queue[0];
    const wid = id.slice(2);
    const w = wordById(wid);
    if (!w) { queue.shift(); show(); return; }
    const isNew = !state.srs[id];
    steps.begin(id);
    pane.innerHTML = `
      ${bite.head(isNew)}
      <div class="card flash">
        <button class="btn big" id="h-play">🔊 Anhören</button>
        <div class="target" id="h-t" hidden>${esc(w.t)}</div>
        <div id="h-answer" hidden>
          ${wordEmoji(wid) ? `<div class="emoji-big" aria-hidden="true">${wordEmoji(wid)}</div>` : ''}<div class="native">${esc(splitMeaning(w.d, wid).de)}</div>${meaningExtra(splitMeaning(w.d, wid))}
          ${state.notes[wid] ? `<div class="hint">💡 ${esc(state.notes[wid])}</div>` : ''}
        </div>
      </div>
      <p class="muted small">Hören → laut sagen, was es auf Deutsch heißt → aufdecken.</p>
      <div class="row" id="h-pre">
        <button class="btn" id="h-show">👁 Wort zeigen</button>
        <button class="btn primary grow" id="h-reveal">Aufdecken</button>
      </div>
      <div id="h-post" hidden class="stack">
        <div class="row"><button class="btn grow" id="h-fix">✎ Korrigieren</button></div>
        ${rateButtons(steps.labels(id))}
      </div>`;
    let revealed = false;
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      $('#h-t', pane).hidden = false;
      $('#h-answer', pane).hidden = false;
      $('#h-pre', pane).hidden = true;
      $('#h-post', pane).hidden = false;
    };
    const rate = r => {
      if (isNew) { const l = dayLog(); l.newHear = (l.newHear || 0) + 1; }
      const again = steps.rate(id, r);
      done++;
      queue.shift();
      if (again) queue.splice(Math.min(LEARN_GAP, queue.length), 0, id);
      if (bite.rated(r) && queue.length) { keyHandler = null; bite.pause(pane, new Set(queue).size, '#home', show); return; }
      show();
    };
    speak(w.t);
    $('#h-play', pane).onclick = () => speak(w.t);
    $('#h-show', pane).onclick = () => { $('#h-t', pane).hidden = false; };
    $('#h-reveal', pane).onclick = reveal;
    $('#h-fix', pane).onclick = () => correctWord(wid, () => { const n = wordById(wid); if (n) { $('#h-t', pane).textContent = n.t; $('#h-answer .native', pane).textContent = n.d; } });
    $$('.rate .btn', pane).forEach(b => { b.onclick = () => rate(Number(b.dataset.r)); });
    keyHandler = e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); reveal(); }
      else if (revealed && ['1', '2', '3', '4'].includes(e.key)) rate(Number(e.key) - 1);
    };
  }
  show();
}

// ---------- Wortpakete nach Alltagssituationen ----------
function packList() {
  return ((window.PACKS || {})[settings.lang] || []).filter(p => (settings.teen ? !p.adult : !p.teen));
}
function packEntries(p) {
  return p.words.split('\n').map(l => l.trim()).filter(Boolean)
    .filter(l => !(settings.teen && l.startsWith('!')))
    .map(l => splitPair(l.replace(/^!/, ''))).filter(x => x && x[0] && x[1]);
}
// Vergleichsschlüssel: Italienisch ohne bestimmten Artikel (il treno = treno), Englisch exakt (to work ≠ work)
function packKey(t) {
  const k = t.toLowerCase().replace(/[!?.…]/g, '').trim();
  return settings.lang === 'it' ? k.replace(/^(il |lo |la |i |gli |le |l')/, '').trim() : k;
}
// Paketwörter: vorhandene Wörter wiederverwenden, fehlende (create) als eigene Wörter anlegen
function packWordIds(p, create) {
  const byKey = new Map();
  allWords().forEach(w => { const k = packKey(w.t); if (!byKey.has(k)) byKey.set(k, w.id); });
  let added = 0;
  const ids = packEntries(p).map(([t, d]) => {
    const id = byKey.get(packKey(t));
    if (id || !create) return id || null;
    const w = { id: 'u:' + uid(), t, d, ts: Date.now(), pack: p.k };
    state.words.push(w);
    byKey.set(packKey(t), w.id);
    added++;
    return w.id;
  });
  if (added) persist();
  return ids;
}
function packOpen(p) { return packWordIds(p, false).filter(id => !(id && state.srs[id])).length; }
function activePack() {
  const k = (settings.packs || {})[settings.lang];
  return k ? packList().find(p => p.k === k) || null : null;
}

// ---------- Grammatik: eine Regel pro Lektion ----------
// Lektionen „Muster zuerst“: erst ähnliche Sätze, in denen sich nur eins ändert – selbst entdecken –, dann die Regel als Name dafür.
// Übungen als Spielformen (Satz umbauen, auswählen, übersetzen). Ältere Lektionen (examples statt pattern) bleiben lesbar.
const GRAMMAR_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['intro', 'pattern', 'question', 'rule', 'compare', 'forms', 'pitfall', 'exercises'],
  properties: {
    intro: { type: 'string' }, question: { type: 'string' }, rule: { type: 'string' }, compare: { type: 'string' },
    pattern: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['t', 'de', 'hl'], properties: { t: { type: 'string' }, de: { type: 'string' }, hl: { type: 'string' } } } },
    pitfall: { type: 'object', additionalProperties: false, required: ['wrong', 'right', 'de', 'why'], properties: { wrong: { type: 'string' }, right: { type: 'string' }, de: { type: 'string' }, why: { type: 'string' } } },
    forms: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['t', 'de'], properties: { t: { type: 'string' }, de: { type: 'string' } } } },
    exercises: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'task', 'q', 'options', 'answer', 'solution', 'explain'], properties: {
      kind: { type: 'string', enum: ['swap', 'choice', 'translate'] }, task: { type: 'string' }, q: { type: 'string' }, options: { type: 'array', items: { type: 'string' } },
      answer: { type: 'integer' }, solution: { type: 'string' }, explain: { type: 'string' },
    } } },
  },
};
const ASK_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['answer', 'examples'],
  properties: { answer: { type: 'string' }, examples: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['t', 'de'], properties: { t: { type: 'string' }, de: { type: 'string' } } } } },
};
const GRAMMAR_PASS = 0.75; // ab 6 von 8 richtig gilt die Lektion als geschafft
function grammarList() { return (window.GRAMMAR || {})[settings.lang] || []; }
function grammarState() { if (!state.grammar) state.grammar = {}; return state.grammar; }
function nextGrammar() { const g = grammarState(); return grammarList().find(x => !(g[x.id] && g[x.id].done)) || null; }
function grammarDaysSince() {
  const last = Math.max(0, ...Object.values(grammarState()).map(x => x.doneTs || x.practiceTs || 0));
  return last ? Math.floor((Date.now() - last) / 86400000) : 99;
}
function fmtRich(s, terms) { const h = esc(s || '').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>'); return terms ? explainTerms(h, terms) : h; }
// Grammatik-Begriffe einfach erklären: beim ersten Vorkommen pro Seite in Klammern dahinter.
// Längere Begriffe zuerst (Relativpronomen vor Pronomen); vor/nach dem Treffer darf kein Buchstabe stehen.
const GRAMMAR_TERMS = [
  ['Relativpronomen', 'Satzverbinder wie „der, die, das“ in „das Buch, das ich lese“'],
  ['Possessivpronomen', 'mein, dein, sein …'],
  ['Personalpronomen', 'ich, du, er, sie …'],
  ['Objektpronomen', 'ihn, sie, ihm, ihr … – ersetzt ein Nomen'],
  ['Subjektpronomen', 'ich, du, er, sie …'],
  ['Pronomen', 'Fürwort, z. B. ich, du, er'],
  ['Hilfsverb(?:en)?', 'haben, sein oder werden – helfen einem anderen Verb'],
  ['Modalverb(?:en)?', 'wollen, können, müssen …'],
  ['Verb(?:en|s)?', 'Tunwort, z. B. gehen, essen'],
  ['Nomen', 'Namenwort, z. B. Haus, Freundin'],
  ['Substantiv(?:e|en)?', 'Namenwort, z. B. Haus, Freundin'],
  ['Adjektiv(?:e|en)?', 'Wiewort, z. B. groß, rot'],
  ['Adverb(?:ien)?', 'sagt wie, wann oder wo, z. B. schnell, heute'],
  ['bestimmte[nrs]? Artikel', 'der, die, das'],
  ['unbestimmte[nrs]? Artikel', 'ein, eine'],
  ['Artikel', 'Begleiter: der, die, das, ein, eine'],
  ['Präposition(?:en)?', 'Verhältniswort, z. B. in, auf, mit'],
  ['Vokal(?:e|en)?', 'a, e, i, o, u'],
  ['Konsonant(?:en)?', 'alle anderen Buchstaben, z. B. b, k, s'],
  ['Infinitiv(?:e)?', 'Grundform, z. B. gehen'],
  ['Partizip(?:ien)?', 'Form wie „gegessen“, „gegangen“'],
  ['Präsens', 'Gegenwart: ich esse'],
  ['Perfekt', 'Vergangenheit: ich habe gegessen'],
  ['Futur', 'Zukunft: ich werde essen'],
  ['Imperativ', 'Befehlsform: Geh!'],
  ['Konjunktiv', 'Möglichkeitsform: er sei, ich hätte'],
  ['Konditional', 'würde-Form: ich würde gehen'],
  ['Gerundium', '-ando/-ing-Form: sto mangiando = ich esse gerade'],
  ['Singular', 'Einzahl'],
  ['Plural', 'Mehrzahl'],
  ['maskulin', 'männlich'],
  ['feminin', 'weiblich'],
  ['Subjekt', 'wer etwas tut'],
  ['Objekt(?:e)?', 'wen/was oder wem'],
  ['Akkusativ', 'wen oder was?'],
  ['Dativ', 'wem?'],
  ['Endung(?:en)?', 'das veränderliche Wortende, z. B. parl-o, parl-i'],
  ['[Kk]onjugier\\p{L}*', 'Verb an die Person anpassen: ich gehe, du gehst'],
  ['Konjugation', 'Verb an die Person anpassen: ich gehe, du gehst'],
  ['Komparativ', 'Vergleichsform: größer'],
  ['Superlativ', 'höchste Stufe: am größten'],
  ['Passiv', 'Leideform: das Haus wird gebaut'],
  ['[Rr]eflexiv\\p{L}*', 'mit sich/mich/dich: sich waschen'],
  ['Verneinung', 'nicht/kein-Form'],
];
const TERM_RE = new RegExp(`(?<!\\p{L})(${GRAMMAR_TERMS.map(t => t[0]).join('|')})(?!\\p{L})`, 'gu');
const TERM_LIST = GRAMMAR_TERMS.map(([p, d]) => [new RegExp(`^(?:${p})$`, 'u'), d]);
function explainTerms(html, seen) {
  if (settings.termHelp === false) return html;
  // nur Text zwischen Tags bearbeiten
  return html.split(/(<[^>]+>)/).map(part => part.startsWith('<') ? part : part.replace(TERM_RE, m => {
    const hit = TERM_LIST.find(([re]) => re.test(m));
    if (!hit || seen.has(hit[1])) return m;
    seen.add(hit[1]);
    return `${m} <span class="term">(${esc(hit[1])})</span>`;
  })).join('');
}
async function createGrammarLesson(item) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  const list = grammarList();
  const before = list.slice(0, list.indexOf(item)).map(x => x.title).join('; ');
  const known = knownWordList(300);
  const r = await callClaude(
    `You are a ${lang} coach for a German-speaking learner who also finds German grammar hard. Coach like a good sports trainer: don't lecture rules – set up forms of practice in which the learner discovers the pattern himself and then uses it. Topic of this lesson (only this one pattern): "${item.title}" (${item.what}).
Keep it tiny: show only the most common case of this pattern. Leave out exceptions, special cases and spelling or pronunciation variants unless the topic is exactly about them – they come in later lessons. Never contrast more than 2–4 forms. If a form is only there to make speaking easier, say so in one plain sentence instead of stating a rule.
Earlier lessons: ${before || 'none'} – you may use those structures; avoid grammar from later lessons where possible.
Learner level: ${talkStage().id} (vocabulary-based estimate).${settings.lang === 'it' ? ` The learner is ${settings.profile.gender === 'f' ? 'female' : 'male'} – use matching endings when sentences are about the learner.` : ''}
Words the learner already knows (for orientation only): ${known.length ? known.join(', ') : 'almost none'}.
${settings.teen ? TEEN_RULES + '\n' : ''}
Every ${lang} sentence must be correct and natural, exactly as a native speaker would say it; prefer known words, but naturalness comes first. German texts: simple, friendly, du-Form, short sentences, no reasoning steps left out. Use the usual German grammar terms (Verb, Nomen, Vokal, Endung …) without explaining them in brackets – the app adds plain explanations itself.
Fields:
- "intro": one sentence what the learner can DO with this in everyday life (no grammar talk).
- "pattern": 6 short everyday sentences that are as similar as possible, so that only the one thing this lesson is about changes from sentence to sentence; order them so the pattern jumps out. "hl" = the word (exactly as written in "t") that carries the change.
- "question": a German question that makes the learner look at the highlighted words and find the pattern himself, e.g. "Schau auf die markierten Wörter: Was passiert am Wortende, wenn die Person wechselt?".
- "rule": the answer to that question in 2–3 short sentences – the pattern in plain words, mark key forms with **double asterisks**.
- "compare": one or two sentences how it is in German, only if that helps; else empty.
- "forms": a small overview table (max 8 rows, t = ${lang}, de = German); empty array if not useful.
- "pitfall": the typical mistake German speakers make here, as one concrete example: "wrong", "right" (${lang}), "de" = its German meaning (most common German word), "why" = one plain German sentence.
- "exercises": exactly 8 forms of practice, from easy to harder: first 3 kind "swap" (q = a ${lang} sentence, task = a very short German instruction what to change, e.g. "Sag es für „du“" or "Mach es weiblich", solution = the changed sentence; options = [], answer = 0), then 3 kind "choice" (q = a ${lang} sentence with ___, task = "", options = 3 short answers, answer = index of the correct one, solution = the full correct sentence), then 2 kind "translate" (q = a short German sentence, task = "", options = [], answer = 0, solution = its natural ${lang} translation). "explain" = one short German sentence that points back to the pattern (e.g. "Bei „du“ endet das Verb auf -i."), not a rule recital.`,
    [{ role: 'user', content: 'Write the lesson.' }], GRAMMAR_SCHEMA, 12000);
  const g = grammarState();
  const prev = g[item.id] || {};
  g[item.id] = Object.assign({}, prev, { ts: Date.now(), lesson: Object.assign({ v: 2 }, r.data) });
  persist();
  return r.cost;
}
// Nachfragen zur Lektion – wie beim Trainer. Bisherige Fragen gehen als Zusammenhang mit.
async function askGrammar(item, q) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  const s = grammarState()[item.id];
  const L = s.lesson;
  const sample = (L.pattern || L.examples || []).map(x => x.t).join(' / ');
  s.qa = s.qa || [];
  const history = [].concat(...s.qa.slice(-3).map(x => [{ role: 'user', content: x.q }, { role: 'assistant', content: x.a }]));
  const r = await callClaude(
    `You are a patient ${lang} coach. The German-speaking learner (who also finds German grammar hard) is working on the lesson "${item.title}" (${item.what}). Lesson rule: ${L.rule} Lesson sentences: ${sample}
Answer the learner's question in simple, friendly German (du-Form): max 5 short sentences, concrete, no reasoning steps left out. Use the learner's own example if there is one; if it contains a mistake, say so kindly and show the right form. Use the usual German grammar terms without bracket explanations (the app adds them). "examples": 1–3 short ${lang} sentences that show the point, each with German meaning; empty if not needed. If the question is about something else, answer briefly anyway.${settings.teen ? ' ' + TEEN_RULES : ''}`,
    history.concat([{ role: 'user', content: q }]), ASK_SCHEMA, 4000);
  const entry = { q, a: r.data.answer, ex: r.data.examples || [], ts: Date.now() };
  s.qa.push(entry);
  s.ts = Date.now();
  persist();
  return entry;
}
function qaHtml(x) {
  return `<div class="bubble me" style="margin-top:8px">${esc(x.q)}</div>
    <div class="bubble" style="margin-top:6px">${fmtRich(x.a, new Set())}${x.ex && x.ex.length ? `<div class="small" style="margin-top:6px">${x.ex.map(e => `<div>🔹 <b>${esc(e.t)}</b> – ${esc(e.de)}</div>`).join('')}</div>` : ''}</div>`;
}
// Frage-Feld: auf der Lektion und direkt in der Übung („Warum?“)
function askBox(box, item, prefill) {
  if (!talkCfg.key) { box.innerHTML = '<p class="muted small">Nachfragen braucht einen <a href="#talk/setup">Claude-Schlüssel</a>.</p>'; return; }
  box.innerHTML = `<div class="row between" style="margin-top:8px"><b class="small">❓ Frag nach</b>${SR ? '<button class="btn small" data-ask-mic>🎙 Sprechen</button>' : ''}</div>
    <textarea data-ask-q style="min-height:60px" placeholder="z. B. Warum heißt es abita, wenn es um den Onkel geht?">${esc(prefill || '')}</textarea>
    <button class="btn primary" data-ask-go style="margin-top:6px">Fragen</button> <span class="muted small">≈ 1–2 Cent</span>
    <div data-ask-out></div>`;
  const ta = $('[data-ask-q]', box);
  if ($('[data-ask-mic]', box)) micToggle($('[data-ask-mic]', box), '🎙 Sprechen', t => { ta.value = (ta.value + ' ' + t).trim(); }, null, 'de-DE');
  $('[data-ask-go]', box).onclick = async () => {
    const q = ta.value.trim();
    if (!q) { toast('Bitte Frage eingeben'); return; }
    const b = $('[data-ask-go]', box);
    b.disabled = true; b.textContent = '🤖 Denkt nach …';
    try {
      const x = await askGrammar(item, q);
      $('[data-ask-out]', box).insertAdjacentHTML('beforeend', qaHtml(x));
      ta.value = '';
    } catch (e) { toast(e.message); }
    b.disabled = false; b.textContent = 'Fragen';
  };
}
let grammarBusy = null;
views.grammar = function (root, arg) {
  const item = arg && grammarList().find(x => x.id === arg);
  if (item) { grammarLesson(root, item); return; }
  const g = grammarState();
  const next = nextGrammar();
  const done = grammarList().filter(x => g[x.id] && g[x.id].done).length;
  root.innerHTML = `
    ${islandsSeg('grammar')}
    <label class="inline small" style="margin:0 0 8px"><input type="checkbox" id="gr-terms" ${settings.termHelp === false ? '' : 'checked'}> Fachwörter in Klammern erklären (Vokal → a, e, i, o, u)</label>
    <p class="muted small">Eine Regel pro Lektion, in fester Reihenfolge: kurze Erklärung, Vergleich mit dem Deutschen, Beispiele, 8 Übungen. Ab 6 von 8 richtig gilt sie als geschafft. ${done}/${grammarList().length} geschafft.</p>
    ${talkCfg.key ? '' : '<div class="notice small">Neue Lektionen schreibt Claude (einmalig grob 5–10 Cent pro Lektion, Schätzung). Dafür einen <a href="#talk/setup">Claude-Schlüssel</a> eintragen. Schon erstellte Lektionen gehen ohne.</div>'}
    ${grammarList().map((x, i) => {
      const s = g[x.id] || {};
      const badge = s.done ? `✓ ${Math.round((s.best || 0) * 100)} %` : s.lesson ? 'begonnen' : '';
      return `<a class="card step ${s.done ? 'done' : ''}" href="#grammar/${x.id}" ${next === x ? 'style="border-color:var(--accent)"' : ''}>
        <div class="num">${s.done ? '✓' : i + 1}</div>
        <div class="grow"><b>${esc(x.title)}</b>${next === x ? ' <span class="pill">als Nächstes</span>' : ''}<div class="meta">${explainTerms(esc(x.what), new Set())}${badge && !s.done ? ' · ' + badge : s.done ? ' · ' + badge : ''}</div></div><div>›</div></a>`;
    }).join('')}`;
  bindGo(root);
  $('#gr-terms', root).onchange = e => { settings.termHelp = e.target.checked; saveSettings(); views.grammar(root); };
};
function markWord(t, hl) {
  const i = hl ? t.indexOf(hl) : -1;
  return i < 0 ? esc(t) : esc(t.slice(0, i)) + `<mark>${esc(hl)}</mark>` + esc(t.slice(i + hl.length));
}
function grammarLesson(root, item) {
  const g = grammarState();
  const s = g[item.id] || {};
  const L = s.lesson;
  const islandId = 'gram-' + settings.lang;
  const isl = state.islands.find(i => i.id === islandId);
  const inIsland = t => !!(isl && isl.sentences.some(x => x.t === t));
  if (!L) {
    root.innerHTML = `<a href="#grammar" class="small">‹ Alle Lektionen</a>
      <h1>📐 ${esc(item.title)}</h1>
      <div class="card"><p class="small">${explainTerms(esc(item.what), new Set())}</p>
        ${talkCfg.key ? `<button class="btn primary big" id="gr-make" ${grammarBusy ? 'disabled' : ''}>${grammarBusy === item.id ? '🤖 Claude schreibt die Lektion …' : '📐 Lektion erstellen'}</button>
          <p class="muted small">Einmalig grob 5–10 Cent (Schätzung). Danach gespeichert und beliebig oft kostenlos.</p>`
        : '<p class="small">Dafür brauchst du einen <a href="#talk/setup">Claude-Schlüssel</a>.</p>'}</div>`;
    if ($('#gr-make', root)) $('#gr-make', root).onclick = async () => {
      grammarBusy = item.id;
      grammarLesson(root, item);
      try { const cost = await createGrammarLesson(item); toast(`Lektion erstellt (≈ $${cost.toFixed(2)})`); }
      catch (e) { toast(e.message); }
      grammarBusy = null;
      if (location.hash === '#grammar/' + item.id) grammarLesson(root, item);
    };
    return;
  }
  const seen = new Set();
  const sents = L.pattern || L.examples || [];
  const pitfall = !L.pitfall ? '' : typeof L.pitfall === 'string' ? `<div class="notice warn small">⚠️ ${fmtRich(L.pitfall, seen)}</div>`
    : `<div class="notice warn small"><b>⚠️ Typischer Fehler</b><div style="margin-top:6px">✗ <s>${esc(L.pitfall.wrong)}</s> → ✓ <b>${esc(L.pitfall.right)}</b>${L.pitfall.de ? ` <span class="muted">(${esc(L.pitfall.de)})</span>` : ''}</div><div style="margin-top:4px">${fmtRich(L.pitfall.why, seen)}</div></div>`;
  root.innerHTML = `<a href="#grammar" class="small">‹ Alle Lektionen</a>
    <h1>📐 ${esc(item.title)}</h1>
    ${s.done ? `<div class="notice small">✓ Geschafft – bestes Ergebnis ${Math.round((s.best || 0) * 100)} %. Üben geht jederzeit.</div>` : ''}
    <p>${fmtRich(L.intro, seen)}</p>
    ${L.pattern ? '<h2>1. Hör hin und schau genau</h2>' : '<h2>Beispiele</h2>'}
    <ul class="list card">${sents.map((x, i) => `<li><div class="grow"><div class="t">${markWord(x.t, x.hl)}</div><div class="d">${esc(x.de)}</div></div>
      <div class="stack" style="flex:none"><button class="btn small" data-gp="${i}">🔊</button><button class="btn small" data-ga="${i}" ${inIsland(x.t) ? 'disabled' : ''} title="In die Wiederholung">➕</button></div></li>`).join('')}</ul>
    ${L.pattern ? `<button class="btn" id="gr-all" style="width:100%">🔊 Alle nacheinander</button>
    <div class="card" style="margin-top:12px"><b>🤔 ${fmtRich(L.question, seen)}</b>
      <p class="muted small">Erst selbst überlegen (ruhig laut), dann aufdecken.</p>
      <button class="btn" id="gr-solve">Auflösung zeigen</button>
      <div id="gr-rule" hidden><p style="margin-top:10px">${fmtRich(L.rule, seen)}</p>${L.compare ? `<p class="small">🇩🇪 ${fmtRich(L.compare, seen)}</p>` : ''}</div>
    </div>` : `<div class="card stack"><p>${fmtRich(L.rule, seen)}</p>${L.compare ? `<p class="small">🇩🇪 ${fmtRich(L.compare, seen)}</p>` : ''}</div>`}
    ${L.forms && L.forms.length ? `<div class="card"><table class="wk">${L.forms.map(f => `<tr><td><b>${esc(f.t)}</b></td><td class="muted">${esc(f.de)}</td></tr>`).join('')}</table></div>` : ''}
    ${pitfall}
    <h2>${L.pattern ? '2. ' : ''}Jetzt du</h2>
    <button class="btn primary big" id="gr-ex">✏️ Übung starten (${L.exercises.length} Aufgaben)</button>
    <div class="card" style="margin-top:12px" id="gr-askcard">
      ${(s.qa || []).length ? `<details><summary class="small"><b>Deine Fragen (${s.qa.length})</b></summary>${s.qa.map(qaHtml).join('')}</details>` : ''}
      <div id="gr-ask"></div>
    </div>
    ${talkCfg.key ? `<button class="btn small" id="gr-redo">🔄 Lektion neu erstellen${L.pattern ? '' : ' (neue Form: Muster zuerst)'}</button>` : ''}
    <p class="muted small">Inhalt von Claude erstellt – Fehler sind möglich. ➕ holt Sätze in die Insel „Grammatik“ (Wiederholung & Shadowing).</p>`;
  askBox($('#gr-ask', root), item);
  $$('[data-gp]', root).forEach(b => { b.onclick = () => speak(sents[b.dataset.gp].t); });
  if ($('#gr-all', root)) $('#gr-all', root).onclick = async () => {
    for (const x of sents) { await speakP(x.t); await wait(900); if (!location.hash.startsWith('#grammar/')) break; }
  };
  if ($('#gr-solve', root)) $('#gr-solve', root).onclick = e => { $('#gr-rule', root).hidden = false; e.target.remove(); };
  $$('[data-ga]', root).forEach(b => {
    b.onclick = () => {
      const x = sents[b.dataset.ga];
      let target = state.islands.find(i => i.id === islandId);
      if (!target) { target = { id: islandId, title: 'Grammatik', sentences: [], ts: Date.now() }; state.islands.push(target); }
      if (!target.sentences.some(y => y.t === x.t)) target.sentences.push({ id: 's:' + uid(), t: x.t, d: x.de, ts: Date.now() });
      persist();
      b.disabled = true;
      toast('In Insel „Grammatik“ – kommt in die Wiederholung');
    };
  });
  $('#gr-ex', root).onclick = () => grammarPractice(root, item);
  if ($('#gr-redo', root)) $('#gr-redo', root).onclick = async () => {
    if (!confirm('Lektion neu erstellen? Kostet wieder ein paar Cent; dein Fortschritt und deine Fragen bleiben.')) return;
    const b = $('#gr-redo', root);
    b.disabled = true; b.textContent = '🤖 Schreibe …';
    try { await createGrammarLesson(item); toast('Neu erstellt'); } catch (e) { toast(e.message); }
    if (location.hash === '#grammar/' + item.id) grammarLesson(root, item);
  };
}
function grammarPractice(root, item) {
  const s = grammarState()[item.id];
  const ex = s.lesson.exercises.filter(x => x.kind !== 'choice' || (x.options && x.options.length >= 2));
  let i = 0, right = 0;
  const wrong = [];
  function finish() {
    keyHandler = null;
    const score = ex.length ? right / ex.length : 0;
    const first = !s.done;
    s.practiceTs = Date.now();
    s.last = score;
    s.best = Math.max(s.best || 0, score);
    if (score >= GRAMMAR_PASS && !s.done) { s.done = true; s.doneTs = Date.now(); addXP(10); }
    s.ts = Date.now();
    persist();
    const next = nextGrammar();
    root.innerHTML = `<a href="#grammar" class="small">‹ Alle Lektionen</a>
      <div class="card flash"><div class="target">${right}/${ex.length}</div>
        <p>${score >= GRAMMAR_PASS ? (first && s.done ? '✓ Lektion geschafft!' : '✓ Gut gemacht.') : 'Noch nicht ganz – schau dir die Sätze nochmal an, frag nach, wenn etwas unklar ist, und übe erneut.'}</p></div>
      ${wrong.length ? `<div class="card"><b>Deine Fehler</b><ul class="list">${wrong.map(w => `<li><div><div class="d">${esc(w.task ? w.task + ': ' : '')}${esc(w.q)}</div><div class="t">${esc(w.solution)}</div><div class="d">💡 ${fmtRich(w.explain, new Set())}</div></div></li>`).join('')}</ul></div>` : ''}
      <div class="row"><button class="btn grow" id="gr-again">Nochmal üben</button><a class="btn grow" href="#grammar/${item.id}">Zur Lektion</a></div>
      ${score >= GRAMMAR_PASS && next ? `<a class="btn primary big" href="#grammar/${next.id}" style="display:block;margin-top:8px">Weiter: ${esc(next.title)}</a>` : ''}`;
    $('#gr-again', root).onclick = () => grammarPractice(root, item);
  }
  function show() {
    keyHandler = null;
    cancelDictation();
    if (i >= ex.length) { finish(); return; }
    const x = ex[i];
    const choice = x.kind === 'choice';
    const label = choice ? 'Was passt?' : x.kind === 'swap' ? `🔁 ${x.task || 'Bau den Satz um'}` : `Auf ${LANGS[settings.lang].name}:`;
    root.innerHTML = `<a href="#grammar/${item.id}" class="small">‹ ${esc(item.title)}</a>
      <div class="row between muted small" style="margin-top:8px"><span>Aufgabe ${i + 1} / ${ex.length}</span><span>${right} richtig</span></div>
      <div class="progress" style="margin:6px 0 12px"><div style="width:${i / ex.length * 100}%"></div></div>
      <div class="card flash">
        <div class="${x.kind === 'swap' ? '' : 'muted small'}" style="${x.kind === 'swap' ? 'font-weight:600;margin-bottom:6px' : ''}">${esc(label)}</div>
        <div class="sentence">${esc(x.q)}</div>
        ${x.kind === 'swap' ? `<button class="btn small" id="gr-hear" style="margin-top:6px">🔊</button>` : ''}
      </div>
      ${choice ? `<div class="stack" id="gr-opts">${x.options.map((o, k) => `<button class="btn" data-o="${k}" style="width:100%">${esc(o)}</button>`).join('')}</div>`
        : `<input type="text" id="gr-typed" placeholder="Antwort tippen (oder sprechen / im Kopf)" autocomplete="off" autocapitalize="off" spellcheck="false">
          <div class="row" id="gr-pre" style="margin-top:8px">${SR ? '<button class="btn" id="gr-say">🎙 Sprechen</button>' : ''}<button class="btn primary grow" id="gr-reveal">Aufdecken</button></div>`}
      <div id="gr-res"></div>`;
    if ($('#gr-hear', root)) $('#gr-hear', root).onclick = () => speak(x.q);
    let attempt = '';
    const result = ok => {
      const res = $('#gr-res', root);
      res.innerHTML = `<div class="notice ${ok === false ? 'warn' : ''}" style="margin-top:10px">
          ${ok === true ? '✓ Richtig! ' : ok === false ? '✗ Richtig wäre: ' : ''}<b>${esc(x.solution)}</b> <button class="btn small" id="gr-play">🔊</button>
          <div class="small" style="margin-top:4px">💡 ${fmtRich(x.explain, new Set())}</div>
          <button class="btn small" id="gr-why" style="margin-top:6px">❓ Warum?</button><div id="gr-whybox"></div></div>`;
      $('#gr-play', res).onclick = () => speak(x.solution);
      $('#gr-why', res).onclick = e => {
        e.target.remove();
        askBox($('#gr-whybox', res), item, `Warum ist „${x.solution}“ richtig?${attempt && attempt !== x.solution ? ` Ich hatte „${attempt}“.` : ''}`);
      };
    };
    const next = ok => {
      if (ok) { right++; addXP(1); } else wrong.push(x);
      i++;
      show();
    };
    if (choice) {
      let answered = false;
      $$('#gr-opts [data-o]', root).forEach(b => {
        b.onclick = () => {
          if (answered) return;
          answered = true;
          const k = Number(b.dataset.o);
          const ok = k === x.answer;
          attempt = x.options[k];
          $$('#gr-opts [data-o]', root).forEach(o => {
            const n = Number(o.dataset.o);
            if (n === x.answer) o.style.cssText += ';border-color:var(--good);color:var(--good);font-weight:600';
            else if (n === k) o.style.cssText += ';border-color:var(--bad);color:var(--bad)';
            o.disabled = n !== x.answer && n !== k;
          });
          result(ok);
          speak(x.solution);
          $('#gr-res', root).insertAdjacentHTML('beforeend', '<button class="btn primary big" id="gr-next" style="margin-top:8px">Weiter</button>');
          $('#gr-next', root).onclick = () => next(ok);
        };
      });
    } else {
      let said = '';
      const reveal = () => {
        $('#gr-pre', root).hidden = true;
        attempt = said || $('#gr-typed', root).value.trim();
        result(null);
        const res = $('#gr-res', root);
        if (attempt) { const c = compareWords(x.solution, attempt); res.insertAdjacentHTML('afterbegin', `<p class="small">Deine Antwort: „${esc(attempt)}“ – ${c.html} <b>${c.score}%</b></p>`); }
        speak(x.solution);
        res.insertAdjacentHTML('beforeend', `<p class="muted small">Stimmt deine Antwort (kleine Abweichungen sind ok)?</p><div class="row"><button class="btn grow" id="gr-no" style="color:var(--bad)">✗ Falsch</button><button class="btn grow" id="gr-yes" style="color:var(--good)">✓ Richtig</button></div>`);
        $('#gr-yes', root).onclick = () => next(true);
        $('#gr-no', root).onclick = () => next(false);
      };
      $('#gr-reveal', root).onclick = reveal;
      $('#gr-typed', root).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); reveal(); } });
      if ($('#gr-say', root)) micToggle($('#gr-say', root), '🎙 Sprechen', t => { said = t; reveal(); }, t => { $('#gr-typed', root).value = t; });
    }
  }
  show();
}

// ---------- Lesen: Geschichten in Kapiteln auf dem eigenen Niveau (extensives Lesen) ----------
// Ziel ~95 % bekannte Wörter; Wort antippen = Bedeutung im Satz; nachgeschlagene Wörter kommen im nächsten Kapitel wieder.
const READ_THEMES = [
  { l: '⚽ Fußball', it: 'football: a small amateur team, matches, training, friendship' },
  { l: '✈️ Reisen', it: 'travelling through the country: towns, people, little adventures' },
  { l: '🔍 Krimi', it: 'a light detective story in a small town, nothing gory' },
  { l: '🏠 Alltag & Familie', it: 'everyday family life with small problems and funny moments' },
  { l: '🍝 Essen & Kochen', it: 'a small restaurant or cooking at home, markets, recipes' },
  { l: '😂 Lustiges', it: 'a funny story with misunderstandings' },
];
const READ_THEMES_TEEN = [
  { l: '⚽ Sport', it: 'teenagers in a sports team' },
  { l: '🏫 Schule & Freunde', it: 'school life and friendship among 14-year-olds' },
  { l: '🔍 Detektiv', it: 'teenagers solving a harmless mystery' },
  { l: '🐾 Tiere', it: 'a teenager and an animal' },
  { l: '🌍 Abenteuer', it: 'a school trip or holiday adventure' },
];
const READ_LEN = [{ k: 150, l: 'Kurz (~150 Wörter)' }, { k: 300, l: 'Mittel (~300)' }, { k: 450, l: 'Lang (~450)' }];
// Wort für Wort mit Zusammenhang: ctx = Hinweis, welche Bedeutung gemeint ist (z. B. suono = „spiele – ein Instrument“), base = Grundform
const WORD_ITEMS = { type: 'array', items: { type: 'object', additionalProperties: false, required: ['t', 'de', 'ctx', 'base'], properties: { t: { type: 'string' }, de: { type: 'string' }, ctx: { type: 'string' }, base: { type: 'string' } } } };
function wordCtxRule() {
  return `For every word also give "ctx" and "base". The learner sees these only on the BACK of a flashcard, after trying to remember the word – the front shows just the short German meaning. The learner wants to speak everyday language, not become a grammar expert, and hardly knows grammar even in German. So "ctx" is NOT a dictionary or grammar description, but what a good teacher would say: an aha moment, a simple rule of thumb ("Faustregel") or pattern that helps again and again, or the feeling behind the form. Max. 2 short German sentences, everyday words, no grammar terms (no "Imperfekt", "passato remoto", "Artikel", "Pronomen", "Infinitiv") – describe what it does. Only give a rule that really holds in most everyday cases; no exceptions, no lists of forms; never invent a rule – if there is no good simple rule, just say which meaning is meant here. Verb forms: "de" ALWAYS names the person, because the front of the card must tell exactly which form to say and ${settings.lang === 'it' ? 'Italian usually drops "I/you/he"' : 'the same English form can belong to several persons'} – e.g. "sai" → "du weißt" (never just "weiß"), "so" → "ich weiß", "sa" → "er/sie weiß", "andiamo" → "wir gehen"; for the polite form "Sie wissen". Examples (Italian): "avevo" → de "ich hatte", ctx "-vo am Ende heißt: ich, früher, und zwar etwas, das eine Weile so war. Genauso ero, andavo, facevo."; "aveva" → de "er/sie hatte", ctx "-va am Ende = er/sie, früher (avevo = ich)."; "alzarono" → de "sie hoben", ctx "Buch-Vergangenheit, steht fast nur in Geschichten. Im Gespräch sagst du hanno alzato."; "la" (before casa) → de "die", ctx "Faustregel: Wörter auf -a sind meist weiblich, davor la oder una."; "lo" (lo vedo) → de "ihn", ctx "Kleine Wörter wie ihn/es stehen im Italienischen vor dem Verb: lo vedo = ich sehe ihn."; "suono" → de "ich spiele", ctx "gemeint ist ein Instrument spielen. Fußball oder ein Spiel spielen heißt giocare."; empty string if the meaning is clear and there is nothing helpful to say (most words). For English use the same style. "base" = the form you would look up in a dictionary when it differs from the word, followed by its German meaning in brackets (e.g. "suono" → "suonare (spielen)"), else empty string. ${numberRule()}`;
}
// Zahlen ausgeschrieben lernen: im Text „quaranta“ (Ziffern würde die Sprachausgabe doppelt vorlesen), Ziffer in der Bedeutung
function numberRule() {
  return `Numbers: whenever YOU write ${settings.lang === 'it' ? 'Italian' : 'English'} text, write numbers as words, never as digits (e.g. "quaranta", not "40"); the word item then gets de = German number word with the digits in brackets, e.g. "vierzig (40)". If a given text contains a number only as digits, its word item gets de = German number word with the digits in brackets (e.g. "vierzig (40)") and ctx = how it is written in the language (e.g. "geschrieben: quaranta").`;
}
// Bedeutung fürs Lernen ohne Satz: „spiele (ein Instrument …) · Grundform: suonare“
function wordMeaning(w) {
  const de = (w.de || '').replace(/-/g, ' ').trim();
  return de + (w.ctx ? ` (${w.ctx})` : '') + (w.base ? ` · Grundform: ${w.base}` : '');
}
// Umkehrung von wordMeaning(): vorne nur das Wort, Erklärung und Grundform kommen auf die Rückseite.
// Klammern nur bei eigenen Wörtern (u:…) abtrennen – in der Grundwortliste gehören sie zur Bedeutung („das Glas (Trinkglas)“)
function splitMeaning(d, id) {
  let de = d || '', ctx = '', base = '';
  const own = !id || /^(r:)?u:/.test(id);
  const g = de.indexOf(' · Grundform: ');
  if (g >= 0) { base = de.slice(g + 14).trim(); de = de.slice(0, g); }
  if (own && de.endsWith(')')) {
    let depth = 0;
    for (let i = de.length - 1; i >= 0; i--) {
      if (de[i] === ')') depth++;
      else if (de[i] === '(' && --depth === 0) {
        if (i > 0 && de[i - 1] === ' ') { ctx = de.slice(i + 1, -1).trim(); de = de.slice(0, i).trim(); }
        break;
      }
    }
  }
  return { de, ctx, base };
}
function meaningExtra(m) {
  return (m.ctx ? `<div class="why">💡 <b>Warum so?</b> ${esc(m.ctx)}</div>` : '')
    + (m.base ? `<div class="small muted" style="margin-top:4px">Grundform: <b>${esc(m.base)}</b></div>` : '');
}
// Wort im Satz markieren (HTML)
function markWord(txt, w) {
  const re = new RegExp(`(^|[^\\p{L}])(${esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![\\p{L}])`, 'iu');
  return esc(txt).replace(re, '$1<mark>$2</mark>');
}

const READ_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['book', 'title', 'sentences', 'summary', 'questions', 'bible', 'cast', 'link', 'plan'],
  properties: {
    book: { type: 'string' }, title: { type: 'string' }, summary: { type: 'string' }, bible: { type: 'string' }, link: { type: 'string' }, plan: { type: 'array', items: { type: 'string' } },
    cast: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'g'], properties: { name: { type: 'string' }, g: { type: 'string', enum: ['m', 'f'] } } } },
    sentences: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['t', 'de', 'para', 'words', 'sp'], properties: {
      t: { type: 'string' }, de: { type: 'string' }, para: { type: 'boolean' }, sp: { type: 'string' },
      words: WORD_ITEMS,
    } } },
    questions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['q', 'options', 'answer', 'explain'], properties: {
      q: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, answer: { type: 'integer' }, explain: { type: 'string' },
    } } },
  },
};
function books() {
  if (!state.books) state.books = [];
  // Kaputte leere Kapitel (ohne Sätze) entfernen, sonst blockieren sie Wegweiser und „Weiter“
  state.books.forEach(b => {
    const ok = (b.chapters || []).filter(c => c.sentences && c.sentences.length);
    if (ok.length !== (b.chapters || []).length) { b.chapters = ok.map((c, i) => Object.assign(c, { n: i + 1 })); b.ts = Date.now(); persist(); }
    // Challenge (24.12.2026): festes Ende. Alte Geschichten: mindestens 5 Kapitel, sonst das nächste wird das Finale
    if (!b.goal && !b.video && !b.bites) { b.goal = Math.max(STORY_GOAL, b.chapters.length + 1); persist(); }
  });
  return state.books;
}
function readThemes() { return settings.teen ? READ_THEMES_TEEN : READ_THEMES; }
async function writeChapter(book) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  const stage = talkStage();
  const known = knownWordList(400);
  const prev = book.chapters.map((c, i) => `Chapter ${i + 1} "${c.title}": ${c.summary}`).join('\n');
  const last = book.chapters[book.chapters.length - 1];
  const lookups = last ? (last.lookups || []).slice(0, 15) : [];
  // Zusammenhang (Rückmeldung 22.12.2026: „Kapitel 2 hat mit Kapitel 1 nicht viel zu tun“): ganzes letztes Kapitel + Story-Notizen (Personen, offene Fragen, Plan)
  const lastText = last ? last.sentences.map(x => (x.para ? '\n' : '') + x.t).join(' ').trim() : '';
  const goal = bookGoal(book), chNo = book.chapters.length + 1;
  const arc = chNo === 1 ? `Write chapter 1 of ${goal}: introduce 2–3 characters with names and a small goal or mystery for a complete story of exactly ${goal} chapters. Plan it so that chapter ${goal} brings the ending.\n`
    : book.sequelFrom && chNo === book.sequelFrom + 1 ? `The story ended in chapter ${book.sequelFrom}. Chapter ${chNo} starts a sequel with the same characters: a new small goal or mystery that ends in chapter ${goal}.\n`
    : chNo >= goal ? `This is chapter ${chNo} of ${goal} – the LAST chapter: resolve the story goal and the main open questions, give the story a satisfying, clear ending. No cliffhanger; end with a warm, closing moment.\n`
    : chNo === goal - 1 ? `This is chapter ${chNo} of ${goal}: the next chapter is the finale. Build up to the big moment and end with a strong hook.\n`
    : `This is chapter ${chNo} of ${goal}: move the story clearly forward toward its ending in chapter ${goal}.\n`;
  const style = { A0: 'very short sentences (4–8 words), present tense, only very common words', A1: 'short sentences in the present tense, everyday words', A2: 'simple sentences; present, passato prossimo/simple past, near future', B1: 'natural sentences with common tenses and some idioms', B2: 'natural, fluent prose' }[stage.id];
  // Leeres Kapitel (Rückmeldung 20.12.2026: „neues Kapitel ohne Text“) nicht speichern, einmal neu fragen
  let r, cost = 0;
  for (let k = 0; k < 2; k++) {
  r = await callClaude(
    `You write a graded reader in ${lang} for a German-speaking learner: one ongoing story told in chapters, read for pleasure (extensive reading). Theme: ${book.theme}.
Level ${stage.id} (vocabulary-based estimate): ${style}. This chapter: about ${book.len} words.
The learner should understand about 95 % without help: mostly words they already know, at most about one new word every two sentences; new words must be guessable from context and come back 2–3 times in the chapter.
Words the learner knows (for orientation): ${known.length ? known.join(', ') : 'almost none'}.
${lookups.length ? `Words the learner had to look up in the last chapter – reuse them naturally in this chapter: ${lookups.join(', ')}.\n` : ''}${prev ? `Story so far:\n${prev}\n${book.bible ? `Story notes (characters, open threads, plan):\n${book.bible}\n` : ''}${(book.plan || []).length ? `Plan for the whole story (follow it, this chapter is step ${book.chapters.length + 1}):\n${book.plan.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n` : ''}Full text of the previous chapter ${book.chapters.length}:\n${lastText}\nWrite chapter ${book.chapters.length + 1}: pick up directly where the previous chapter ended – resolve or continue its final hook, same characters, same places, consistent facts. The reader must feel it is the same story.\n${arc}` : arc}
${settings.teen ? TEEN_RULES + '\n' : ''}Write natural, correct ${lang} as a good author of easy readers would – simple, never unnatural. Write it like a real story, not a report (feedback 23.12.2026: chapters felt like a narrator summarising):
- Start in the middle of a scene: a character speaks within the first 2–3 sentences. No introduction paragraphs that describe people, their age, job or habits ("Lucia is young and intelligent. She works in a bar. Every morning …") – the reader gets to know them through what they say and do, a detail at a time.
- Tell it in 1–3 concrete scenes that happen in front of the reader (a place, a moment, people doing things) – never summarise ("then they talked about …"), never list habits ("every day he …").
- Never more than 3 narrator sentences in a row.
- Dialogue carries the story: about half of the sentences are direct speech between the characters. The narrator only sets the scene and links the lines, in short sentences ("Marco looks at the door."). Use "says X" only where it is unclear who speaks; often a line follows a line without any narrator in between.
- Each character sounds different (one jokes, one is nervous, one is grumpy …) and wants something; there is a small problem, a misunderstanding or a surprise in every chapter.
- Show feelings through what people say and do, not by naming them.
- Everyday spoken language the learner can use in real life: greetings, questions, short reactions (${settings.lang === 'it' ? '"Davvero?", "Dai!", "Boh"' : '"Really?", "Come on!", "No idea"'}), but still on the level above.
${chNo >= goal ? '- End the story: the problem is solved, the characters get what they wanted (or learn something), the reader feels the story is complete.' : '- End the chapter with a clear hook: an open question, a surprise or a decision that makes the reader want the next chapter.'}
Return: "book" = a short title for the whole story in ${lang} (keep it if it already exists: ${book.title ? `"${book.title}"` : 'none yet'}); "title" = chapter title in ${lang}; "sentences" = the chapter sentence by sentence in order – "t" one sentence, "de" its natural German translation, "para" = true if it starts a new paragraph, "sp" = name of the character whose words are spoken aloud in this sentence ("" if none; put direct speech always in ${settings.lang === 'it' ? '«…»' : '“…”'} quotes, the audiobook reads it in that character's voice), "words" = "t" split into its words in original order (punctuation attached) each with its German meaning IN THIS SENTENCE (several German words joined with hyphens); ${wordCtxRule()} "summary" = 2–3 German sentences what happened incl. character names (used to write the next chapter); "cast" = every character who speaks in the story so far, with "name" exactly as used in "sp" and "g" = gender m/f (keep earlier names: ${JSON.stringify(book.cast || [])}); "plan" = the plan of the whole story, exactly ${goal} short English lines, one per chapter, from chapter 1 to the ending in chapter ${goal} (if a plan was given: return it unchanged, adjust only chapters not yet written, and only if needed; chapters already written must match what really happened); "link" = one short, simple German sentence for the learner: ${chNo === 1 ? 'what the story is about (no spoilers)' : 'how this chapter continues right where the previous chapter ended (e.g. "Lucia und Marco gehen zum See und finden …")'}; "bible" = updated story notes in English for writing the next chapters (max 120 words): characters (name, who they are, 2–3 traits, how they speak), important places and facts, open questions and the hook at the end of this chapter, and a rough plan for the remaining chapters up to the ending in chapter ${goal} (if this is the last chapter: a short note how the story ended); "questions" = 3 multiple-choice questions in German about the content (not grammar), each with 3 short German options, "answer" = index of the correct one, "explain" = one short German sentence pointing to the place in the text.`,
    [{ role: 'user', content: `Write chapter ${book.chapters.length + 1}.` }], READ_SCHEMA, 16000);
  cost += r.cost;
  if (goodChapter(r.data)) break;
  }
  if (!goodChapter(r.data)) throw new Error('Claude hat ein leeres Kapitel geliefert – nichts gespeichert. Bitte nochmal versuchen.');
  const d = r.data;
  d.sentences = d.sentences.filter(x => x && x.t && x.t.trim());
  if (!book.title) book.title = d.book;
  const before = { bibleBefore: book.bible || '', planBefore: book.plan || null };
  if (d.bible) book.bible = d.bible;
  if (Array.isArray(d.plan) && d.plan.length) book.plan = d.plan;
  mergeCast(book, d.cast);
  book.chapters.push({ n: book.chapters.length + 1, title: d.title, link: d.link || '', ...before, sentences: d.sentences, summary: d.summary, questions: d.questions, lookups: [], ts: Date.now(), voiced: d.sentences.some(x => typeof x.sp === 'string') });
  book.ts = Date.now();
  persist();
  return cost;
}
function goodChapter(d) { return !!d && Array.isArray(d.sentences) && d.sentences.filter(x => x && x.t && x.t.trim()).length >= 2; }
let readBusy = null;
views.read = function (root, arg) {
  const [id, n, mode] = (arg || '').split('~');
  if (id === 'video') { videoSetup(root, n); return; }
  const book = id && books().find(b => b.id === id);
  // Wegweiser: nächstes Kapitel schreiben lassen (nur wenn kein ungelesenes da ist)
  if (book && n === 'new') {
    history.replaceState(null, '', '#read/' + book.id);
    const open = book.chapters.find(c => !c.readTs);
    if (open) location.hash = `#read/${book.id}~${open.n}`;
    else if (book.video) location.hash = `#read/${book.id}~${book.chapters.length}`;
    else if (readBusy) readBook(root, book);
    else nextChapter(root, book);
    return;
  }
  if (book && book.bites) { bitesSync(book); chainView(root, book, book.chapters[0]); return; }
  if (book && n) { const ch = book.chapters[Number(n) - 1]; if (ch) { if (mode === 'cards' || mode === 'sents') textRound(root, chapterSrc(book, ch), mode === 'sents'); else if (mode === 'chain') chainView(root, book, ch); else if (mode === 'probe') probeView(root, book, ch); else if (mode === 'retell' || mode === 'flow' || mode === 'again') { if (mode !== 'retell') { retellStep = mode === 'flow' ? { id: retellKey(book, ch), step: '432', round: 0, words: [] } : { id: retellKey(book, ch), step: 'say' }; history.replaceState(null, '', `#read/${book.id}~${ch.n}~retell`); } retellView(root, book, ch); } else (!mode && probeNeeded(ch) === 'pre' ? probeIntro : readChapter)(root, book, ch); return; } }
  if (book) { readBook(root, book); return; }
  const themes = readThemes();
  const opts = Object.assign({ theme: 0, len: 1, custom: '' }, load('sl.read', {}));
  if (opts.theme > themes.length) opts.theme = 0;
  const nCheck = talkCfg.key ? storyCards().length : 0;
  root.innerHTML = `<h1>📖 Lesen</h1>
    <p class="muted small">Geschichten in Kapiteln, passend zu deinem Wortschatz (Stufe ${talkStage().id}). Einfach lesen – unbekanntes Wort antippen, dann siehst du die Bedeutung. Nachgeschlagene Wörter kommen im nächsten Kapitel wieder vor.</p>
    ${books().filter(b => !b.bites).reverse().map(b => `<a class="card step" href="#read/${b.id}"><div class="num">📖</div>
      <div class="grow"><b>${esc(b.title || 'Geschichte')}</b><div class="meta">${esc(b.themeLabel)} · ${(() => { const st = storyState(b); return st.finished ? '🏆 geschafft' : `Kapitel ${st.n} von ${st.goal} · ${st.pct} %`; })()}</div></div><div>›</div></a>`).join('')}
    ${talkCfg.key && nCheck ? `<div class="card" id="rd-check"><b>🔍 Karten aus Geschichten prüfen</b>
      <p class="muted small">Manche Wortkarten aus Geschichten sind ungenau übersetzt (z. B. „sai“ = „weiß“ statt „du weißt“). Claude Haiku prüft deine ${nCheck} Karten mit ihrem Satz und korrigiert nur, was falsch ist. Dein Lernstand bleibt. Geschätzt unter 1 Cent.${load('sl.cardcheck.' + settings.lang, null) ? ` Zuletzt geprüft: ${new Date(load('sl.cardcheck.' + settings.lang, null).ts).toLocaleDateString('de-DE')}.` : ''}</p>
      <button class="btn" id="rd-check-go" ${cardCheckBusy ? 'disabled' : ''}>${cardCheckBusy ? '🤖 Claude prüft …' : '🔍 Jetzt prüfen'}</button><div id="rd-check-out"></div></div>` : ''}
    ${videoCard()}
    <div class="card">
      <b>Neue Geschichte</b>
      ${talkCfg.key ? `
      <label>Thema</label>
      ${chips('rd-theme', themes.concat([{ l: '✏️ Eigenes' }]), opts.theme, x => x.l)}
      <input type="text" id="rd-custom" placeholder="z. B. Ein Hund findet einen Schatz" value="${esc(opts.custom)}" ${opts.theme === themes.length ? '' : 'hidden'} style="margin-top:6px">
      <label for="rd-len">Länge pro Kapitel</label><select id="rd-len">${READ_LEN.map((x, i) => `<option value="${i}" ${i === opts.len ? 'selected' : ''}>${x.l}</option>`).join('')}</select>
      <button class="btn primary big" id="rd-go" style="margin-top:12px" ${readBusy ? 'disabled' : ''}>${readBusy === 'new' ? '🤖 Claude schreibt Kapitel 1 …' : '📖 Geschichte beginnen'}</button>
      <p class="muted small">Pro Kapitel grob 10–20 Cent (Schätzung), danach beliebig oft lesen und hören.</p>`
      : '<p class="small">Dafür brauchst du einen <a href="#talk/setup">Claude-Schlüssel</a>.</p>'}
    </div>`;
  if ($('#vd-link-go', root)) $('#vd-link-go', root).onclick = () => {
    const v = ytId($('#vd-link', root).value);
    if (!v) { toast('Das ist kein YouTube-Link'); return; }
    location.hash = '#read/video~' + v;
  };
  if (!talkCfg.key) return;
  if ($('#rd-check-go', root)) $('#rd-check-go', root).onclick = () => runCardCheck(root);
  const store = () => save('sl.read', opts);
  $$('.chips[data-name="rd-theme"] .chip', root).forEach(c => { c.onclick = () => { opts.theme = Number(c.dataset.i); store(); views.read(root); }; });
  $('#rd-custom', root).onchange = e => { opts.custom = e.target.value.trim(); store(); };
  $('#rd-len', root).onchange = e => { opts.len = Number(e.target.value); store(); };
  $('#rd-go', root).onclick = async () => {
    const custom = opts.theme === themes.length;
    if (custom) opts.custom = $('#rd-custom', root).value.trim();
    if (custom && !opts.custom) { toast('Bitte Thema eingeben'); return; }
    store();
    const book = { id: 'b' + uid(), ts: Date.now(), title: '', theme: custom ? opts.custom : themes[opts.theme].it, themeLabel: custom ? opts.custom : themes[opts.theme].l, len: READ_LEN[opts.len].k, goal: STORY_GOAL, chapters: [] };
    readBusy = 'new';
    views.read(root);
    try {
      const cost = await writeChapter(book);
      books().push(book);
      persist();
      toast(`Kapitel 1 fertig (≈ $${cost.toFixed(2)})`);
      readBusy = null;
      if (location.hash === '#read') location.hash = `#read/${book.id}~1`;
    } catch (e) { readBusy = null; toast(e.message); if (location.hash === '#read') views.read(root); }
  };
};
// Alte Wortkarten aus Geschichten/eigenen Texten nachträglich prüfen (Rückmeldung 22.12.2026: „sai“ stand als „weiß“ da).
// Eigene Karten (u:) mit dem ersten Satz, in dem sie vorkommen. Lernstand (state.srs) bleibt, nur die Bedeutung ändert sich.
function storyCards() {
  const srcs = books().flatMap(b => b.chapters.map(c => ({ lines: c.sentences }))).concat((state.texts || []).filter(t => t.lines && t.lines.length));
  const seen = new Map();
  srcs.forEach(src => textWordItems(src).forEach(x => {
    if (!x.id || !x.id.startsWith('u:') || seen.has(x.id)) return;
    const own = (state.words || []).find(w => w.id === x.id);
    const line = src.lines[x.s];
    if (own && line && line.t) seen.set(x.id, { id: x.id, own, sent: line.t, sentDe: line.de || '' });
  }));
  return [...seen.values()];
}
const CARD_CHECK_SCHEMA = { type: 'object', additionalProperties: false, required: ['fixes'], properties: { fixes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['i', 'de'], properties: { i: { type: 'integer' }, de: { type: 'string' } } } } } };
// Die alte Bedeutung steht auch in den gespeicherten Kapiteln/Texten (Antippen beim Lesen, „Im Text“ auf der Rückseite) – dort mit ändern
function fixTextWords(t, from, to) {
  const norm = v => (v || '').replace(/-/g, ' ').toLowerCase().replace(/\s+/g, ' ').trim();
  const clean = v => (v || '').replace(/[.,!?;:«»"“”„()…—–]+/g, '').trim().toLowerCase();
  const old = from.split(' / ').map(norm), keep = to.split(' / ').map(norm);
  const lines = books().flatMap(b => b.chapters.flatMap(c => c.sentences || [])).concat((state.texts || []).flatMap(x => x.lines || []));
  lines.forEach(l => (l.words || []).forEach(w => {
    if (clean(w.t) === t.toLowerCase() && old.includes(norm(w.de)) && !keep.includes(norm(w.de))) w.de = to;
  }));
}
let cardCheckBusy = false;
async function runCardCheck(root) {
  const items = storyCards();
  if (!items.length || cardCheckBusy) return;
  const lang = settings.lang === 'it' ? 'Italian' : 'English';
  cardCheckBusy = true;
  views.read(root);
  let cost = 0;
  const changed = [];
  try {
    for (let k = 0; k < items.length; k += 80) {
      const part = items.slice(k, k + 80);
      const list = part.map((x, i) => `${i}. word "${x.own.t}" | card says "${splitMeaning(x.own.d, x.id).de}" | sentence: ${x.sent}${x.sentDe ? ` (German: ${x.sentDe})` : ''}`).join('\n');
      const r = await callClaude(
        `You check German flashcards of a German-speaking beginner learning ${lang}. Each card: a ${lang} word, the German meaning on the card front, and a sentence where the word was used. The learner sees the German meaning and must say the ${lang} word, so the German must be correct and must point to exactly this form.
Report ONLY cards whose German is wrong or ambiguous, with a corrected short German meaning ("de"):
- Verb forms must name the person: "sai" → "du weißt" (not "weiß"), "so" → "ich weiß", "sa" → "er/sie weiß", "avevo" → "ich hatte", "andiamo" → "wir gehen".
- Wrong translation, wrong meaning for the word itself, wrong number or tense → fix it.
- Several meanings joined with " / " are fine if each one is a real meaning of the word; drop only the wrong ones.
- Keep it short, everyday German, no grammar terms. Numbers: German number word with digits in brackets, e.g. "vierzig (40)".
Leave correct cards out entirely. "i" = the number of the card in the list.`,
        [{ role: 'user', content: list }], CARD_CHECK_SCHEMA, 8000, { model: SPEAK_MODEL, effort: 'low' });
      cost += r.cost;
      ((r.data && r.data.fixes) || []).forEach(f => {
        const x = part[f.i];
        const de = (f.de || '').trim();
        if (!x || !de) return;
        const m = splitMeaning(x.own.d, x.id);
        if (m.de.trim() === de) return;
        changed.push({ t: x.own.t, from: m.de, to: de });
        fixTextWords(x.own.t, m.de, de);
        x.own.d = joinMeaning(Object.assign(m, { de }));
        x.own.ts = Date.now();
      });
    }
    persist();
    save('sl.cardcheck.' + settings.lang, { ts: Date.now(), n: changed.length });
    cardCheckBusy = false;
    if (location.hash !== '#read') return;
    views.read(root);
    const out = $('#rd-check-out', root);
    if (out) out.innerHTML = `<p class="small"><b>${changed.length ? `${changed.length} von ${items.length} Karten korrigiert` : `Alle ${items.length} Karten stimmen`}</b> (≈ $${cost.toFixed(3)})</p>`
      + (changed.length ? `<ul class="small">${changed.map(c => `<li><b>${esc(c.t)}</b>: <s>${esc(c.from)}</s> → ${esc(c.to)}</li>`).join('')}</ul><p class="muted small">Stimmt eine Korrektur nicht, kannst du die Karte in der Abfrage mit „✎ Korrigieren“ selbst ändern.</p>` : '');
  } catch (e) {
    cardCheckBusy = false;
    if (changed.length) persist();
    toast(e.message);
    if (location.hash === '#read') views.read(root);
  }
}
// ---------- 🎬 Geschichten mit Video (Test, Idee von Ricky 24.12.2026) ----------
// Ein YouTube-Video ansehen, seinen Text in der App lesen, Wörter/Sätze lernen, nacherzählen.
// Der Text kommt NICHT ins Repo (fremde Rechte): Nutzer fügt ihn selbst ein, er bleibt im Browser.
// Daraus wird ein normales Buch (state.books) mit book.video und genau einem Kapitel – Lesen, Karten,
// Nacherzählen und 4-3-2 laufen dann wie bei den eigenen Geschichten. Keine weiteren Kapitel.
// Seit 24.12.2026 (Ricky: „jedes Mal etwas tun kann nicht die Lösung sein“): fertig aufbereitete Geschichten in
// data/videos.js (VIDEO_PACKS, gebaut mit tools/video-pack.js). Text, Übersetzung, Wörter, Fragen sind mit AES-GCM
// verschlüsselt; den Schlüssel bekommt die App einmal per Link #vkey/<Schlüssel> (oder im QR-Code unter #talk/setup).
// Mit Schlüssel: ein Tipp → entschlüsseln → Buch anlegen, ohne Claude, ohne Kosten. Ohne Schlüssel: Text selbst einfügen.
const VIDEO_STORIES = typeof VIDEO_PACKS !== 'undefined' ? VIDEO_PACKS : [];
const b64bytes = s => Uint8Array.from(atob((s || '').replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function openVideoPack(pack) {
  const key = await crypto.subtle.importKey('raw', b64bytes(talkCfg.vkey), 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64bytes(pack.iv) }, key, b64bytes(pack.ct));
  const d = JSON.parse(new TextDecoder().decode(plain));
  const old = books().find(b => b.video === pack.id);
  if (old) return old;
  const book = { id: 'b' + uid(), ts: Date.now(), video: pack.id, title: pack.title, theme: 'video', themeLabel: '🎬 Video' + (pack.channel ? ' · ' + pack.channel : ''), len: 0, chapters: [] };
  mergeCast(book, d.cast);
  book.chapters.push({ n: 1, title: d.title || pack.title, sentences: d.sentences, summary: d.summary, questions: d.questions, lookups: [], ts: Date.now(), voiced: true });
  books().push(book);
  persist();
  return book;
}
views.vkey = function (root, arg) {
  history.replaceState(null, '', location.href.split('#')[0] + '#read');
  if (/^[\w-]{43}$/.test(arg || '')) { talkCfg.vkey = arg; saveTalkCfg(); toast('✓ Video-Geschichten freigeschaltet'); }
  else toast('Link unvollständig');
  views.read(root);
};
function ytId(v) {
  v = (v || '').trim();
  if (/^[\w-]{11}$/.test(v)) return v;
  const m = v.match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live)\/)([\w-]{11})/);
  return m ? m[1] : '';
}
function ytBox(book, small) {
  const v = book.video, meta = VIDEO_STORIES.find(x => x.id === v) || {};
  return `<div class="card" id="vd-box"${small ? ' style="padding:8px"' : ''}>
    <div class="yt"><iframe id="vd-frame" src="${ytSrc(v, meta.start, meta.end)}" title="Video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe></div>
    ${(meta.parts || []).length ? `<div class="chips" style="margin:6px 0 0">${meta.parts.map((x, i) => `<button class="chip" data-yt="${x.s}" data-end="${!i && meta.end ? meta.end : ''}">▶ ${esc(x.l)}</button>`).join('')}</div>` : ''}
    <p class="muted small" style="margin:6px 0 0">Spielt das Video hier nicht? <a href="https://www.youtube.com/watch?v=${v}" target="_blank" rel="noopener">Auf YouTube öffnen</a></p>
  </div>`;
}
// Sprungknöpfe im Video (Teil mit Untertiteln / Übersetzung / ohne)
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-yt]');
  const f = b && document.getElementById('vd-frame');
  if (!f) return;
  const v = f.src.match(/embed\/([\w-]{11})/)[1];
  f.src = ytSrc(v, Number(b.dataset.yt) || 0, Number(b.dataset.end) || 0) + '&autoplay=1';
});
// Rückmeldung 25.12.2026: englisches Intro nervt → Video startet beim ersten italienischen Satz (start) und hält vor
// der englischen Werbung nach dem ersten Durchgang an (end). Werte je Video in data/videos.js.
function ytSrc(v, start, end) {
  return `https://www.youtube-nocookie.com/embed/${v}?rel=0&playsinline=1${start ? '&start=' + start : ''}${end ? '&end=' + end : ''}`;
}
function videoCard() {
  const list = VIDEO_STORIES.filter(x => x.lang === settings.lang);
  const have = v => books().find(b => b.video === v);
  const ready = !!talkCfg.vkey;
  return `<div class="card" id="vd-card"><b>🎬 Geschichten mit Video</b>
    <p class="muted small">Video ansehen, Text dazu lesen, Wörter lernen, nacherzählen.${ready ? ' Fertig vorbereitet, ein Tipp genügt, kostenlos.' : ''}</p>
    ${list.map(x => { const b = have(x.id); return `<a class="card step" href="${b ? '#read/' + b.id : '#read/video~' + x.id}"><div class="num">🎬</div>
      <div class="grow"><b>${esc(x.title)}</b><div class="meta">${esc(x.level)} · ${x.min} Min. · ${esc(x.about)}${b ? ' · ✓ schon angelegt' : ''}</div></div><div>›</div></a>`; }).join('')}
    <label for="vd-link">Anderes Video: YouTube-Link</label>
    <div class="row"><input type="text" id="vd-link" class="grow" placeholder="https://youtu.be/…"><button class="btn" id="vd-link-go">Weiter</button></div>
  </div>`;
}
let videoBusy = false;
// Ein-Tipp-Link (Rückmeldung 24.12.2026: Transkript lässt sich am Handy nicht kopieren):
// #vtext/<YouTube-ID>.<Text als base64url> – Claude im Projekt schickt den Link, der Text steht nur in der Adresse
// (wird nicht an den Server geschickt, nicht im Repo). Text übernehmen, Adresse sofort bereinigen, Aufbereitung starten.
// Link bauen: node lernen/tools/video-link.js <YouTube-ID> <textdatei>
views.vtext = function (root, arg) {
  const [id, data] = (arg || '').split('.');
  const v = ytId(id);
  let text = '';
  try { text = decodeURIComponent(escape(atob((data || '').replace(/-/g, '+').replace(/_/g, '/')))); } catch (e) { /* unten */ }
  history.replaceState(null, '', location.href.split('#')[0] + (v ? '#read/video~' + v : '#read'));
  if (!v || text.split(/\s+/).length < 20) { toast('Link unvollständig'); views.read(root); return; }
  if (!books().find(b => b.video === v)) save('sl.videotext.' + v, text);
  videoSetup(root, v, true);
};
function videoSetup(root, v, auto) {
  v = ytId(v);
  if (!v) { location.hash = '#read'; return; }
  const old = books().find(b => b.video === v);
  if (old) { location.hash = '#read/' + old.id; return; }
  const meta = VIDEO_STORIES.find(x => x.id === v) || { title: '', channel: '' };
  if (meta.ct && talkCfg.vkey && !auto) {
    root.innerHTML = `<h1>🎬 ${esc(meta.title)}</h1><p class="muted">Wird geöffnet …</p>`;
    openVideoPack(meta).then(book => { if (location.hash === '#read/video~' + v) location.hash = `#read/${book.id}~1`; })
      .catch(() => { toast('Schlüssel passt nicht – Text selbst einfügen'); videoSetup(root, v, true); });
    return;
  }
  const draft = load('sl.videotext.' + v, '');
  root.innerHTML = `<div class="row between small"><a href="#read">‹ Alle Geschichten</a></div>
    <h1>🎬 ${esc(meta.title || 'Geschichte mit Video')}</h1>
    ${ytBox({ video: v })}
    <div class="card"><b>1. Video einmal ansehen</b>
      <p class="muted small">Erst nur zuschauen und die Bilder genießen. Alles verstehen musst du nicht.</p></div>
    <div class="card"><b>2. Text des Videos einfügen</b>
      <p class="muted small">Am einfachsten: Claude im Projekt schickt dir einen Link, der den Text mitbringt – antippen, fertig. Sonst: auf YouTube unter dem Video „…mehr“ → „Transkript anzeigen“, alles markieren und kopieren (am Computer am einfachsten). Zeitangaben, Wiederholungen und englische Teile räumt Claude auf. Der Text bleibt nur auf deinem Gerät.</p>
      <textarea id="vd-text" rows="7" placeholder="Text hier einfügen …">${esc(draft)}</textarea>
      ${talkCfg.key ? `<button class="btn primary big" id="vd-go" style="margin-top:10px" ${videoBusy ? 'disabled' : ''}>${videoBusy ? '🤖 Claude bereitet den Text vor …' : '📖 Daraus Lesetext + Karten machen'}</button>
      <p class="muted small">Claude teilt den Text in Sätze, übersetzt Satz und Wörter und macht 3 Fragen. Einmalig grob 10–20 Cent (Schätzung), danach kostenlos.</p>`
      : '<p class="small">Dafür brauchst du einen <a href="#talk/setup">Claude-Schlüssel</a>.</p>'}
    </div>`;
  $('#vd-text', root).oninput = e => save('sl.videotext.' + v, e.target.value);
  if (!$('#vd-go', root)) return;
  $('#vd-go', root).onclick = async () => {
    const text = $('#vd-text', root).value.trim();
    if (text.split(/\s+/).length < 20) { toast('Bitte den Text des Videos einfügen'); return; }
    videoBusy = true; videoSetup(root, v);
    try {
      const { book, cost } = await importVideoText(v, text, meta);
      videoBusy = false;
      localStorage.removeItem('sl.videotext.' + v);
      toast(`Text fertig (≈ $${cost.toFixed(2)})`);
      if (location.hash === '#read/video~' + v) location.hash = `#read/${book.id}~1`;
    } catch (e) { videoBusy = false; toast(e.message); if (location.hash === '#read/video~' + v) videoSetup(root, v); }
  };
  if (auto && !videoBusy && draft) $('#vd-go', root).click();
}
async function importVideoText(v, text, meta) {
  const lang = settings.lang === 'it' ? 'Italian' : 'English';
  let r, cost = 0;
  for (let k = 0; k < 2; k++) {
    r = await callClaude(
      `You prepare the text of a YouTube story video for a German-speaking beginner learning ${lang}. The learner pasted the video's transcript (often automatic captions: timestamps, no punctuation, small recognition errors; learner videos often tell the same story 2–3 times and have an English intro or outro).
Make ONE clean reading text of the story: keep exactly one telling of the story, drop timestamps, the repetitions and anything that is not part of the story (intro, "subscribe", vocabulary lists, English parts). Add punctuation and capital letters, put direct speech in ${settings.lang === 'it' ? '«…»' : '“…”'} quotes, fix only obvious recognition errors. Do NOT rewrite, simplify or add content – the text must match what is said in the video, so the learner can follow along. Write numbers as words.
Return: "book" = short title of the story in ${lang}; "title" = the same title; "sentences" = the text sentence by sentence in order – "t" one sentence, "de" its natural German translation, "para" = true if it starts a new paragraph, "sp" = name of the character whose words are spoken aloud in this sentence ("" if none), "words" = "t" split into its words in original order (punctuation attached) each with its German meaning IN THIS SENTENCE (several German words joined with hyphens); ${wordCtxRule()} "summary" = 2–3 German sentences what happens incl. character names; "cast" = every character who speaks, "name" exactly as in "sp", "g" = gender m/f; "bible" = empty string; "questions" = 3 multiple-choice questions in German about the content (not grammar), each with 3 short German options, "answer" = index of the correct one, "explain" = one short German sentence pointing to the place in the text.`,
      [{ role: 'user', content: text.slice(0, 20000) }], READ_SCHEMA, 16000);
    cost += r.cost;
    if (goodChapter(r.data)) break;
  }
  if (!goodChapter(r.data)) throw new Error('Claude hat keinen Text geliefert – nichts gespeichert. Bitte nochmal versuchen.');
  const d = r.data;
  d.sentences = d.sentences.filter(x => x && x.t && x.t.trim());
  const book = { id: 'b' + uid(), ts: Date.now(), video: v, title: meta.title || d.book, theme: 'video', themeLabel: '🎬 Video' + (meta.channel ? ' · ' + meta.channel : ''), len: 0, chapters: [] };
  mergeCast(book, d.cast);
  book.chapters.push({ n: 1, title: meta.title || d.title, sentences: d.sentences, summary: d.summary, questions: d.questions, lookups: [], ts: Date.now(), voiced: true });
  books().push(book);
  persist();
  return { book, cost };
}
function readBook(root, book) {
  save('sl.readcur', book.id);
  root.innerHTML = `<div class="row between small"><a href="#read">‹ Alle Geschichten</a><a href="#read" id="rd-newstory">➕ Neue Geschichte</a></div>
    <h1>${book.video ? '🎬' : '📖'} ${esc(book.title)}</h1>
    <p class="muted small">${esc(book.themeLabel)}</p>
    ${(() => { const st = storyState(book); return `<div class="card" id="rd-goal"><div class="row between"><b>🏁 ${st.finished ? 'Geschichte geschafft' : `Kapitel ${st.n} von ${st.goal}`}</b><span class="muted small">${st.pct} %</span></div>
      <div class="chips" style="margin:6px 0">${chapterDots(st)}</div><div class="progress"><div style="width:${st.pct}%"></div></div>
      ${st.finished ? storyDoneCard(st) : st.next ? `<a class="btn primary" id="rd-goal-go" href="${st.next.href}" style="display:block;margin-top:8px;text-align:center">▶ Weiter: ${st.next.icon} ${esc(st.next.title)}</a>` : ''}</div>`; })()}
    ${book.video ? ytBox(book) : ''}
    ${book.chapters.map(c => `<a class="card step ${c.readTs ? 'done' : ''}" href="#read/${book.id}~${c.n}"><div class="num">${c.readTs ? '✓' : c.n}</div>
      <div class="grow"><b>${esc(c.title)}</b><div class="meta">${c.sentences.length} Sätze${c.score !== undefined ? ` · Fragen ${c.score}/${c.questions.length}` : ''}${(() => { const w = textStats(chapterSrc(book, c)).w; return w.total ? ` · Wörter ${w.sure}/${w.total} sitzen` : ''; })()}${(c.lookups || []).length ? ` · ${c.lookups.length} nachgeschlagen` : ''}</div></div><div>›</div></a>`).join('')}
    ${talkCfg.key && book.chapters.length < bookGoal(book) ? `<button class="btn big" id="rd-next" ${readBusy ? 'disabled' : ''}>${readBusy === book.id ? '🤖 Claude schreibt …' : `✍️ ${book.chapters.length + 1 === bookGoal(book) ? 'Letztes ' : ''}Kapitel ${book.chapters.length + 1} von ${bookGoal(book)} schreiben`}</button>` : ''}
    <button class="btn danger small" id="rd-del" style="margin-top:12px">Nur diese Geschichte löschen</button>`;
  if ($('#rd-next', root)) $('#rd-next', root).onclick = () => nextChapter(root, book);
  $('#rd-del', root).onclick = () => {
    if (!confirm(`Nur diese eine Geschichte löschen: „${book.title || 'ohne Titel'}“ (${book.chapters.length} Kapitel)?\n\nDeine anderen Geschichten und deine gelernten Karten bleiben.`)) return;
    state.books = books().filter(b => b !== book);
    markDeleted(book.id);
    persist();
    location.hash = '#read';
  };
}
async function nextChapter(root, book) {
  if (book.chapters.length >= bookGoal(book)) { readBook(root, book); return; } // Geschichte hat ihr Ende
  readBusy = book.id;
  readBook(root, book);
  try {
    const cost = await writeChapter(book);
    toast(`Kapitel ${book.chapters.length} fertig (≈ $${cost.toFixed(2)})`);
    readBusy = null;
    if (location.hash.startsWith('#read/' + book.id)) location.hash = `#read/${book.id}~${book.chapters.length}`;
  } catch (e) { readBusy = null; toast(e.message); if (location.hash === '#read/' + book.id) readBook(root, book); }
}
// Rückmeldung 24.12.2026: „Kapitel 2 hat nichts mit Kapitel 1 zu tun“ → letztes Kapitel neu schreiben lassen.
// Story-Notizen/Plan auf den Stand vor dem misslungenen Kapitel zurück; klappt das Schreiben nicht, bleibt das alte Kapitel.
async function rewriteLast(book) {
  const old = book.chapters[book.chapters.length - 1];
  if (!old || old.n < 2) return;
  const keep = { bible: book.bible, plan: book.plan };
  book.chapters.pop();
  // ältere Kapitel ohne gemerkten Stand: Notizen könnten schon das misslungene Kapitel enthalten → leeren
  book.bible = old.bibleBefore !== undefined ? old.bibleBefore : '';
  if (old.planBefore !== undefined) book.plan = old.planBefore || null;
  readBusy = book.id;
  location.hash = '#read/' + book.id;
  try {
    const cost = await writeChapter(book);
    toast(`Kapitel ${book.chapters.length} neu geschrieben (≈ $${cost.toFixed(2)})`);
    readBusy = null;
    location.hash = `#read/${book.id}~${book.chapters.length}`;
  } catch (e) {
    book.chapters.push(old); Object.assign(book, keep); persist();
    readBusy = null; toast(e.message + ' – das alte Kapitel bleibt.'); route();
  }
}
// Wörter aus Sätzen mit Wort-für-Wort-Übersetzung (Lesekapitel, eigene Texte)
function chapterWords(ch) {
  const clean = t => t.replace(/[.,!?;:«»"“”„()…—–]+/g, '').trim();
  const seen = new Map();
  ch.sentences.forEach((s, i) => (s.words || []).forEach(w => {
    const t = clean(w.t), de = (w.de || '').replace(/-/g, ' ').trim();
    if (!t || !de) return;
    const k = t.toLowerCase();
    // Namen und gleich geschriebene Wörter (Marco = Marco) brauchen keine Karte
    if (de.toLowerCase() === k) return;
    if (!seen.has(k)) seen.set(k, { t, de, ctx: w.ctx || '', base: w.base || '', s: i });
  }));
  return [...seen.values()];
}
// Lesekapitel als Quelle für textRound()/textStats() (Wörter-Runden wie bei eigenen Texten)
function chapterSrc(book, ch) { return { lines: ch.sentences, title: ch.title, back: `#read/${book.id}~${ch.n}`, islandId: 'read-' + book.id, islandTitle: '📖 ' + book.title, book, ch }; }

// ---------- 🔊 Google-Stimmen fürs Vorlesen (Rückmeldung 22.12.2026: Erzähler + eigene Stimme pro Person) ----------
// Optional, eigener Google-Cloud-Schlüssel (talkCfg.gkey, nur in diesem Browser). Chirp 3 HD: 1 Mio. Zeichen/Monat frei, danach 30 $/Mio. (Preis 22.12.2026).
// Ton wird je Text+Stimme in IndexedDB gespeichert → Wiederholen kostet nichts. Ohne Schlüssel oder bei Fehler: Handy-Stimme wie bisher.
const ttsDB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('sl-tts', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('a');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const tx = db.transaction('a', mode);
      const req = fn(tx.objectStore('a'));
      tx.oncomplete = () => res(req ? req.result : undefined);
      tx.onerror = () => rej(tx.error);
    });
  };
  return { get: k => run('readonly', st => st.get(k)), put: (k, v) => run('readwrite', st => st.put(v, k)) };
})();
const GTTS = 'https://texttospeech.googleapis.com/v1/';
function gttsOn() { return !!talkCfg.gkey; }
function gttsChars() { return load('sl.ttschars', {})[new Date().toISOString().slice(0, 7)] || 0; }
async function gttsFetch(path, body) {
  const r = await fetch(GTTS + path, { method: body ? 'POST' : 'GET', headers: Object.assign({ 'x-goog-api-key': talkCfg.gkey }, body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Google-Stimme: ' + ((j.error && j.error.message) || r.status));
  return j;
}
// Chirp-3-HD-Stimmen der Lernsprache, nach Geschlecht, einmal pro Gerät geholt
async function gttsVoices(code = langCode()) {
  const ck = 'sl.gvoices.' + code, have = load(ck, null);
  if (have && have.m && have.f) return have;
  const j = await gttsFetch('voices?languageCode=' + code);
  const vs = (j.voices || []).filter(v => /Chirp3-HD/.test(v.name) && (v.languageCodes || []).includes(code)).sort((a, b) => a.name.localeCompare(b.name));
  const out = { m: vs.filter(v => v.ssmlGender === 'MALE').map(v => v.name), f: vs.filter(v => v.ssmlGender === 'FEMALE').map(v => v.name) };
  if (!out.m.length && !out.f.length) throw new Error('Google-Stimme: keine Chirp-3-HD-Stimme für ' + code);
  if (!out.m.length) out.m = out.f; if (!out.f.length) out.f = out.m;
  save(ck, out);
  return out;
}
// Erzähler fest, jede Person bekommt beim ersten Auftritt eine eigene Stimme ihres Geschlechts (gespeichert im Buch)
async function gttsVoiceFor(book, sp) {
  const vs = await gttsVoices();
  const narrator = vs.m.find(n => /Charon/.test(n)) || vs.m[0];
  if (!sp) return narrator;
  book.voiceMap = book.voiceMap || {};
  if (book.voiceMap[sp]) return book.voiceMap[sp];
  const c = (book.cast || []).find(x => x.name === sp) || {};
  const pool = vs[c.g === 'm' ? 'm' : 'f'];
  const used = new Set(Object.values(book.voiceMap).concat(narrator));
  const v = pool.find(n => !used.has(n)) || pool[Object.keys(book.voiceMap).length % pool.length];
  book.voiceMap[sp] = v; persist();
  return v;
}
const gttsMem = new Map();
function gttsClip(text, voice) {
  const k = voice + '|' + text;
  if (!gttsMem.has(k)) gttsMem.set(k, (async () => {
    let b64 = await ttsDB.get(k).catch(() => null);
    if (!b64) {
      const j = await gttsFetch('text:synthesize', { input: { text }, voice: { languageCode: voice.split('-').slice(0, 2).join('-'), name: voice }, audioConfig: { audioEncoding: 'MP3' } });
      b64 = j.audioContent;
      const u = load('sl.ttschars', {}), mo = new Date().toISOString().slice(0, 7);
      u[mo] = (u[mo] || 0) + text.length; save('sl.ttschars', u);
      ttsDB.put(k, b64).catch(() => {});
    }
    return 'data:audio/mpeg;base64,' + b64;
  })().catch(e => { gttsMem.delete(k); throw e; }));
  return gttsMem.get(k);
}
// Satz in Teile: Wörtliche Rede in «…» / “…” / "…" spricht die Person (s.sp), der Rest der Erzähler
function speechParts(s) {
  const t = s.t, sp = s.sp || '';
  if (!sp) return [{ t, sp: '' }];
  const re = /(«[^»]*»|“[^”]*”|"[^"]*")/g;
  if (!re.test(t)) return [{ t, sp }];
  return t.split(re).map(x => x.trim()).filter(x => /\p{L}/u.test(x)).map(x => /^[«“"]/.test(x) ? { t: x, sp } : { t: x, sp: '' });
}
let gttsAudio = null;
function gttsStop() { if (gttsAudio) { gttsAudio.pause(); gttsAudio.onended = null; gttsAudio = null; } }
function gttsPlay(url, token) {
  return new Promise(res => {
    if (token && token.stop) return res();
    const a = new Audio(url);
    gttsAudio = a;
    a.playbackRate = settings.rate || 1;
    a.onended = a.onerror = a.onpause = () => res(); // pause = gestoppt (stopSpeech)
    a.play().catch(() => res());
    if (token) token.audio = a;
  });
}
async function sentenceParts(book, s) { return Promise.all(speechParts(s).map(async p => ({ t: p.t, voice: await gttsVoiceFor(book, p.sp) }))); }
// Einen Satz vorlesen; Google-Stimmen wenn eingerichtet, sonst (oder bei Fehler) Handy-Stimme
async function readSentence(book, s, token, next) {
  if (gttsOn() && !(token && token.gfail)) {
    try {
      const parts = await sentenceParts(book, s);
      const urls = parts.map(p => gttsClip(p.t, p.voice));
      if (next) sentenceParts(book, next).then(ps => ps.forEach(p => gttsClip(p.t, p.voice).catch(() => {}))).catch(() => {}); // nächsten Satz schon laden
      for (const u of urls) { if (token && token.stop) return; await gttsPlay(await u, token); }
      return;
    } catch (e) { if (token) token.gfail = true; toast(e.message + ' – ich lese mit der Handy-Stimme weiter.'); }
  }
  // Handy-Stimmen (kostenlos): Teile wie bei Google, jede Person mit eigener Stimme oder verstellter Tonhöhe/Tempo
  for (const p of speechParts(s)) { if (token && token.stop) return; await speakP(p.t, deviceVoiceFor(book, p.sp)); }
}
// Rückmeldung 28.12.2026: Geschichte bei gesperrtem Bildschirm weiterhören, wie Musik bei Spotify (Handy in die Hosentasche,
// Kopfhörer). Vorher: pro Satz ein neuer Ton mit Pause dazwischen – Android hält die Seite in der Pause an; die Handy-Stimme
// bricht beim Sperren sowieso ab. Darum mit Google-Stimme das ganze Kapitel als EINE Tondatei (WAV) zusammenbauen und über ein
// einziges <audio> abspielen, Steuerung auf dem Sperrbildschirm über die Media Session. Ohne Google-Schlüssel geht das nicht.
const BOOK_RATE = 24000, BOOK_GAP = 0.45; // Abtastrate der Google-Stimmen, Pause zwischen Sätzen (s)
let bookPack = null, bookAudio = null, bookEnd = null, bookPcm = null;
// Rückmeldung 28.12.2026 abends: „teilweise zu schnell, komme nicht mit“ + „Blöcke, die ich immer wieder hören kann“.
// Tempo nur fürs Vorlesen der Geschichten (Pause zwischen Sätzen wächst mit), Stücke = je 2–3 Sätze 2×/3× hintereinander.
const STORY_TEMPOS = [['slow', '🐢 Langsam', 0.75, 0.9], ['mid', 'Mittel', 0.85, 0.6], ['norm', 'Normal', 1, 0.45]];
function storyTempo() { return STORY_TEMPOS.find(t => t[0] === settings.storyTempo) || STORY_TEMPOS[1]; }
const STORY_CHUNKS = [[0, 'Ganzes Kapitel'], [2, 'Stücke 2×'], [3, 'Stücke 3×']];
// Abspiel-Reihenfolge: [{ i, gap }] – ohne Stücke jeder Satz einmal, mit Stücken (wie beim Mitsprechen, ≤ 3 Sätze) jedes Stück k×
function playOrder(ch) {
  const gap = storyTempo()[3], k = settings.storyChunk || 0;
  if (!k) return ch.sentences.map((x, i) => ({ i, gap }));
  const out = [];
  chainChunks(ch).forEach(c => { for (let r = 0; r < k; r++) c.forEach((i, j) => out.push({ i, gap: j < c.length - 1 ? gap : r < k - 1 ? 1.5 : 2.5 })); });
  return out;
}
function bookAudioOk() { return gttsOn() && !!(window.OfflineAudioContext || window.webkitOfflineAudioContext) && !!window.Audio; }
async function chapterAudio(book, ch, onProgress) {
  const pkey = book.id + '|' + ch.n + '|' + ch.sentences.map(s => (s.sp || '') + ':' + s.t).join('|');
  const order = playOrder(ch), key = pkey + '|' + JSON.stringify(order);
  if (bookPack && bookPack.key === key) return bookPack;
  const pcm = bookPcm && bookPcm.key === pkey ? bookPcm.pcm : await chapterPcm(book, ch, onProgress);
  bookPcm = { key: pkey, pcm };
  return buildBookWav(key, pcm, order);
}
// Alle Sätze einmal laden und entpacken (bleibt fürs letzte Kapitel im Speicher, Tempo/Stücke wechseln ohne neu zu laden)
async function chapterPcm(book, ch, onProgress) {
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new Ctx(1, 1, BOOK_RATE); // nur zum Entpacken, spielt nichts ab (kein Bluetooth-Problem wie mit AudioContext)
  const n = ch.sentences.length, pcm = new Array(n);
  let done = 0;
  const one = async i => {
    const parts = await sentenceParts(book, ch.sentences[i]);
    const bufs = [];
    for (const p of parts) {
      const ab = await (await fetch(await gttsClip(p.t, p.voice))).arrayBuffer();
      bufs.push((await ctx.decodeAudioData(ab)).getChannelData(0));
    }
    pcm[i] = bufs;
    onProgress && onProgress(++done, n);
  };
  for (let i = 0; i < n; i += 4) await Promise.all([i, i + 1, i + 2, i + 3].filter(k => k < n).map(one)); // je 4 Sätze gleichzeitig laden
  return pcm;
}
function buildBookWav(key, pcm, order) {
  const total = order.reduce((sum, o) => sum + pcm[o.i].reduce((x, b) => x + b.length, 0) + Math.round(o.gap * BOOK_RATE), 0);
  const buf = new ArrayBuffer(44 + total * 2), v = new DataView(buf);
  const str = (o, s) => { for (let k = 0; k < s.length; k++) v.setUint8(o + k, s.charCodeAt(k)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + total * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, BOOK_RATE, true);
  v.setUint32(28, BOOK_RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, total * 2, true);
  const marks = [];
  let pos = 0;
  order.forEach(({ i, gap }) => {
    const t0 = pos / BOOK_RATE;
    pcm[i].forEach(b => { for (let k = 0; k < b.length; k++) v.setInt16(44 + (pos++) * 2, Math.max(-1, Math.min(1, b[k])) * 32767, true); });
    pos += Math.round(gap * BOOK_RATE); // Stille ist schon 0
    marks.push({ i, t0, t1: pos / BOOK_RATE });
  });
  if (bookPack) URL.revokeObjectURL(bookPack.url);
  bookPack = { key, url: URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })), marks, dur: total / BOOK_RATE };
  return bookPack;
}
function bookStop() {
  if (bookAudio) { const a = bookAudio; a.onpause = a.onplay = a.onended = a.onerror = a.ontimeupdate = null; a.pause(); }
  if ('mediaSession' in navigator && bookEnd) {
    const ms = navigator.mediaSession;
    ['play', 'pause', 'stop', 'previoustrack', 'nexttrack', 'seekbackward', 'seekforward'].forEach(k => { try { ms.setActionHandler(k, null); } catch (e) {} });
    ms.metadata = null; ms.playbackState = 'none';
  }
  const f = bookEnd; bookEnd = null; if (f) f();
}
// Rückmeldung 28.12.2026 (Einschlafen): wie lange vorlesen – 1×/3×/5×/10× oder 5/10/15/30 Minuten oder endlos.
const STORY_RUNS = [['x1', '1×'], ['x3', '3×'], ['x5', '5×'], ['x10', '10×'], ['m5', '5 Min.'], ['m10', '10 Min.'], ['m15', '15 Min.'], ['m30', '30 Min.'], ['loop', 'endlos']];
function storyRun(book) { return settings.storyRun || (book && book.loop ? 'loop' : 'x1'); }
// { reps } = so oft, { mins } = so lange (endet am Satzende, die letzten 20 s leiser), {} = endlos
function storyRunOpts(v) { const n = Number(v.slice(1)); return v[0] === 'x' ? { reps: n } : v[0] === 'm' ? { mins: n } : {}; }
// Dauer eines Durchgangs in Sekunden: genau aus dem Ton, sonst geschätzt (≈ 14 Zeichen pro Sekunde + Pausen)
function chapterSecs(ch) {
  const r = storyTempo()[2], order = playOrder(ch);
  if (bookPack && bookPack.chKey === ch && bookPack.key.endsWith('|' + JSON.stringify(order))) return bookPack.dur / r;
  return order.reduce((x, o) => x + ch.sentences[o.i].t.length / 14 + o.gap, 0) / r;
}
function minsText(sec) { const m = sec / 60; return m < 1 ? 'unter 1 Min.' : `ca. ${Math.round(m)} Min.`; }
function storyRunText(ch, v) {
  const one = chapterSecs(ch), o = storyRunOpts(v);
  const est = bookPack && bookPack.chKey === ch && bookPack.key.endsWith('|' + JSON.stringify(playOrder(ch))) ? '' : ' (geschätzt)';
  if (o.reps) return `⏱ Kapitel ${minsText(one)}${est}${o.reps > 1 ? ` · ${o.reps}× ≈ ${minsText(one * o.reps).replace('ca. ', '')}` : ''}`;
  if (o.mins) { const end = new Date(Date.now() + o.mins * 60000); return `⏱ Kapitel ${minsText(one)}${est} · ${o.mins} Min. ≈ ${Math.max(1, Math.round(o.mins * 60 / one))}× · Ende ca. ${end.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`; }
  return `⏱ Kapitel ${minsText(one)}${est} · läuft bis Stopp`;
}
// Kapitel-Ton abspielen; onMark(i) bei jedem neuen Satz. Promise endet am Schluss (ohne Schleife) oder bei Stopp.
function playChapterAudio(book, ch, pack, onMark, run = {}) {
  bookStop();
  return new Promise(res => {
    const a = bookAudio = bookAudio || new Audio();
    bookEnd = res;
    a.src = pack.url;
    a.loop = run.reps !== 1;
    a.volume = 1;
    a.playbackRate = storyTempo()[2];
    const until = run.mins ? Date.now() + run.mins * 60000 : 0, FADE = 20000;
    let cur = -1, last = 0, rounds = 0;
    const at = () => { const t = a.currentTime, k = pack.marks.findIndex(x => t < x.t1); return k < 0 ? pack.marks.length - 1 : k; }; // Platz in der Reihenfolge
    a.ontimeupdate = () => {
      const t = a.currentTime;
      if (t < last - 1 && !a.seeking && cur === pack.marks.length - 1) { rounds++; if (run.reps && rounds >= run.reps) return bookStop(); } // von vorn = ein Durchgang fertig
      last = t;
      const i = at();
      if (until) {
        const left = until - Date.now();
        if (left < FADE) a.volume = Math.max(0.2, left / FADE); // zum Einschlafen leiser werden
        if (left <= 0 && (i !== cur || left < -20000)) return bookStop(); // am Satzende aufhören
      }
      if (i !== cur) { cur = i; onMark(pack.marks[i].i); }
    };
    a.onended = () => { if (!a.loop) bookStop(); };
    a.onerror = () => bookStop();
    const seek = t => { last = t; a.currentTime = t; };
    const jump = d => { const i = Math.max(0, Math.min(pack.marks.length - 1, at() + d)); seek(pack.marks[i].t0); };
    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      try { ms.metadata = new MediaMetadata({ title: ch.title, artist: book.title, album: 'Sprachtraining', artwork: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] }); } catch (e) {}
      const h = (k, f) => { try { ms.setActionHandler(k, f); } catch (e) {} };
      h('play', () => a.play());
      h('pause', () => a.pause());
      h('stop', () => bookStop());
      h('previoustrack', () => jump(-1)); // ⏮ = Satz zurück
      h('nexttrack', () => jump(1)); // ⏭ = Satz weiter
      h('seekbackward', () => seek(Math.max(0, a.currentTime - 10)));
      h('seekforward', () => { a.currentTime = Math.min(a.duration || 0, a.currentTime + 10); });
      a.onplay = () => { ms.playbackState = 'playing'; };
      a.onpause = () => { ms.playbackState = 'paused'; };
    }
    a.play().catch(() => bookStop());
  });
}
// Rückmeldung 23.12.2026: Personen auch ohne Google-Schlüssel unterscheiden. Android hat oft nur eine italienische Stimme →
// dann Tonhöhe + Tempo: Männer tiefer, Frauen höher, die zweite Person gleichen Geschlechts noch etwas anders.
const DEV_LOOK = { m: [[0.8, 0.95], [0.65, 1.05], [0.9, 0.88]], f: [[1.3, 1.0], [1.5, 1.08], [1.18, 0.92]] };
function deviceVoiceFor(book, sp) {
  const base = pickVoice(settings.lang);
  if (!sp) return base ? { voice: base } : {};
  const cast = book.cast || [];
  const c = cast.find(x => x.name === sp) || { g: 'f' };
  const g = c.g === 'm' ? 'm' : 'f';
  const n = Math.max(0, cast.filter(x => (x.g === 'm' ? 'm' : 'f') === g).findIndex(x => x.name === sp));
  // andere Gerätestimmen derselben Sprache: zugeordnete (Mann/Frau unter ⚙️) zuerst, sonst ungeordnete
  const others = storyVoices().filter(v => !base || v.name !== base.name);
  const pool = others.filter(v => (settings.voiceGender || {})[v.name] === g);
  const rate = settings.rate || 0.9;
  if (pool.length > n) return { voice: pool[n], rate };
  const look = DEV_LOOK[g][n % 3];
  return Object.assign(base ? { voice: base } : {}, { pitch: look[0], rate: rate * look[1] });
}
// Alte Kapitel ohne Sprecher-Angabe: einmal von Claude Haiku zuordnen lassen (geschätzt unter 0,1 Cent)
const SPEAKER_SCHEMA = { type: 'object', additionalProperties: false, required: ['cast', 'lines'], properties: {
  cast: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'g'], properties: { name: { type: 'string' }, g: { type: 'string', enum: ['m', 'f'] } } } },
  lines: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['i', 'sp'], properties: { i: { type: 'integer' }, sp: { type: 'string' } } } },
} };
async function tagSpeakers(book, ch) {
  const r = await callClaude(`You prepare a story chapter for an audiobook with a narrator and one voice per character. For every sentence that contains words spoken aloud by a character (direct speech), name that character. Use the same names as in the known cast: ${JSON.stringify(book.cast || [])}. Return "cast" = every speaking character with name and gender (m/f), "lines" = only the sentences with direct speech: "i" = sentence number, "sp" = character name.`,
    [{ role: 'user', content: ch.sentences.map((s, i) => `${i}: ${s.t}`).join('\n') }], SPEAKER_SCHEMA, 2000, { model: SPEAK_MODEL, effort: 'low' });
  mergeCast(book, r.data.cast);
  ch.sentences.forEach(s => { s.sp = ''; });
  (r.data.lines || []).forEach(l => { if (ch.sentences[l.i]) ch.sentences[l.i].sp = l.sp; });
  ch.voiced = true; book.ts = Date.now(); persist();
}
function mergeCast(book, cast) {
  book.cast = book.cast || [];
  (cast || []).forEach(c => { if (c && c.name && !book.cast.some(x => x.name === c.name)) book.cast.push({ name: c.name, g: c.g === 'm' ? 'm' : 'f' }); });
}

let readToken = null;
function readChapter(root, book, ch) {
  const isLast = ch.n === book.chapters.length;
  if (!ch.opened) { ch.opened = Date.now(); persist(); } // Text gesehen → keine Hör-Probe „vorher“ mehr
  const clean = t => t.replace(/[.,!?;:«»"“”„()…—–]+/g, '').trim();
  save('sl.readcur', book.id);
  root.innerHTML = `<div class="row between small"><a href="#read/${book.id}">‹ ${esc(book.title)}</a><a href="#read" id="rd-all">📚 Alle Geschichten</a></div>
    <h1 style="margin-bottom:4px">${esc(ch.title)}</h1>
    <p class="muted small">${book.video ? 'Text zum Video' : `Kapitel ${ch.n} von ${bookGoal(book)}${ch.n === bookGoal(book) ? ' (Finale)' : ''}`} · Wort antippen für die Bedeutung</p>
    ${ch.link && !book.video ? `<p class="small" style="margin:0 0 8px">${ch.n > 1 ? '↩ ' : '📖 '}${esc(ch.link)}</p>` : ''}
    ${isLast && ch.n > 1 && !book.video && talkCfg.key ? `<p class="muted small" style="margin:0 0 8px">Passt nicht zu Kapitel ${ch.n - 1}? <button class="btn small" id="rd-redo" ${readBusy ? 'disabled' : ''}>🔄 Neu schreiben</button></p>` : ''}
    ${probeNeeded(ch) === 'post' ? `<a class="card plan" id="rd-probe" href="#read/${book.id}~${ch.n}~probe" style="display:block;text-decoration:none;color:var(--text)"><b>👂 Hör-Probe nachher (1 Minute)</b><p class="small" style="margin:4px 0 0">Vorher hast du ${probePct(ch.probe.pre)} % verstanden. Wie viel ist es jetzt?</p></a>` : ''}
    ${book.video ? ytBox(book, true) : ''}
    <div class="row" style="margin-bottom:8px">
      <button class="btn grow" id="rd-play">▶ Vorlesen</button>
      <select id="rd-run" style="width:auto;padding:4px 6px" aria-label="Wie lange vorlesen">${STORY_RUNS.map(([v, l]) => `<option value="${v}" ${v === storyRun(book) ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <div class="row" style="margin-bottom:6px;gap:6px;flex-wrap:wrap">
      <select id="rd-tempo" style="width:auto;padding:4px 6px" aria-label="Tempo">${STORY_TEMPOS.map(([v, l]) => `<option value="${v}" ${v === storyTempo()[0] ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select id="rd-chunk" style="width:auto;padding:4px 6px" aria-label="Stücke">${STORY_CHUNKS.map(([v, l]) => `<option value="${v}" ${v === (settings.storyChunk || 0) ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <p class="small" id="rd-dur" style="margin:0 0 6px">${storyRunText(ch, storyRun(book))}</p>
    <p class="muted small" style="margin:0 0 8px">${gttsOn() ? '🔊 Erzähler + eigene Stimme pro Person (Google). 🎧 Läuft auch bei gesperrtem Handy weiter (Pause/Weiter auf dem Sperrbildschirm).' : '🗣 Erzähler + Personen mit Handy-Stimmen (kostenlos). Die Handy-Stimme stoppt, wenn du den Bildschirm sperrst. Mit <a href="#talk/setup">Google-Stimmen</a> klingt es natürlicher und läuft in der Hosentasche weiter.'}</p>
    ${sentRepSelect('rd-rep')}
    <div class="card reader" id="rd-text">${ch.sentences.map((s, i) => `${s.para && i ? '</p>' : ''}${s.para || !i ? '<p>' : ''}<span class="rs" data-s="${i}">${(s.words && s.words.length ? s.words : s.t.split(/\s+/).map(t => ({ t, de: '' }))).map((w, j) => `<span class="rw" data-w="${i}-${j}">${esc(w.t)}</span>`).join(' ')}</span> `).join('')}</p></div>
    <div id="rd-pop" class="rpop" hidden></div>
    ${(() => { const w = textStats(chapterSrc(book, ch)).w; const lang = LANGS[settings.lang].name; return w.total ? `<div class="card" id="rd-cards">
      <b>🃏 Wörter aus diesem Kapitel</b>
      <div class="chips" style="margin:6px 0">
        <button class="chip ${settings.cardRev ? '' : 'on'}" data-dir="0">Deutsch → ${lang}</button>
        <button class="chip ${settings.cardRev ? 'on' : ''}" data-dir="1">${lang} → Deutsch</button>
      </div>
      <p class="small">${w.total} Wörter · ${w.train} im Training · <b>${w.sure}</b> sitzen${w.due ? ` · <b>${w.due} fällig</b>` : ''}</p>
      <div class="progress" style="margin-bottom:8px"><div style="width:${w.sure / w.total * 100}%"></div></div>
      <p class="muted small">Wie die normale Abfrage: Nochmal / Schwer / Gut / Leicht, pro Runde ${TEXT_NEW_W} neue Wörter plus alles Fällige. Kleine Wörter (der, die, ihn, von …) kommen nicht einzeln, die lernst du in den Sätzen.</p>
      <a class="btn primary" href="#read/${book.id}~${ch.n}~cards">Wörter-Runde starten</a>
    </div>` : ''; })()}
    ${(() => { const st = textStats(chapterSrc(book, ch)).s; return st.total ? `<div class="card" id="rd-sents">
      <b>🃏 Sätze aus diesem Kapitel</b>
      <p class="small">${st.total} Sätze · ${st.train} im Training · <b>${st.sure}</b> sitzen${st.due ? ` · <b>${st.due} fällig</b>` : ''}</p>
      <p class="muted small">Deutsch sehen → selbst sagen. Pro Runde ${TEXT_NEW_S} neue Sätze plus alles Fällige. Zu lang? Nach dem Aufdecken ✂️ Aufteilen.</p>
      <a class="btn primary" href="#read/${book.id}~${ch.n}~sents">Sätze-Runde starten</a>
    </div>` : ''; })()}
    <div class="card" id="rd-quiz">${ch.readTs && ch.score !== undefined
      ? `<b>✅ Fragen erledigt: ${ch.score} von ${(ch.questions || []).length} richtig</b><p class="muted small">Musst du nicht nochmal machen.</p><button class="btn small" id="rd-qstart">Nochmal</button>`
      : '<b>✅ Hast du alles verstanden?</b><p class="muted small">3 Fragen zum Inhalt.</p><button class="btn primary" id="rd-qstart">Fragen starten</button>'}</div>
    <div class="card" id="rd-retell"><b>🗣 Nacherzählen</b>
      <p class="muted small">Erzähl das Kapitel auf ${LANGS[settings.lang].name} in deinen Worten, mit Stichwörtern als Hilfe. ${talkCfg.key ? 'Claude verbessert es, du liest die bessere Fassung einmal laut vor. ' : ''}Danach dieselbe Geschichte in 4, 3 und 2 Minuten – so wird Sprechen flüssig.${(ch.retell && ch.retell.rounds && ch.retell.rounds.length) ? ` <b>Schon ${ch.retell.rounds.length}× gemacht.</b>` : ''}</p>
      ${ch.retell && ch.retell.fb ? `<div class="row" style="flex-wrap:wrap;gap:8px"><a class="btn primary" href="#read/${book.id}~${ch.n}~again" id="rd-retell-go">🔁 Nochmal nacherzählen</a><a class="btn" href="#read/${book.id}~${ch.n}~flow" id="rd-flow-go">⏱ 4-3-2</a><a class="btn small" href="#read/${book.id}~${ch.n}~retell" id="rd-fb-go">Letzte bessere Fassung</a></div>` : `<a class="btn primary" href="#read/${book.id}~${ch.n}~retell" id="rd-retell-go">🗣 Nacherzählen</a>`}
      <a class="btn" href="#read/${book.id}~${ch.n}~chain" id="rd-chain-go" style="margin-top:8px">🎧 Mitsprechen (nur Ton, unterwegs)</a></div>
    ${isLast && book.chapters.length >= bookGoal(book) ? (storyState(book).finished ? storyDoneCard(storyState(book)) : '<p class="muted small" style="text-align:center">🏆 Das war das letzte Kapitel. Erledige die vier Schritte, dann ist die Geschichte geschafft.</p>') : isLast && talkCfg.key ? `<button class="btn big" id="rd-next" ${readBusy ? 'disabled' : ''}>✍️ ${book.chapters.length + 1 === bookGoal(book) ? 'Letztes ' : ''}Kapitel ${book.chapters.length + 1} von ${bookGoal(book)} schreiben</button>` : !isLast ? `<a class="btn big" href="#read/${book.id}~${ch.n + 1}" style="display:block">Weiter: Kapitel ${ch.n + 1}</a>` : ''}`;
  const pop = $('#rd-pop', root);
  const stopRead = () => {
    if (readToken) readToken.stop = true;
    readToken = null;
    stopSpeech();
    listening = false;
    $('#rd-play', root).textContent = '▶ Vorlesen';
    $$('.rs.now', root).forEach(x => x.classList.remove('now'));
  };
  $('#rd-rep', root).onchange = e => { settings.sentRep = Number(e.target.value); saveSettings(); };
  $$('.rw', root).forEach(el => {
    el.onclick = e => {
      e.stopPropagation();
      const [i, j] = el.dataset.w.split('-').map(Number);
      const s = ch.sentences[i];
      const w = (s.words || [])[j] || { t: el.textContent, de: '' };
      const word = clean(w.t);
      $$('.rw.sel', root).forEach(x => x.classList.remove('sel'));
      el.classList.add('sel');
      if (word && !(ch.lookups || []).includes(word)) { ch.lookups = (ch.lookups || []).concat(word); book.ts = Date.now(); persist(); }
      const exists = allWords().some(x => x.t.toLowerCase() === word.toLowerCase());
      pop.hidden = false;
      pop.innerHTML = `<div class="row between"><span><b>${esc(word)}</b> – ${esc(w.de || '?')}</span><button class="btn small" data-x>✕</button></div>
        ${w.ctx || w.base ? `<div class="small" style="margin-top:4px">${w.ctx ? '💡 ' + esc(w.ctx) : ''}${w.base ? ` · Grundform: <b>${esc(w.base)}</b>` : ''}</div>` : ''}
        <div class="muted small" style="margin-top:4px">${esc(s.de)}</div>
        <div class="row" style="margin-top:6px"><button class="btn small" data-say>🔊 Wort</button><button class="btn small" data-sent>🔊 Satz</button>
        <button class="btn small" data-add ${exists || !word ? 'disabled' : ''}>${exists ? 'schon in der Wortliste' : '＋ Wortliste'}</button></div>`;
      $('[data-x]', pop).onclick = () => { pop.hidden = true; el.classList.remove('sel'); if (readToken && readToken.sent !== undefined) stopRead(); };
      $('[data-say]', pop).onclick = () => speak(word);
      $('[data-sent]', pop).onclick = async e2 => {
        const b = e2.target;
        const same = readToken && readToken.sent === i;
        stopRead();
        if (same) return;
        const token = { stop: false, sent: i };
        readToken = token;
        listening = true;
        b.textContent = '■ Stopp';
        $(`.rs[data-s="${i}"]`, root).classList.add('now');
        await repeatSentence(s.t, {}, token);
        if (readToken === token) { stopRead(); b.textContent = '🔊 Satz'; }
      };
      $('[data-add]', pop).onclick = e2 => {
        state.words.push({ id: 'u:' + uid(), t: word, d: wordMeaning(w) || '?', ts: Date.now() });
        persist();
        e2.target.disabled = true; e2.target.textContent = '✓ in der Wortliste';
        toast(`„${word}“ kommt zu den neuen Wörtern – Bedeutung ggf. mit ✎ anpassen`);
      };
    };
  });
  // Vorlesen Satz für Satz mit Markierung
  const btn = $('#rd-play', root);
  const durShow = () => { $('#rd-dur', root).textContent = storyRunText(ch, storyRun(book)); };
  $('#rd-run', root).onchange = e => { settings.storyRun = e.target.value; saveSettings(); durShow(); };
  // Tempo sofort auch beim laufenden Vorlesen; Stücke gelten ab dem nächsten Start
  $('#rd-tempo', root).onchange = e => { settings.storyTempo = e.target.value; saveSettings(); durShow(); if (bookAudio && bookEnd) bookAudio.playbackRate = storyTempo()[2]; };
  $('#rd-chunk', root).onchange = e => { settings.storyChunk = Number(e.target.value); saveSettings(); durShow(); if (readToken) toast('Gilt ab dem nächsten ▶ Vorlesen.'); };
  btn.onclick = async () => {
    const wasAll = readToken && readToken.sent === undefined;
    stopRead();
    if (wasAll) return;
    const token = { stop: false };
    readToken = token;
    listening = true;
    if (!ch.voiced && talkCfg.key) {
      btn.textContent = '🤖 Stimmen verteilen …';
      try { await tagSpeakers(book, ch); } catch (e) { toast('Personen nicht erkannt – alles mit Erzählerstimme. ' + e.message); ch.voiced = true; }
      if (token.stop) return;
    }
    const mark = i => {
      $$('.rs', root).forEach(x => x.classList.toggle('now', Number(x.dataset.s) === i));
      const el = $(`.rs[data-s="${i}"]`, root);
      if (el && !document.hidden) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    // Mit Google-Stimme: ganzes Kapitel als eine Tondatei → läuft auch bei gesperrtem Bildschirm weiter
    if (bookAudioOk() && !token.gfail) {
      try {
        const pack = await chapterAudio(book, ch, (k, n) => { if (!token.stop) btn.textContent = `🎧 Wird vorbereitet … ${k}/${n}`; });
        if (token.stop) return;
        pack.chKey = ch;
        durShow();
        btn.textContent = '■ Stopp';
        await playChapterAudio(book, ch, pack, mark, storyRunOpts(storyRun(book)));
        if (readToken === token) stopRead();
        return;
      } catch (e) {
        if (token.stop) return;
        console.warn('Hörbuch', e);
        toast('Am Stück ging nicht – ich lese Satz für Satz (stoppt bei gesperrtem Bildschirm).');
      }
    }
    btn.textContent = '■ Stopp';
    const run = storyRunOpts(storyRun(book)), until = run.mins ? Date.now() + run.mins * 60000 : 0;
    let rounds = 0;
    const more = () => !token.stop && (run.reps ? rounds < run.reps : !until || Date.now() < until);
    do {
      const order = playOrder(ch), rate0 = settings.rate;
      settings.rate = storyTempo()[2]; // Tempo der Geschichte auch für Satz-für-Satz
      for (let k = 0; k < order.length && !token.stop && (!until || Date.now() < until); k++) {
        const { i, gap } = order[k];
        mark(i);
        await readSentence(book, ch.sentences[i], token, ch.sentences[(order[k + 1] || {}).i]);
        if (!token.stop) await wait(gap * 1000 / settings.rate);
      }
      settings.rate = rate0;
      rounds++;
      if (more()) await wait(2500);
    } while (more());
    if (readToken === token) stopRead();
  };
  if ($('#rd-next', root)) $('#rd-next', root).onclick = () => { location.hash = '#read/' + book.id; setTimeout(() => nextChapter($('#view'), book), 50); };
  if ($('#rd-redo', root)) $('#rd-redo', root).onclick = () => {
    if (!confirm(`Kapitel ${ch.n} neu schreiben lassen, passend zu Kapitel ${ch.n - 1}?\n\nDas jetzige Kapitel ${ch.n} wird ersetzt (grob 10–20 Cent). Schon gelernte Wörter bleiben.`)) return;
    rewriteLast(book);
  };
  // Verständnisfragen
  $$('#rd-cards [data-dir]', root).forEach(c => { c.onclick = () => { settings.cardRev = c.dataset.dir === '1'; saveSettings(); readChapter(root, book, ch); }; });
  $('#rd-qstart', root).onclick = () => {
    const box = $('#rd-quiz', root);
    let k = 0, right = 0;
    const qs = (ch.questions || []).filter(q => q.options && q.options.length >= 2);
    const show = () => {
      if (k >= qs.length) {
        const first = !ch.readTs;
        ch.score = right; ch.readTs = ch.readTs || Date.now(); book.ts = Date.now();
        if (first) addXP(5);
        dayLog().pRead = 1;
        persist();
        box.innerHTML = `<b>✅ ${right} von ${qs.length} richtig</b><p class="small">${right === qs.length ? 'Alles verstanden – stark!' : 'Schau dir die Stellen nochmal an – einfach nochmal lesen oder hören.'}</p>${pathNextLink(book, ch) || `<a class="btn primary" href="#read/${book.id}~${ch.n}~retell">🗣 Jetzt nacherzählen</a>`}`;
        return;
      }
      const q = qs[k];
      box.innerHTML = `<div class="muted small">Frage ${k + 1} / ${qs.length}</div><p><b>${esc(q.q)}</b></p>
        <div class="stack">${q.options.map((o, m) => `<button class="btn" data-o="${m}" style="width:100%">${esc(o)}</button>`).join('')}</div><div data-res></div>`;
      let done = false;
      $$('[data-o]', box).forEach(b => {
        b.onclick = () => {
          if (done) return;
          done = true;
          const ok = Number(b.dataset.o) === q.answer;
          if (ok) { right++; addXP(1); }
          $$('[data-o]', box).forEach(o => {
            const m = Number(o.dataset.o);
            if (m === q.answer) o.style.cssText += ';border-color:var(--good);color:var(--good);font-weight:600';
            else if (o === b) o.style.cssText += ';border-color:var(--bad);color:var(--bad)';
          });
          $('[data-res]', box).innerHTML = `<p class="small">${ok ? '✓ Richtig. ' : '✗ '}${esc(q.explain)}</p><button class="btn primary" data-next>Weiter</button>`;
          $('[data-next]', box).onclick = () => { k++; show(); };
        };
      });
    };
    show();
  };
}

// ---------- 🗣 Nacherzählen + 4-3-2 (Lesekapitel) ----------
// Idee: „vier Stränge“ (Paul Nation) – nach dem Lesen (Input) selbst sprechen mit Korrektur (Output),
// dann Flüssigkeit: dieselbe Geschichte in 4, 3, 2 Minuten erzählen (4-3-2). Wer dasselbe mehrmals
// erzählt, wird flüssiger als mit immer neuen Themen; erst korrigieren, dann schneller werden.
// Korrektur: Claude Haiku 5.5 (günstig, geschätzt unter 1 Cent). 4-3-2: ohne Claude, kostenlos.
// Ablauf in ch.retell = { said, fb: { summary, better, sentences }, cost, rounds: [{ ts, words: [n,n,n] }] }
const RETELL_ROUNDS = [240, 180, 120];
const RETELL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['summary', 'better', 'sentences'],
  properties: {
    summary: { type: 'string' },
    better: { type: 'string' },
    sentences: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['said', 't', 'd', 'why'], properties: { said: { type: 'string' }, t: { type: 'string' }, d: { type: 'string' }, why: { type: 'string' } } },
    },
  },
};
let retellStep = null; // { id: book+kapitel, step: 'say' | 'fb' | '432', round, words }
let retellBusy = false;
function retellKey(book, ch) { return book.id + '~' + ch.n; }
function wordCount(t) { return String(t || '').trim().split(/\s+/).filter(Boolean).length; }

function retellView(root, book, ch) {
  const key = retellKey(book, ch);
  if (!retellStep || retellStep.id !== key) retellStep = { id: key, step: ch.retell && ch.retell.fb ? 'fb' : 'say' };
  const r = ch.retell || (ch.retell = {});
  const back = `<a href="#read/${book.id}~${ch.n}" class="small">‹ ${esc(ch.title)}</a>`;
  const lang = LANGS[settings.lang].name;
  if (retellStep.step === '432') { retell432(root, book, ch, back); return; }
  if (retellStep.step === 'fb' && r.fb) {
    const fb = r.fb;
    root.innerHTML = `${back}<h1>🗣 Bessere Fassung${(r.tries || 1) > 1 ? ` <span class="muted small">· Versuch ${r.tries}</span>` : ''}</h1>
      <div class="notice" style="margin-bottom:8px">✅ Schritt „Nacherzählen“ geschafft. Alles hier unten ist Bonus.</div>
      <div class="card"><p>${esc(fb.summary)}</p>${r.cost ? `<p class="muted small">Kosten ${centText(r.cost)}</p>` : ''}</div>
      <div class="card"><b>1. Einmal laut vorlesen</b><p class="muted small">So hörst du dich selbst den richtigen Satz sagen.</p>
        <p class="reader" id="rt-better" style="font-size:18px">${esc(fb.better)}</p>
        <button class="btn" id="rt-hear">🔊 Erst anhören</button></div>
      ${(fb.sentences || []).length ? `<ul class="list card">${fb.sentences.map((x, i) => `<li><button class="btn small" data-p="${i}">🔊</button><div class="grow">
        ${x.said ? `<div class="d" style="text-decoration:line-through">${esc(x.said)}</div>` : ''}
        <div class="t">${esc(x.t)}</div><div class="d">${esc(x.d)}</div>
        <div class="why small">💡 <b>Warum so?</b> ${esc(x.why)}</div></div></li>`).join('')}</ul>
        <p class="muted small">✓ Diese Sätze sind schon in deiner Satz-Wiederholung (Insel „Nacherzählen“).</p>` : ''}
      <div class="card"><b>2. Nochmal erzählen</b><p class="muted small">Jetzt, wo du die bessere Fassung laut gelesen hast: dieselbe Geschichte noch einmal erzählen – ohne hinzuschauen. Der zweite Versuch ist meist deutlich besser. So oft du willst, jeder Versuch geschätzt unter 1 Cent.</p>
        <button class="btn big" id="rt-again">🔁 Nochmal nacherzählen</button></div>
      <div class="card"><b>3. Flüssig werden: 4-3-2</b><p class="muted small">Erzähl dieselbe Geschichte dreimal: in 4, dann 3, dann 2 Minuten. Nichts Neues lernen – nur flüssiger werden. Kostet nichts.</p>
        <button class="btn primary big" id="rt-432">⏱ 4-3-2 starten</button></div>
      ${(() => { const o = chapterSteps(book, ch).find(x => !x.done); return o && o.key === 'flow' ? '' : pathNextLink(book, ch); })()}`;
    $('#rt-hear', root).onclick = () => speak(fb.better);
    $$('[data-p]', root).forEach(b => { b.onclick = () => speak(fb.sentences[b.dataset.p].t); });
    $('#rt-432', root).onclick = () => { retellStep.step = '432'; retellStep.round = 0; retellStep.words = []; route(); };
    $('#rt-again', root).onclick = () => { retellStep.step = 'say'; route(); };
    return;
  }
  // Schritt 1: frei nacherzählen – Stichwörter als Stütze, „🇩🇪 Wort fehlt“ für Lücken (Erkennung hört nur eine Sprache)
  const kw = retellKeywords(ch);
  root.innerHTML = `${back}<h1>🗣 Nacherzählen</h1>
    <a class="card step" id="rt-chain" href="#read/${book.id}~${ch.n}~chain"><div class="num">🎧</div><div class="grow"><b>Unterwegs oder hängst fest? Mitsprechen</b><div class="meta">nur Ton, Stück für Stück – die Geschichte wächst Satz für Satz · ${esc(chainInfo(ch))}</div></div><div>›</div></a>
    ${!SR ? '<div class="notice warn">Dieser Browser hat keine Spracherkennung – du kannst tippen. Zum Sprechen Chrome (Android/PC) oder Safari (iPhone) nutzen.</div>' : ''}
    <div class="card"><p>Erzähl <b>auf ${lang}</b>, was in „${esc(ch.title)}“ passiert ist – in kurzen, einfachen Sätzen. Fehler sind egal, Pausen auch. <b>3 kurze Sätze reichen</b> – alles Weitere ist Bonus.</p>
      ${kw.length ? `<div class="small" style="margin-top:6px"><b>Stichwörter</b> <span class="muted">(in der Reihenfolge der Geschichte)</span></div>
      <div class="chips" id="rt-kw" style="margin:6px 0">${kw.map(w => `<span class="chip" title="${esc(w.de)}"><b>${esc(w.t)}</b> <span class="muted">${esc(w.de)}</span></span>`).join('')}</div>` : ''}
      <p class="muted small">Fehlt dir ein Wort? Tippe „🇩🇪 Wort fehlt“ und sag es auf Deutsch – danach geht es auf ${lang} weiter. Claude setzt dir das richtige Wort ein. Fertig? „✓ Fertig“.</p></div>
    ${SR ? `<div class="row"><button class="btn primary big grow" id="rt-mic" style="padding:18px;font-size:20px">🎙 Erzählen</button><button class="btn big" id="rt-de" style="padding:18px">🇩🇪 Wort fehlt</button></div>` : ''}
    <div class="card" id="rt-goal" style="margin-top:8px"></div>
    <textarea id="rt-text" rows="5" placeholder="Hier erscheint, was du sagst (oder tippen) …" style="margin-top:8px">${esc(r.draft || '')}</textarea>
    <button class="btn primary big" id="rt-check" style="margin-top:8px" ${retellBusy ? 'disabled' : ''}>${retellBusy ? '🤖 Claude verbessert …' : talkCfg.key ? '📝 Verbessern lassen' : '⏱ Weiter zu 4-3-2'}</button>
    <p class="muted small">${talkCfg.key ? 'Claude Haiku 5.5, geschätzt unter 1 Cent. ' : 'Ohne Claude-Schlüssel gibt es keine Korrektur – 4-3-2 geht trotzdem. '}</p>`;
  const ta = $('#rt-text', root);
  // Ziel-Anzeige: 3 kurze Sätze ≈ RETELL_MIN_WORDS Wörter (Spracherkennung setzt kaum Punkte, darum Wörter zählen)
  const goalBox = $('#rt-goal', root);
  const showGoal = () => {
    const n = wordCount(ta.value.replace(/\[DE:[^\]]*\]/g, ' x '));
    const ok = n >= RETELL_MIN_WORDS;
    goalBox.innerHTML = ok ? `<b>🎉 Geschafft!</b> <span class="small">3 Sätze sind erzählt. Du darfst jetzt aufhören und „Verbessern lassen“ drücken – alles Weitere ist Bonus.</span>`
      : `<div class="row between small"><b>🎯 Ziel: 3 kurze Sätze</b><span>${n} / ${RETELL_MIN_WORDS} Wörter</span></div><div class="progress" style="margin-top:6px"><div style="width:${Math.round(n / RETELL_MIN_WORDS * 100)}%"></div></div>`;
    goalBox.classList.toggle('done', ok);
  };
  showGoal();
  ta.oninput = () => { r.draft = ta.value; showGoal(); };
  const itBtn = $('#rt-mic', root), deBtn = $('#rt-de', root);
  if (itBtn) micToggle(itBtn, '🎙 Weiter erzählen', text => {
    ta.value = (r.draft ? r.draft + ' ' : '') + text; r.draft = ta.value; persist(); showGoal();
  }, live => { ta.value = (r.draft ? r.draft + ' ' : '') + (live || ''); showGoal(); });
  // Deutsch-Lücke: laufende Aufnahme in der Zielsprache beenden (Text bleibt), deutsch hören, danach weiter in der Zielsprache
  if (deBtn) deBtn.onclick = async () => {
    if (activeDictation && activeDictation.btn === deBtn) { activeDictation.stop(); return; }
    let resume = false;
    if (activeDictation && activeDictation.btn === itBtn) {
      resume = true;
      const prev = activeDictation;
      prev.stop();
      try { await prev.done; } catch (e) { /* Meldung kommt aus micToggle */ }
      await wait(80);
    } else cancelDictation();
    stopSpeech();
    const d = dictation(live => { ta.value = (r.draft ? r.draft + ' ' : '') + '[DE: ' + (live || '…') + ']'; }, 'de-DE', 20000);
    d.btn = deBtn;
    activeDictation = d;
    deBtn.textContent = '✓ Wort fertig';
    deBtn.classList.add('rec');
    let text = '';
    try { text = await d.done; } catch (e) { toast(e.message); }
    if (activeDictation === d) activeDictation = null;
    deBtn.textContent = '🇩🇪 Wort fehlt';
    deBtn.classList.remove('rec');
    ta.value = (r.draft ? r.draft + ' ' : '') + (text ? '[DE: ' + text + ']' : '');
    r.draft = ta.value.trim(); ta.value = r.draft; persist();
    if (resume && !d.cancelledByUser && location.hash.endsWith('~retell')) itBtn.click();
  };
  $('#rt-check', root).onclick = async () => {
    cancelDictation();
    const said = ta.value.trim();
    if (!talkCfg.key) { if (said) { r.ok = Date.now(); r.firstWords = r.firstWords || countWords(said); persist(); } retellStep.step = '432'; retellStep.round = 0; retellStep.words = []; route(); return; }
    if (!said) { toast('Erst erzählen'); return; }
    if (retellBusy) return;
    retellBusy = true; route();
    try {
      const fb = await retellCorrect(book, ch, said);
      r.firstWords = r.firstWords || countWords(said); r.said = said; r.fb = fb.data; r.cost = fb.cost; r.draft = ''; r.ts = Date.now(); r.tries = (r.tries || 0) + 1; r.ok = r.ok || Date.now();
      retellToIsland(fb.data.sentences);
      dayLog().retells = (dayLog().retells || 0) + 1;
      addXP(5);
      book.ts = Date.now();
      persist();
      retellStep.step = 'fb';
    } catch (e) { toast(e.message); }
    retellBusy = false;
    if (location.hash === `#read/${book.id}~${ch.n}~retell`) route();
  };
}

// 8–10 Schlüsselwörter des Kapitels (keine kleinen Wörter), über die Geschichte verteilt, in Textreihenfolge
function retellKeywords(ch, max = 10) {
  const items = chapterWords(ch).filter(x => !isSmallWord(x.t) && x.t.length > 2);
  const bySent = new Map();
  items.forEach(x => { const cur = bySent.get(x.s); if (!cur || x.t.length > cur.t.length) bySent.set(x.s, x); });
  // Viele Sätze: das längste Wort je Satz; kurzes Kapitel: alle Wörter
  let pick = (bySent.size >= max ? [...bySent.values()] : items).slice().sort((a, b) => a.s - b.s);
  if (pick.length > max) pick = Array.from({ length: max }, (_, i) => pick[Math.floor(i * pick.length / max)]);
  return pick.map(x => ({ t: x.t, de: x.de.split(/[,;/]/)[0].trim() }));
}

// Grobe Prüfung: sieht ein Text deutsch aus? (Häufige deutsche Wörter, die es im Italienischen/Englischen nicht gibt)
function looksGerman(t) {
  const w = String(t || '').toLowerCase().match(/[a-zäöüß]+/g) || [];
  if (w.length < 4) return false;
  const de = new Set('der die das und ist nicht mit ein eine einen auch sich auf dem den ich er sie wir aber sucht hat noch'.split(' '));
  return w.filter(x => de.has(x)).length / w.length > 0.15 || /[äöüß]/.test(t);
}
// Haiku schrieb die bessere Fassung einmal auf Deutsch (19.12.2026) – dann einmal neu fragen
async function retellCorrect(book, ch, said) {
  const r = await retellCorrectOnce(book, ch, said);
  if (!looksGerman(r.data.better)) return r;
  const r2 = await retellCorrectOnce(book, ch, said, true);
  r2.cost += r.cost;
  return r2;
}
async function retellCorrectOnce(book, ch, said, again) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  const story = ch.sentences.map(s => s.t).join(' ');
  return callClaude(
    `${settings.teen ? TEEN_RULES + '\n\n' : ''}You coach a German-speaking ${lang} learner (level ${talkStage().id}). The learner read a chapter of a graded reader and then retold it freely by voice (speech recognition: ignore punctuation, capitals and obvious recognition glitches). The goal is everyday speaking, not grammar knowledge.
Language: "better", "t" are ALWAYS in ${lang} – never German, even if the learner spoke German. Only "summary", "d" and "why" are German.
- "better": the learner's retelling rewritten in ${lang} as a native speaker would naturally say it. Keep the learner's content, order and simple style – fix mistakes, German words and unnatural phrasing, but do not add new content and do not make it longer or harder than needed. It will be read aloud by the learner. Write numbers as words.
- "sentences": the 2–3 places where a better sentence helps most. "said" = the learner's words verbatim, "t" = one short, reusable ${lang} sentence (max. about 12 words), natural and idiomatic, "d" = natural German translation, "why" = simple German like a good teacher, du-Form, 1–2 short sentences: a rule of thumb or an aha moment (e.g. "avevo: -vo heißt ich, früher"). No grammar jargon; if a grammar word is unavoidable, explain it in brackets.
- Parts written as "[DE: …]" are German words or phrases the learner did not know in ${lang}: put the natural ${lang} words into "better" and prefer these spots for "sentences". If most of the retelling is German, still write "better" as a simple ${lang} version at the learner's level and encourage them in "summary" to try it in ${lang} next time, using the keywords.
- "summary": 1–2 encouraging German sentences: what went well and one thing to watch. If the learner misunderstood the story, say so kindly.`,
    [{ role: 'user', content: `Chapter (${ch.title}):\n${story}\n\nLearner's retelling:\n${said}${again ? `\n\n(Important: write "better" in ${lang}, not in German.)` : ''}` }],
    RETELL_SCHEMA, 4000, { model: SPEAK_MODEL, effort: 'low' });
}

function retellToIsland(sents) {
  const id = 'retell-' + settings.lang;
  let isl = state.islands.find(i => i.id === id);
  if (!isl) { isl = { id, title: 'Nacherzählen', icon: '🗣', sentences: [], ts: Date.now() }; state.islands.push(isl); }
  (sents || []).filter(s => s.t && s.t.trim()).slice(0, 3).forEach(s => {
    if (isl.sentences.some(x => x.t === s.t.trim())) return;
    isl.sentences.push({ id: 's:' + uid(), t: s.t.trim(), d: (s.d || '').trim(), why: (s.why || '').trim(), said: s.said, prio: 1, ts: Date.now() });
  });
  isl.ts = Date.now();
}

function retell432(root, book, ch, back) {
  const st = retellStep, r = ch.retell;
  const k = st.round || 0;
  const mins = RETELL_ROUNDS.map(x => x / 60);
  if (k >= RETELL_ROUNDS.length) {
    const words = st.words || [];
    const wpm = words.map((n, i) => n ? Math.round(n / mins[i]) : 0);
    if (!st.saved) {
      st.saved = true;
      r.rounds = (r.rounds || []).concat([{ ts: Date.now(), words }]);
      const l = dayLog(); l.fluency = (l.fluency || 0) + 1;
      addXP(10); book.ts = Date.now(); persist();
    }
    root.innerHTML = `${back}<h1>🎉 4-3-2 geschafft</h1>
      <div class="card">${SR && words.some(Boolean) ? `<p>Wörter pro Minute:</p>
        <ul class="list">${wpm.map((n, i) => `<li><div class="grow">Runde ${i + 1} (${mins[i]} Min.)</div><b>${n || '–'}</b></li>`).join('')}</ul>
        <p class="small">${wpm[2] > wpm[0] ? 'Du bist schneller geworden – genau darum geht es.' : 'Tempo kommt mit der Zeit. Morgen nochmal dieselbe Geschichte erzählen hilft am meisten.'}</p>` : '<p>Dreimal dieselbe Geschichte erzählt – genau so wird Sprechen flüssig.</p>'}
        <p class="muted small">Grobe Zählung über die Spracherkennung, nicht genau.</p></div>
      ${pathNextLink(book, ch) || `<a class="btn primary big" href="#read/${book.id}~${ch.n}" style="display:block">Fertig – zurück zum Kapitel</a>`}`;
    retellStep = null;
    return;
  }
  const sec = RETELL_ROUNDS[k];
  root.innerHTML = `${back}<h1>⏱ Runde ${k + 1} von 3</h1>
    <div class="card" style="text-align:center">
      <div class="muted small">Dieselbe Geschichte auf ${LANGS[settings.lang].name}, diesmal in</div>
      <div style="font-size:34px;font-weight:700" id="rt-clock">${mins[k]}:00</div>
      <div class="progress" style="margin-top:8px"><div id="rt-bar" style="width:0%"></div></div>
      <div class="muted small" id="rt-count" style="margin-top:6px">${k ? 'Gleicher Inhalt, nur schneller und flüssiger.' : 'Erzähl in Ruhe alles, was dir einfällt.'}</div>
    </div>
    <button class="btn primary big" id="rt-start" style="padding:18px;font-size:20px">▶ Los (${mins[k]} Min.)</button>
    ${(() => { const kw = retellKeywords(ch); return kw.length ? `<div class="chips" style="margin:8px 0">${kw.map(w => `<span class="chip"><b>${esc(w.t)}</b> <span class="muted">${esc(w.de)}</span></span>`).join('')}</div>` : ''; })()}
    ${r.fb && r.fb.better ? `<details class="card small" style="margin-top:8px"><summary>Spickzettel: bessere Fassung</summary><p>${esc(r.fb.better)}</p></details>` : ''}
    <button class="btn small" id="rt-stop" style="margin-top:8px">Abbrechen</button>`;
  $('#rt-stop', root).onclick = () => { cancelDictation(); retellStep = null; location.hash = `#read/${book.id}~${ch.n}`; };
  $('#rt-start', root).onclick = () => {
    const btn = $('#rt-start', root);
    const hash = location.hash;
    const t0 = Date.now();
    let said = '', finished = false, d = null;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearInterval(tick);
      if (d) { d.stop(); d = null; activeDictation = null; }
      if (navigator.vibrate) navigator.vibrate(200);
      if (location.hash !== hash) return;
      st.words[k] = wordCount(said);
      st.round = k + 1;
      route();
    };
    if (SR) {
      cancelDictation();
      d = dictation(t => { said = t; const c = $('#rt-count'); if (c) c.textContent = wordCount(t) + ' Wörter'; }, null, (sec + 5) * 1000);
      activeDictation = d;
      d.done.then(t => { if (t) said = t; }).catch(() => {});
    }
    btn.textContent = '✓ Fertig – nächste Runde';
    btn.onclick = finish;
    const tick = setInterval(() => {
      if (location.hash !== hash) { clearInterval(tick); if (d) { d.cancel(); activeDictation = null; } return; }
      const left = Math.max(0, sec - (Date.now() - t0) / 1000);
      const c = $('#rt-clock'), b = $('#rt-bar');
      if (c) c.textContent = Math.floor(left / 60) + ':' + String(Math.ceil(left % 60) === 60 ? 0 : Math.ceil(left % 60)).padStart(2, '0');
      if (b) b.style.width = ((1 - left / sec) * 100) + '%';
      if (left <= 0) finish();
    }, 250);
  };
}

// ---------- Wochen-Check: kurzer Test ohne KI, misst den Stand der Woche ----------
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function weekTestItems() {
  const ws = weekStart(today()) * 86400000;
  const learned = Object.entries(state.srs).filter(([id]) => isWordId(id)).map(([id, c]) => ({ w: wordById(id), c })).filter(x => x.w);
  // Wörter dieser Woche zuerst, dann der Rest gemischt
  const words = shuffle(learned.filter(x => (x.c.ts || 0) >= ws)).concat(shuffle(learned.filter(x => (x.c.ts || 0) < ws))).map(x => x.w);
  const uniq = (list, key) => { const seen = new Set(); return list.filter(x => !seen.has(key(x)) && seen.add(key(x))); };
  const pool = uniq(words, w => w.t.toLowerCase());
  const opts = (right, all, key) => shuffle([right].concat(shuffle(all.filter(x => key(x) !== key(right))).slice(0, 3)));
  const items = [];
  pool.slice(0, 5).forEach(w => items.push({ cat: 'w', q: w.d, options: opts(w, pool, x => x.t).map(x => x.t), answer: w.t }));
  pool.slice(5, 9).forEach(w => items.push({ cat: 'h', audio: w.t, q: '🔊 Was heißt das?', options: opts(w, uniq(pool, x => x.d), x => x.d).map(x => x.d), answer: w.d }));
  const sents = uniq(allSentences().filter(s => state.srs[s.id]), s => s.d);
  shuffle(sents).slice(0, 3).forEach(s => items.push({ cat: 's', audio: s.t, q: '🔊 Was bedeutet der Satz?', options: shuffle([s].concat(shuffle(sents.filter(x => x !== s)).slice(0, 2))).map(x => x.d), answer: s.d }));
  const g = grammarState();
  const gex = [].concat(...grammarList().filter(x => g[x.id] && g[x.id].done && g[x.id].lesson).map(x => g[x.id].lesson.exercises.filter(e => e.kind === 'choice' && e.options[e.answer])));
  shuffle(gex).slice(0, 3).forEach(e => items.push({ cat: 'g', q: e.q, options: e.options.slice(), answer: e.options[e.answer], explain: e.explain }));
  return items.filter(x => x.options.length >= 2);
}
const WT_CATS = { w: '🧠 Wörter', h: '👂 Wörter hören', s: '🎧 Sätze verstehen', g: '📐 Grammatik' };
function weekTest(root) {
  const items = weekTestItems();
  if (Object.keys(state.srs).filter(isWordId).length < 8 || items.length < 6) {
    root.innerHTML = `<a href="#week" class="small">‹ Wochenrückblick</a><div class="card"><p>Für den Wochen-Check brauchst du mindestens 8 gelernte Wörter.</p></div>`;
    return;
  }
  let i = 0;
  const cats = {};
  const wrong = [];
  function finish() {
    const ok = Object.values(cats).reduce((a, c) => a + c[0], 0);
    const pct = Math.round(ok / items.length * 100);
    const wk = weekStart(today());
    state.weekTests = state.weekTests || {};
    const prev = state.weekTests[wk];
    state.weekTests[wk] = { ts: Date.now(), last: pct, best: Math.max(pct, prev ? prev.best : 0), cats };
    addXP(10);
    persist();
    const before = Object.keys(state.weekTests).map(Number).filter(k => k < wk).sort((a, b) => b - a)[0];
    const pb = before !== undefined ? state.weekTests[before].last : null;
    root.innerHTML = `<a href="#week" class="small">‹ Wochenrückblick</a>
      <div class="card flash"><div class="target">${pct} %</div><p>${ok} von ${items.length} richtig${pb !== null ? ` · letzte Woche ${pb} %` : ''}</p></div>
      <div class="card"><table class="wk">${Object.entries(cats).map(([k, c]) => `<tr><td>${WT_CATS[k]}</td><td><b>${c[0]}/${c[1]}</b></td></tr>`).join('')}</table></div>
      ${wrong.length ? `<div class="card"><b>Das übst du nochmal</b><ul class="list">${wrong.map(w => `<li><div><div class="d">${esc(w.audio || w.q)}</div><div class="t">${esc(w.answer)}</div>${w.explain ? `<div class="d">💡 ${esc(w.explain)}</div>` : ''}</div></li>`).join('')}</ul></div>` : ''}
      <a class="btn big" href="#week" style="display:block">Zum Wochenrückblick</a>`;
  }
  function show() {
    if (i >= items.length) { finish(); return; }
    const x = items[i];
    root.innerHTML = `<a href="#week" class="small">‹ Wochenrückblick</a>
      <div class="row between muted small" style="margin-top:8px"><span>${WT_CATS[x.cat]}</span><span>${i + 1} / ${items.length}</span></div>
      <div class="progress" style="margin:6px 0 12px"><div style="width:${i / items.length * 100}%"></div></div>
      <div class="card flash">
        ${x.audio ? '<button class="btn big" id="wt-play">🔊 Nochmal hören</button>' : ''}
        <div class="${x.cat === 'w' ? 'native' : 'sentence'}">${esc(x.q)}</div>
      </div>
      <div class="stack" id="wt-opts">${x.options.map((o, k) => `<button class="btn" data-o="${k}" style="width:100%">${esc(o)}</button>`).join('')}</div>
      <div id="wt-res"></div>`;
    if (x.audio) { speak(x.audio); $('#wt-play', root).onclick = () => speak(x.audio); }
    let answered = false;
    $$('#wt-opts [data-o]', root).forEach(b => {
      b.onclick = () => {
        if (answered) return;
        answered = true;
        const pick = x.options[b.dataset.o];
        const ok = pick === x.answer;
        cats[x.cat] = cats[x.cat] || [0, 0];
        cats[x.cat][1]++;
        if (ok) { cats[x.cat][0]++; addXP(1); } else wrong.push(x);
        $$('#wt-opts [data-o]', root).forEach(o => {
          const v = x.options[o.dataset.o];
          if (v === x.answer) o.style.cssText += ';border-color:var(--good);color:var(--good);font-weight:600';
          else if (o === b) o.style.cssText += ';border-color:var(--bad);color:var(--bad)';
        });
        if (x.cat === 'w') speak(x.answer);
        $('#wt-res', root).innerHTML = `${x.explain && !ok ? `<p class="small">💡 ${esc(x.explain)}</p>` : ''}<button class="btn primary big" id="wt-next" style="margin-top:8px">Weiter</button>`;
        $('#wt-next', root).onclick = () => { i++; show(); };
      };
    });
  }
  show();
}

// ---------- Wörter ↔ Sätze ----------
// Findet Wörter der Wortliste in Sätzen – über den Wortstamm, damit auch gebeugte Formen passen
// (bicchieri → bicchiere, mangiamo → mangiare). Unregelmäßige Formen (sono → essere) werden nicht erkannt.
// Erlaubte Endungen hinter dem Stamm (sonst zu viele Zufallstreffer wie per → pera)
const IT_NOUN_END = new Set(['a', 'e', 'i', 'o', 'he', 'hi']);
const IT_VERB_END = new Set(['o', 'i', 'a', 'e', 'iamo', 'ate', 'ete', 'ite', 'ano', 'ono', 'ato', 'ata', 'ati', 'uto', 'uta', 'uti', 'ito', 'ita', 'iti',
  'ando', 'endo', 'avo', 'avi', 'ava', 'avamo', 'avate', 'avano', 'evo', 'evi', 'eva', 'evano', 'ivo', 'ivi', 'iva', 'ivano', 'ò', 'ì', 'erò', 'irò', 'erà', 'irà',
  'eremo', 'iremo', 'erei', 'irei', 'erebbe', 'irebbe', 'are', 'ere', 'ire', 'isco', 'isci', 'isce', 'iscono', 'iamo']);
const EN_END = new Set(['', 'e', 's', 'es', 'ed', 'd', 'ing', 'er', 'ers']);
function wordStem(t) {
  let k = t.toLowerCase().replace(/\(.*?\)/g, '').replace(/[?!.,;:¿¡"«»“”]/g, '').trim();
  let article = false;
  if (settings.lang === 'it') {
    const k2 = k.replace(/^(il|lo|la|i|gli|le|un|una|uno)\s+/, '').replace(/^(l|un)['’]/, '');
    article = k2 !== k;
    k = k2;
  } else k = k.replace(/^(to|the|a|an)\s+/, '');
  if (!k || /\s/.test(k)) return null; // Wendungen aus mehreren Wörtern auslassen
  if (k.length <= 3) return { stem: k, kind: 'exact' };
  if (settings.lang !== 'it') return { stem: k.replace(/e$/, ''), kind: 'en' };
  if (!article && /(are|ere|ire)$/.test(k)) return { stem: k.slice(0, -3), kind: 'verb' };
  if (/[aeio]$/.test(k)) return { stem: k.slice(0, -1), kind: 'noun' };
  return { stem: k, kind: 'exact' };
}
function stemMatches(tok, e) {
  if (e.kind === 'exact') return tok === e.stem;
  if (!tok.startsWith(e.stem)) return false;
  const rest = tok.slice(e.stem.length);
  return e.kind === 'verb' ? IT_VERB_END.has(rest) : e.kind === 'noun' ? IT_NOUN_END.has(rest) : EN_END.has(rest);
}
let stemIndexCache = null;
function stemIndex() {
  const key = settings.lang + ':' + allWords().length;
  if (stemIndexCache && stemIndexCache.key === key) return stemIndexCache.map;
  const map = new Map();
  allWords().forEach(w => {
    const st = wordStem(w.t);
    if (!st || st.stem.length < 2) return;
    const b = st.stem.slice(0, 2);
    if (!map.has(b)) map.set(b, []);
    map.get(b).push({ id: w.id, stem: st.stem, kind: st.kind });
  });
  stemIndexCache = { key, map };
  return map;
}
function wordsInSentence(text) {
  const idx = stemIndex();
  const found = new Set();
  text.split(/\s+/).forEach((raw, pos) => {
    // Großgeschriebene Wörter mitten im Satz sind meist Namen – dann nur exakte Treffer
    const name = pos > 0 && /^[A-ZÀ-Ý]/.test(raw.replace(/^[^\p{L}]+/u, ''));
    normWords(raw).forEach(tok => {
      tok = tok.replace(/^(l|un|dell|dall|nell|sull|all|d|c)['’]/, '');
      (idx.get(tok.slice(0, 2)) || []).forEach(e => {
        if (name ? tok === e.stem && e.kind === 'exact' : stemMatches(tok, e)) found.add(e.id);
      });
    });
  });
  return [...found];
}
// Vorrang für neue Wörter: Wörter aus Sätzen, die du übst – schwierige zuerst. Ungeübte Sätze zählen nicht.
function wordPriorities() {
  const prio = new Map(); // Wort-ID → { score, sentence }
  allSentences().forEach(s => {
    const c = state.srs[s.id];
    if (!c || c.iv >= 21) return; // noch nicht geübt oder sitzt sicher
    const score = 1 + sentenceWeakness(c);
    wordsInSentence(s.t).forEach(id => {
      const p = prio.get(id);
      if (!p || p.score < score) prio.set(id, { score, sentence: s });
    });
  });
  return prio;
}

// ---------- Beispielsätze für neue Wörter: kein Wort ohne Satz ----------
// Zuerst ein eigener Satz (aus den Inseln), sonst ein Beispielsatz von Claude (state.examples, 10 Wörter pro Aufruf).
const EX_BATCH = 10;
const EX_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['i', 't', 'de', 'w'], properties: { i: { type: 'integer' }, t: { type: 'string' }, de: { type: 'string' }, w: { type: 'string' } } } } },
};
let exIndex = null; // Wort-ID → eigener Satz; neu aufgebaut, wenn sich die Inseln ändern
function ownSentenceFor(id) {
  const key = state.islands.map(i => i.id + ':' + i.sentences.length).join('|');
  if (!exIndex || exIndex.key !== key) {
    const m = new Map();
    allSentences().forEach(s => wordsInSentence(s.t).forEach(w => { if (!m.has(w) || s.t.length < m.get(w).t.length) m.set(w, s); }));
    exIndex = { key, m };
  }
  return exIndex.m.get(id) || null;
}
// { t, d, w (markiertes Wort), own }
function exampleFor(id) {
  const own = ownSentenceFor(id);
  if (own) { const w = wordById(id); return { t: own.t, d: own.d, w: w ? w.t : '', own: true }; }
  const ex = state.examples[id];
  return ex ? { t: ex.t, d: ex.d, w: ex.w, own: false } : null;
}
async function fetchExamples(ids, btn) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  const words = ids.map(wordById).filter(Boolean);
  if (!words.length) return false;
  if (btn) { btn.disabled = true; btn.textContent = '💬 Hole Beispielsätze …'; }
  try {
    const r = await callClaude(
      `A German-speaking learner of ${lang} learns new words, but never in isolation – every word comes with one example sentence. For every numbered word (with the German meaning from the learner's flashcard) write one short sentence (about 4–8 words) that a native speaker would really say in everyday life, using the word in exactly this meaning (if the German meaning is wrong, use the most common meaning). Prefer simple, common words around it and useful everyday situations (talking about yourself, plans, shopping, food, travel, work, friends), never textbook sentences like "the cat is on the table". Natural, idiomatic language always comes first. Return one item per word: "i" = its number, "t" = the sentence, "de" = a natural German translation, "w" = the word exactly as it appears in "t" (it may be a different form, e.g. a conjugated verb). ${numberRule()}${settings.teen ? ' ' + TEEN_RULES : ''}`,
      [{ role: 'user', content: words.map((w, i) => `${i}: ${w.t} = ${splitMeaning(w.d, w.id).de}`).join('\n') }], EX_SCHEMA, 6000);
    let n = 0;
    (r.data.items || []).forEach(x => {
      const w = words[x.i];
      if (!w || !x.t || !x.de) return;
      state.examples[w.id] = { t: x.t.trim(), d: x.de.trim(), w: (x.w || w.t).trim(), ts: Date.now() };
      n++;
    });
    persist();
    if (!n) throw new Error('Keine Beispielsätze erhalten – bitte nochmal versuchen.');
    return true;
  } catch (e) { toast(e.message); if (btn) { btn.disabled = false; btn.textContent = '💬 Beispielsätze holen'; } return false; }
}
function addExampleSentence(ex) {
  const id = 'ex-' + settings.lang;
  let isl = state.islands.find(i => i.id === id);
  if (!isl) { isl = { id, title: 'Beispielsätze', sentences: [], ts: Date.now() }; state.islands.push(isl); }
  if (isl.sentences.some(s => s.t === ex.t)) { toast('Schon in der Insel'); return; }
  isl.sentences.push({ id: 's:' + uid(), t: ex.t, d: ex.d, ts: Date.now() });
  isl.ts = Date.now();
  persist();
  toast('In Insel „Beispielsätze“ – kommt in die Satz-Abfrage');
}

// Neue Wörter in Lernreihenfolge: gewähltes Wortpaket, sonst Wörter aus deinen Sätzen (schwierige zuerst), dann Häufigkeit
function newWordPool() {
  const prio = wordPriorities();
  const pack = activePack();
  let pool = [];
  if (pack) {
    const byId = new Map(allWords().map(w => [w.id, w]));
    pool = packWordIds(pack, true).filter(id => id && !state.srs[id]).map(id => byId.get(id)).filter(Boolean);
  }
  const packDone = pack && !pool.length;
  if (!pool.length) pool = allWords().filter(w => !state.srs[w.id])
    .map((w, i) => ({ w, i, p: prio.get(w.id) }))
    .sort((a, b) => (b.p ? b.p.score : 0) - (a.p ? a.p.score : 0) || a.i - b.i)
    .map(x => x.w);
  return { pool, pack, packDone, prio };
}
function vocabNew(pane) {
  const l = dayLog();
  const tempo = newWordTempo();
  const limit = tempo.n + (l.extraNew || 0);
  const recallTab = $('.seg [data-m="recall"]');
  if (recallTab) recallTab.textContent = `Abfragen (${dueIds(isWordId).length})`;
  const { pool, pack, packDone, prio } = newWordPool();
  const packSel = `<select id="pack" style="margin-bottom:8px"><option value="">📊 Häufigste Wörter zuerst</option>${packList().map(p => { const n = packOpen(p); return `<option value="${p.k}" ${pack === p ? 'selected' : ''}>${esc(p.l)} (${n ? n + ' offen' : 'fertig'})</option>`; }).join('')}</select>
    ${packDone ? `<div class="notice small">✓ Paket „${esc(pack.l)}“ ist komplett im Training – weiter mit den häufigsten Wörtern.</div>` : ''}`;
  const bindPack = () => { $('#pack', pane).onchange = e => { settings.packs = Object.assign({}, settings.packs, { [settings.lang]: e.target.value }); saveSettings(); vocabNew(pane); }; };
  if (!pool.length) {
    pane.innerHTML = `${packSel}<div class="card">Alle Wörter sind im Training. Importiere weitere unter „Eigene“.</div>`;
    bindPack();
    return;
  }
  if (l.newWords >= limit) {
    pane.innerHTML = `${packSel}<div class="card flash"><div class="target">✅</div><p>Tagesziel erreicht: ${l.newWords} neue Wörter.</p>
      <div class="row" style="justify-content:center"><a class="btn primary" href="#vocab/recall">Jetzt abfragen</a><button class="btn" id="more">+10 weitere</button></div></div>`;
    $('#more', pane).onclick = () => { l.extraNew = (l.extraNew || 0) + 10; persist(); vocabNew(pane); };
    bindPack();
    return;
  }
  const w = pool[0];
  const from = pack && !packDone ? null : prio.get(w.id);
  const nudge = l.newWords > 0 && l.newWords % 10 === 0;
  pane.innerHTML = `
    ${packSel}
    <div class="row between muted small"><span>Heute ${l.newWords}/${limit}</span><span>${pool.length} noch nicht gelernt</span></div>
    <div class="progress" style="margin:6px 0 12px"><div style="width:${l.newWords / limit * 100}%"></div></div>
    ${tempo.reason ? `<div class="notice small">Tempo angepasst: ${tempo.n} statt ${settings.newWords} neue Wörter – ${tempo.reason}</div>` : ''}
    ${nudge ? `<div class="notice">${l.newWords} neue Wörter – kurz <a href="#vocab/recall">abfragen</a>, bevor es weitergeht?</div>` : ''}
    <div class="card flash">
      ${photoEditor(w.id)}
      <div class="target">${esc(w.t)}</div>
      <div class="native">${esc(splitMeaning(w.d, w.id).de)}</div>${meaningExtra(splitMeaning(w.d, w.id))}
      <div class="row" style="justify-content:center;margin-top:10px">
        <button class="btn small" id="play">🔊 Anhören</button>
        <button class="btn small" id="fix" title="Übersetzung korrigieren">✎ Korrigieren</button>
        ${talkCfg.key ? '<button class="btn small" id="chk" title="Mit Claude prüfen (≈ 1–3 Cent)">🔍 Prüfen</button>' : ''}
      </div>
      <div id="chk-out"></div>
      <div id="ex"></div>
    </div>
    <div class="row between" style="margin-top:10px"><label for="note" style="margin:0">Eselsbrücke: Welches Bild, welche Geschichte verbindet Klang und Bedeutung?</label>
      ${SR ? '<button class="btn small" id="note-mic">🎙 Einsprechen</button>' : ''}</div>
    <textarea id="note" placeholder="z. B. eine absurde Szene, die du dir vorstellst – je lustiger oder emotionaler, desto besser">${esc(state.notes[w.id] || '')}</textarea>
    <div class="row" style="margin-top:10px">
      <button class="btn" id="known">Kenne ich schon</button>
      <button class="btn primary grow" id="learned">Gelernt ✓</button>
    </div>
    <p class="muted small">Wort 2–3× laut nachsprechen. Gelernte Wörter kommen heute noch in die Abfrage.</p>`;
  const saveNote = () => setNote(w.id, $('#note', pane).value.trim());
  bindPack();
  bindPhotoEditors(pane);
  // Eselsbrücke auf Deutsch diktieren – wird an den vorhandenen Text angehängt
  if ($('#note-mic', pane)) {
    const before = () => $('#note', pane).dataset.before ?? ($('#note', pane).dataset.before = $('#note', pane).value.trim());
    micToggle($('#note-mic', pane), '🎙 Einsprechen', text => {
      const b = before();
      $('#note', pane).value = (b ? b + ' ' : '') + text;
      delete $('#note', pane).dataset.before;
      saveNote();
      persist();
    }, live => { const b = before(); $('#note', pane).value = (b ? b + ' ' : '') + live; }, 'de-DE');
  }
  // Beispielsatz: dein Satz, in dem das Wort vorkommt, sonst einer von Claude
  const showEx = () => {
    const box = $('#ex', pane);
    if (!box) return;
    const ex = from ? { t: from.sentence.t, d: from.sentence.d, w: w.t, own: true } : exampleFor(w.id);
    if (ex) {
      box.innerHTML = `<div class="ex">
        <div class="pill" style="margin-bottom:6px">${ex.own ? 'aus deinem Satz' : 'im Satz'}</div>
        <div class="sentence">${markWord(numText(ex.t), ex.w)}</div><div class="small muted">${esc(ex.d)}</div>
        <div class="row" style="justify-content:center;margin-top:6px"><button class="btn small" id="ex-play">🔊 Satz</button>${ex.own ? '' : '<button class="btn small" id="ex-add" title="Als Satz-Karte in die Insel „Beispielsätze“">➕ Satz lernen</button>'}</div>
      </div>`;
      $('#ex-play', box).onclick = () => speak(numText(ex.t));
      if ($('#ex-add', box)) $('#ex-add', box).onclick = () => { addExampleSentence(ex); $('#ex-add', box).remove(); };
      return;
    }
    if (!talkCfg.key) { box.innerHTML = '<p class="small muted" style="margin-top:8px">Noch kein Satz mit diesem Wort. Beispielsätze von Claude gibt es mit API-Schlüssel (<a href="#talk/setup">Einrichten</a>).</p>'; return; }
    box.innerHTML = `<div class="ex"><button class="btn small" id="ex-get">💬 Beispielsätze holen</button>
      <label class="small muted" style="display:block;margin-top:6px"><input type="checkbox" id="ex-auto" ${settings.autoExamples ? 'checked' : ''}> automatisch für jedes neue Wort (≈ 1–3 Cent pro ${EX_BATCH} Wörter)</label></div>`;
    const get = async () => {
      const ids = pool.filter(x => !exampleFor(x.id)).slice(0, EX_BATCH).map(x => x.id);
      if (await fetchExamples(ids, $('#ex-get', box)) && pool[0] === w && $('#ex', pane) === box) showEx();
    };
    $('#ex-get', box).onclick = get;
    $('#ex-auto', box).onchange = e => { settings.autoExamples = e.target.checked; saveSettings(); if (e.target.checked) get(); };
    if (settings.autoExamples) get();
  };
  showEx();
  speak(w.t);
  $('#play', pane).onclick = () => speak(w.t);
  $('#fix', pane).onclick = () => { saveNote(); correctWord(w.id, () => vocabNew(pane)); };
  if ($('#chk', pane)) $('#chk', pane).onclick = () => checkWordUI(w.id, $('#chk', pane), $('#chk-out', pane), n => { $('.flash .target', pane).textContent = n.t; $('.flash .native', pane).textContent = splitMeaning(n.d, w.id).de; });
  $('#known', pane).onclick = () => {
    saveNote();
    const t = today();
    state.srs[w.id] = { iv: 21, ef: 2.5, reps: 1, lapses: 0, due: t + 21, ts: Date.now() };
    addXP(1);
    persist();
    vocabNew(pane);
  };
  $('#learned', pane).onclick = () => {
    saveNote();
    state.srs[w.id] = { iv: 0, ef: 2.5, reps: 0, lapses: 0, due: today(), ts: Date.now() };
    l.newWords++;
    addXP(3);
    persist();
    vocabNew(pane);
  };
}

function vocabOwn(pane) {
  const code = settings.lang === 'it' ? 'Italienisch' : 'Englisch';
  pane.innerHTML = `
    <div class="card">
      <b>Wort hinzufügen</b>
      <label for="w-t">${code}</label><input type="text" id="w-t" autocapitalize="off">
      <label for="w-d">Deutsch</label><input type="text" id="w-d">
      <button class="btn primary" id="w-add" style="margin-top:10px">Hinzufügen</button>
    </div>
    <div class="card">
      <b>Liste importieren</b>
      <p class="muted small">Eine Zeile pro Wort: <code>${code} | Deutsch</code> (auch <code>;</code> oder Tab als Trenner). Z. B. aus einer Häufigkeitsliste oder Tabelle kopieren.</p>
      <textarea id="w-bulk" placeholder="${settings.lang === 'it' ? 'la forchetta | die Gabel' : 'the fork | die Gabel'}"></textarea>
      <button class="btn" id="w-import" style="margin-top:8px">Importieren</button>
    </div>
    <h2>Eigene Wörter (${state.words.length})</h2>
    <ul class="list card" id="w-list">
      ${state.words.length ? state.words.slice().reverse().map(w => `
        <li><div class="grow"><div class="t">${esc(w.t)}</div><div class="d">${esc(w.d)}</div></div>
        <button class="btn small danger" data-del="${esc(w.id)}">✕</button></li>`).join('') : '<li class="muted">Noch keine.</li>'}
    </ul>`;
  const exists = t => allWords().some(w => w.t.toLowerCase() === t.toLowerCase());
  $('#w-add', pane).onclick = () => {
    const t = $('#w-t', pane).value.trim(), d = $('#w-d', pane).value.trim();
    if (!t || !d) { toast('Beide Felder ausfüllen'); return; }
    if (exists(t)) { toast('Gibt es schon'); return; }
    state.words.push({ id: 'u:' + uid(), t, d, ts: Date.now() });
    persist();
    vocabOwn(pane);
  };
  $('#w-import', pane).onclick = () => {
    const pairs = parseLines($('#w-bulk', pane).value);
    let n = 0;
    pairs.forEach(([t, d]) => { if (!exists(t)) { state.words.push({ id: 'u:' + uid(), t, d, ts: Date.now() }); n++; } });
    persist();
    toast(`${n} Wörter importiert` + (pairs.length - n ? `, ${pairs.length - n} übersprungen` : ''));
    vocabOwn(pane);
  };
  $$('[data-del]', pane).forEach(b => {
    b.onclick = () => {
      const id = b.dataset.del;
      state.words = state.words.filter(w => w.id !== id);
      delete state.srs[id];
      delete state.srs['r:' + id];
      delete state.notes[id];
      markDeleted(id);
      photoDB.del(photoKey(id)).catch(() => {});
      persist();
      vocabOwn(pane);
    };
  });
}

views.review = function (root) {
  const l = dayLog();
  const sentences = allSentences();
  const byId = Object.fromEntries(sentences.map(s => [s.id, s]));
  const due = dueIds(id => id.startsWith('s:') && byId[id] && laterOk(byId[id]));
  const len = s => s.t.split(/\s+/).length;
  const newOnes = sentences.filter(s => !state.srs[s.id] && laterOk(s) && !s.partOf)
    .map((s, i) => ({ s, i })).sort((a, b) => (b.s.prio || 0) - (a.s.prio || 0) || (len(a.s) > LONG_SENT) - (len(b.s) > LONG_SENT) || a.i - b.i).map(x => x.s)
    .slice(0, Math.max(0, settings.newSentences - l.newSent)).map(s => s.id);
  const ids = withParts(mixNew(due, newOnes));
  root.innerHTML = `
    <h1>🔁 Sätze wiederholen</h1>
    ${voiceNotice()}
    <p class="muted small">Deutschen Satz sehen → selbst auf ${LANGS[settings.lang].name} sagen → aufdecken → laut nachsprechen. <a href="#islands">🏝️ Deine Satz-Sammlungen</a></p>
    <div id="pane"></div>`;
  recallSession($('#pane', root), ids, {
    big: 'sentence',
    bite: settings.bite,
    introNew: true,
    later: postpone,
    wordHelp: true,
    typing: true,
    split: true,
    emptyText: 'Nichts fällig. Neue Sätze kommen aus deinen Sprachinseln.',
    doneExtra: `<a class="btn big" href="#shadow">Weiter zum Shadowing</a>`,
    get: id => { const s = byId[id] || findSentence(id); return s && { t: s.t, d: s.d, why: s.why, isNew: !state.srs[id], note: state.notes[id] }; },
    gloss: id => { const s = findSentence(id); return s && s.gloss && s.gloss.length ? s.gloss : null; },
    check: checkSentenceUI,
  });
};

// ---------- Auto-Modus ----------
// Fällige Wörter + Sätze nur per Sprache: Deutsch vorlesen → laut in der Zielsprache antworten
// (wird nicht ausgewertet) → Lösung vorlesen → „richtig“/„falsch“ (auch „gewusst“/„schwer“/„nochmal“/„leicht“) sagen.
// Ohne erkannte Bewertung: tiefer Ton, Karte kommt einmal am Ende der Runde wieder und bleibt sonst fällig.
// Rückmeldung nur als kurzer Ton statt Ansage. „Pause“, „weiter“, „Stopp“ jederzeit.
// Zeitfenster zählen ab dem Piep (nicht ab dem Mikro-Start): so lange hat man Zeit, mit dem Sprechen anzufangen.
// Wer schon spricht, wird nicht abgeschnitten (onspeechstart verlängert). Wunsch Ricky 25.12.2026: Piep, dann 3 Sekunden.
const DRIVE_ANSWER_MS = 3000;
const DRIVE_RATE_MS = 4000;
const DRIVE_BT_LAG = 500; // Bluetooth (Autoradio) spielt den Piep verspätet ab – so viel kommt aufs Fenster drauf
const DRIVE_TALK_MAX = 15000; // höchstens so lange nach Sprechbeginn
const DRIVE_SETTLE_MS = 1250; // Nachdenkpause beim Antworten (Sätze)
const DRIVE_WORD_SETTLE_MS = 700;
// Wartezeit auf die Antwort nach Länge: Einzelwort ca. 3 s, Sätze wie bisher
function driveAnswerMs() { return DRIVE_ANSWER_MS; }
let driveRun = null; // { stop, paused, abort, wake }

// Verneinung zuerst prüfen: „nicht gewusst“ enthält „gewusst“
// Auch ähnlich Klingendes werten („bewusst“ statt „gewusst“, „wichtig“ statt „richtig“).
// t kann mehrere Erkennungs-Varianten enthalten, getrennt mit „|“ – die erste verwertbare zählt.
function driveParseRating(t) {
  for (const v of String(t || '').split('|')) {
    if (/nicht (gewusst|bewusst|gut|richtig|wichtig)|nochmal|noch mal|\bnein\b|\bnee\b|\bnö\b|falsch|\bfalls\b|wusste ich nicht|keine ahnung|vergessen/.test(v)) return 0;
    if (/teilweise|\bteils\b|zum teil|\bhalb\b|schwer|knapp/.test(v)) return 1;
    if (/leicht|einfach/.test(v)) return 3;
    if (/gewusst|bewusst|gewust|\bgut\b|\bja\b|richtig|wichtig|korrekt|stimmt|wusste ich/.test(v)) return 2;
  }
  return null;
}
// Töne als kleine WAV-Datei über <audio> statt Web Audio (AudioContext): Ein AudioContext hält am Handy
// einen Dauer-Audiokanal offen – im Auto brach dadurch nach 2–3 Min. die Bluetooth-Verbindung zum Radio ab
// (im AI-Tutor am 30.11.2026 so behoben). <audio> läuft über denselben Weg wie die Sprachausgabe.
// answer = Mikro offen, jetzt antworten (ein Piep); rating = Mikro offen, jetzt bewerten (Doppelpiep aufwärts);
// ok = gewusst (hoch, kurz); again = kommt nochmal (zwei tiefe); unclear = nicht verstanden (tief, lang)
const DRIVE_TONES = {
  answer: [[880, 0, 0.15]],
  rating: [[660, 0, 0.15], [990, 0.18, 0.15]],
  ok: [[1320, 0, 0.1]],
  again: [[440, 0, 0.1], [440, 0.17, 0.1]],
  unclear: [[200, 0, 0.3]],
};
const driveBeepUrls = {};
function driveBeepWav(tones) {
  const rate = 22050;
  const total = Math.ceil((Math.max(...tones.map(t => t[1] + t[2])) + 0.02) * rate);
  const buf = new ArrayBuffer(44 + total * 2), v = new DataView(buf);
  const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + total * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, total * 2, true);
  for (let i = 0; i < total; i++) {
    const t = i / rate;
    let x = 0;
    for (const [f, delay, dur] of tones) {
      const lt = t - delay;
      if (lt < 0 || lt > dur) continue;
      x += Math.sin(2 * Math.PI * f * lt) * Math.min(1, lt / 0.01) * Math.max(0, 1 - lt / dur) * 0.4;
    }
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}
// Spielt den Ton; das Promise wartet, bis er zu Ende ist (höchstens 1 s)
function driveBeep(kind) {
  return new Promise(res => {
    let done = false;
    const end = () => { if (!done) { done = true; res(); } };
    try {
      const tones = DRIVE_TONES[kind] || DRIVE_TONES.unclear;
      driveBeepUrls[kind] = driveBeepUrls[kind] || URL.createObjectURL(driveBeepWav(tones));
      const a = new Audio(driveBeepUrls[kind]);
      a.onended = end;
      a.play().catch(end);
      setTimeout(end, 1000);
    } catch (e) { end(); }
  });
}
function driveParseCommand(t, strict) {
  // Während der Antwort nur, wenn das Wort allein gesagt wird – sonst stoppt z. B. ein „stop“ im Satz die Runde
  const s = strict ? t.replace(/[.!?,]/g, '').trim() : t;
  const m = re => strict ? new RegExp('^(' + re + ')$').test(s) : new RegExp('\\b(' + re + ')\\b').test(s);
  if (m('stopp|stop|beenden|aufhören|schluss')) return 'stop';
  if (m('pause|pausa')) return 'pause';
  if (!strict && m('weiter|los|fortsetzen')) return 'resume';
  return null;
}
function driveSay(text, de) {
  return new Promise(res => {
    if (!driveRun) { res(); return; }
    const run = driveRun;
    let done = false, dog = null, tries = 0, turn = 0;
    const end = () => { if (done) return; done = true; clearTimeout(dog); if (driveRun === run) run.abort = null; res(); };
    run.abort = () => { end(); stopSpeech(); };
    const retry = t => {
      if (done || t !== turn) return;
      turn++; // späte Meldungen des alten Versuchs ignorieren
      clearTimeout(dog);
      stopSpeech();
      if (++tries >= DRIVE_VOICE_TRIES) { run.abort = null; driveProblem('voice').then(end); run.stop = true; return; }
      setTimeout(attempt, 400);
    };
    const attempt = () => {
      if (done) return;
      const t = turn;
      dog = setTimeout(() => retry(t), DRIVE_VOICE_MS);
      if (tries) speechSynthesis.resume && speechSynthesis.resume();
      speak(text, { lang: de ? 'de' : undefined, onstart: () => { if (t === turn) clearTimeout(dog); }, onend: () => { if (t === turn) end(); }, onfail: () => retry(t) });
    };
    attempt();
  });
}
// Die Browser-Stimme bleibt auf Android manchmal stumm hängen (kein onstart, kein Fehler). Früher lief die Runde dann
// lautlos weiter. Jetzt: bis zu 3 Versuche, danach Runde beenden – mit einer Ansage als Audiodatei, die ohne Browser-Stimme geht.
const DRIVE_VOICE_MS = 4000, DRIVE_VOICE_TRIES = 3;
const DRIVE_PROBLEMS = {
  voice: 'Die Stimme vom Handy startet nicht. Chrome ganz schließen und neu öffnen. Hilft das nicht: Handy-Einstellungen → Sprachausgabe (Text-in-Sprache) prüfen.',
  blocked: 'Mikrofon nicht erlaubt. In Chrome neben der Adresse auf das Symbol tippen und das Mikrofon zulassen.',
  busy: 'Mikrofon belegt. Vielleicht ist die Lern-App noch offen. Bitte ganz schließen. Du kannst solange die Knöpfe benutzen.',
  network: 'Spracherkennung nicht erreichbar. Sie braucht Internet. Du kannst solange die Knöpfe benutzen.',
};
function driveMicProblem(code) {
  return { 'not-allowed': 'blocked', 'service-not-allowed': 'blocked', 'audio-capture': 'busy', network: 'network' }[code] || null;
}
// Meldung anzeigen und pro Runde einmal ansagen
function driveProblem(kind) {
  const el = $('#dv-err');
  if (el) { el.textContent = DRIVE_PROBLEMS[kind]; el.hidden = false; }
  if (!driveRun) return Promise.resolve();
  driveRun.told = driveRun.told || {};
  if (driveRun.told[kind]) return Promise.resolve();
  driveRun.told[kind] = true;
  return driveClip(`audio/sys/${kind}.mp3`);
}
// Audiodatei abspielen; true = zu Ende gespielt, false = ging nicht. Über fetch als Ganzes laden (Offline-Speicher in sw.js).
const clipUrls = {};
async function clipUrl(path) {
  if (!clipUrls[path]) {
    const r = await fetch(path);
    if (!r.ok) throw new Error('Audio fehlt');
    clipUrls[path] = URL.createObjectURL(await r.blob());
  }
  return clipUrls[path];
}
async function driveClip(path, rate) {
  const run = driveRun;
  let url;
  try { url = await clipUrl(path); } catch (e) { return false; }
  if (!run || driveRun !== run) return false;
  return new Promise(res => {
    const a = new Audio(url);
    let guard = null;
    const end = ok => { clearTimeout(guard); if (run.abort === stop) run.abort = null; res(ok); };
    const stop = () => { a.pause(); end(true); };
    run.abort = stop;
    a.playbackRate = rate || 1;
    a.onended = () => end(true);
    a.onerror = () => end(false);
    guard = setTimeout(() => { a.pause(); end(false); }, 20000);
    a.play().catch(() => end(false));
  });
}
// Eine Äußerung erkennen; startet neu, wenn Android nach Stille abbricht, bis maxMs vorbei sind.
// settleMs: nach dem ersten Erkannten noch so lange auf Fortsetzung warten (Denkpausen beim Antworten)
// alts: mehrere Erkennungs-Varianten mit „|“ getrennt zurückgeben (für die Bewertung)
// signal: Ton (answer/rating), sobald das Mikro wirklich aufnimmt (onaudiostart) – Android braucht dafür
// einige hundert ms; wer erst nach dem Piep spricht, wird nicht abgeschnitten. Die Uhr läuft dann ab dem Piep.
// talkMax: so lange darf man ab Sprechbeginn reden (freies Erzählen beim Mitsprechen braucht mehr)
function driveListen(maxMs, lang, onHeard, settleMs, cmds = true, alts = false, signal = null, talkMax = DRIVE_TALK_MAX) {
  if (!SR || !driveRun) return Promise.resolve('');
  return new Promise(resolve => {
    const extra = signal ? 1000 + DRIVE_BT_LAG : 0; // Puffer für den Mikro-Start, bis der Piep kommt
    let deadline = Date.now() + maxMs + extra;
    let done = false, rec = null, got = [], settle = null, recOn = false, released = null, interim = '', talking = false, base = 0;
    let beeped = !signal;
    // Fenster neu stellen: ab jetzt ms (Piep → Antwortzeit, Sprechbeginn → bis fertig gesprochen)
    const setWin = ms => {
      if (done) return;
      clearTimeout(timer);
      deadline = Date.now() + ms;
      timer = setTimeout(() => finish(got.concat(interim ? [interim] : []).join(alts ? ' | ' : ' ')), ms);
    };
    const signalNow = () => { if (!beeped && !done) { beeped = true; driveBeep(signal); if (!talking) base = Date.now() + maxMs + DRIVE_BT_LAG; setWin(maxMs + DRIVE_BT_LAG); } };
    const talk = () => { if (!talking && !done) { talking = true; setWin(talkMax); } };
    const beepFallback = setTimeout(signalNow, 1000); // falls onaudiostart nicht kommt
    const finish = t => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(beepFallback);
      clearTimeout(settle);
      if (driveRun) driveRun.abort = null;
      // Erst weiter, wenn das Mikro wirklich zu ist: Sonst verschluckt Android die nächste Ansage oder den nächsten Mikro-Start
      let out = false;
      const go = () => { if (out) return; out = true; resolve(String(t || '').toLowerCase().trim()); };
      if (!rec || !recOn) { go(); return; }
      released = () => setTimeout(go, 120);
      setTimeout(go, 600);
      try { rec.abort(); } catch (e) { go(); }
    };
    let timer = setTimeout(() => finish(got.join(' ')), maxMs + extra);
    driveRun.abort = () => finish('');
    const start = () => {
      if (done) return;
      rec = new SR();
      rec.lang = lang;
      rec.continuous = false;
      rec.interimResults = alts; // Bewertung: Zwischenergebnisse nutzen, Android liefert kurze Wörter manchmal nie als Endergebnis
      if (alts) rec.maxAlternatives = 5;
      rec.onaudiostart = signalNow;
      rec.onspeechstart = () => { if (beeped) talk(); };
      rec.onresult = e => {
        if (beeped) talk();
        const res0 = e.results[0];
        const first = ((res0 && res0[0].transcript) || '').trim();
        if (!first) return;
        const err = $('#dv-err');
        if (err) err.hidden = true; // Mikro funktioniert (wieder)
        if (alts && res0.isFinal === false) {
          interim = first;
          onHeard && onHeard(first);
          const low = first.toLowerCase();
          clearTimeout(settle);
          if (driveParseRating(low) !== null || driveParseCommand(low) || /sp(ä|ae)ter/.test(low)) settle = setTimeout(() => finish(first), 600);
          return;
        }
        interim = '';
        clearTimeout(settle);
        const t = alts ? Array.from({ length: res0.length || 1 }, (_, k) => ((res0[k] && res0[k].transcript) || '').trim()).filter(Boolean).join(' | ') : first;
        got.push(t);
        onHeard && onHeard(alts ? first : got.join(' '));
        if (!settleMs || (cmds && driveParseCommand(t.toLowerCase(), true))) { finish(t); return; }
        clearTimeout(settle);
        settle = setTimeout(() => finish(got.join(' ')), settleMs);
      };
      rec.onerror = e => {
        const kind = driveMicProblem(e.error);
        if (!kind || !driveRun || done) return;
        driveRun.problem = kind; // Ansage erst nach dem Zuhören (driveHear)
        const el = $('#dv-err');
        if (el) { el.textContent = DRIVE_PROBLEMS[kind]; el.hidden = false; }
        if (kind === 'blocked') { recOn = false; finish(''); }
      };
      rec.onend = () => {
        recOn = false;
        if (done) { released && released(); return; }
        // Sprechbeginn war nur Geräusch (nichts erkannt): zurück aufs normale Fenster ab dem Piep
        if (talking && !got.length && !interim && base) { talking = false; setWin(Math.max(800, base - Date.now())); }
        if (interim) { got.push(interim); interim = ''; if (alts) { finish(got.join(' | ')); return; } }
        if (Date.now() < deadline - 500) setTimeout(start, 150); else finish(got.join(' '));
      };
      try { rec.start(); recOn = true; } catch (e) { finish(''); }
    };
    start();
  });
}
// Zuhören + neuen Mikro-Fehler einmal ansagen; ohne Mikro-Erlaubnis Runde beenden
async function driveHear(...args) {
  const run = driveRun;
  const t = await driveListen(...args);
  if (run && driveRun === run && run.problem) {
    const kind = run.problem;
    run.problem = null;
    await driveProblem(kind);
    if (kind === 'blocked') run.stop = true;
  }
  return t;
}
// Display wach halten – Chrome stoppt Sprachausgabe/-erkennung bei ausgeschaltetem Display
async function driveWake() {
  const fab = $('#chat-fab'); if (fab && !(driveRun && driveRun.ctl)) fab.hidden = true; // Chat-Knopf verdeckt sonst Ton-Runden-Knöpfe (steuerbare Runden behalten ihn)
  try { if (driveRun && navigator.wakeLock) driveRun.wake = await navigator.wakeLock.request('screen'); } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (driveRun && document.visibilityState === 'visible') driveWake(); });
function driveStop() {
  if (!driveRun) return;
  const r = driveRun;
  r.stop = true;
  r.abort && r.abort();
  try { r.wake && r.wake.release(); } catch (e) {}
  driveRun = null;
  listening = false;
  stopSpeech();
  if ($('#chat-fab')) chatFabUpdate();
}
// Wie die normale Abfrage: Wörter mit Tagesportion, Sätze ohne „Später“, Teile vor dem ganzen Satz.
// Neue Wörter wie in der normalen Abfrage eingestreut (etwa jede 3.–4. Karte, Tagesportion); ist alles Fällige geschafft,
// macht der Auto-Modus mit weiteren neuen Wörtern weiter (driveMoreNew).
// Heute schon in der normalen Abfrage dran (egal welche Bewertung) → im Auto-Modus heute nicht nochmal.
// Bei „Verstehen“-Karten zählt auch das Wort selbst (sonst klingt es wie dieselbe Karte nochmal).
function seenToday(id) { const c = state.srs[id]; return !!(c && c.seen === today()); }
function driveDue() {
  const byId = Object.fromEntries(allSentences().map(s => [s.id, s]));
  const words = dueIds(id => isWordId(id) && !!wordById(id) && !seenToday(id)).slice(0, wordBudget());
  const sents = withParts(dueIds(id => id.startsWith('s:') && byId[id] && laterOk(byId[id]) && !seenToday(id))).filter(id => state.srs[id] && !seenToday(id));
  // Beide Listen nach Fälligkeit verzahnen, Reihenfolge innerhalb der Sätze (Teile zuerst) bleibt
  const out = [];
  let i = 0, j = 0;
  while (i < words.length || j < sents.length) {
    if (j >= sents.length || (i < words.length && state.srs[words[i]].due <= state.srs[sents[j]].due)) out.push(words[i++]);
    else out.push(sents[j++]);
  }
  // „Verstehen“-Karten (r:, Zielsprache → Deutsch) wie im Tab „Verstehen“ samt Tageslimits, gleichmäßig eingestreut
  const hear = hearQueue().filter(id => !seenToday(id) && !seenToday(id.slice(2)));
  let mixed = hear;
  if (out.length) {
    mixed = [];
    const step = out.length / (hear.length + 1);
    let h = 0;
    out.forEach((id, k) => { mixed.push(id); while (h < hear.length && k + 1 >= step * (h + 1)) mixed.push(hear[h++]); });
    mixed = mixed.concat(hear.slice(h));
  }
  return settings.driveNew === false ? mixed : mixNew(mixed, driveNewWords(newWordsLeft()));
}
const DRIVE_MORE_NEW = 5; // so viele neue Wörter auf einmal, wenn nichts mehr fällig ist
// Neue Wörter für den Auto-Modus (wie unter Wörter → Neu); skip = schon in dieser Runde dabei
function driveNewWords(n, skip) {
  if (n <= 0) return [];
  return newWordPool().pool.filter(w => w.t && w.d && !(skip && skip.has(w.id))).slice(0, n).map(w => w.id);
}
// Vorne nur die Bedeutung (ohne Grundform), Zahlen ausgeschrieben – wie auf der Karte
function driveItem(id) {
  if (id.startsWith('r:')) {
    const wid = id.slice(2), w = wordById(wid);
    if (!w) return null;
    const it = numberCard({ t: w.t, d: w.d });
    return { t: it.t, d: splitMeaning(it.d, wid).de, rev: true };
  }
  if (isWordId(id)) {
    const w = wordById(id);
    if (!w) return null;
    const it = numberCard({ t: w.t, d: w.d });
    return { t: it.t, d: splitMeaning(it.d, id).de };
  }
  const s = findSentence(id);
  return s && { t: numText(s.t), d: s.d };
}

views.drive = function (root) {
  const due = driveDue();
  const nN = due.filter(id => isWordId(id) && !state.srs[id]).length;
  const nW = due.filter(isWordId).length - nN, nH = due.filter(id => id.startsWith('r:')).length, nS = due.length - nW - nN - nH;
  const lname = LANGS[settings.lang].name;
  if (!SR) {
    root.innerHTML = `<h1>🚗 Auto-Modus</h1><div class="notice warn">Dieser Browser hat keine Spracherkennung. Auf dem Handy Chrome verwenden.</div>`;
    return;
  }
  root.innerHTML = `
    <h1>🚗 Auto-Modus</h1>
    ${(() => { const ct = chainTarget(); return dialoge().length || ct ? `<div class="seg"><button class="on">🧠 Karten</button>${dialoge().length ? '<button data-go="#dialog">🗣️ Gespräche</button>' : ''}${ct ? `<button data-go="${ct.href}">🎧 Geschichte</button>` : ''}</div>` : ''; })()}
    ${voiceNotice()}
    <div class="drive">
      <div class="row between muted small" id="dv-stats"><span>${nW} Wörter · ${nS} Sätze · ${nH} verstehen${nN ? ` · ${nN} neu` : ''}</span><span></span></div>
      <div class="drive-main">
        <div id="dv-phase" class="drive-phase">${due.length ? `${due.length - nN} Wiederholungen${nN ? ` + ${nN} neue Wörter` : ''}` : 'Nichts fällig, keine neuen Wörter mehr'}</div>
        <div id="dv-text" class="drive-text"></div>
        <div id="dv-heard" class="muted small"></div>
        <div id="dv-err" class="notice warn" role="alert" hidden></div>
        ${due.length ? `<p class="muted small" id="dv-help">Vor der Fahrt starten, Handy in die Halterung, Display bleibt an. Ich sage es auf Deutsch, nach dem Piep antwortest du laut auf ${lname} – bei „Verstehen“-Karten umgekehrt: ich sage es auf ${lname}, du sagst, was es heißt. Dann lese ich die Lösung vor, nach dem Doppelpiep sagst du „richtig“, „teilweise“ oder „falsch“ (auch „gewusst“, „nochmal“, „schwer“, „leicht“) – „später“ stellt eine Karte 3 Tage zurück. Klemmt ein Satz (2× falsch), kommen erst seine Wörter. Danach: heller Ton = richtig, zwei tiefe Töne = kommt nochmal, langer tiefer Ton = nicht verstanden (Karte kommt am Ende nochmal). Was du heute schon normal geübt hast, kommt hier heute nicht nochmal. „Pause“, „weiter“ und „Stopp“ gehen jederzeit. Neue Wörter kommen dazwischen: Ich sage sie dir erst vor, du sprichst nach, ein paar Karten später frage ich sie ab. Ist alles Fällige geschafft, geht es mit neuen Wörtern weiter, bis du „Stopp“ sagst. Braucht Internet für die Spracherkennung.</p>` : ''}
      </div>
      <label class="small" id="dv-newopt"><input type="checkbox" id="dv-new" ${settings.driveNew === false ? '' : 'checked'}> Neue Wörter dazunehmen (auch wenn nichts mehr fällig ist)</label>
      <div class="row" id="dv-rate" hidden style="margin-bottom:8px">
        <button class="btn drive-btn grow" data-r="0">Falsch</button>
        <button class="btn drive-btn grow" data-r="1">Teils</button>
        <button class="btn drive-btn grow" data-r="2">Richtig</button>
      </div>
      <div class="row">
        ${due.length ? '<button class="btn primary drive-btn grow" id="dv-start">Starten</button>' : '<a class="btn drive-btn grow" href="#home">Zurück</a>'}
        <button class="btn drive-btn grow" id="dv-pause" hidden>Pause</button>
        <button class="btn drive-btn grow" id="dv-end" hidden>Beenden</button>
      </div>
    </div>`;
  bindGo(root);
  $('#dv-new', root).onchange = e => { settings.driveNew = e.target.checked; saveSettings(); views.drive(root); };
  if (!due.length) return;

  const stats = { ok: 0, again: 0, skipped: 0 };
  const paint = (phase, text, cls) => {
    const p = $('#dv-phase', root);
    if (!p) return;
    p.textContent = phase;
    p.className = 'drive-phase ' + (cls || '');
    $('#dv-text', root).textContent = text || '';
    $('#dv-heard', root).textContent = '';
  };
  const paintStats = left => {
    const s = $('#dv-stats', root);
    if (s) s.innerHTML = `<span>${left} übrig</span><span>${stats.ok} gewusst · ${stats.again} nochmal</span>`;
  };
  const heard = t => { const h = $('#dv-heard', root); if (h) h.textContent = '„' + t + '“'; };

  $('#dv-start', root).onclick = async () => {
    driveStop();
    const run = driveRun = { stop: false, paused: false, abort: null, wake: null };
    listening = true; // Zeit zählt auch ohne Antippen
    $('#dv-start', root).hidden = true;
    $('#dv-help', root).hidden = true;
    $('#dv-newopt', root).hidden = true;
    $('#dv-pause', root).hidden = false;
    $('#dv-end', root).hidden = false;
    $('#dv-pause', root).onclick = () => { run.paused = !run.paused; run.abort && run.abort(); };
    $('#dv-end', root).onclick = () => { run.stop = true; run.abort && run.abort(); };
    $('#dv-err', root).hidden = true;
    const rateRow = $('#dv-rate', root);
    $$('[data-r]', rateRow).forEach(b => { b.onclick = () => { run.tap = Number(b.dataset.r); run.abort && run.abort(); }; });
    Object.keys(DRIVE_PROBLEMS).forEach(k => clipUrl(`audio/sys/${k}.mp3`).catch(() => {})); // Ansagen schon jetzt laden, später fehlt evtl. das Netz
    await driveWake();

    const queue = due.slice();
    const steps = learnSteps();
    const retried = new Set(); // ohne Bewertung schon einmal ans Ende gestellt
    const alive = () => driveRun === run && !run.stop;
    const broken = () => !alive() || run.paused;
    paintStats(queue.length);
    const introduced = new Set(); // neue Wörter, die schon vorgesagt wurden
    // Keine Erklärung mehr vorweg (Ricky kennt den Ablauf, sie kostete eine halbe Minute) – steht als Text auf dem Bildschirm
    await driveSay(`${queue.length} Karten.`, true);

    while (alive()) {
      if (!queue.length) {
        // Alles Fällige geschafft: mit neuen Wörtern weitermachen, bis „Stopp“
        const more = settings.driveNew === false ? [] : driveNewWords(DRIVE_MORE_NEW, introduced);
        if (!more.length) break;
        const l = dayLog();
        l.extraNew = (l.extraNew || 0) + Math.max(0, more.length - newWordsLeft());
        persist();
        queue.push(...more);
        paintStats(queue.length);
        paint('Neue Wörter', `Nichts mehr fällig – weiter mit ${more.length} neuen Wörtern`);
        await driveSay(`Nichts mehr fällig. Weiter mit ${more.length} neuen Wörtern.`, true);
        continue;
      }
      if (run.paused) {
        paint('Pausiert – sag „weiter“', '', 'warn');
        $('#dv-pause', root).textContent = 'Weiter';
        await driveSay('Pausiert. Sag weiter, wenn es weitergehen soll.', true);
        while (run.paused && alive()) {
          const cmd = driveParseCommand(await driveHear(30000, 'de-DE', heard));
          if (cmd === 'stop') run.stop = true;
          if (cmd === 'resume') run.paused = false;
        }
        $('#dv-pause', root).textContent = 'Pause';
        if (!alive()) break;
      }
      const id = queue[0];
      const it = driveItem(id);
      if (!it) { queue.shift(); continue; }
      activeStep = isWordId(id) || it.rev ? 'vocab' : 'review';
      const isNew = !state.srs[id];
      if (isNew && isWordId(id) && !it.rev && !introduced.has(id)) {
        // Neues Wort erst vorsagen und nachsprechen lassen (keine Bewertung), ein paar Karten später abfragen
        introduced.add(id);
        paint('Neues Wort', `${it.d} – ${it.t}`);
        await driveSay(`Neues Wort. ${it.d}.`, true);
        if (broken()) continue;
        await driveSay(it.t, false);
        if (broken()) continue;
        paint('Sprich nach', `${it.d} – ${it.t}`, 'live');
        const rep = await driveHear(driveAnswerMs(it.t, false), langCode(), heard, DRIVE_WORD_SETTLE_MS, true, false, 'answer');
        const cn = driveParseCommand(rep, true);
        if (cn === 'stop') run.stop = true;
        if (cn === 'pause') run.paused = true;
        if (broken()) continue;
        await driveSay(it.t, false);
        queue.shift();
        queue.splice(Math.min(LEARN_GAP, queue.length), 0, id);
        paintStats(queue.length);
        continue;
      }
      steps.begin(id);
      // Frage und Lösung je Richtung: normal Deutsch → Zielsprache, „Verstehen“ umgekehrt
      const q = it.rev ? { label: lname, text: it.t, de: false } : { label: 'Deutsch', text: it.d, de: true };
      const a = it.rev ? { label: 'Deutsch', text: it.d, de: true } : { label: lname, text: it.t, de: false };

      paint(q.label, q.text);
      await driveSay(q.text, q.de);
      if (broken()) continue;

      paint(it.rev ? 'Was heißt das?' : 'Ich höre zu …', q.text, 'live');
      // Deutsche Antwort nicht als Befehl werten: „la pausa“ → „Pause“ würde sonst anhalten
      const isSent = !it.rev && !isWordId(id);
      const ans = await driveHear(driveAnswerMs(a.text, isSent), it.rev ? 'de-DE' : langCode(), heard, isSent ? DRIVE_SETTLE_MS : DRIVE_WORD_SETTLE_MS, !it.rev, false, 'answer');
      const c1 = it.rev ? null : driveParseCommand(ans, true);
      if (c1 === 'stop') run.stop = true;
      if (c1 === 'pause') run.paused = true;
      if (broken()) continue;

      paint(a.label, a.text);
      await driveSay(a.text, a.de);
      if (broken()) continue;

      paint('Richtig oder falsch?', a.text, 'live');
      let r = null;
      // Keine gesprochene Nachfrage: Doppelpiep, zuhören, mehrere Erkennungs-Varianten auswerten.
      // Nichts Verwertbares → Doppelpiep noch einmal und ein zweiter Versuch.
      run.tap = null;
      rateRow.hidden = false;
      for (let attempt = 0; attempt < 2 && r === null && !broken(); attempt++) {
        const t = await driveHear(DRIVE_RATE_MS, 'de-DE', heard, 0, true, true, 'rating');
        const cmd = driveParseCommand(t);
        if (run.tap !== null) r = run.tap; // Knopf statt Sprache
        else if (cmd === 'stop') run.stop = true;
        else if (cmd === 'pause') run.paused = true;
        else if (/sp(ä|ae)ter/.test(t)) r = 'later';
        else r = driveParseRating(t);
      }
      rateRow.hidden = true;
      if (broken()) continue;
      queue.shift();
      if (r === 'later') {
        // wie „⏭ Später“: 3 Tage zurückstellen, heute nicht mehr
        for (let k = queue.length - 1; k >= 0; k--) if (queue[k] === id) queue.splice(k, 1);
        postpone(id);
        stats.later = (stats.later || 0) + 1;
        await driveSay('Kommt in drei Tagen wieder.', true);
      } else if (r === null) {
        // Nicht verstanden: tiefer Ton, Karte einmal ans Ende der Runde, sonst bleibt sie fällig
        if (!retried.has(id) && !queue.includes(id)) { retried.add(id); queue.push(id); }
        else stats.skipped++;
        await driveBeep('unclear');
      } else {
        if (isNew && it.rev) { const l = dayLog(); l.newHear = (l.newHear || 0) + 1; }
        if (isNew && isWordId(id)) dayLog().newWords++; // von der Satz-Hilfe eingeschobenes neues Wort
        // Lernschritte wie in der normalen Abfrage: Neues/Vergessenes kommt nach LEARN_GAP Karten wieder
        if (steps.rate(id, r)) queue.splice(Math.min(LEARN_GAP, queue.length), 0, id);
        if (r === 0) stats.again++; else stats.ok++;
        const h = r === 0 && id.startsWith('s:') ? sentenceHelp(id) : null;
        if (h) {
          await applySentenceHelp(id, h, queue);
          await driveSay(`Der Satz klemmt. Erst ${h.ids.length === 1 ? 'ein Wort' : h.ids.length + ' Wörter'} daraus.`, true);
        } else await driveBeep(r === 0 ? 'again' : 'ok');
      }
      paintStats(queue.length);
    }

    const finished = !queue.length;
    const stillHere = driveRun === run;
    const noVoice = !!(run.told && run.told.voice);
    driveStop();
    persist();
    if (syncCfg.token) syncNow();
    if (!stillHere) return; // Ansicht wurde verlassen
    paint(finished ? 'Fertig' : 'Beendet', `${stats.ok} gewusst · ${stats.again} nochmal${stats.skipped ? ` · ${stats.skipped} ohne Bewertung` : ''}${stats.later ? ` · ${stats.later} später` : ''}`);
    $('#dv-pause', root).hidden = true;
    $('#dv-end', root).hidden = true;
    if (!noVoice) speak(finished ? (settings.driveNew === false ? 'Alle fälligen Wiederholungen geschafft.' : 'Alles geschafft, auch die neuen Wörter.') : 'Auto-Modus beendet.', { lang: 'de' });
  };
};

// ---------- 🎧 Geschichte zum Mitsprechen (26.12.2026) ----------
// Rückmeldung Ricky: Nach mehrmaligem Hören kamen beim Nacherzählen nur 2–3 Sätze. Unterwegs (Hund, Arbeitsweg) kann er
// weder lesen noch vorlesen lassen. Darum nur über Ton, wie der Auto-Modus: das Kapitel in kleinen Stücken (≤ 3 Sätze).
// Pro Stück: ① Deutsch → Lernsprache → Piep → nachsprechen, ② nur Deutsch → Piep → selbst sagen → Musterlösung,
// ③ das Stück frei erzählen → Musterlösung, ab Stück 2 ④ alles von Anfang an erzählen. So wächst die Geschichte Satz für Satz.
// ---------- ⛰ Wörter-Berg sortieren (30.12.2026) ----------
// Ricky hatte 645 von 752 Wortkarten fällig (seit Wochen) → jede Runde nur Altes. Die App schlägt die wichtigen vor
// (Grundwortschatz = erster Teil der Startliste in data/<lang>.js, dazu Wörter aus Sätzen, die gerade geübt werden),
// der Rest ruht (state.rest[id] = { on: 1, ts }); Lernstand bleibt. Ist kaum noch Wichtiges fällig, weckt die App
// jeden Tag BERG_WAKE ruhende auf, häufigste zuerst (bergWake, Merker log.bergWake).
const BERG_MIN = 60, BERG_WAKE = 15, BERG_LOW = 20;
function wordRank(id) {
  const list = starterWords(settings.lang);
  const i = list.findIndex(w => w.id === id);
  return i < 0 ? 1e6 : i;
}
function coreWordCount() { return parseLines(window.STARTER[settings.lang].words).length; }
function bergSuggest(ids) {
  const core = coreWordCount(), prio = wordPriorities();
  return new Set(ids.filter(id => wordRank(id) < core || prio.has(id)));
}
function restCount() { return Object.values(state.rest || {}).filter(v => v && v.on).length; }
function bergNotice() {
  const n = dueIds(isWordId).length, r = restCount();
  if (n < BERG_MIN && !r) return '';
  return `<a class="card step" id="berg-go" href="#berg"><div class="num">⛰</div><div class="grow"><b>${n >= BERG_MIN ? `${n} Wörter fällig – die wichtigsten aussuchen` : 'Wörter-Berg'}</b><div class="meta">${r ? `💤 ${r} Wörter ruhen gerade · ` : ''}der Rest ruht, nichts geht verloren</div></div><div>›</div></a>`;
}
function bergWake() {
  const r = restCount(), l = dayLog();
  if (!r || l.bergWake || dueIds(isWordId).length >= BERG_LOW) return;
  const t = Date.now();
  Object.keys(state.rest).filter(id => state.rest[id].on).sort((a, b) => wordRank(a) - wordRank(b)).slice(0, BERG_WAKE)
    .forEach(id => { state.rest[id] = { on: 0, ts: t }; });
  l.bergWake = 1;
  persist();
}
views.berg = function (root) {
  if (!state.rest) state.rest = {};
  const t = today(), pause = restingIds();
  // alle fälligen Wörter (auch schon ruhende), ohne die Häppchen-Pause
  const ids = Object.keys(state.srs).filter(id => isWordId(id) && state.srs[id].due <= t && wordById(id) && !(pause.has(id) && !(state.rest[id] && state.rest[id].on)))
    .sort((a, b) => wordRank(a) - wordRank(b));
  const anyChoice = ids.some(id => state.rest[id]);
  const keep = anyChoice ? new Set(ids.filter(id => !(state.rest[id] && state.rest[id].on))) : bergSuggest(ids);
  const chip = id => { const w = wordById(id); return `<button class="chip${keep.has(id) ? ' on' : ''}" data-w="${esc(id)}" title="${esc(w.d)}">${esc(w.t)}</button>`; };
  const draw = () => {
    const k = ids.filter(id => keep.has(id)), z = ids.filter(id => !keep.has(id));
    root.innerHTML = `<div class="row between small"><a href="#vocab/recall">‹ Wörter</a></div>
      <h1>⛰ Wörter-Berg</h1>
      <p class="small">${ids.length} Wörter sind fällig. Die App schlägt die wichtigsten vor: Grundwortschatz und Wörter aus deinen Sätzen. Antippen schiebt ein Wort auf die andere Seite. Der Rest ruht – der Lernstand bleibt, nichts geht verloren. Sind die wichtigen fast geschafft, weckt die App jeden Tag ${BERG_WAKE} ruhende auf, häufigste zuerst.</p>
      <button class="btn primary" id="berg-save-top" style="display:block;width:100%;margin-bottom:10px">✓ So übernehmen (${k.length} wichtig, ${z.length} ruhen)</button>
      <div class="card"><b>✓ Wichtig – kommt dran (${k.length})</b><div class="chips" id="berg-keep" style="margin-top:6px">${k.map(chip).join('') || '<span class="muted small">keine</span>'}</div></div>
      <div class="card"><b>💤 Ruht erstmal (${z.length})</b><div class="chips" id="berg-rest" style="margin-top:6px">${z.map(chip).join('') || '<span class="muted small">keine</span>'}</div></div>
      <button class="btn primary big" id="berg-save" style="display:block;width:100%">✓ So übernehmen</button>
      ${restCount() ? `<button class="btn small" id="berg-wake" style="margin-top:10px">Alle ${restCount()} ruhenden Wörter aufwecken</button>` : ''}`;
    $$('[data-w]', root).forEach(b => { b.onclick = () => { const id = b.dataset.w; if (keep.has(id)) keep.delete(id); else keep.add(id); draw(); }; });
    $('#berg-save-top', root).onclick = () => $('#berg-save', root).click();
    $('#berg-save', root).onclick = () => {
      const now = Date.now();
      ids.forEach(id => { const on = keep.has(id) ? 0 : 1; if (on || state.rest[id]) state.rest[id] = { on, ts: now }; });
      persist();
      toast(`✓ ${ids.length - keep.size} Wörter ruhen, ${keep.size} kommen dran`);
      location.hash = '#vocab/recall';
    };
    const wk = $('#berg-wake', root);
    if (wk) wk.onclick = () => { const now = Date.now(); Object.keys(state.rest).forEach(id => { state.rest[id] = { on: 0, ts: now }; }); persist(); toast('Alle Wörter sind wieder wach'); views.berg(root); };
  };
  draw();
};

// ---------- 🍬 Häppchen (30.12.2026) ----------
// Rückmeldung Ricky: Kapitel mit 40–50 Sätzen am Stück → nur die Anfangssätze sitzen, der Rest bleibt auf der Strecke.
// Darum Reihen aus Häppchen à 4 Zeilen (data/haeppchen.js). Ein Häppchen ist für sich fertig („diese 4 kann ich“),
// danach geht es beim nächsten weiter – kein „alles von Anfang an“, aufgewärmt wird nur mit dem letzten Häppchen.
// Läuft in 🎧 Mitsprechen (chainView) als Buch mit book.bites und einem Kapitel; ch.chunks = Häppchen,
// Fortschritt ch.chain.k (nächstes Häppchen) und ch.chain.ok { Häppchen-Nr: Zeitpunkt }.
// Statt 4 Bewertungsknöpfen pro Satz am Ende nur: „Konntest du die vier sagen?“ Ja → geschafft, Nein → nochmal.
// Die Wortkarten der Dauerbrenner im Häppchen (pause) ruhen, bis es geschafft ist, dann kommen sie in 3 Tagen wieder.
const BITES = typeof HAEPPCHEN !== 'undefined' ? HAEPPCHEN : [];
const BITE_TRIES = 2; // so oft dasselbe Häppchen in einer Runde, wenn es noch nicht sitzt
function bitesSeries() { return BITES.filter(x => x.lang === settings.lang); }
function bitesBook(sid) { return books().find(b => b.bites === sid); }
function bitesOk(ch) { return (ch && ch.chain && ch.chain.ok) || {}; }
// Text immer frisch aus data/haeppchen.js (Korrekturen kommen so auch in schon angelegten Reihen an), Fortschritt bleibt
function bitesSync(book) {
  const ser = BITES.find(x => x.id === book.bites);
  const ch = book.chapters[0];
  if (!ser || !ch) return;
  const sentences = [], chunks = [];
  ser.bites.forEach(bt => {
    chunks.push(bt.lines.map((ln, j) => { sentences.push({ t: ln[0], de: ln[1], sp: ln[2] || '', para: j === 0 }); return sentences.length - 1; }));
  });
  Object.assign(ch, { title: ser.title, sentences, chunks, bites: ser.bites.map(bt => ({ title: bt.title, brick: bt.brick, pause: bt.pause || [] })) });
  book.cast = ser.cast || [];
}
function bitesStart(ser) {
  let book = bitesBook(ser.id);
  if (!book) {
    book = { id: 'h' + uid(), ts: Date.now(), bites: ser.id, title: ser.title, theme: 'bites', themeLabel: '🍬 Häppchen', len: 0, chapters: [{ n: 1, title: ser.title, sentences: [], ts: Date.now(), voiced: true, chain: { k: 0, ok: {} } }] };
    books().push(book);
  }
  bitesSync(book);
  persist();
  return book;
}
// Erste Reihe, die noch nicht ganz geschafft ist (auch wenn noch nicht begonnen)
function bitesActive() {
  return bitesSeries().find(ser => { const b = bitesBook(ser.id); return !b || Object.keys(bitesOk(b.chapters[0])).length < ser.bites.length; }) || null;
}
// Wortkarten, die gerade ruhen: Dauerbrenner aus begonnenen, noch nicht geschafften Häppchen + aussortierte (state.rest)
function restingIds() {
  const out = new Set();
  books().forEach(b => {
    if (!b.bites) return;
    const ser = BITES.find(x => x.id === b.bites);
    const ok = bitesOk(b.chapters[0]);
    if (ser) ser.bites.forEach((bt, i) => { if (!ok[i]) (bt.pause || []).forEach(w => out.add('w:' + w)); });
  });
  Object.entries(state.rest || {}).forEach(([id, v]) => { if (v && v.on) out.add(id); });
  return out;
}
function bitesDone(book, ch, k) {
  ch.chain = Object.assign({}, ch.chain);
  ch.chain.ok = Object.assign({}, ch.chain.ok, { [k]: Date.now() });
  const t = today();
  ((ch.bites || [])[k] || { pause: [] }).pause.forEach(w => {
    const c = state.srs['w:' + w];
    if (c && c.due < t + 3) { c.due = t + 3; c.ts = Date.now(); }
  });
  book.ts = Date.now();
}
function bitesDots(ch, n, cur) {
  const ok = bitesOk(ch);
  return Array.from({ length: n }, (_, i) => `<button class="chip${i === cur ? ' on' : ''}" data-bite="${i}" style="min-width:34px;justify-content:center">${ok[i] ? '✅' : i + 1}</button>`).join('');
}
function bitesCard() {
  const ser = bitesActive();
  if (!ser) return '';
  const b = bitesBook(ser.id), ch = b && b.chapters[0];
  const n = ser.bites.length, done = Object.keys(bitesOk(ch)).length;
  const k = ch && ch.chain && ch.chain.k < n ? ch.chain.k : 0;
  const bt = ser.bites[k];
  return `<div class="card plan" id="bites">
    <div class="row between"><b>🍬 ${esc(ser.title)}</b><span class="small"><b>${done} von ${n} geschafft</b></span></div>
    <p class="muted small" style="margin:2px 0 6px">${esc(ser.about)}</p>
    <div class="chips" style="margin:6px 0">${bitesDots(ch, n, k)}</div>
    <p class="small" style="margin:4px 0">Häppchen ${k + 1}: <b>${esc(bt.title)}</b> · „${esc(bt.lines[0][0])} …“</p>
    <a class="btn primary big" id="bites-go" href="#bites/${ser.id}" style="display:block;margin-top:8px;text-align:center">▶ Häppchen ${k + 1} (nur Ton, ca. 5 Min.)</a>
    <p class="muted small" style="margin:8px 0 0">4 Zeilen: nachsprechen, selbst sagen, einen Satz auf dein Leben umbauen. Am Ende nur eine Frage: Sitzt es? Dann kommt das nächste Häppchen.</p>
    ${bitesSeries().length > 1 ? `<p class="small" id="bites-all" style="margin:8px 0 0">Reihen: ${bitesSeries().map(x => { const bb = bitesBook(x.id), d = Object.keys(bitesOk(bb && bb.chapters[0])).length; return `<a href="#bites/${x.id}">${esc(x.title)}</a> <span class="muted">${d >= x.bites.length ? '✅' : `${d}/${x.bites.length}`}</span>`; }).join(' · ')}</p>` : ''}
  </div>`;
}
views.bites = function (root, arg) {
  const ser = BITES.find(x => x.id === arg) || bitesActive() || bitesSeries()[0];
  if (!ser) { location.hash = '#'; return; }
  const book = bitesStart(ser);
  history.replaceState(null, '', `#read/${book.id}~1~chain`);
  chainView(root, book, book.chapters[0]);
};
// Häppchen-Wahl über die Punkte (Startseite und Mitsprechen)
document.addEventListener('click', e => {
  const btn = e.target.closest && e.target.closest('[data-bite]');
  if (!btn || driveRun) return;
  const ser = bitesActive() || bitesSeries()[0];
  const card = btn.closest('#bites, #ch-bites');
  if (!ser || !card) return;
  const book = bitesStart(card.dataset.ser ? BITES.find(x => x.id === card.dataset.ser) || ser : ser);
  const ch = book.chapters[0];
  ch.chain = Object.assign({}, ch.chain, { k: Number(btn.dataset.bite) });
  persist();
  location.hash = `#read/${book.id}~1~chain`;
  if (card.id === 'ch-bites') route();
});

// Fortschritt am Kapitel (ch.chain.k = nächstes Stück): beim nächsten Mal geht es dort weiter, vorher einmal das Bisherige
// anhören und von vorn erzählen (nach Pausen ist sonst „alles weg“). Mikrofon nur fürs Tempo und „Pause“/„Stopp“,
// nichts wird bewertet. Ganz geschafft = Schritt „Nacherzählen“ erledigt. Kostenlos (Google-Stimme nur, wenn eingerichtet).
const CHAIN_SIZE = 3, CHAIN_WORDS = 24;
const CHAIN_HINT_MS = 5000; // nur deutscher Hinweis: etwas mehr Zeit als beim Nachsprechen (3 s)
const CHAIN_FREE_MS = 6000, CHAIN_FREE_SETTLE = 3000; // freies Erzählen: Zeit bis zum Anfangen, Denkpause
function chainChunks(ch) {
  if (ch.chunks) return ch.chunks; // Häppchen: feste Stücke à 4 Zeilen
  const out = [];
  let cur = [], w = 0;
  ch.sentences.forEach((s, i) => {
    const n = wordCount(s.t);
    if (cur.length && (cur.length >= CHAIN_SIZE || w + n > CHAIN_WORDS)) { out.push(cur); cur = []; w = 0; }
    cur.push(i); w += n;
  });
  if (cur.length) out.push(cur);
  return out;
}
// Welches Kapitel? Das aktuelle der zuletzt geöffneten Geschichte, sonst das zuletzt gelesene
function chainTarget() {
  const b = activeBook();
  if (!b || !b.chapters.length) return null;
  const st = storyState(b);
  const ch = st.cur || b.chapters.filter(c => c.readTs).pop() || b.chapters[0];
  if (!ch || !ch.sentences || !ch.sentences.length) return null;
  return { book: b, ch, href: `#read/${b.id}~${ch.n}~chain` };
}
function chainInfo(ch) {
  const n = chainChunks(ch).length, c = ch.chain || {};
  return c.k ? `weiter bei Stück ${c.k + 1} von ${n}` : c.runs ? `${c.runs}× ganz geschafft` : chainPieces(n);
}
function chainPieces(n) { return n === 1 ? 'ein kleines Stück' : `${n} kleine Stücke`;
}
let chainDone = null; // Kapitel-Schlüssel, wenn gerade ganz geschafft (Anzeige nach dem Durchlauf)

function chainView(root, book, ch) {
  const chunks = chainChunks(ch);
  const c = ch.chain || {};
  const k0 = c.k && c.k < chunks.length ? c.k : 0;
  const key = retellKey(book, ch);
  const justDone = chainDone === key;
  chainDone = null;
  const bites = !!book.bites;
  const okN = Object.keys(bitesOk(ch)).length;
  root.innerHTML = `<div class="row between small"><a href="${bites ? '#' : `#read/${book.id}~${ch.n}`}">‹ ${bites ? 'Start' : esc(ch.title)}</a><a href="#coach">🧭 Was jetzt?</a></div>
    <h1>${bites ? `🍬 ${esc(ch.title)}` : '🎧 Mitsprechen'}</h1>
    ${bites ? `<p class="muted small" style="margin:0">${okN} von ${chunks.length} Häppchen geschafft · antippen zum Wählen</p><div class="chips" id="ch-bites" data-ser="${esc(book.bites)}" style="margin:6px 0">${bitesDots(ch, chunks.length, k0)}</div>` : ''}
    ${!SR ? '<div class="notice warn">Dieser Browser hat keine Spracherkennung. Es geht trotzdem: nach dem Piep hast du eine feste Zeit. Am besten Chrome verwenden.</div>' : ''}
    ${justDone && bites ? `<div class="card" id="ch-done" style="text-align:center"><div style="font-size:36px">🏆</div><b>Alle ${chunks.length} Häppchen geschafft!</b><p class="small" style="margin:4px 0 0">Die ganze Geschichte, Stück für Stück. Neue Häppchen kommen als nächste Reihe.</p></div>` : ''}
    ${justDone && !bites ? `<div class="card" id="ch-done" style="text-align:center"><div style="font-size:36px">🎉</div><b>Ganzes Kapitel erzählt!</b><p class="small" style="margin:4px 0 0">Stück für Stück, ohne Hinsehen. Schritt „Nacherzählen“ ist erledigt.</p>${pathNextLink(book, ch)}</div>` : ''}
    <div class="drive">
      <div class="row between muted small" id="ch-stats"><span>${esc(bites ? (ch.bites[k0] || {}).title || '' : ch.title)}</span><span>${bites ? 'Häppchen' : 'Stück'} ${k0 + 1} von ${chunks.length}</span></div>
      <div class="drive-main">
        <div id="ch-phase" class="drive-phase">${bites ? `Häppchen ${k0 + 1}: ${esc((ch.bites[k0] || {}).title || '')}` : k0 ? `Weiter bei Stück ${k0 + 1} von ${chunks.length}` : chainPieces(chunks.length)}</div>
        <div id="ch-text" class="drive-text"></div>
        <div id="ch-de" class="muted"></div>
        <div id="dv-heard" class="muted small"></div>
        <div id="dv-err" class="notice warn" role="alert" hidden></div>
        <p class="muted small" id="ch-help">${bites ? 'Nur mit Ton, ohne Hinsehen. 4 Zeilen: ① nachsprechen ② mit deutschem Hinweis selbst sagen ③ alle vier erzählen ④ einen Satz auf dein Leben umbauen. Nach dem Piep bist du dran, nichts wird bewertet. Am Ende nur: „Konntest du die vier sagen?“ – Ja oder Nein. „Pause“ und „Stopp“ gehen per Sprache.</p><p class="muted small" hidden>' : ''}Nur mit Ton, ohne Hinsehen – zum Beispiel beim Spazierengehen. Die Geschichte wächst Stück für Stück: erst nachsprechen, dann mit deutschem Hinweis selbst sagen, dann frei erzählen. Nach dem Piep bist du dran, nichts wird bewertet. „Pause“ und „Stopp“ gehen per Sprache. Hörst du mittendrin auf, geht es nächstes Mal hier weiter.</p>
      </div>
      <div class="row">
        <button class="btn primary drive-btn grow" id="ch-start">▶ ${bites ? `Häppchen ${k0 + 1} starten` : k0 ? 'Weiter' : justDone ? 'Nochmal' : 'Starten'}</button>
        <button class="btn good drive-btn grow" id="ch-yes" hidden>✅ Ja, sitzt</button>
        <button class="btn again drive-btn grow" id="ch-no" hidden>🔁 Noch nicht</button>
        <button class="btn drive-btn grow" id="ch-pause" hidden>Pause</button>
        <button class="btn drive-btn grow" id="ch-skip" hidden>⏭</button>
        <button class="btn drive-btn grow" id="ch-end" hidden>Beenden</button>
      </div>
      ${k0 && !bites ? '<button class="btn small" id="ch-reset" style="margin-top:8px">Von vorn beginnen</button>' : ''}
    </div>`;
  const reset = $('#ch-reset', root);
  if (reset) reset.onclick = () => { ch.chain = Object.assign({}, ch.chain, { k: 0 }); persist(); chainView(root, book, ch); };
  const S = ch.sentences;
  const set = (id, t) => { const e = $(id, root); if (e) e.textContent = t || ''; };
  const paint = (phase, t, de, live) => {
    set('#ch-phase', phase); set('#ch-text', t); set('#ch-de', de); set('#dv-heard', '');
    const p = $('#ch-phase', root); if (p) p.classList.toggle('live', !!live);
  };
  const heard = t => set('#dv-heard', '„' + t + '“');

  $('#ch-start', root).onclick = async () => {
    driveStop();
    const run = driveRun = { stop: false, paused: false, abort: null, wake: null, skip: false };
    listening = true; // Zeit zählt
    ['#ch-start', '#ch-help', '#ch-reset', '#ch-done'].forEach(id => { const e = $(id, root); if (e) e.hidden = true; });
    ['#ch-pause', '#ch-skip', '#ch-end'].forEach(id => { $(id, root).hidden = false; });
    const btnP = $('#ch-pause', root);
    btnP.onclick = () => { run.paused = !run.paused; btnP.textContent = run.paused ? 'Weiter' : 'Pause'; run.abort && run.abort(); };
    $('#ch-skip', root).onclick = () => { run.skip = true; run.abort && run.abort(); };
    $('#ch-end', root).onclick = () => { run.stop = true; run.abort && run.abort(); };
    Object.keys(DRIVE_PROBLEMS).forEach(k => clipUrl(`audio/sys/${k}.mp3`).catch(() => {}));
    await driveWake();
    const alive = () => driveRun === run && !run.stop;
    const cut = () => !alive() || run.paused || run.skip;
    const gap = ms => new Promise(res => {
      const end = () => { clearTimeout(t); if (run.abort === end) run.abort = null; res(); };
      const t = setTimeout(end, ms);
      run.abort = end;
    });
    // Satz in der Lernsprache (Google-Stimmen mit Personen, wenn eingerichtet, sonst Handy-Stimme)
    const sayIt = async i => {
      if (cut()) return;
      const token = { stop: false };
      const stop = () => { token.stop = true; stopSpeech(); };
      run.abort = stop;
      await readSentence(book, S[i], token, S[i + 1]);
      if (run.abort === stop) run.abort = null;
    };
    const sayDe = async t => { if (!cut()) await driveSay(t, true); };
    // Piep → zuhören (ohne Spracherkennung: feste Zeit). Antwort wird nicht bewertet, nur „Pause“/„Stopp“ zählen.
    const turn = async (maxMs, settle, talkMax, words) => {
      if (cut()) return;
      if (!SR) { await driveBeep('answer'); if (!cut()) await gap(Math.min(60000, maxMs + 600 * (words || 6))); return; }
      const t = await driveHear(maxMs, langCode(), heard, settle, true, false, 'answer', talkMax);
      const cmd = driveParseCommand(t, true);
      if (cmd === 'stop') run.stop = true;
      if (cmd === 'pause') run.paused = true;
    };
    // Pausiert: warten auf Knopf oder „weiter“
    const held = async () => {
      if (!run.paused || !alive()) return;
      paint('Pausiert – sag „weiter“', '', '');
      btnP.textContent = 'Weiter';
      await driveSay('Pausiert. Sag weiter, wenn es weitergehen soll.', true);
      while (run.paused && alive()) {
        if (!SR) { await wait(300); continue; }
        const cmd = driveParseCommand(await driveHear(30000, 'de-DE', heard));
        if (cmd === 'stop') run.stop = true;
        if (cmd === 'resume') run.paused = false;
      }
      btnP.textContent = 'Pause';
    };
    // Ein Schritt; unterbricht „Pause“ ihn, läuft er danach nochmal von vorn. ⏭ überspringt ihn.
    const step = async fn => {
      do { await held(); if (!alive()) return; run.skip = false; await fn(); } while (run.paused && alive());
      run.skip = false;
    };
    const words = idx => idx.reduce((n, i) => n + wordCount(S[i].t), 0);
    const listenAll = async idx => { for (const i of idx) { if (cut()) return; paint('Hör zu', S[i].t, S[i].de); await sayIt(i); if (!cut()) await gap(250); } };
    const tellFromStart = (idx, n) => step(async () => {
      paint('Jetzt alles von Anfang an', '', ''); await sayDe('Und jetzt alles von Anfang an.');
      paint('Erzähl alles von Anfang an', '', '', true);
      await turn(CHAIN_FREE_MS, CHAIN_FREE_SETTLE, Math.min(180000, 10000 + 5000 * n), words(idx));
    });
    const saveK = k => { ch.chain = Object.assign({}, ch.chain, { k, ts: Date.now() }); book.ts = Date.now(); persist(); };
    const stats = $('#ch-stats', root);
    const showStats = k => { if (stats) stats.lastElementChild.textContent = `Stück ${k + 1} von ${chunks.length}`; };

    if (bites) {
      // 🍬 Häppchen: nur das letzte Häppchen zum Aufwärmen, dann das neue; am Ende Ja/Nein statt „alles von Anfang an“
      const showStats2 = k => { if (stats) { stats.firstElementChild.textContent = (ch.bites[k] || {}).title || ''; stats.lastElementChild.textContent = `Häppchen ${k + 1} von ${chunks.length}`; } };
      const yes = $('#ch-yes', root), no = $('#ch-no', root);
      const say = async t => { if (cut()) return; const token = { stop: false }; const stop = () => { token.stop = true; stopSpeech(); }; run.abort = stop; await readSentence(book, { t, de: '' }, token); if (run.abort === stop) run.abort = null; };
      const brick = bt => step(async () => {
        const b = bt.brick;
        if (!b) return;
        paint(`④ Bau um: ${b.t}`, b.t, b.de); await sayDe('Jetzt baust du um. ' + (b.tip || ''));
        for (const [t, de] of b.ex || []) {
          if (cut()) return;
          paint(`④ Bau um: ${b.t}`, '', de); await sayDe(de);
          paint(`④ Bau um: ${b.t}`, '', de, true);
          await turn(CHAIN_HINT_MS, DRIVE_SETTLE_MS, DRIVE_TALK_MAX, wordCount(t));
          if (cut()) return;
          paint('So geht es', t, de); await say(t);
        }
        if (cut()) return;
        paint(`④ Und du? ${b.t}`, b.t, b.de); await sayDe(`Und jetzt du. Ein Satz über dich, mit: ${b.de}`);
        paint(`④ Und du? ${b.t}`, b.t, b.de, true);
        await turn(CHAIN_FREE_MS, CHAIN_FREE_SETTLE, 30000, 8);
      });
      // Ja/Nein per Sprache oder Knopf; 2 = sitzt, 0 = noch nicht, null = nichts verstanden
      const ask = async () => {
        let ans = null;
        const pick = v => { ans = v; run.abort && run.abort(); };
        yes.onclick = () => pick(2); no.onclick = () => pick(0);
        yes.hidden = no.hidden = false;
        for (let tries = 0; tries < 2 && ans === null && alive() && !run.paused; tries++) {
          paint('Konntest du die vier Zeilen sagen?', '', 'Ja oder Nein', true);
          await sayDe(tries ? 'Ja oder nein?' : 'Konntest du die vier Zeilen sagen? Ja oder nein.');
          if (ans !== null || !alive()) break;
          if (!SR) { await gap(8000); continue; }
          const t = await driveHear(DRIVE_RATE_MS, 'de-DE', heard, 0, true, true, 'rating');
          if (ans !== null) break;
          const cmd = driveParseCommand(t.split('|')[0] || '', true);
          if (cmd === 'stop') { run.stop = true; break; }
          const r = driveParseRating(t);
          if (r !== null && r !== undefined) ans = r >= 2 ? 2 : 0;
        }
        yes.hidden = no.hidden = true;
        return ans;
      };
      let k = k0, tries = 0;
      if (k > 0) {
        const prev = chunks[k - 1];
        await step(async () => { paint('Kurz zurück', '', ''); await sayDe('Kurz zurück. Das letzte Häppchen.'); await listenAll(prev); });
        await step(async () => {
          paint('Erzähl das letzte Häppchen', '', '', true); await sayDe('Erzähl es nochmal.');
          await turn(CHAIN_FREE_MS, CHAIN_FREE_SETTLE, 60000, words(prev));
        });
      }
      while (k < chunks.length && alive()) {
        const idx = chunks[k], bt = ch.bites[k] || {};
        showStats2(k);
        if (!tries) await sayDe(`Häppchen ${k + 1}. ${bt.title || ''}`);
        for (const i of idx) {
          await step(async () => {
            paint(`① Sprich nach`, S[i].t, S[i].de);
            await sayDe(S[i].de); await sayIt(i);
            paint(`① Sprich nach`, S[i].t, S[i].de, true);
            await turn(DRIVE_ANSWER_MS, DRIVE_SETTLE_MS, DRIVE_TALK_MAX, wordCount(S[i].t));
          });
          if (!alive()) break;
        }
        for (const i of idx) {
          if (!alive()) break;
          await step(async () => {
            paint(`② Sag es selbst`, '', S[i].de);
            await sayDe(S[i].de);
            paint(`② Sag es selbst`, '', S[i].de, true);
            await turn(CHAIN_HINT_MS, DRIVE_SETTLE_MS, DRIVE_TALK_MAX, wordCount(S[i].t));
            if (cut()) return;
            paint('So geht es', S[i].t, S[i].de); await sayIt(i);
          });
        }
        if (!alive()) break;
        await step(async () => {
          paint('③ Alle vier Zeilen', '', ''); await sayDe('Jetzt du. Alle vier Zeilen.');
          paint('③ Alle vier Zeilen', '', '', true);
          await turn(CHAIN_FREE_MS, CHAIN_FREE_SETTLE, 60000, words(idx));
          if (cut()) return;
          await listenAll(idx);
        });
        if (!alive()) break;
        if (!tries) await brick(bt);
        if (!alive()) break;
        let ans;
        do { await held(); if (!alive()) break; ans = await ask(); } while (run.paused && alive());
        if (!alive()) break;
        if (ans === 2) {
          bitesDone(book, ch, k);
          k++; tries = 0;
          saveK(k < chunks.length ? k : 0);
          dayLog().chains = (dayLog().chains || 0) + 1;
          addXP(3);
          await driveBeep('ok');
          if (k < chunks.length) await sayDe('Super, das sitzt. Weiter geht es.');
        } else if (++tries >= BITE_TRIES) {
          await sayDe('Kein Problem. Nächstes Mal machen wir genau hier weiter.');
          break;
        } else await sayDe(ans === 0 ? 'Kein Problem. Wir machen es nochmal.' : 'Ich habe dich nicht verstanden. Wir machen es einfach nochmal.');
      }
      const all = Object.keys(bitesOk(ch)).length >= chunks.length;
      const stillHere = driveRun === run;
      const noVoice = !!(run.told && run.told.voice);
      driveStop();
      if (all && k >= chunks.length) { ch.chain = Object.assign({}, ch.chain, { k: 0, done: Date.now(), runs: ((ch.chain || {}).runs || 0) + 1 }); chainDone = key; addXP(5); }
      persist();
      if (syncCfg.token) syncNow();
      if (!stillHere) return;
      if (!noVoice) speak(chainDone === key ? 'Geschafft! Alle Häppchen sitzen.' : 'Gespeichert. Nächstes Mal geht es hier weiter.', { lang: 'de' });
      chainView(root, book, ch);
      return;
    }

    let k = k0;
    // Weitermachen nach einer Pause: das Bisherige einmal hören und von vorn erzählen
    if (k > 0) {
      const before = chunks.slice(0, k).flat();
      await step(async () => { paint('Kurz zurück', '', ''); await sayDe('Kurz zurück. Das war bisher.'); await listenAll(before); });
      if (alive()) await tellFromStart(before, before.length);
    } else await sayDe(`${chunks.length === 1 ? 'Ein Stück' : chunks.length + ' Stücke'}. Los geht's.`);

    for (; k < chunks.length && alive(); k++) {
      const idx = chunks[k];
      showStats(k);
      // ① hören und nachsprechen
      for (const i of idx) {
        await step(async () => {
          paint(`Stück ${k + 1} · ① Sprich nach`, S[i].t, S[i].de);
          await sayDe(S[i].de); await sayIt(i);
          paint(`Stück ${k + 1} · ① Sprich nach`, S[i].t, S[i].de, true);
          await turn(DRIVE_ANSWER_MS, DRIVE_SETTLE_MS, DRIVE_TALK_MAX, wordCount(S[i].t));
        });
        if (!alive()) break;
      }
      // ② nur der deutsche Hinweis
      for (const i of idx) {
        if (!alive()) break;
        await step(async () => {
          paint(`Stück ${k + 1} · ② Sag es selbst`, '', S[i].de);
          await sayDe(S[i].de);
          paint(`Stück ${k + 1} · ② Sag es selbst`, '', S[i].de, true);
          await turn(CHAIN_HINT_MS, DRIVE_SETTLE_MS, DRIVE_TALK_MAX, wordCount(S[i].t));
          if (cut()) return;
          paint('So geht es', S[i].t, S[i].de); await sayIt(i);
        });
      }
      if (!alive()) break;
      // ③ das Stück frei erzählen, dann zum Vergleich
      await step(async () => {
        paint(`Stück ${k + 1} · ③ Erzähl dieses Stück`, '', ''); await sayDe('Jetzt du. Erzähl dieses Stück.');
        paint(`Stück ${k + 1} · ③ Erzähl dieses Stück`, '', '', true);
        await turn(CHAIN_FREE_MS, CHAIN_FREE_SETTLE, 60000, words(idx));
        if (cut()) return;
        await listenAll(idx);
      });
      if (!alive()) break;
      // ④ ab dem zweiten Stück: alles bis hier
      if (k > 0) { const sofar = chunks.slice(0, k + 1).flat(); await tellFromStart(sofar, sofar.length); }
      if (!alive()) break;
      saveK(k + 1 < chunks.length ? k + 1 : 0);
      if (k + 1 < chunks.length) await driveBeep('ok');
    }

    const finished = k >= chunks.length;
    const stillHere = driveRun === run;
    const noVoice = !!(run.told && run.told.voice);
    driveStop();
    if (finished) {
      ch.chain = Object.assign({}, ch.chain, { k: 0, done: Date.now(), runs: ((ch.chain || {}).runs || 0) + 1 });
      ch.retell = ch.retell || {};
      if (!ch.retell.ok) ch.retell.ok = Date.now();
      dayLog().chains = (dayLog().chains || 0) + 1;
      addXP(5);
      book.ts = Date.now();
      chainDone = key;
    }
    persist();
    if (syncCfg.token) syncNow();
    if (!stillHere) return; // Ansicht wurde verlassen
    if (!noVoice) speak(finished ? 'Geschafft! Du hast das ganze Kapitel erzählt.' : 'Gespeichert. Nächstes Mal geht es hier weiter.', { lang: 'de' });
    chainView(root, book, ch);
  };
}

// ---------- Gespräche (#dialog) ----------
// Feste Alltagsgespräche (data/dialoge.js) mit Audiodateien: unabhängig von Browser-Stimme und Mikrofon, ohne Kosten.
// Anhören = Endlosschleife. Mitsprechen: Runde 1 nachsprechen → 2 nur deutscher Hinweis → 3 ohne Hilfe (dann Runde 3 weiter).
// Bewusst kein Mikrofon: Die Antwort wird nicht bewertet, danach kommt die Musterantwort zum Vergleichen.
function dialoge() { return (window.DIALOGE && window.DIALOGE[settings.lang]) || []; }
const DLG_ROUNDS = ['Runde 1 · nachsprechen', 'Runde 2 · deutscher Hinweis', 'Runde 3 · ohne Hilfe'];
function dlgClip(d, i, l) { return `audio/dlg/${d.id}-${i}-${l}.mp3`; }
function dlgAnswerMs(text, slow) { return Math.round((1800 + 550 * text.split(/\s+/).length) * (slow ? 1.6 : 1)); }

views.dialog = function (root, arg) {
  const all = dialoge();
  const d = all.find(x => x.id === arg);
  const cnt = load('sl.dlg', {});
  if (!d) {
    root.innerHTML = `
      <h1>🗣️ Gespräche</h1>
      <div class="seg"><button data-go="#drive">🧠 Karten</button><button class="on">🗣️ Gespräche</button></div>
      ${all.length ? `<p class="muted small">Kurze Gespräche für Arbeit und Alltag. Nimm eins und wiederhole es, bis es von allein kommt. Danach: den ersten Satz bei einem echten Menschen ausprobieren.</p>
      ${all.map(x => `<a class="card step" href="#dialog/${x.id}"><div class="num">${x.icon}</div>
        <div class="grow"><b>${esc(x.title)}</b><div class="meta">${esc(x.info)}${cnt[x.id] ? ` · ${cnt[x.id]}× mitgesprochen` : ''}</div></div><div>›</div></a>`).join('')}
      <button class="btn big" id="dg-load">⬇️ Alle fürs Auto laden (ca. 4 MB)</button>` : '<p class="muted">Gibt es bisher nur für Italienisch.</p>'}`;
    bindGo(root);
    const b = $('#dg-load', root);
    if (b) b.onclick = async () => {
      b.disabled = true;
      const files = all.flatMap(x => x.lines.flatMap((_, i) => [dlgClip(x, i, 'it'), dlgClip(x, i, 'de')]));
      let n = 0, bad = 0;
      const work = async () => { for (let f; (f = files.shift());) { try { await clipUrl(f); } catch (e) { bad++; } b.textContent = `Lade … ${++n}`; } };
      await Promise.all([work(), work(), work(), work()]);
      b.disabled = bad === 0;
      b.textContent = bad ? `${bad} fehlen – nochmal versuchen` : '✓ Alle geladen, gehen jetzt ohne Internet';
    };
    return;
  }
  const opts = Object.assign({ de: true, slow: true, next: false }, load('sl.dlgopt', {}));
  root.innerHTML = `
    <div class="row between"><h1>${d.icon} ${esc(d.title)}</h1><a class="btn small" href="#dialog">Alle</a></div>
    <div id="dg-setup">
      <label class="inline"><input type="checkbox" id="dg-de" ${opts.de ? 'checked' : ''}> Beim Anhören auch Deutsch</label>
      <label class="inline"><input type="checkbox" id="dg-slow" ${opts.slow ? 'checked' : ''}> Mehr Zeit und langsamer</label>
      <label class="inline"><input type="checkbox" id="dg-next" ${opts.next ? 'checked' : ''}> Danach nächstes Gespräch (sonst dieses wiederholen)</label>
      <div class="row" style="margin:12px 0">
        <button class="btn drive-btn grow" id="dg-listen">🎧 Anhören</button>
        <button class="btn primary drive-btn grow" id="dg-speak">🗣️ Mitsprechen</button>
      </div>
      <p class="muted small">Mitsprechen: Nach dem Piep bist du dran, danach hörst du die Musterantwort. Runde 1 nachsprechen, Runde 2 nur deutscher Hinweis, Runde 3 ohne Hilfe. Es muss nicht wortgleich sein. Das Mikrofon ist aus, deine Antwort wird nicht geprüft.</p>
      <ul class="list">${d.lines.map(([s, t, de]) => `<li><div class="grow"><div class="t">${s === 'm' ? '🫵 ' : ''}${esc(t)}</div><div class="d">${esc(de)}</div></div></li>`).join('')}</ul>
    </div>
    <div class="drive" id="dg-play" hidden>
      <div class="muted small" id="dg-round"></div>
      <div class="drive-main"><div id="dg-phase" class="drive-phase"></div><div id="dg-text" class="drive-text"></div><div id="dg-de-text" class="muted"></div></div>
      <div class="row"><button class="btn drive-btn grow" id="dg-pause">Pause</button><button class="btn drive-btn grow" id="dg-skip">Weiter ⏭</button><button class="btn drive-btn grow" id="dg-end">Beenden</button></div>
    </div>`;
  ['de', 'slow', 'next'].forEach(k => { $('#dg-' + k, root).onchange = e => { opts[k] = e.target.checked; save('sl.dlgopt', opts); }; });

  const play = async (speakMode) => {
    driveStop();
    const run = driveRun = { stop: false, paused: false, abort: null, wake: null };
    listening = true;
    let cur = d;
    const alive = () => driveRun === run && !run.stop;
    const rate = opts.slow ? 0.85 : 1;
    const set = (id, t) => { const e = $(id, root); if (e) e.textContent = t; };
    const paint = (phase, t, de, live) => { set('#dg-phase', phase); set('#dg-text', t); set('#dg-de-text', de); const p = $('#dg-phase', root); if (p) p.classList.toggle('live', !!live); };
    $('#dg-setup', root).hidden = true;
    $('#dg-play', root).hidden = false;
    const btnP = $('#dg-pause', root);
    btnP.onclick = () => { run.paused = !run.paused; btnP.textContent = run.paused ? 'Fortsetzen' : 'Pause'; run.abort && run.abort(); };
    $('#dg-skip', root).onclick = () => { run.abort && run.abort(); };
    $('#dg-end', root).onclick = () => { run.stop = true; run.abort && run.abort(); };
    await driveWake();
    const gap = ms => new Promise(res => {
      if (!alive()) { res(); return; }
      const end = () => { clearTimeout(t); if (run.abort === end) run.abort = null; res(); };
      const t = setTimeout(end, ms);
      run.abort = end;
    });
    const held = async () => { while (run.paused && alive()) await wait(200); };
    // Unterbricht „Pause“ einen Schritt, läuft er nach „Fortsetzen“ nochmal von vorn
    const step = async fn => { do { await held(); if (!alive()) return; await fn(); } while (run.paused && alive()); };
    const clip = (i, l) => step(async () => {
      if (await driveClip(dlgClip(cur, i, l), l === 'it' ? rate : 1) || !alive() || run.paused) return;
      await driveSay(cur.lines[i][l === 'it' ? 1 : 2], l === 'de'); // Datei nicht ladbar → Browser-Stimme
    });
    const turn = (i, hint) => step(async () => {
      const [, t, de] = cur.lines[i];
      paint('Du bist dran', hint === 0 ? t : '', hint < 2 ? de : '', true);
      await driveBeep('answer');
      if (alive() && !run.paused) await gap(dlgAnswerMs(t, opts.slow));
    });
    let round = 0;
    while (alive()) {
      cur.lines.forEach((_, i) => ['it', 'de'].forEach(l => clipUrl(dlgClip(cur, i, l)).catch(() => {})));
      set('#dg-round', `${cur.icon} ${cur.title} · ${speakMode ? DLG_ROUNDS[round] : 'Anhören'}`);
      if (speakMode) { paint(DLG_ROUNDS[round], '', ''); await step(() => driveClip(`audio/sys/r${round + 1}.mp3`)); }
      for (let i = 0; i < cur.lines.length && alive(); i++) {
        const [s, t, de] = cur.lines[i];
        if (!speakMode || s === 'p') {
          paint(s === 'p' ? 'Gegenüber' : 'Du', t, !speakMode && !opts.de ? '' : speakMode && round === 2 ? '' : de);
          await clip(i, 'it');
          if (speakMode ? round === 0 : opts.de) await clip(i, 'de');
          await gap(speakMode ? 300 : 700);
          continue;
        }
        if (round < 2) { paint('Sag auf Italienisch', round === 0 ? t : '', de); await clip(i, 'de'); }
        if (round === 0) { paint('Hör zu', t, de); await clip(i, 'it'); }
        if (alive()) await turn(i, round);
        if (round > 0 && alive()) { paint('Musterantwort', t, de); await clip(i, 'it'); }
        await gap(400);
      }
      if (!alive()) break;
      if (speakMode) { const c = load('sl.dlg', {}); c[cur.id] = (c[cur.id] || 0) + 1; save('sl.dlg', c); }
      const roundsDone = !speakMode || round === 2;
      if (opts.next && roundsDone) { cur = all[(all.indexOf(cur) + 1) % all.length]; round = 0; }
      else if (speakMode && round < 2) round++;
      await gap(1500);
    }
    if (driveRun !== run) return; // Ansicht wurde verlassen
    driveStop();
    persist();
    if (cur !== d) location.hash = '#dialog/' + cur.id; else views.dialog(root, d.id);
  };
  $('#dg-listen', root).onclick = () => play(false);
  $('#dg-speak', root).onclick = () => play(true);
};

let listenToken = null;
function stopAudio() {
  driveStop();
  if (shadowToken) { shadowToken.stop = true; shadowToken = null; }
  if (textPlayToken) { textPlayToken.stop = true; textPlayToken = null; }
  if (listenToken) listenToken.stop = true;
  listenToken = null;
  listening = false;
  stopSpeech();
}

function listenSeg(active) {
  return `<div class="seg">
    <button data-go="#listen" class="${active === 'sent' ? 'on' : ''}">🏝️ Sätze</button>
    <button data-go="#listen/words" class="${active === 'words' ? 'on' : ''}">🧠 Wörter</button>
    <button data-go="#listen/check" class="${active === 'check' ? 'on' : ''}">👂 Check</button>
    <button data-go="#listen/stories" class="${active === 'stories' ? 'on' : ''}">🎭 Dialoge</button>
    ${dialoge().length ? '<button data-go="#dialog">🗣️ Gespräche</button>' : ''}
  </div>`;
}

// Hör-Check: Satz hören → verstanden? → Deutsch aufdecken. Ohne Bewertung/Wiederholungsplanung.
function listenCheck(root) {
  const opts = Object.assign({ island: 'all', count: 10 }, load('sl.listenc', {}));
  const weak = weakSentences();
  root.innerHTML = `
    <h1>🎧 Hören</h1>
    ${listenSeg('check')}
    ${voiceNotice()}
    <div id="hc-pane">
      <div class="card">
        <p class="small" style="margin-top:0">Satz nur hören – verstehst du ihn? Dann Deutsch aufdecken. Zählt nicht in die Wiederholungsplanung.</p>
        <label for="hc-isl">Welche Sätze?</label>${islandSelect('hc-isl', opts.island, true, weak.length)}
        <label for="hc-count">Anzahl</label><select id="hc-count">${[10, 20, 0].map(n => `<option value="${n}" ${n === opts.count ? 'selected' : ''}>${n || 'alle'}</option>`).join('')}</select>
        <button class="btn primary big" id="hc-start" style="margin-top:12px">▶ Starten</button>
      </div>
    </div>`;
  bindGo(root);
  const pane = $('#hc-pane', root);
  const pick = () => {
    const v = opts.island;
    // Schwierige: erst die schwächsten auswählen, dann mischen – sonst lernt man die Reihenfolge mit
    if (v === 'weak') return shuffle(opts.count ? weak.slice(0, opts.count) : weak);
    const list = v === 'all' ? allSentences() : ((state.islands.find(i => i.id === v) || { sentences: [] }).sentences);
    return shuffle(list).slice(0, opts.count || undefined);
  };
  $('#hc-start', root).onclick = () => {
    opts.island = $('#hc-isl', root).value;
    opts.count = Number($('#hc-count', root).value);
    save('sl.listenc', opts);
    const list = pick();
    if (!list.length) { toast('Keine Sätze in dieser Auswahl.'); return; }
    run(list);
  };
  function run(list) {
    let i = 0;
    const missed = [];
    function show() {
      keyHandler = null;
      if (i >= list.length) {
        const ok = list.length - missed.length;
        pane.innerHTML = `<div class="card flash"><div class="target">${ok}/${list.length}</div><p>verstanden</p></div>
          ${missed.length ? `<div class="card"><b>Nicht verstanden</b><ul class="list">${missed.map(s => `<li><div><div class="t">${esc(s.t)}</div><div class="d">${esc(s.d)}</div></div></li>`).join('')}</ul>
            <button class="btn" id="hc-again" style="margin-top:8px">Nur diese nochmal</button></div>` : ''}
          <button class="btn big" id="hc-new">Neue Runde</button>`;
        if ($('#hc-again', pane)) $('#hc-again', pane).onclick = () => run(missed.slice());
        $('#hc-new', pane).onclick = () => listenCheck(root);
        return;
      }
      const s = list[i];
      pane.innerHTML = `
        <div class="row between muted small"><span>${i + 1} / ${list.length}</span></div>
        <div class="card flash">
          <button class="btn big" id="hc-play">🔊 Nochmal hören</button>
          <div class="sentence" id="hc-t" hidden>${esc(s.t)}</div>
          <div class="native" id="hc-d" hidden>${esc(s.d)}</div>
        </div>
        <div class="row" id="hc-pre">
          <button class="btn" id="hc-show">👁 Text zeigen</button>
          <button class="btn primary grow" id="hc-reveal">Aufdecken</button>
        </div>
        <div class="row" id="hc-post" hidden>
          <button class="btn grow" id="hc-no" style="color:var(--bad)">✗ Nicht verstanden</button>
          <button class="btn grow" id="hc-yes" style="color:var(--good)">✓ Verstanden</button>
        </div>`;
      let revealed = false;
      const reveal = () => {
        if (revealed) return;
        revealed = true;
        $('#hc-t', pane).hidden = false; $('#hc-d', pane).hidden = false;
        $('#hc-pre', pane).hidden = true; $('#hc-post', pane).hidden = false;
      };
      const next = ok => { if (!ok) missed.push(s); else addXP(1); i++; show(); };
      speak(s.t);
      $('#hc-play', pane).onclick = () => speak(s.t);
      $('#hc-show', pane).onclick = () => { $('#hc-t', pane).hidden = false; };
      $('#hc-reveal', pane).onclick = reveal;
      $('#hc-yes', pane).onclick = () => next(true);
      $('#hc-no', pane).onclick = () => next(false);
      keyHandler = e => {
        if (!revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); reveal(); }
        else if (revealed && (e.key === '1' || e.key === '2')) next(e.key === '2');
      };
    }
    show();
  }
}

// Gelernte Wörter anhören: Hör-Abfrage (Deutsch → Pause → Zielsprache) oder Nachsprechen
function listenWords(root) {
  const opts = Object.assign({ mode: 'recall', pick: 'hard', count: 20, pause: 3, loop: false }, load('sl.listenw', {}));
  const learned = Object.entries(state.srs).filter(([id]) => isWordId(id)).map(([id, c]) => ({ w: wordById(id), c })).filter(x => x.w);
  root.innerHTML = `
    <h1>🎧 Hören</h1>
    ${listenSeg('words')}
    ${voiceNotice()}
    <div class="card">
      <label>Art</label>
      ${chips('lw-mode', [{ k: 'recall', l: 'Deutsch → selbst sagen → Lösung' }, { k: 'reverse', l: 'Wort hören → Bedeutung sagen → Deutsch' }, { k: 'repeat', l: 'Anhören & nachsprechen' }], ['recall', 'reverse', 'repeat'].indexOf(opts.mode), x => x.l)}
      <label>Welche Wörter?</label>
      ${chips('lw-pick', [{ k: 'hard', l: 'Schwierige zuerst' }, { k: 'recent', l: 'Zuletzt geübt' }, { k: 'all', l: 'Alle gemischt' }], ['hard', 'recent', 'all'].indexOf(opts.pick), x => x.l)}
      <div class="row" style="margin-top:6px">
        <div class="grow"><label for="lw-count">Anzahl</label><select id="lw-count">${[10, 20, 50, 0].map(n => `<option value="${n}" ${n === opts.count ? 'selected' : ''}>${n || 'alle'}</option>`).join('')}</select></div>
        <div class="grow"><label for="lw-pause">Pause (Sek.)</label><select id="lw-pause">${[2, 3, 4, 6].map(n => `<option ${n === opts.pause ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      </div>
      <label class="inline"><input type="checkbox" id="lw-loop" ${opts.loop ? 'checked' : ''}> Endlosschleife</label>
      <button class="btn primary big" id="lw-play" style="margin-top:12px" ${learned.length ? '' : 'disabled'}>▶ Abspielen</button>
      <p class="muted small">${learned.length ? `${learned.length} Wörter im Training. Gut nebenbei – beim Gehen, Kochen, Autofahren. Bildschirm anlassen.` : 'Noch keine gelernten Wörter – erst unter „Wörter“ lernen.'}</p>
    </div>
    <ul class="list card" id="lw-list"></ul>`;
  bindGo(root);
  const store = () => save('sl.listenw', opts);
  const pickList = () => {
    let list = learned.slice();
    if (opts.pick === 'hard') list.sort((a, b) => (b.c.lapses || 0) - (a.c.lapses || 0) || a.c.ef - b.c.ef || a.c.iv - b.c.iv);
    else if (opts.pick === 'recent') list.sort((a, b) => (b.c.ts || 0) - (a.c.ts || 0));
    else for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    return (opts.count ? list.slice(0, opts.count) : list).map(x => x.w);
  };
  let list = pickList();
  // In der Hör-Abfrage bleibt die Lösung verdeckt, bis sie gesprochen wurde
  const renderList = (now = -1, shownUpTo = -1) => {
    $('#lw-list', root).innerHTML = list.map((w, i) => `<li class="${i === now ? 'now' : ''}"><div><div class="t">${opts.mode === 'recall' && i > shownUpTo ? '…' : esc(w.t)}</div><div class="d">${opts.mode === 'reverse' && i > shownUpTo ? '…' : esc(w.d)}</div></div></li>`).join('') || '<li class="muted">Keine Wörter.</li>';
  };
  renderList(-1, opts.mode !== 'repeat' ? -1 : list.length);
  $$('.chips[data-name="lw-mode"] .chip', root).forEach(c => { c.onclick = () => { stopAudio(); opts.mode = ['recall', 'reverse', 'repeat'][c.dataset.i]; store(); listenWords(root); }; });
  $$('.chips[data-name="lw-pick"] .chip', root).forEach(c => { c.onclick = () => { stopAudio(); opts.pick = ['hard', 'recent', 'all'][c.dataset.i]; store(); listenWords(root); }; });
  $('#lw-count', root).onchange = e => { stopAudio(); opts.count = Number(e.target.value); store(); listenWords(root); };
  $('#lw-pause', root).onchange = e => { opts.pause = Number(e.target.value); store(); };
  $('#lw-loop', root).onchange = e => { opts.loop = e.target.checked; store(); };
  const btn = $('#lw-play', root);
  btn.onclick = async () => {
    if (listenToken) { stopAudio(); btn.textContent = '▶ Abspielen'; renderList(-1, opts.mode !== 'repeat' ? -1 : list.length); return; }
    if (!list.length) return;
    const token = { stop: false };
    listenToken = token;
    listening = true;
    btn.textContent = '■ Stopp';
    const ms = opts.pause * 1000;
    do {
      for (let i = 0; i < list.length && !token.stop; i++) {
        const w = list[i];
        renderList(i, opts.mode !== 'repeat' ? i - 1 : list.length);
        const li = $('#lw-list .now', root);
        if (li) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        if (opts.mode === 'recall') {
          await speakP(w.d, { lang: 'de' });            // Deutsch
          if (!token.stop) await wait(ms);               // selbst sagen
          if (token.stop) break;
          renderList(i, i);
          await speakP(w.t);                             // Lösung
          if (!token.stop) await wait(Math.max(1500, ms / 2));
          if (!token.stop) await speakP(w.t);            // nochmal zum Nachsprechen
          if (!token.stop) await wait(ms);
        } else if (opts.mode === 'reverse') {
          await speakP(w.t);                             // Zielsprache
          if (!token.stop) await wait(ms);               // Bedeutung selbst sagen
          if (token.stop) break;
          renderList(i, i);
          await speakP(w.d, { lang: 'de' });             // Lösung
          if (!token.stop) await wait(Math.max(1500, ms / 2));
        } else {
          for (let r = 0; r < 2 && !token.stop; r++) {
            await speakP(w.t);
            if (!token.stop) await wait(ms);             // nachsprechen
          }
        }
      }
      if (opts.loop && !token.stop && opts.pick === 'all') list = pickList();
    } while (opts.loop && !token.stop);
    if (listenToken === token) { listenToken = null; listening = false; btn.textContent = '▶ Abspielen'; renderList(-1, opts.mode !== 'repeat' ? -1 : list.length); }
  };
}

views.listen = function (root, arg) {
  if (arg === 'words') { listenWords(root); return; }
  if (arg === 'check') { listenCheck(root); return; }
  if (arg === 'stories') { listenStories(root); return; }
  const opts = Object.assign({ island: 'weak', de: false, repeat: 2, pause: 2, loop: false }, load('sl.listen', {}));
  const weak = shuffle(weakSentences()); // bei jedem Öffnen neue Reihenfolge
  root.innerHTML = `
    <h1>🎧 Hören</h1>
    ${listenSeg('sent')}
    ${voiceNotice()}
    <div class="card">
      <label for="l-isl">Welche Sätze?</label>${islandSelect('l-isl', opts.island, true, weak.length)}
      <div class="row" style="margin-top:6px">
        <div class="grow"><label for="l-rep">Wiederholungen</label><select id="l-rep">${[1, 2, 3].map(n => `<option ${n === opts.repeat ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="grow"><label for="l-pause">Pause (Sek.)</label><select id="l-pause">${[1, 2, 3, 5].map(n => `<option ${n === opts.pause ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      </div>
      <label class="inline"><input type="checkbox" id="l-de" ${opts.de ? 'checked' : ''}> Deutsch vorher sprechen</label>
      <label class="inline"><input type="checkbox" id="l-loop" ${opts.loop ? 'checked' : ''}> Endlosschleife</label>
      <button class="btn primary big" id="l-play" style="margin-top:12px">▶ Abspielen</button>
      <p class="muted small">Bildschirm anlassen – manche Handys stoppen die Sprachausgabe sonst.</p>
    </div>
    <ul class="list card" id="l-list"></ul>
    <div class="card">
      <b>Echte Inhalte gehört?</b>
      <p class="muted small">Podcast, Serie, Radio auf ${LANGS[settings.lang].name}: Zeit hier eintragen.</p>
      <div class="row">${[5, 10, 15, 30].map(m => `<button class="btn" data-add="${m}">+${m} Min.</button>`).join('')}</div>
    </div>`;
  bindGo(root);
  const items = () => {
    const v = $('#l-isl', root).value;
    if (v === 'weak') return weak;
    return v === 'all' ? allSentences() : (state.islands.find(i => i.id === v) || { sentences: [] }).sentences;
  };
  const renderList = (now = -1) => {
    $('#l-list', root).innerHTML = items().map((s, i) => `<li class="${i === now ? 'now' : ''}"><div><div class="t">${esc(s.t)}</div><div class="d">${esc(s.d)}</div></div></li>`).join('') || `<li class="muted">${$('#l-isl', root).value === 'weak' ? 'Noch keine schwierigen Sätze – erst unter „Sätze“ abfragen oder oben eine Insel wählen.' : 'Keine Sätze.'}</li>`;
  };
  const readOpts = () => {
    opts.island = $('#l-isl', root).value;
    opts.repeat = Number($('#l-rep', root).value);
    opts.pause = Number($('#l-pause', root).value);
    opts.de = $('#l-de', root).checked;
    opts.loop = $('#l-loop', root).checked;
    save('sl.listen', opts);
  };
  $$('select, input', root).forEach(el => { el.onchange = () => { readOpts(); renderList(); }; });
  renderList();
  const btn = $('#l-play', root);
  btn.onclick = async () => {
    if (listenToken) { stopAudio(); btn.textContent = '▶ Abspielen'; renderList(); return; }
    readOpts();
    const list = items();
    if (!list.length) return;
    const token = { stop: false };
    listenToken = token;
    listening = true;
    btn.textContent = '■ Stopp';
    do {
      for (let i = 0; i < list.length && !token.stop; i++) {
        renderList(i);
        const li = $('#l-list .now', root);
        if (li) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        if (opts.de) { await speakP(list[i].d, { lang: 'de' }); if (token.stop) break; await wait(opts.pause * 1000); }
        for (let r = 0; r < opts.repeat && !token.stop; r++) {
          await speakP(list[i].t);
          if (!token.stop) await wait(opts.pause * 1000);
        }
      }
    } while (opts.loop && !token.stop);
    if (listenToken === token) { listenToken = null; listening = false; btn.textContent = '▶ Abspielen'; renderList(); }
  };
  $$('[data-add]', root).forEach(b => {
    b.onclick = () => {
      const l = dayLog();
      l.sec.listen = (l.sec.listen || 0) + Number(b.dataset.add) * 60;
      persist();
      toast(`+${b.dataset.add} Min. Hören eingetragen`);
    };
  });
};

let recorder = null;
// Shadowing-Takt: Einzählen (Balken + 3·2·1) → Wort-Markierung beim Sprechen → Pause „Jetzt du“
let shadowToken = null;
function shadowCue(pane, text) {
  const box = $('#s-cue', pane);
  const bar = $('.cue-bar', box);
  const label = $('.cue-label', box);
  const spans = $$('#s-sent .w', pane);
  // Startposition jedes Worts im Text, um Wortgrenzen-Ereignisse zuzuordnen
  const starts = [];
  let pos = 0;
  spans.forEach(sp => { const i = text.indexOf(sp.textContent, pos); starts.push(i < 0 ? pos : i); pos = (i < 0 ? pos : i) + sp.textContent.length; });
  const mark = n => spans.forEach((sp, i) => { sp.classList.toggle('on', i === n); sp.classList.toggle('past', i < n); });
  const setBar = (from, to, ms, cls) => {
    box.className = 'cue ' + cls;
    bar.style.transition = 'none';
    bar.style.width = from + '%';
    void bar.offsetWidth; // Neustart der Animation erzwingen
    bar.style.transition = `width ${ms}ms linear`;
    bar.style.width = to + '%';
  };
  const reset = () => { mark(-1); box.className = 'cue'; bar.style.transition = 'none'; bar.style.width = '0%'; label.textContent = 'Tippe ▶ – die App zählt ein'; };
  async function once(token, rate) {
    // 1. Einzählen
    setBar(0, 100, 1200, 'count');
    for (const n of ['3', '2', '1']) { if (token.stop) return; label.textContent = `Gleich geht's los … ${n}`; await wait(400); }
    if (token.stop) return;
    // 2. Sprechen mit Wort-Markierung
    const est = Math.max(1200, text.length * 70 / rate); // geschätzte Sprechdauer
    let gotBoundary = false, fallback = null;
    label.textContent = '▶ Jetzt mitsprechen';
    await speakP(text, {
      rate,
      onstart: () => {
        setBar(0, 100, est, 'speak');
        const t0 = performance.now();
        // Ohne Wortgrenzen-Ereignisse: Markierung zeitlich schätzen
        fallback = setInterval(() => {
          if (gotBoundary) return;
          const c = Math.min(text.length, ((performance.now() - t0) / est) * text.length);
          let n = 0;
          while (n + 1 < starts.length && starts[n + 1] <= c) n++;
          mark(n);
        }, 80);
      },
      onboundary: e => {
        if (e.name && e.name !== 'word') return;
        gotBoundary = true;
        let n = 0;
        while (n + 1 < starts.length && starts[n + 1] <= e.charIndex) n++;
        mark(n);
      },
    });
    clearInterval(fallback);
    mark(spans.length);
  }
  return {
    async run(times, rate) {
      if (shadowToken) { shadowToken.stop = true; shadowToken = null; stopSpeech(); reset(); return; }
      const token = { stop: false };
      shadowToken = token;
      const pause = Math.max(1500, text.length * 80 / rate);
      for (let i = 0; i < times && !token.stop; i++) {
        await once(token, rate);
        if (!token.stop) addXP(1);
        if (token.stop) break;
        // 3. Pause zum Selbersprechen
        label.textContent = times > 1 ? `Jetzt du (${i + 1}/${times})` : 'Jetzt du';
        setBar(100, 0, pause, 'you');
        await wait(pause);
      }
      if (shadowToken === token) { shadowToken = null; reset(); }
    },
  };
}
views.shadow = function (root) {
  const saved = load('sl.shadow.' + settings.lang, {});
  const weak = shuffle(weakSentences()); // einmal beim Öffnen berechnen und mischen, damit die Reihenfolge während der Übung stabil bleibt
  let islandId = saved.island === 'weak' || state.islands.some(i => i.id === saved.island) ? saved.island : (weak.length ? 'weak' : state.islands[0] && state.islands[0].id);
  if (!saved.island && weak.length) islandId = 'weak';
  let idx = islandId === 'weak' ? 0 : (saved.idx || 0);
  let ownUrl = null;
  root.innerHTML = `
    <h1>🗣️ Shadowing</h1>
    ${voiceNotice()}
    <p class="muted small">Anhören → sofort laut mitsprechen. Rhythmus, Betonung und Melodie kopieren, nicht nur die Wörter.</p>
    ${state.islands.length ? islandSelect('s-isl', islandId, false, weak.length) : ''}
    <p class="muted small" id="s-weakinfo" ${islandId === 'weak' ? '' : 'hidden'}>Aus deinen Bewertungen in der Satz-Abfrage, gemischt. Sätze, die du zweimal an verschiedenen Tagen gut konntest, fehlen hier.</p>
    <div id="s-pane" style="margin-top:12px"></div>`;
  const pane = $('#s-pane', root);
  if (!state.islands.length) { pane.innerHTML = '<div class="card">Erst eine Sprachinsel anlegen.</div>'; return; }
  $('#s-isl', root).onchange = e => { islandId = e.target.value; idx = 0; $('#s-weakinfo', root).hidden = islandId !== 'weak'; render(); };
  function render() {
    if (islandId === 'weak' && !weak.length) { pane.innerHTML = '<div class="card">Noch keine schwierigen Sätze – entweder noch nichts unter „Sätze“ abgefragt oder alles sitzt. Wähle oben eine Insel.</div>'; return; }
    const isl = state.islands.find(i => i.id === islandId);
    const list = islandId === 'weak' ? weak : isl ? isl.sentences : [];
    if (!list.length) { pane.innerHTML = '<div class="card">Diese Insel hat noch keine Sätze.</div>'; return; }
    if (idx >= list.length) idx = 0;
    save('sl.shadow.' + settings.lang, { island: islandId, idx });
    const s = Object.assign({}, list[idx], { t: numText(list[idx].t) });
    if (ownUrl) { URL.revokeObjectURL(ownUrl); ownUrl = null; }
    pane.innerHTML = `
      <div class="row between muted small"><span>Satz ${idx + 1}/${list.length}</span></div>
      <div class="card flash">
        <img data-photo="${esc(s.id)}" class="photo" hidden alt="">
        <div class="sentence" id="s-sent">${s.t.split(/(\s+)/).map(w => /^\s+$/.test(w) ? w : `<span class="w">${esc(w)}</span>`).join('')}</div>
        <div class="native">${esc(s.d)}</div>
        <div class="cue" id="s-cue"><div class="cue-bar"></div><span class="cue-label">Tippe ▶ – die App zählt ein</span></div>
        <div id="s-cmp" class="small" style="margin-top:8px"></div>
      </div>
      <div class="row">
        <button class="btn grow" id="s-play">▶ Anhören</button>
        <button class="btn grow" id="s-slow">🐢 Langsam</button>
        <button class="btn grow" id="s-loop">🔁 3×</button>
      </div>
      <div class="row" style="margin-top:8px">
        ${window.MediaRecorder ? '<button class="btn grow" id="s-rec">🎙 Aufnehmen</button>' : ''}
        ${SR ? '<button class="btn grow" id="s-check">✅ Aussprache prüfen</button>' : ''}
        ${talkCfg.key && canSplit(s.id) ? '<button class="btn" id="s-split" title="In Teile zerlegen (≈ 1–3 Cent)">✂️ Aufteilen</button>' : ''}
        ${varLink(s.id)}
      </div>
      <div id="s-own" style="margin-top:8px"></div>
      <div class="row" style="margin-top:12px">
        <button class="btn grow" id="s-prev">‹ Zurück</button>
        <button class="btn primary grow" id="s-next">Weiter ›</button>
      </div>
      <p class="muted small">„Aussprache prüfen“ nutzt die Spracherkennung des Browsers – ein grober Hinweis, kein Urteil über den Akzent.</p>`;
    fillPhotos(pane);
    if (shadowToken) { shadowToken.stop = true; shadowToken = null; stopSpeech(); }
    const cue = shadowCue(pane, s.t);
    cue.run(1, settings.rate);
    $('#s-play', pane).onclick = () => cue.run(1, settings.rate);
    $('#s-slow', pane).onclick = () => cue.run(1, 0.6);
    $('#s-loop', pane).onclick = () => cue.run(3, settings.rate);
    $('#s-prev', pane).onclick = () => { idx = (idx - 1 + list.length) % list.length; render(); };
    $('#s-next', pane).onclick = () => { idx = (idx + 1) % list.length; render(); };
    // Teile stehen danach direkt vor dem ganzen Satz – mit dem ersten Teil weitermachen
    if ($('#s-split', pane)) $('#s-split', pane).onclick = async () => {
      const parts = await splitSentenceUI(s.id, $('#s-split', pane));
      if (!parts) return;
      if (list === weak) weak.splice(idx, 0, ...parts.map(findSentence).filter(Boolean));
      else idx = Math.max(0, list.findIndex(x => x.id === parts[0]));
      render();
    };
    if ($('#s-check', pane)) {
      micToggle($('#s-check', pane), '✅ Aussprache prüfen', said => {
        const c = compareWords(s.t, said);
        $('#s-cmp', pane).innerHTML = `<p>Erkannt: „${esc(said)}“</p><p>${c.html} <b>${c.score}%</b></p>`;
      }, live => { $('#s-cmp', pane).innerHTML = `<p class="muted">${esc(live)}</p>`; });
    }
    if ($('#s-rec', pane)) {
      $('#s-rec', pane).onclick = async () => {
        const b = $('#s-rec', pane);
        if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
        let stream;
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { toast('Kein Mikrofonzugriff'); return; }
        const chunks = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = e => chunks.push(e.data);
        recorder.onstop = () => {
          stream.getTracks().forEach(t => t.stop());
          b.textContent = '🎙 Aufnehmen';
          b.classList.remove('rec');
          if (ownUrl) URL.revokeObjectURL(ownUrl);
          ownUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
          $('#s-own', pane).innerHTML = `<div class="card"><b>Deine Aufnahme</b><audio controls src="${ownUrl}" style="width:100%;margin-top:6px"></audio>
            <button class="btn" id="s-cmpplay" style="width:100%;margin-top:6px">Original → Aufnahme vergleichen</button></div>`;
          $('#s-cmpplay', pane).onclick = async () => { await speakP(s.t); await wait(400); $('#s-own audio', pane).play(); };
        };
        recorder.start();
        b.textContent = '■ Stopp';
        b.classList.add('rec');
      };
    }
  }
  render();
};

// ---------- Satzbaukasten ----------
function builderData() {
  const b = window.BUILDER[settings.lang];
  if (!settings.teen) return b;
  // Jugend-Modus: unpassende Bausteine ausblenden
  const h = window.TEEN.hideBuilder;
  return Object.assign({}, b, {
    adjectives: b.adjectives.filter(x => !h.adjectives.includes(x.id)),
    likes: b.likes.filter(x => !h.likes.includes(x.id)),
    verbs: b.verbs.filter(x => !h.verbs.includes(x.id)),
  });
}
function builderVerbs() { return builderData().verbs.concat(state.builderVerbs); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function fillProfile(s, german) {
  const b = builderData(), p = settings.profile;
  const o = b.origins[p.origin] || b.origins.de;
  const city = p.city || (german || settings.lang === 'en' ? 'Berlin' : 'Berlino');
  const name = p.name || (settings.lang === 'it' ? 'Luca' : 'Alex');
  return s.replace('{name}', name).replace('{city}', city).replace('{originDe}', o.de).replace('{origin}', o.t);
}
// „ein Buch lesen“ -> „kein Buch lesen“, sonst „nicht …“
function negateDe(v) {
  if (v.deNeg) return v.deNeg;
  const m = v.de.match(/^(ein|eine|einen|einem)\s(.*)$/);
  return m ? `k${m[1]} ${m[2]}` : 'nicht ' + v.de;
}
function buildModal(m, v, time, neg) {
  const n = neg && m.tNeg;
  const tm = time ? ' ' + time.t : '';
  const dm = time ? time.de + ' ' : '';
  return {
    t: `${n ? m.tNeg : m.t} ${v.t}${tm}.`,
    d: m.zu ? `${m.de} ${dm}${v.deZu}.` : `${m.de} ${dm}${n ? negateDe(v) : v.de}.`,
  };
}
function buildBe(a, level, gender) {
  const adj = gender === 'f' ? a.f : a.m;
  const deAdj = gender === 'f' && a.deF ? a.deF : a.de;
  const lv = a.noIntens && level === 'molto' ? '' : level;
  const it = settings.lang === 'it';
  const t = lv === 'non' ? (it ? `Non sono ${adj}.` : `I'm not ${adj}.`)
    : lv === 'molto' ? (it ? `Sono molto ${adj}.` : `I'm very ${adj}.`)
    : (it ? `Sono ${adj}.` : `I'm ${adj}.`);
  let d;
  if (lv === 'non') d = a.deF ? `Ich bin ${gender === 'f' ? 'keine' : 'kein'} ${deAdj}.` : `Ich bin nicht ${deAdj}.`;
  else d = lv === 'molto' ? `Ich bin sehr ${deAdj}.` : `Ich bin ${deAdj}.`;
  return { t, d };
}
function buildLike(x, level) {
  let t;
  if (settings.lang === 'it') {
    const v = x.pl ? 'piacciono' : 'piace';
    t = level === 'non' ? `Non mi ${v} ${x.t}.` : level === 'molto' ? `Mi ${v} molto ${x.t}.` : `Mi ${v} ${x.t}.`;
  } else {
    t = level === 'non' ? `I don't like ${x.t}.` : level === 'molto' ? `I really like ${x.t}.` : `I like ${x.t}.`;
  }
  const d = x.verb
    ? x.de.replace('{g}', level === 'molto' ? 'sehr gern' : level === 'non' ? 'nicht gern' : 'gern') + '.'
    : `Ich mag ${x.de}${level === 'molto' ? ' sehr' : level === 'non' ? ' nicht' : ''}.`;
  return { t, d };
}
function dialogItems() {
  return builderData().dialog.map(p => ({ q: p.q, qd: p.qd, t: fillProfile(p.a), d: fillProfile(p.ad, true) }));
}
function randomSentence() {
  const b = builderData();
  const r = Math.random();
  if (r < 0.45) {
    const m = pick(b.modals);
    return buildModal(m, pick(builderVerbs()), Math.random() < 0.5 ? pick(b.times) : null, !!m.tNeg && Math.random() < 0.25);
  }
  if (r < 0.65) return buildBe(pick(b.adjectives), pick(['', '', 'molto', 'non']), settings.profile.gender);
  if (r < 0.85) return buildLike(pick(b.likes), pick(['', '', 'molto', 'non']));
  return pick(dialogItems());
}
function addToBuilderIsland(sent, quiet) {
  const id = 'bk-' + settings.lang;
  let isl = state.islands.find(i => i.id === id);
  if (!isl) {
    isl = { id, title: 'Satzbaukasten', sentences: [], ts: Date.now() };
    state.islands.push(isl);
  }
  if (isl.sentences.some(s => s.t === sent.t)) { if (!quiet) toast('Schon in der Insel'); return false; }
  isl.sentences.push({ id: 's:' + uid(), t: sent.t, d: sent.d, ts: Date.now() });
  persist();
  if (!quiet) toast('In Insel „Satzbaukasten“ – kommt in Wiederholung & Shadowing');
  return true;
}
function islandsSeg(active) {
  return `<div class="seg">
    <button data-go="#islands" class="${active === 'islands' ? 'on' : ''}">🏝️ Inseln</button>
    <button data-go="#builder" class="${active === 'builder' ? 'on' : ''}">🧱 Baukasten</button>
    <button data-go="#grammar" class="${active === 'grammar' ? 'on' : ''}">📐 Grammatik</button>
    <button data-go="#texts" class="${active === 'texts' ? 'on' : ''}">📄 Texte</button>
  </div>`;
}
function bindGo(root) { $$('[data-go]', root).forEach(b => { b.onclick = () => { location.hash = b.dataset.go; }; }); }
function chips(name, items, selected, label, extra = '') {
  return `<div class="chips" data-name="${name}">${items.map((x, i) =>
    `<button class="chip ${i === selected ? 'on' : ''}" data-i="${i}">${esc(label(x))}</button>`).join('')}${extra}</div>`;
}
function sentenceCard(sent, lead) {
  return `<div class="card flash">
    ${lead ? `<div class="muted small">${lead}</div>` : ''}
    <div class="sentence">${esc(sent.t)}</div>
    <div class="native">${esc(sent.d)}</div>
    <div id="b-cmp" class="small"></div>
    <div class="row" style="justify-content:center;margin-top:10px">
      <button class="btn small" id="b-play">🔊 Anhören</button>
      ${SR ? '<button class="btn small" id="b-say">🎙 Nachsprechen</button>' : ''}
      <button class="btn small" id="b-add">➕ In Insel</button>
    </div>
  </div>`;
}
function bindSentenceCard(pane, sent) {
  $('#b-play', pane).onclick = () => speak(sent.t);
  $('#b-add', pane).onclick = () => addToBuilderIsland(sent);
  if ($('#b-say', pane)) {
    micToggle($('#b-say', pane), '🎙 Nachsprechen', said => {
      const c = compareWords(sent.t, said);
      $('#b-cmp', pane).innerHTML = `<p>Erkannt: „${esc(said)}“</p><p>${c.html} <b>${c.score}%</b></p>`;
    }, live => { $('#b-cmp', pane).innerHTML = `<p class="muted">${esc(live)}</p>`; });
  }
}

// ---------- Muster-Drill: einen bekannten Satz in vielen kleinen Abwandlungen laut sagen ----------
// Claude schreibt einmal pro Satz 15 Varianten (gespeichert als s.vars), danach kostenlos. Keine Bewertung, nur Tempo und Wiederholung.
const VAR_KINDS = { word: '🔄 ein Wort anders', person: '👤 andere Person', neg: '🚫 verneint', question: '❓ als Frage', past: '⏪ Vergangenheit', future: '⏩ Zukunft / Plan', longer: '➕ länger' };
const VAR_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['variants'],
  properties: { variants: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['t', 'de', 'kind'], properties: { t: { type: 'string' }, de: { type: 'string' }, kind: { type: 'string', enum: Object.keys(VAR_KINDS) } } } } },
};
async function makeVariants(id, btn) {
  const s = findSentence(id);
  if (!s) return false;
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  btn.disabled = true; btn.textContent = '🔁 Schreibe Varianten …';
  try {
    const r = await callClaude(
      `A German-speaking learner of ${lang} does a pattern drill, as in intensive language courses: they take one sentence they already know and say many small variations of it out loud, fast, until the sentence structure is automatic. Write 15 variations of the given sentence, getting gradually harder, in this order: about 5 where exactly one word is swapped (another place, activity, object, time …, kind "word"); then another person, e.g. she/we/you (kind "person"); negation ("neg"); a question ("question"); past ("past"); future or plan ("future"); finally 2–3 slightly longer combinations, e.g. with "but", "because" or "anymore" ("longer"). Change as little as possible each time, so the pattern of the original stays clearly visible. Everyday ${lang} a native speaker would really say – natural, idiomatic language always comes before reusing the exact words; keep the vocabulary common and simple. No duplicates, none identical to the original. "de" = a natural German translation. ${numberRule()}${settings.teen ? ' ' + TEEN_RULES : ''}`,
      [{ role: 'user', content: `${lang}: ${s.t}\nGerman: ${s.d}` }], VAR_SCHEMA, 6000);
    const norm = x => x.toLowerCase().replace(/[.,!?¿¡;:"“”«»]/g, '').replace(/\s+/g, ' ').trim();
    const seen = new Set([norm(s.t)]);
    const vars = (r.data.variants || []).filter(v => v.t && v.de && !seen.has(norm(v.t)) && seen.add(norm(v.t))).map(v => ({ t: v.t.trim(), d: v.de.trim(), k: v.kind }));
    if (!vars.length) throw new Error('Keine Varianten erhalten – bitte nochmal versuchen.');
    s.vars = vars; s.ts = Date.now();
    persist();
    return true;
  } catch (e) { toast(e.message); btn.disabled = false; btn.textContent = '🔁 Varianten erstellen'; return false; }
}
// Wörter der Variante, die im Ausgangssatz nicht vorkommen, markiert
function markChanged(base, t) {
  const norm = w => w.toLowerCase().replace(/[.,!?¿¡;:"“”«»]/g, '');
  const known = new Set(base.split(/\s+/).map(norm));
  return t.split(/(\s+)/).map(w => /^\s*$/.test(w) || known.has(norm(w)) ? esc(w) : `<mark>${esc(w)}</mark>`).join('');
}
function varLink(id, small) {
  const s = findSentence(id);
  if (!s || !(talkCfg.key || (s.vars && s.vars.length))) return '';
  return `<a class="btn${small ? ' small' : ''}" href="#builder/var~${encodeURIComponent(id)}" title="Muster-Drill: 15 Abwandlungen laut sagen${s.vars ? '' : ' (≈ 1–3 Cent)'}">🔁${small ? '' : ' Varianten'}</a>`;
}

views.builder = function (root, arg) {
  const b = builderData();
  const it = settings.lang === 'it';
  const [m0, varId] = (arg || '').split('~');
  const mode = ['modal', 'be', 'like', 'dialog', 'drill', 'var'].includes(m0) ? m0 : 'modal';
  const selKey = 'sl.builder.' + settings.lang;
  const sel = Object.assign({ m: 0, v: 0, time: -1, neg: false, a: 2, bl: 0, l: 0, ll: 0 }, load(selKey, {}));
  const labels = { modal: it ? 'Voglio …' : 'I want to …', be: it ? 'Sono …' : "I'm …", like: it ? 'Mi piace …' : 'I like …', dialog: 'Fragen', drill: '🎲 Drill', var: '🔁 Varianten' };
  root.innerHTML = `
    ${islandsSeg('builder')}
    <p class="muted small">Wenige feste Satzmuster über dich selbst, dazu austauschbare Wörter – so entstehen hunderte einfache Sätze. Damit kannst du nach wenigen Wochen erste kleine Gespräche führen.</p>
    <div class="seg">${Object.keys(labels).map(k => `<button data-m="${k}" class="${k === mode ? 'on' : ''}">${labels[k]}</button>`).join('')}</div>
    <div id="pane"></div>`;
  bindGo(root);
  $$('.seg [data-m]', root).forEach(x => { x.onclick = () => { location.hash = '#builder/' + x.dataset.m; }; });
  const pane = $('#pane', root);
  const store = () => save(selKey, sel);
  let profileOpen = !settings.profile.name;
  const onChips = (name, fn) => $$(`.chips[data-name="${name}"] .chip`, pane).forEach(c => { c.onclick = () => { fn(Number(c.dataset.i)); store(); render(); }; });

  function render() {
    if (mode === 'modal') renderModal();
    else if (mode === 'be') renderBe();
    else if (mode === 'like') renderLike();
    else if (mode === 'dialog') renderDialog();
    else if (mode === 'var') varId ? renderVarDrill(findSentence(decodeURIComponent(varId))) : renderVarList();
    else renderDrill();
  }

  function renderModal() {
    const verbs = builderVerbs();
    if (sel.m >= b.modals.length) sel.m = 0;
    if (sel.v >= verbs.length) sel.v = 0;
    const m = b.modals[sel.m];
    const sent = buildModal(m, verbs[sel.v], sel.time >= 0 ? b.times[sel.time] : null, sel.neg);
    pane.innerHTML = `
      ${sentenceCard(sent)}
      <label>1. Hilfsverb</label>${chips('m', b.modals, sel.m, x => x.t)}
      <label class="inline"><input type="checkbox" id="b-neg" ${m.tNeg ? '' : 'disabled'} ${sel.neg && m.tNeg ? 'checked' : ''}> verneinen ${m.tNeg ? `(${esc(m.tNeg)})` : '(hier nicht üblich)'}</label>
      <label>2. Verb im Infinitiv</label>${chips('v', verbs, sel.v, x => x.t)}
      <label>3. Wann? (optional)</label>${chips('time', [{ t: '—' }].concat(b.times), sel.time + 1, x => x.t)}
      <details class="card" style="margin-top:12px">
        <summary><b>Eigenes Verb einsetzen</b></summary>
        <p class="muted small">Neues Verb im Wörterbuch oder Übersetzer nachschlagen und im Infinitiv eintragen – es passt in jedes Muster.</p>
        <label for="bv-t">${LANGS[settings.lang].name} (Infinitiv${it ? '' : ' ohne „to“'})</label><input type="text" id="bv-t" autocapitalize="off" placeholder="${it ? 'nuotare' : 'swim'}">
        <label for="bv-d">Deutsch (Infinitiv)</label><input type="text" id="bv-d" placeholder="schwimmen">
        <label for="bv-z">Deutsch mit „zu“ (optional – nötig bei trennbaren Verben: anzurufen)</label><input type="text" id="bv-z" placeholder="zu schwimmen">
        <button class="btn primary" id="bv-add" style="margin-top:8px">Hinzufügen</button>
        ${state.builderVerbs.length ? `<ul class="list">${state.builderVerbs.map(v => `<li><div class="grow"><div class="t">${esc(v.t)}</div><div class="d">${esc(v.de)}</div></div><button class="btn small danger" data-delv="${v.id}">✕</button></li>`).join('')}</ul>` : ''}
      </details>`;
    bindSentenceCard(pane, sent);
    onChips('m', i => { sel.m = i; });
    onChips('v', i => { sel.v = i; });
    onChips('time', i => { sel.time = i - 1; });
    $('#b-neg', pane).onchange = e => { sel.neg = e.target.checked; store(); render(); };
    $('#bv-add', pane).onclick = () => {
      const t = $('#bv-t', pane).value.trim(), de = $('#bv-d', pane).value.trim();
      if (!t || !de) { toast('Verb und Deutsch ausfüllen'); return; }
      let deZu = $('#bv-z', pane).value.trim();
      if (!deZu) { const w = de.split(/\s+/); const last = w.pop(); deZu = w.concat('zu', last).join(' '); }
      state.builderVerbs.push({ id: 'bv:' + uid(), t, de, deZu, ts: Date.now() });
      persist();
      sel.v = builderVerbs().length - 1;
      store();
      render();
    };
    $$('[data-delv]', pane).forEach(x => {
      x.onclick = () => {
        state.builderVerbs = state.builderVerbs.filter(v => v.id !== x.dataset.delv);
        markDeleted(x.dataset.delv);
        persist();
        sel.v = 0;
        store();
        render();
      };
    });
  }

  function renderBe() {
    const g = settings.profile.gender;
    const levels = it ? ['Sono …', 'Sono molto …', 'Non sono …'] : ["I'm …", "I'm very …", "I'm not …"];
    const lv = ['', 'molto', 'non'];
    if (sel.a >= b.adjectives.length) sel.a = 0;
    const sent = buildBe(b.adjectives[sel.a], lv[sel.bl], g);
    pane.innerHTML = `
      ${sentenceCard(sent)}
      ${it ? `<label>Ich bin …</label>${chips('g', ['männlich (-o)', 'weiblich (-a)'], g === 'f' ? 1 : 0, x => x)}
        <p class="muted small">Adjektive richten sich nach dir: stanco → stanca. Endet es auf -e (felice), bleibt es gleich.</p>` : ''}
      <label>Form</label>${chips('bl', levels, sel.bl, x => x)}
      <label>Eigenschaft</label>${chips('a', b.adjectives, sel.a, x => (g === 'f' ? x.f : x.m))}`;
    bindSentenceCard(pane, sent);
    if (it) onChips('g', i => { settings.profile.gender = i ? 'f' : 'm'; settings.profile.ts = Date.now(); saveSettings(); });
    onChips('bl', i => { sel.bl = i; });
    onChips('a', i => { sel.a = i; });
  }

  function renderLike() {
    const levels = it ? ['Mi piace …', 'Mi piace molto …', 'Non mi piace …'] : ['I like …', 'I really like …', "I don't like …"];
    const lv = ['', 'molto', 'non'];
    if (sel.l >= b.likes.length) sel.l = 0;
    const sent = buildLike(b.likes[sel.l], lv[sel.ll]);
    pane.innerHTML = `
      ${sentenceCard(sent)}
      <label>Form</label>${chips('ll', levels, sel.ll, x => x)}
      <label>Was? (Nomen oder Verb im ${it ? 'Infinitiv' : '-ing'})</label>${chips('l', b.likes, sel.l, x => x.t)}
      <p class="muted small">${it ? 'Wörtlich „mir gefällt“ – bei Mehrzahl „mi piacciono“ (i gatti). Verneinung: „non“ ganz nach vorn.' : 'Nach „like“ steht bei Tätigkeiten die -ing-Form: I like cooking.'}</p>`;
    bindSentenceCard(pane, sent);
    onChips('ll', i => { sel.ll = i; });
    onChips('l', i => { sel.l = i; });
  }

  function renderDialog() {
    const p = settings.profile;
    const items = dialogItems();
    pane.innerHTML = `
      <div class="notice">${esc(b.backTip)}</div>
      <details class="card" id="p-box" ${profileOpen ? 'open' : ''}>
        <summary><b>Deine Angaben</b> <span class="muted small">(für die Antworten)</span></summary>
        <label for="p-name">Vorname</label><input type="text" id="p-name" value="${esc(p.name)}">
        <label for="p-city">Wohnort</label><input type="text" id="p-city" value="${esc(p.city)}" placeholder="${it ? 'z. B. Monaco di Baviera' : 'z. B. Munich'}">
        <label for="p-origin">Herkunft</label>
        <select id="p-origin">${Object.entries({ de: 'Deutschland', at: 'Österreich', ch: 'Schweiz' }).map(([k, v]) => `<option value="${k}" ${p.origin === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      </details>
      ${items.map((x, i) => `
        <div class="card">
          <div class="row between"><div class="grow"><div class="t">${esc(x.q)}</div><div class="d muted small">${esc(x.qd)}</div></div><button class="btn small" data-sq="${i}">🔊</button></div>
          <div class="row between" style="margin-top:8px"><div class="grow"><div class="t">↳ ${esc(x.t)}</div><div class="d muted small">${esc(x.d)}</div></div><button class="btn small" data-sa="${i}">🔊</button></div>
        </div>`).join('')}
      <button class="btn primary big" id="d-all">➕ Alle Antworten in die Insel</button>
      <p class="muted small">Tipp: Im Drill kommen die Fragen per Audio – du antwortest laut.</p>`;
    const saveP = () => {
      p.name = $('#p-name', pane).value.trim();
      p.city = $('#p-city', pane).value.trim();
      p.origin = $('#p-origin', pane).value;
      p.ts = Date.now();
      saveSettings();
      render();
    };
    ['#p-name', '#p-city', '#p-origin'].forEach(s => { $(s, pane).onchange = saveP; });
    $('#p-box', pane).ontoggle = e => { profileOpen = e.target.open; };
    $$('[data-sq]', pane).forEach(x => { x.onclick = () => speak(items[x.dataset.sq].q); });
    $$('[data-sa]', pane).forEach(x => { x.onclick = () => speak(items[x.dataset.sa].t); });
    $('#d-all', pane).onclick = () => {
      const n = items.filter(x => addToBuilderIsland({ t: x.q + ' – ' + x.t, d: x.qd + ' – ' + x.d }, true)).length;
      toast(n ? `${n} Dialogzeilen in Insel „Satzbaukasten“` : 'Schon alle in der Insel');
    };
  }

  function renderDrill() {
    const l = dayLog();
    const sent = randomSentence();
    pane.innerHTML = `
      <div class="row between muted small"><span>Heute ${l.drill || 0} Sätze gebildet</span><span>laut sprechen!</span></div>
      <div class="card flash">
        ${sent.q ? `<div class="muted small">Jemand fragt:</div><div class="sentence">${esc(sent.q)}</div><div class="muted small" style="margin-top:8px">Antworte:</div>` : `<div class="muted small">Sag auf ${LANGS[settings.lang].name}:</div>`}
        <div class="native">${esc(sent.d)}</div>
        <div id="answer" hidden><div class="sentence" style="margin-top:10px">${esc(sent.t)}</div><div id="cmp" class="small"></div></div>
      </div>
      <div class="row" id="pre">
        ${SR ? '<button class="btn" id="say">🎙 Sprechen</button>' : ''}
        <button class="btn primary grow" id="reveal">Aufdecken</button>
      </div>
      <div class="row" id="post" hidden>
        <button class="btn" id="again">🔊</button>
        <button class="btn" id="add">➕ Insel</button>
        <button class="btn primary grow" id="next">Nächster Satz ›</button>
      </div>`;
    if (sent.q) speak(sent.q);
    let said = '';
    const reveal = () => {
      $('#answer', pane).hidden = false;
      $('#pre', pane).hidden = true;
      $('#post', pane).hidden = false;
      if (said) {
        const c = compareWords(sent.t, said);
        $('#cmp', pane).innerHTML = `<p>Gesagt: „${esc(said)}“</p><p>${c.html} <b>${c.score}%</b></p>`;
      }
      speak(sent.t);
    };
    $('#reveal', pane).onclick = reveal;
    $('#again', pane).onclick = () => speak(sent.t);
    $('#add', pane).onclick = () => addToBuilderIsland({ t: sent.q ? sent.q + ' – ' + sent.t : sent.t, d: sent.q ? sent.qd + ' – ' + sent.d : sent.d });
    $('#next', pane).onclick = () => { l.drill = (l.drill || 0) + 1; addXP(2); persist(); renderDrill(); };
    if ($('#say', pane)) micToggle($('#say', pane), '🎙 Sprechen', t => { said = t; reveal(); }, live => { $('#cmp', pane).innerHTML = `<p class="muted">${esc(live)}</p>`; $('#answer', pane).hidden = true; });
    keyHandler = e => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if ($('#pre', pane).hidden) $('#next', pane).click(); else reveal(); }
    };
  }


  // Muster-Drill: Satz auswählen – schwierige Sätze zuerst
  function renderVarList() {
    const weak = weakSentences();
    const src = sel.vi === 'weak' && weak.length ? 'weak' : state.islands.some(i => i.id === sel.vi) ? sel.vi : weak.length ? 'weak' : (state.islands[0] || {}).id;
    const list = src === 'weak' ? weak : ((state.islands.find(i => i.id === src) || {}).sentences || []).filter(s => !s.partOf);
    pane.innerHTML = `
      <div class="card">
        <p><b>Ein Satz – viele Abwandlungen.</b> Du nimmst einen Satz, den du kennst, und sagst ihn 15-mal leicht verändert laut: ein Wort anders, eine andere Person, verneint, als Frage, in der Vergangenheit … So sitzt am Ende das Muster, nicht nur der eine Satz.</p>
        <p class="muted small">Claude schreibt die Varianten einmal pro Satz (≈ 1–3 Cent), danach kostenlos. Keine Bewertung – nur laut und zügig sprechen.</p>
      </div>
      ${talkCfg.key ? '' : '<div class="notice">Für neue Varianten brauchst du einen API-Schlüssel → <a href="#talk/setup">Einrichten</a>. Schon erstellte Varianten gehen auch ohne.</div>'}
      ${islandSelect('v-isl', src, false, weak.length)}
      <ul class="list card" style="margin-top:10px">
        ${list.map(s => `<li><a class="grow" href="#builder/var~${encodeURIComponent(s.id)}" style="color:inherit;text-decoration:none"><div class="t">${esc(s.t)}</div><div class="d">${esc(s.d)}</div></a>${s.vars && s.vars.length ? `<span class="muted small">🔁 ${s.vars.length}</span>` : ''}</li>`).join('') || '<li class="muted">Keine Sätze.</li>'}
      </ul>`;
    $('#v-isl', pane).onchange = e => { sel.vi = e.target.value; store(); renderVarList(); };
  }

  function renderVarDrill(s) {
    if (!s) { pane.innerHTML = '<div class="card">Satz nicht gefunden. <a href="#builder/var">Zur Auswahl</a></div>'; return; }
    if (!s.vars || !s.vars.length) {
      pane.innerHTML = `
        <div class="card flash"><div class="muted small">Ausgangssatz</div><div class="sentence">${esc(numText(s.t))}</div><div class="native">${esc(s.d)}</div></div>
        ${talkCfg.key ? '<button class="btn primary" id="v-make" style="width:100%">🔁 Varianten erstellen (≈ 1–3 Cent)</button>' : '<div class="notice">Dafür brauchst du einen API-Schlüssel → <a href="#talk/setup">Einrichten</a></div>'}
        <p><a href="#builder/var">‹ Anderer Satz</a></p>`;
      if ($('#v-make', pane)) $('#v-make', pane).onclick = async () => { if (await makeVariants(s.id, $('#v-make', pane))) renderVarDrill(findSentence(s.id)); };
      return;
    }
    let order = s.vars.map((v, k) => k), i = 0;
    const base = numText(s.t);
    const show = () => {
      const l = dayLog();
      if (i >= order.length) {
        keyHandler = null;
        pane.innerHTML = `
          <div class="card"><b>🎉 ${order.length} Varianten geschafft.</b><p class="muted small">Am besten gleich nochmal, diesmal gemischt und schneller – oder morgen wieder.</p></div>
          <div class="stack">
            <button class="btn primary" id="v-again">🔀 Nochmal gemischt</button>
            ${talkCfg.key ? '<button class="btn" id="v-new">🔄 Neue Varianten (≈ 1–3 Cent)</button>' : ''}
            <a class="btn" href="#builder/var">‹ Anderer Satz</a>
          </div>`;
        $('#v-again', pane).onclick = () => { order = shuffle(order); i = 0; show(); };
        if ($('#v-new', pane)) $('#v-new', pane).onclick = async () => { if (await makeVariants(s.id, $('#v-new', pane))) renderVarDrill(findSentence(s.id)); };
        return;
      }
      const v = s.vars[order[i]];
      const t = numText(v.t);
      pane.innerHTML = `
        <div class="row between muted small"><span>Variante ${i + 1}/${order.length} · ${VAR_KINDS[v.k] || ''}</span><span>laut sprechen!</span></div>
        <div class="muted small">Ausgangssatz: ${esc(base)}</div>
        <div class="card flash">
          <div class="muted small">Sag auf ${LANGS[settings.lang].name}:</div>
          <div class="native">${esc(v.d)}</div>
          <div id="answer" hidden><div class="sentence" style="margin-top:10px">${markChanged(base, t)}</div><div id="cmp" class="small"></div></div>
        </div>
        <div class="row" id="pre">
          ${SR ? '<button class="btn" id="say">🎙 Sprechen</button>' : ''}
          <button class="btn primary grow" id="reveal">Aufdecken</button>
        </div>
        <div class="row" id="post" hidden>
          <button class="btn" id="again">🔊</button>
          <button class="btn" id="add" title="Als Satz-Karte in die Insel des Ausgangssatzes">➕ Insel</button>
          <button class="btn primary grow" id="next">Weiter ›</button>
        </div>
        <p class="muted small" style="margin-top:12px">Heute ${l.drill || 0} Sätze im Drill · <a href="#builder/var">anderer Satz</a></p>`;
      let said = '';
      const reveal = () => {
        $('#answer', pane).hidden = false;
        $('#pre', pane).hidden = true;
        $('#post', pane).hidden = false;
        if (said) {
          const c = compareWords(t, said);
          $('#cmp', pane).innerHTML = `<p>Gesagt: „${esc(said)}“</p><p>${c.html} <b>${c.score}%</b></p>`;
        }
        speak(t);
      };
      $('#reveal', pane).onclick = reveal;
      $('#again', pane).onclick = () => speak(t);
      $('#add', pane).onclick = () => {
        const isl = state.islands.find(x => x.sentences.includes(s));
        if (!isl) return;
        if (isl.sentences.some(x => x.t === v.t)) { toast('Schon in der Insel'); return; }
        isl.sentences.splice(isl.sentences.indexOf(s) + 1, 0, { id: 's:' + uid(), t: v.t, d: v.d, ts: Date.now() });
        isl.ts = Date.now();
        persist();
        toast(`In Insel „${isl.title}“ – kommt in die Satz-Abfrage`);
      };
      $('#next', pane).onclick = () => { l.drill = (l.drill || 0) + 1; addXP(2); persist(); i++; show(); };
      if ($('#say', pane)) micToggle($('#say', pane), '🎙 Sprechen', x => { said = x; reveal(); }, live => { $('#cmp', pane).innerHTML = `<p class="muted">${esc(live)}</p>`; $('#answer', pane).hidden = true; });
      keyHandler = e => {
        if (e.target.tagName === 'INPUT') return;
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if ($('#pre', pane).hidden) $('#next', pane).click(); else reveal(); }
      };
    };
    show();
  }

  render();
};

// ---------- Eigene Texte (z. B. Liedtexte) ----------
// Text einfügen → Zeilen → Claude übersetzt Zeile für Zeile (+ Wort für Wort, Redewendungen) → mitlesen, anhören, nachsprechen.
const TEXT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['lines'],
  properties: {
    lines: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['i', 'de', 'words', 'note'],
        properties: {
          i: { type: 'integer' },
          de: { type: 'string' },
          words: WORD_ITEMS,
          note: { type: 'string' },
        },
      },
    },
  },
};
function splitTextLines(raw) {
  const out = [];
  raw.split('\n').map(l => l.trim()).filter(Boolean).forEach(l => {
    // Lange Prosa-Zeilen in Sätze teilen, Liedzeilen bleiben, wie sie sind
    if (l.length > 160) (l.match(/[^.!?…]+[.!?…]*["»”)]?\s*/g) || [l]).map(x => x.trim()).filter(Boolean).forEach(x => out.push(x));
    else out.push(l);
  });
  return out;
}
function findText(id) { return (state.texts || []).find(x => x.id === id); }

views.texts = function (root, arg) {
  state.texts = state.texts || [];
  const [id, mode] = (arg || '').split('~');
  const tx = id && findText(id);
  if (tx && (mode === 'cards' || mode === 'sents')) { textRound(root, tx, mode === 'sents'); return; }
  if (tx) { textDetail(root, tx); return; }
  root.innerHTML = `
    ${islandsSeg('texts')}
    <a class="card step" href="#read"><div class="num">📖</div><div class="grow"><b>Lesegeschichten</b><div class="meta">Geschichten in Kapiteln auf deinem Niveau</div></div><div>›</div></a>
    <p class="muted small">Eigene Texte verstehen lernen – z. B. Liedtexte, die du beim Hören mitliest. Claude übersetzt Satz für Satz, Wort für Wort und erklärt Redewendungen. Unter jedem Text: Karteikarten für alle Wörter und Sätze, und alle Sätze mit einem Tipp in eine Insel (→ Satz-Abfrage).</p>
    ${state.texts.map(x => `
      <a class="card step" href="#texts/${x.id}">
        <div class="num">${x.lines.length}</div>
        <div class="grow"><b>${x.story ? '🎭 ' : ''}${esc(x.title)}</b><div class="meta">${x.lines.length} Zeilen · ${x.lines.every(l => l.de) ? 'übersetzt' : 'noch nicht übersetzt'}</div></div><div>›</div>
      </a>`).join('')}
    <div class="card">
      <b>Neuer Text</b>
      <label for="tx-title">Titel</label><input type="text" id="tx-title" placeholder="z. B. Liedtitel – Interpret">
      <label for="tx-body">Text (${LANGS[settings.lang].name}) – eine Zeile pro Zeile</label>
      <textarea id="tx-body" style="min-height:180px" placeholder="Text hier einfügen"></textarea>
      <button class="btn primary" id="tx-save" style="margin-top:8px">Speichern</button>
      <p class="muted small">Der Text ist nur für dich: Er liegt auf dem Gerät und – wenn eingerichtet – in deinem privaten Sync-Gist.</p>
    </div>`;
  bindGo(root);
  $('#tx-save', root).onclick = () => {
    const lines = splitTextLines($('#tx-body', root).value);
    if (!lines.length) { toast('Bitte Text einfügen'); return; }
    if (lines.length > 300) { toast('Höchstens 300 Zeilen pro Text'); return; }
    const title = $('#tx-title', root).value.trim() || lines[0].slice(0, 40);
    const n = { id: 'tx' + uid(), title, ts: Date.now(), autoSeg: true, lines: lines.map(t => ({ id: 'l' + uid(), t, de: '', words: [], note: '' })) };
    state.texts.push(n);
    persist();
    location.hash = '#texts/' + n.id;
  };
};

// ---------- Prüfen mit Claude: Wortkarten und Sätze ----------
// Wortliste und Vorlagen sind ungeprüft; Wörter haben je nach Satz andere Bedeutungen (sei = sechs / du bist).
const CHECK_WORD_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['ok', 'problems', 't', 'de', 'other'],
  properties: { ok: { type: 'boolean' }, problems: { type: 'string' }, t: { type: 'string' }, de: { type: 'string' }, other: { type: 'string' } },
};
const CHECK_SENT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['ok', 'problems', 'target', 'de', 'words'],
  properties: {
    ok: { type: 'boolean' }, problems: { type: 'string' }, target: { type: 'string' }, de: { type: 'string' },
    words: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['t', 'de'], properties: { t: { type: 'string' }, de: { type: 'string' } } } },
  },
};
function findSentence(id) {
  for (const isl of state.islands) { const s = isl.sentences.find(x => x.id === id); if (s) return s; }
  return null;
}
// ---------- Lange Sätze in Teile zerlegen (Knopf ✂️ auf der Satz-Karte) ----------
// Teile sind wörtliche Stücke des Satzes und eigene Satz-Karten (partOf); der ganze Satz bleibt und kommt nach seinen Teilen.
const SPLIT_MIN = 7; // ab so vielen Wörtern gibt es den Knopf
const SPLIT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['parts'],
  properties: { parts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['start', 'de'], properties: { start: { type: 'integer' }, de: { type: 'string' } } } } },
};
function canSplit(id) {
  const s = findSentence(id);
  return !!s && !s.partOf && !(s.parts && s.parts.length) && s.t.split(/\s+/).length >= SPLIT_MIN;
}
// Vor jeden Satz seine Teile, die neu oder fällig sind
// Geteilte Sätze: erst die Teile; der ganze Satz kommt erst, wenn alle Teile gelernt sind (Abstand ≥ 1 Tag)
function partsLearned(s) { return (s.parts || []).every(p => !findSentence(p) || (state.srs[p] && state.srs[p].iv >= 1)); }
function withParts(ids) {
  const out = [], seen = new Set();
  const add = id => { if (!seen.has(id)) { seen.add(id); out.push(id); } };
  ids.forEach(id => {
    const s = findSentence(id);
    (s && s.parts || []).forEach(p => { if (findSentence(p) && (!state.srs[p] || state.srs[p].due <= today())) add(p); });
    if (!s || partsLearned(s)) add(id);
  });
  return out;
}
const LONG_SENT = 12; // Wörter – längere neue Sätze kommen nach den kurzen
// ---------- Klemmende Sätze ----------
// Nach jedem 2. „Nochmal“ (in einer Runde oder über Tage): erst die unsicheren Wörter des Satzes, dann der Satz wieder.
// Bewusst ohne automatisches Teilen (Claude-API kostet) – ✂️ Aufteilen gibt es nur als Knopf von Hand.
// Stand auf der Karte: helpL = lapses bei der letzten Hilfe.
const HELP_LAPSES = 2;
const HELP_WORDS = 5;
function helpWords(s) {
  const seen = new Set(); // dasselbe Wort aus Grundliste und eigener Liste nur einmal
  return wordsInSentence(s.t).map(id => wordById(id))
    .filter(w => w && !isSmallWord(w.t) && !(state.srs[w.id] && state.srs[w.id].iv >= 3))
    .filter(w => {
      // gleiche Zielform oder gleiche deutsche Bedeutung (rosso/rossa = rot) zählt als dasselbe Wort
      const t = 't:' + w.t.toLowerCase().replace(/^(il|lo|la|l'|i|gli|le|the|a|an)\s+/, '');
      const d = 'd:' + splitMeaning(w.d, w.id).de.toLowerCase().replace(/^(der|die|das)\s+/, '').trim();
      if (seen.has(t) || seen.has(d)) return false;
      seen.add(t); seen.add(d);
      return true;
    })
    .slice(0, HELP_WORDS).map(w => w.id);
}
// null = keine Hilfe; sonst { kind: 'words', ids }
function sentenceHelp(id) {
  const s = findSentence(id), c = state.srs[id];
  if (!s || !c || (c.lapses || 0) - (c.helpL || 0) < HELP_LAPSES) return null;
  const ws = helpWords(s);
  c.helpL = c.lapses; c.ts = Date.now();
  persist();
  return ws.length ? { kind: 'words', ids: ws } : null;
}
// Wörter vor den Satz in die Warteschlange einbauen
function applySentenceHelp(id, h, queue) {
  const drop = x => { for (let k = queue.length - 1; k >= 0; k--) if (queue[k] === x) queue.splice(k, 1); };
  drop(id);
  h.ids.forEach(drop);
  queue.unshift(...h.ids);
  queue.splice(Math.min(h.ids.length + LEARN_GAP, queue.length), 0, id);
  return true;
}
async function splitSentenceUI(id, btn) {
  const s = findSentence(id);
  if (!s) return null;
  const words = s.t.split(/\s+/).filter(Boolean);
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  if (btn) { btn.disabled = true; btn.textContent = '✂️ Teile …'; }
  try {
    const r = await callClaude(
      `A German-speaking learner of ${lang} finds this sentence too long to learn in one go. Split it into 2–4 consecutive parts that each make sense on their own and are easy to say, e.g. one clause or one action each (a part may lack its subject when the language allows that). Never cut inside a phrase that belongs together. Every word below is prefixed with its index. Return "parts" in order: "start" = the word index where the part begins (the first is 0), "de" = a natural German translation of just this part, as it is meant in this sentence. The parts must cover the whole sentence; do not change or add any words.`,
      [{ role: 'user', content: `${words.map((w, i) => `${i}:${w}`).join(' ')}\n\nGerman translation of the whole sentence: ${s.d}` }], SPLIT_SCHEMA, 4000);
    const ps = (r.data.parts || []).filter(x => Number.isInteger(x.start) && x.start >= 0 && x.start < words.length).sort((a, b) => a.start - b.start);
    if (ps.length) ps[0].start = 0;
    const uniq = ps.filter((x, k) => !k || x.start !== ps[k - 1].start);
    if (uniq.length < 2) { toast('Dieser Satz lässt sich nicht sinnvoll teilen'); if (btn) btn.remove(); return null; }
    const gloss = s.gloss && s.gloss.length === words.length ? s.gloss : null;
    const isl = state.islands.find(i => i.sentences.includes(s));
    const ids = uniq.map((x, k) => {
      const end = uniq[k + 1] ? uniq[k + 1].start : words.length;
      const t = words.slice(x.start, end).join(' ').replace(/[,;:–-]+$/, '').trim();
      const old = isl.sentences.find(o => o.t === t);
      if (old) return old.id;
      const p = { id: 's:' + uid(), t, d: x.de, partOf: s.id, ts: Date.now() };
      if (gloss) p.gloss = gloss.slice(x.start, end);
      isl.sentences.splice(isl.sentences.indexOf(s), 0, p);
      return p.id;
    });
    s.parts = ids; s.ts = Date.now(); isl.ts = Date.now();
    persist();
    toast(`${ids.length} Teile – erst die Teile, dann der ganze Satz`);
    return ids;
  } catch (e) { toast(e.message); if (btn) { btn.disabled = false; btn.textContent = '✂️ Aufteilen'; } return null; }
}
function setWordCard(id, t, d) {
  if (id.startsWith('u:')) {
    const own = state.words.find(x => x.id === id);
    if (own) { own.t = t; own.d = d; own.ts = Date.now(); }
  } else state.overrides[id] = { t, d, ts: Date.now() };
  persist();
}
async function checkWordUI(id, btn, out, onChange) {
  const w = wordById(id);
  if (!w) return;
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  btn.disabled = true; btn.textContent = '🔍 Prüfe …';
  try {
    const r = await callClaude(
      `Check a vocabulary card for a German-speaking learner of ${lang}. The German translation comes from an unchecked frequency word list and may be wrong or misleading. ok = true if the German is a correct, common translation of the word. "t": the ${lang} word as it should stand on the card (normally unchanged; dictionary form). "de": the best short German translation – up to 3 common meanings separated by " / ", most common first. "other": other important meanings a learner should know, especially homographs and words that are also forms of another word (e.g. Italian "sei" = "sechs", but also "du bist" from essere) – short German, empty if none. "problems": a short German explanation if the card is wrong or misleading, else empty.`,
      [{ role: 'user', content: `${w.t} = ${w.d}` }], CHECK_WORD_SCHEMA, 4000);
    const d = r.data;
    const changed = !d.ok && (d.t.trim() !== w.t || d.de.trim() !== w.d);
    out.innerHTML = `<div class="notice ${d.ok ? '' : 'warn'}" style="margin-top:10px;text-align:left">
      ${d.ok ? '✓ Passt.' : '⚠️ ' + esc(d.problems || 'Nicht ganz richtig.')}
      ${changed ? `<div style="margin-top:6px">Vorschlag: <b>${esc(d.t)}</b> – ${esc(d.de)}</div><button class="btn small" id="chk-take" style="margin-top:6px">✓ Übernehmen</button>` : ''}
      ${d.other ? `<div style="margin-top:6px">Auch: ${esc(d.other)}</div>` : ''}
    </div>`;
    if (changed) $('#chk-take', out).onclick = () => { setWordCard(id, d.t.trim(), d.de.trim()); toast('Übernommen'); onChange && onChange({ t: d.t.trim(), d: d.de.trim() }); $('#chk-take', out).remove(); };
    btn.remove();
  } catch (e) { toast(e.message); btn.disabled = false; btn.textContent = '🔍 Prüfen'; }
}
async function checkSentenceUI(id, btn, out, onChange) {
  const s = findSentence(id);
  if (!s) return;
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  btn.disabled = true; btn.textContent = '🔍 Prüfe …';
  try {
    const r = await callClaude(
      `A German-speaking learner studies a ${lang} sentence with its German translation (written by the learner or taken from a template – it may contain mistakes). Check: 1) Is the ${lang} sentence correct and natural, exactly as a native speaker would say it? 2) Does the German translation match its meaning? ok = true only if both are fine (small style preferences are not mistakes). "problems": a short German explanation of what is wrong or unnatural, empty if ok. "target": the corrected, natural ${lang} sentence – identical to the given one if it is fine; keep the meaning and keep it simple. "de": a natural German translation of "target". "words": "target" split into its words in original order (punctuation attached), each with its German meaning IN THIS SENTENCE, literal and in ${lang} word order (e.g. Italian "Sei mai stato in Germania?" → Sei = "bist-du", mai = "jemals", stato = "gewesen" – not "sechs" or "Staat"); join several German words with hyphens.`,
      [{ role: 'user', content: `${lang}: ${s.t}\nGerman: ${s.d}` }], CHECK_SENT_SCHEMA, 6000);
    const d = r.data;
    const changed = !d.ok && (d.target.trim() !== s.t || d.de.trim() !== s.d);
    if (!changed) { s.gloss = d.words; s.ts = Date.now(); persist(); }
    out.innerHTML = `<div class="notice ${changed ? 'warn' : ''}" style="margin-top:10px;text-align:left">
      ${changed ? '⚠️ ' + esc(d.problems || 'Nicht ganz richtig.') : '✓ Passt.' + (d.problems ? ' ' + esc(d.problems) : '')}
      ${changed ? `<div style="margin-top:6px">Vorschlag: <b>${esc(d.target)}</b><br>${esc(d.de)}</div><button class="btn small" id="chk-take" style="margin-top:6px">✓ Übernehmen</button>` : ''}
      <div style="margin-top:6px">${glossRow(d.words, false)}</div>
    </div>`;
    if (changed) $('#chk-take', out).onclick = () => {
      s.t = d.target.trim(); s.d = d.de.trim(); s.gloss = d.words; s.ts = Date.now();
      persist();
      toast('Übernommen');
      onChange && onChange({ t: s.t, d: s.d });
      $('#chk-take', out).remove();
    };
    btn.remove();
  } catch (e) { toast(e.message); btn.disabled = false; btn.textContent = '🔍 Prüfen'; }
}

// Liedtexte: Zeilenumbrüche beim Kopieren liegen oft mitten im Satz. Claude bekommt nummerierte Wörter
// und nennt nur die Wort-Nummern, an denen eine neue Lerneinheit beginnt – der Text selbst bleibt unverändert.
const SEGMENT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['starts'],
  properties: { starts: { type: 'array', items: { type: 'integer' } } },
};
const LABEL_LINE = /^\s*[\[(].*[\])]\s*$/; // Abschnittsmarken wie [Ritornello] oder (x2)
// Wörter des Originaltexts (ohne Abschnittsmarken) – Neu-Ordnen geht immer vom eingefügten Original aus
function originalWords(tx) {
  if (!tx.original) tx.original = tx.lines.map(l => l.t);
  return tx.original.filter(t => !LABEL_LINE.test(t)).map(line => line.split(/\s+/).filter(Boolean));
}
const SENT_END = /[.!?…]["»”)]*$/;
// Bruchstücke aus 1–2 Wörtern an den Nachbarsatz hängen: ans vorige Stück, wenn das noch nicht mit Satzzeichen
// endet (typisch: Satzende rutscht in die nächste Kopierzeile), sonst ans nächste. Echte Ausrufe bleiben.
function mergeFragments(units) {
  const out = [];
  let carry = [];
  units.forEach(u => {
    u = carry.concat(u);
    carry = [];
    const short = u.length <= 2 && !/[!?]["»”)]*$/.test(u[u.length - 1]);
    if (!short) { out.push(u); return; }
    const prev = out[out.length - 1];
    if (prev && !SENT_END.test(prev[prev.length - 1])) out[out.length - 1] = prev.concat(u);
    else carry = u;
  });
  if (carry.length) { if (out.length) out[out.length - 1] = out[out.length - 1].concat(carry); else out.push(carry); }
  return out;
}
function setUnits(tx, units) {
  tx.lines = units.map(u => ({ id: 'l' + uid(), t: u.join(' '), de: '', words: [], note: '' }));
  tx.grouped = true;
  tx.ts = Date.now();
  persist();
}
// Ohne Claude: nur an Satzzeichen teilen; ohne Satzzeichen bleiben die Zeilen, wie sie sind
function localSegment(tx) {
  const lines = originalWords(tx);
  const words = [].concat(...lines);
  if (!words.some(w => SENT_END.test(w))) { setUnits(tx, lines.filter(l => l.length)); return; }
  const units = [];
  let cur = [];
  words.forEach(w => { cur.push(w); if (SENT_END.test(w)) { units.push(cur); cur = []; } });
  if (cur.length) units.push(cur);
  setUnits(tx, mergeFragments(units));
}
async function segmentText(tx) {
  const lines = originalWords(tx);
  const words = [];
  const listing = lines.map(line => line.map(w => { words.push(w); return `${words.length - 1}:${w}`; }).join(' ')).join('\n');
  if (words.length < 2) return;
  const lang = settings.lang === 'it' ? 'Italian' : 'English';
  const r = await callClaude(
    `A learner pasted a ${lang} text (often song lyrics) for private study. The pasted line breaks are unreliable: a sentence often runs over several lines, one line can hold the end of one sentence and the start of the next, and lyric lines usually start with a capital letter even in the middle of a sentence – so capital letters at line starts are NOT evidence of a new sentence. Every word below is prefixed with its index.
Split the text into study units that are COMPLETE sentences, judged by grammar and meaning (punctuation helps when present). Rules:
- Keep each sentence whole. Only split a sentence if it is longer than about 25 words, and then only at a strong boundary between two main clauses.
- Never create fragments: no unit may be an incomplete phrase that only makes sense with the previous or next words. Words that finish a sentence belong to that sentence.
- A repeated line or a short exclamation that stands on its own may be its own unit.
Return "starts": the ascending word indices where each unit begins (the first is 0). Do not return any text.`,
    [{ role: 'user', content: listing }], SEGMENT_SCHEMA, 8000);
  const starts = [...new Set([0].concat(r.data.starts || []))].filter(i => Number.isInteger(i) && i >= 0 && i < words.length).sort((a, b) => a - b);
  setUnits(tx, mergeFragments(starts.map((st, k) => words.slice(st, starts[k + 1] ?? words.length))));
}

async function translateText(tx, onProgress) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  const todo = tx.lines.map((l, i) => i).filter(i => !tx.lines[i].de);
  for (let k = 0; k < todo.length; k += 40) {
    const chunk = todo.slice(k, k + 40);
    onProgress && onProgress(k, todo.length);
    const listing = chunk.map(i => `${i}: ${tx.lines[i].t}`).join('\n');
    const r = await callClaude(
      `You help a German-speaking learner understand a ${lang} text they pasted for private study (for example song lyrics). For every numbered line, return an object with the same "i" and: "de" = a natural German translation of the line (keep the meaning and tone; for song lyrics a faithful, readable translation, not a rhyming one); "words" = the line split into its words in original order (punctuation attached) with a literal word-for-word German gloss for each, keeping the ${lang} word order, several German words joined with hyphens, always the meaning IN THIS LINE; ${wordCtxRule()} "note" = a short German explanation of idioms, slang, contractions, poetic or dialect forms, or anything a learner would misunderstand in this line – empty string if nothing needs explaining. Use the surrounding lines for context. Return all lines, in order.`,
      [{ role: 'user', content: listing }], TEXT_SCHEMA, 16000);
    r.data.lines.forEach(x => {
      const line = tx.lines[x.i];
      if (!line || !chunk.includes(x.i)) return;
      line.de = x.de; line.words = x.words || []; line.note = x.note || '';
    });
    tx.ts = Date.now();
    persist();
  }
}

// ---------- Hör-Dialoge: Claude schreibt eine Alltagsszene mit mehreren Personen auf deinem Niveau ----------
const STORY_SITUATIONS = [
  { k: 'cafe', l: '☕ Café / Bar', it: 'ordering and chatting at a café or bar' },
  { k: 'market', l: '🛒 Markt / Laden', it: 'shopping at a market or small shop' },
  { k: 'restaurant', l: '🍝 Restaurant', it: 'at a restaurant: ordering, a small problem, paying' },
  { k: 'friends', l: '👋 Freunde treffen', it: 'two or three friends meet and make plans for the weekend' },
  { k: 'phone', l: '📞 Telefonat', it: 'a phone call to arrange something (appointment, meeting, reservation)' },
  { k: 'doctor', l: '💊 Arzt / Apotheke', it: 'at the doctor or the pharmacy' },
  { k: 'train', l: '🚆 Bahnhof / Zug', it: 'at the station or on the train: tickets, delays, a chat with another passenger' },
  { k: 'neighbours', l: '🏠 Nachbarn', it: 'neighbours talking on the stairs or in the courtyard' },
  { k: 'work', l: '💼 Arbeit', it: 'colleagues at work during a break or a small problem' },
  { k: 'family', l: '👨‍👩‍👧 Familie', it: 'a family at dinner talking about their day' },
];
const STORY_SITUATIONS_TEEN = [
  { k: 'school', l: '🏫 Schule', it: 'classmates before a lesson or during break' },
  { k: 'friends', l: '👋 Freunde', it: 'teen friends make plans for the afternoon or weekend' },
  { k: 'icecream', l: '🍦 Eisdiele', it: 'teens ordering at an ice cream shop' },
  { k: 'family', l: '👨‍👩‍👧 Familie', it: 'a family at dinner talking about the day' },
  { k: 'sport', l: '⚽ Sport', it: 'teens at sports practice or watching a match' },
  { k: 'shopping', l: '🛍️ Einkaufen', it: 'teens shopping for clothes or a present' },
  { k: 'exchange', l: '🌍 Austausch', it: 'a host family welcomes an exchange student' },
];
const STORY_LEN = [{ k: 10, l: 'Kurz (~10 Zeilen)' }, { k: 18, l: 'Mittel (~18)' }, { k: 28, l: 'Lang (~28)' }];
const STORY_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'speakers', 'lines'],
  properties: {
    title: { type: 'string' },
    speakers: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'gender'], properties: { name: { type: 'string' }, gender: { type: 'string', enum: ['m', 'f'] } } } },
    lines: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['sp', 't', 'de', 'words', 'note'], properties: {
      sp: { type: 'integer' }, t: { type: 'string' }, de: { type: 'string' }, note: { type: 'string' },
      words: WORD_ITEMS,
    } } },
  },
};
// Stimme pro Sprecher: Die Browser-Schnittstelle verrät das Geschlecht einer Stimme nicht – deshalb ordnet
// der Nutzer seine Gerätestimmen einmal Mann/Frau zu (settings.voiceGender). Ohne passende Stimme: Tonhöhe.
function storyVoices() {
  const code = langCode().toLowerCase();
  const vs = voicesFor(settings.lang);
  return vs.filter(v => v.lang.toLowerCase().replace('_', '-') === code).concat(vs.filter(v => v.lang.toLowerCase().replace('_', '-') !== code));
}
function storyVoice(tx, sp) {
  if (!tx.story || sp === undefined || sp === null) return {};
  const base = pickVoice(settings.lang);
  if (sp < 0) return base ? { voice: base } : {};
  const sps = tx.story.speakers;
  const g = (sps[sp] && sps[sp].gender) || 'f';
  const n = sps.slice(0, sp).filter(x => x.gender === g).length; // wievielte Person dieses Geschlechts
  const pool = storyVoices().filter(v => (settings.voiceGender || {})[v.name] === g);
  if (pool.length) {
    // genug passende Stimmen: jede Person eine eigene; sonst dieselbe Stimme leicht verstellt
    const round = Math.floor(n / pool.length);
    const pitch = round ? (g === 'm' ? [1, 0.85, 1.1] : [1, 1.15, 0.9])[round % 3] : 1;
    return { voice: pool[n % pool.length], pitch };
  }
  // keine Stimme dieses Geschlechts bekannt: nicht zugeordnete (oder Standard-)Stimme mit Tonhöhe
  const other = storyVoices().filter(v => !(settings.voiceGender || {})[v.name]);
  const voice = other.includes(base) ? base : other[0] || base;
  const pitch = g === 'm' ? [0.7, 0.55, 0.85][n % 3] : [1.25, 1.5, 1.1][n % 3];
  return Object.assign({ pitch }, voice ? { voice } : {});
}
async function createStory(o) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  const stage = talkStage();
  const known = knownWordList(400);
  const city = settings.lang === 'it' ? 'Italy' : 'Britain';
  const sentence = { A0: 'very short, simple sentences (3–6 words), present tense, very common words', A1: 'short, simple sentences in the present tense, everyday words', A2: 'simple sentences; present, past (passato prossimo / simple past) and near future', B1: 'natural everyday sentences with common tenses and some idioms', B2: 'natural, fluent conversation with idioms and varied tenses' }[stage.id];
  const r = await callClaude(
    `You write short listening dialogues for a German-speaking learner of ${lang}. The dialogue is read aloud by text-to-speech with a different voice for each person, so it must work purely by listening.

Situation: ${o.situation}. Set it in ${city}.
People: exactly ${o.speakers} fictional characters with common ${settings.lang === 'it' ? 'Italian' : 'British'} first names; give each a gender (m/f) and mix genders where it fits.
Length: about ${o.lines} lines.${o.narrator ? ' Add a few short narrator lines (sp = -1) in the present tense to set the scene and connect moments; most lines are dialogue.' : ' Dialogue only, no narrator (no line with sp = -1).'}
Learner level: ${stage.id} (vocabulary-based estimate). Use ${sentence}.
Words the learner already knows (${known.length}) – for orientation only: ${known.length ? known.join(', ') : 'almost none'}.

${settings.teen ? TEEN_RULES + '\n\n' : ''}Most important rule: every line must be natural, idiomatic ${lang} exactly as native speakers would talk in this situation. Never write unnatural sentences just to use known words; keep it easy through short sentences and everyday phrasing instead. Give the scene a small story: a beginning, a little surprise or problem, and an ending. People react to each other, use typical everyday phrases, greetings and fillers.

Return: "title" in ${lang} (short); "speakers" in order of appearance; "lines" with "sp" = index into speakers (or -1 for the narrator), "t" = the spoken line only (no name prefix), "de" = natural German translation, "words" = the line split into its words in original order (punctuation attached) each with a literal word-for-word German gloss keeping the ${lang} word order (several German words joined with hyphens), always the meaning IN THIS LINE; ${wordCtxRule()} "note" = a short German explanation of an idiom, colloquial form or anything a learner would misunderstand, else an empty string.`,
    [{ role: 'user', content: 'Write the dialogue.' }], STORY_SCHEMA, 16000);
  const d = r.data;
  const n = d.speakers.length;
  const tx = {
    id: 'tx' + uid(), title: d.title, ts: Date.now(),
    story: { speakers: d.speakers, situation: o.label, stage: stage.id },
    lines: d.lines.filter(l => l.t && l.t.trim()).map(l => ({ id: 'l' + uid(), sp: Number.isInteger(l.sp) && l.sp < n ? Math.max(-1, l.sp) : -1, t: l.t.trim(), de: l.de || '', words: l.words || [], note: l.note || '' })),
  };
  state.texts = state.texts || [];
  state.texts.push(tx);
  persist();
  return { tx, cost: r.cost };
}
let storyBusy = false;
function listenStories(root) {
  state.texts = state.texts || [];
  const sits = settings.teen ? STORY_SITUATIONS_TEEN : STORY_SITUATIONS;
  const opts = Object.assign({ sit: 0, speakers: 2, len: 1, narrator: false, custom: '' }, load('sl.story', {}));
  if (opts.sit > sits.length) opts.sit = 0;
  const stories = state.texts.filter(x => x.story).slice().reverse();
  const nVoices = voicesFor(settings.lang).length;
  root.innerHTML = `
    <h1>🎧 Hören</h1>
    ${listenSeg('stories')}
    ${voiceNotice()}
    <div class="card">
      <b>Neuer Hör-Dialog</b>
      <p class="muted small">Claude schreibt eine Alltagsszene auf deinem Niveau (${talkStage().id}). Jede Person bekommt eine eigene Stimme. Mit Übersetzung und Wort-für-Wort-Hilfe.</p>
      ${talkCfg.key ? `
      <label>Situation</label>
      ${chips('st-sit', sits.concat([{ l: '✏️ Eigene' }]), opts.sit, x => x.l)}
      <input type="text" id="st-custom" placeholder="z. B. Streit um den letzten Parkplatz" value="${esc(opts.custom)}" ${opts.sit === sits.length ? '' : 'hidden'} style="margin-top:6px">
      <div class="row" style="margin-top:6px">
        <div class="grow"><label for="st-sp">Personen</label><select id="st-sp">${[2, 3, 4].map(n => `<option ${n === opts.speakers ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="grow"><label for="st-len">Länge</label><select id="st-len">${STORY_LEN.map((x, i) => `<option value="${i}" ${i === opts.len ? 'selected' : ''}>${x.l}</option>`).join('')}</select></div>
      </div>
      <label class="inline"><input type="checkbox" id="st-nar" ${opts.narrator ? 'checked' : ''}> Mit Erzähler</label>
      <button class="btn primary big" id="st-go" style="margin-top:12px" ${storyBusy ? 'disabled' : ''}>${storyBusy ? '🤖 Schreibe …' : '🎭 Dialog erstellen'}</button>
      <p class="muted small">Kostet einmalig grob 5–15 Cent (Schätzung), danach beliebig oft anhören.</p>`
      : `<p class="small">Dafür brauchst du einen Claude-Schlüssel: <a href="#talk/setup">Reden → ⚙️</a>.</p>`}
    </div>
    ${nVoices ? `<details class="card" id="st-voices" ${Object.keys(settings.voiceGender || {}).some(k => storyVoices().some(v => v.name === k)) ? '' : 'open'}>
      <summary><b>🗣️ Stimmen zuordnen</b> <span class="muted small">(${nVoices} auf diesem Gerät)</span></summary>
      <p class="muted small">Der Browser verrät nicht, ob eine Stimme männlich oder weiblich ist. Einmal anhören und zuordnen – dann sprechen Männer mit Männerstimme.${nVoices === 1 ? ' Nur eine Stimme: Die zweite Stimme wird über die Tonhöhe erzeugt. Weitere Stimmen ggf. in den Geräte-Einstellungen (Text-in-Sprache) installieren; Chrome auf Android zeigt oft trotzdem nur eine.' : ''}</p>
      <ul class="list">${storyVoices().map((v, i) => `<li><div class="grow"><div class="t small">${esc(v.name)}</div><div class="d">${esc(v.lang)}</div>
        <div class="chips" style="margin-top:4px"><button class="chip" data-vt="${i}">▶</button>${[['m', 'Mann'], ['f', 'Frau'], ['', '?']].map(([g, l]) => `<button class="chip ${((settings.voiceGender || {})[v.name] || '') === g ? 'on' : ''}" data-vg="${i}" data-g="${g}">${l}</button>`).join('')}</div></div></li>`).join('')}</ul>
    </details>` : ''}
    ${stories.map(x => `
      <a class="card step" href="#texts/${x.id}">
        <div class="num">🎭</div>
        <div class="grow"><b>${esc(x.title)}</b><div class="meta">${esc(x.story.situation)} · ${x.story.speakers.length} Personen · ${x.lines.length} Zeilen · ${esc(x.story.stage)}</div></div><div>›</div>
      </a>`).join('')}`;
  bindGo(root);
  const vlist = storyVoices();
  $$('[data-vt]', root).forEach(b => { b.onclick = () => speak(settings.lang === 'it' ? 'Ciao, come stai? Io sto bene.' : 'Hello, how are you? I\'m fine, thanks.', { voice: vlist[b.dataset.vt] }); });
  $$('[data-vg]', root).forEach(b => {
    b.onclick = () => {
      settings.voiceGender = settings.voiceGender || {};
      const name = vlist[b.dataset.vg].name;
      if (b.dataset.g) settings.voiceGender[name] = b.dataset.g; else delete settings.voiceGender[name];
      saveSettings();
      $$(`[data-vg="${b.dataset.vg}"]`, root).forEach(x => x.classList.toggle('on', x === b));
    };
  });
  if (!talkCfg.key) return;
  const store = () => save('sl.story', opts);
  $$('.chips[data-name="st-sit"] .chip', root).forEach(c => { c.onclick = () => { opts.sit = Number(c.dataset.i); store(); listenStories(root); }; });
  $('#st-custom', root).onchange = e => { opts.custom = e.target.value.trim(); store(); };
  $('#st-sp', root).onchange = e => { opts.speakers = Number(e.target.value); store(); };
  $('#st-len', root).onchange = e => { opts.len = Number(e.target.value); store(); };
  $('#st-nar', root).onchange = e => { opts.narrator = e.target.checked; store(); };
  $('#st-go', root).onclick = async () => {
    const custom = opts.sit === sits.length;
    if (custom) opts.custom = $('#st-custom', root).value.trim();
    if (custom && !opts.custom) { toast('Bitte Situation eingeben'); return; }
    store();
    storyBusy = true;
    listenStories(root);
    try {
      const { tx, cost } = await createStory({
        situation: custom ? opts.custom : sits[opts.sit].it,
        label: custom ? opts.custom : sits[opts.sit].l.replace(/^\S+\s/, ''),
        speakers: opts.speakers, lines: STORY_LEN[opts.len].k, narrator: opts.narrator,
      });
      storyBusy = false;
      toast(`Fertig (≈ $${cost.toFixed(2)})`);
      if (location.hash === '#listen/stories') location.hash = '#texts/' + tx.id;
    } catch (e) {
      storyBusy = false;
      toast(e.message);
      if (location.hash === '#listen/stories') listenStories(root);
    }
  };
}

// Ziel-Insel für Sätze aus einem Text: gewählte Insel oder Sammelinsel „Texte“ (txt-<lang>)
function textIsland(tx, create) {
  let isl = tx.island && state.islands.find(i => i.id === tx.island);
  const id = tx.islandId || 'txt-' + settings.lang;
  if (!isl) isl = state.islands.find(i => i.id === id);
  if (!isl && create) { isl = { id, title: tx.islandTitle || 'Texte', sentences: [], ts: Date.now() }; state.islands.push(isl); }
  return isl;
}
function sentenceKnown(t) { return allSentences().find(s => s.t === t); }
// Zeile als Satz in die Ziel-Insel; Wort-für-Wort-Übersetzung wird zur Wort-Hilfe (gloss)
function lineToIsland(tx, l) {
  const old = sentenceKnown(l.t);
  if (old) return old.id;
  const isl = textIsland(tx, true);
  const s = { id: 's:' + uid(), t: l.t, d: l.de, ts: Date.now() };
  if (l.words && l.words.length) s.gloss = l.words.map(w => ({ t: w.t, de: w.de }));
  isl.sentences.push(s);
  isl.ts = Date.now();
  return s.id;
}
// Text lernen wie die normale Abfrage: 4 Bewertungen, SM-2, kleine Runden.
// Dieselben Karten wie in Wörter → Abfragen / Satz-Abfrage (keine Doppelten); Gegenrichtung der Wörter = r:<Wort-ID> wie „Verstehen“.
const TEXT_NEW_W = 10, TEXT_NEW_S = 5; // neue Karten pro Runde
// tx: eigener Text oder chapterSrc() – braucht lines (mit words), title, ggf. back
// Kleine Wörter (der/die/das, ihn, von …) ändern sich ständig – sie kommen nicht als eigene Wortkarte, sondern über die Satz-Karten
const SMALL_WORDS = {
  it: 'il lo la l i gli le un uno una di a da in con su per tra fra del dello della dei degli delle al allo alla ai agli alle dal dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sullo sulla sui sugli sulle col dell all dall nell sull mi ti si ci vi li ne me te ce ve se e ed o od ma che',
  en: 'the a an of to in on at for with by from and or but it him her them me us i he she we they my your his its our their',
};
function isSmallWord(t) {
  const w = (t || '').toLowerCase().replace(/['’]$/, '');
  return (SMALL_WORDS[settings.lang] || '').split(' ').includes(w);
}
function textWordItems(tx) {
  const byT = new Map(allWords().map(w => [w.t.toLowerCase(), w]));
  return chapterWords({ sentences: tx.lines }).filter(x => !isSmallWord(x.t)).map(x => { const w = byT.get(x.t.toLowerCase()); return Object.assign(x, { id: w ? w.id : null }); });
}
function textStats(tx) {
  const key = settings.cardRev ? id => 'r:' + id : id => id;
  const st = (ids, total) => {
    const c = ids.map(id => state.srs[id]).filter(Boolean);
    return { total, train: c.length, sure: c.filter(x => x.iv >= 3).length, due: c.filter(x => x.due <= today()).length };
  };
  const words = textWordItems(tx);
  const sents = tx.lines.filter(l => l.de);
  return {
    w: st(words.filter(x => x.id).map(x => key(x.id)), words.length),
    s: st(sents.map(l => sentenceKnown(l.t)).filter(Boolean).map(s => s.id), sents.length),
  };
}
// Runde: fällige Karten des Texts (max. REVIEW_CAP) + wenige neue in Textreihenfolge
// Neue Karten, die heute noch gehen – dieselben Tageslimits wie in der normalen Abfrage
function textNewLeft(sents) {
  const l = dayLog();
  if (sents) return Math.max(0, settings.newSentences - l.newSent);
  if (settings.cardRev) return Math.max(0, HEAR_NEW - (l.newHear || 0));
  return Math.max(0, newWordTempo().n + (l.extraNew || 0) - l.newWords);
}
function textQueue(tx, sents) {
  const t = today();
  const room = textNewLeft(sents);
  if (sents) {
    const lines = tx.lines.filter(l => l.de);
    const ids = lines.map(l => (sentenceKnown(l.t) || {}).id);
    const due = ids.filter(id => id && state.srs[id] && state.srs[id].due <= t).slice(0, REVIEW_CAP);
    const fresh = lines.filter((l, k) => !(ids[k] && state.srs[ids[k]])).slice(0, Math.min(TEXT_NEW_S, room)).map(l => lineToIsland(tx, l));
    return withParts(mixNew(due, fresh));
  }
  const key = id => settings.cardRev ? 'r:' + id : id;
  const items = textWordItems(tx);
  addMeanings(items);
  const due = items.filter(x => x.id && state.srs[key(x.id)] && state.srs[key(x.id)].due <= t).map(x => key(x.id)).slice(0, REVIEW_CAP);
  const fresh = items.filter(x => !(x.id && state.srs[key(x.id)])).slice(0, Math.min(TEXT_NEW_W, room)).map(x => {
    if (!x.id) { x.id = 'u:' + uid(); state.words.push({ id: x.id, t: x.t, d: wordMeaning(x), ts: Date.now() }); }
    return key(x.id);
  });
  return mixNew(due, fresh);
}
// Gleiche Schreibung = eine Karte. Bedeutet das Wort in diesem Text etwas anderes (porta = Tür / bringt),
// kommt die neue Bedeutung dazu statt still verloren zu gehen (Rückmeldung 22.12.2026). Nur eigene Karten (u:), höchstens 3 Bedeutungen.
function addMeanings(items) {
  const norm = v => v.toLowerCase().replace(/\s+/g, ' ').trim();
  items.forEach(x => {
    if (!x.id || !x.id.startsWith('u:') || !x.de) return;
    const own = (state.words || []).find(w => w.id === x.id);
    if (!own) return;
    const m = splitMeaning(own.d, own.id);
    const parts = m.de.split(' / ').map(norm).filter(Boolean);
    const add = norm(x.de);
    if (!add || parts.length >= 3 || parts.some(q => q.includes(add) || add.includes(q))) return;
    own.d = joinMeaning(Object.assign(m, { de: m.de + ' / ' + x.de.trim() }));
    own.ts = Date.now();
  });
}
function joinMeaning(m) { return m.de + (m.ctx ? ` (${m.ctx})` : '') + (m.base ? ` · Grundform: ${m.base}` : ''); }
function textRound(root, tx, sents) {
  const back = tx.back || '#texts/' + tx.id;
  const rev = !sents && !!settings.cardRev;
  const lang = LANGS[settings.lang].name;
  const ids = textQueue(tx, sents);
  persist();
  root.innerHTML = `<a href="${back}" class="small">‹ ${esc(tx.title)}</a>
    <h1>${sents ? '🃏 Sätze' : '🃏 Wörter'} <span class="muted small">${rev ? `${lang} → Deutsch` : `Deutsch → ${lang}`}</span></h1>
    <div id="pane"></div>`;
  const l = dayLog();
  // Wort → Stelle im Text: Satz + Bedeutung dort (die Wortliste kennt keinen Zusammenhang)
  const ctxOf = new Map(sents ? [] : textWordItems(tx).filter(x => x.id).map(x => [x.id, x]));
  recallSession($('#pane', root), ids, {
    ctx: sents ? null : id => {
      const x = ctxOf.get(rev ? id.slice(2) : id);
      const line = x && tx.lines[x.s];
      if (!line) return null;
      return {
        front: rev ? markWord(line.t, x.t) : esc(line.de),
        // „Im Text“ nur, wenn die Wortkarte etwas anderes sagt (z. B. Grundwortliste: suono = Klang)
        back: `${(wordById(x.id) || {}).d === wordMeaning(x) ? '' : `<div class="small"><b>Im Text:</b> ${esc(splitMeaning(wordMeaning(x)).de)}</div>${meaningExtra(splitMeaning(wordMeaning(x)))}`}<div class="small muted">${markWord(line.t, x.t)}<br>${esc(line.de)}</div>`,
      };
    },
    big: sents ? 'sentence' : 'target',
    bite: settings.bite,
    quitHref: back,
    pathCh: tx.book && tx.ch ? { book: tx.book, ch: tx.ch } : null,
    introNew: true,
    later: postpone,
    rev,
    typing: true,
    wordHelp: sents,
    split: sents,
    emptyText: textNewLeft(sents) ? 'Aus diesem Text ist gerade nichts fällig. Die Karten kommen wieder, wenn sie dran sind.' : `Nichts fällig, und dein Tageslimit für neue ${sents ? 'Sätze' : 'Wörter'} ist erreicht – morgen geht's weiter.`,
    get: id => {
      const wid = rev ? id.slice(2) : id;
      const x = sents ? findSentence(id) : wordById(wid);
      return x && { t: x.t, d: x.d, isNew: !state.srs[id], note: state.notes[wid] };
    },
    gloss: sents ? id => { const s = findSentence(id); return s && s.gloss && s.gloss.length ? s.gloss : null; } : null,
    check: sents ? checkSentenceUI : rev ? null : checkWordUI,
    correct: sents ? null : (id, done) => correctWord(rev ? id.slice(2) : id, done),
    noteId: id => rev ? id.slice(2) : id,
    // neue Sätze zählt grade() selbst
    onRate: (id, r, isNew) => { if (isNew && !sents) { if (rev) l.newHear = (l.newHear || 0) + 1; else l.newWords++; } },
    doneExtra: () => {
      const st = textStats(tx)[sents ? 's' : 'w'];
      const open = st.total - st.train;
      const room = textNewLeft(sents);
      const more = Math.min(open, room, sents ? TEXT_NEW_S : TEXT_NEW_W);
      return `<div class="card"><p class="small">${st.total} ${sents ? 'Sätze' : 'Wörter'} · ${st.train} im Training · ${st.sure} sitzen · ${open} noch neu</p>
        <p class="muted small">Fällige Karten kommen von selbst wieder – hier und in der normalen ${sents ? 'Satz-Abfrage' : 'Wort-Abfrage'}.</p></div>
        ${open && !room ? `<p class="small">Tageslimit für neue ${sents ? 'Sätze' : 'Wörter'} erreicht – morgen geht's weiter. Mehr auf einmal führt in ein paar Tagen zu einem Stau.</p>${!sents && !rev ? '<button class="btn small" id="tr-extra">Heute trotzdem 10 mehr</button>' : ''}` : ''}
        <div class="row">${more ? `<button class="btn grow" id="tr-more">Noch eine Runde (${more} neue)</button>` : ''}<a class="btn primary grow" href="${back}">${tx.back ? 'Zum Kapitel' : 'Zum Text'}</a></div>`;
    },
    onDone: pane => {
      const b = $('#tr-more', pane);
      if (b) b.onclick = () => textRound(root, tx, sents);
      const x = $('#tr-extra', pane);
      if (x) x.onclick = () => { l.extraNew = (l.extraNew || 0) + 10; persist(); textRound(root, tx, sents); };
    },
  });
}

let textPlayToken = null;
let textBusy = null; // ID des Texts, der gerade geordnet/übersetzt wird
function textDetail(root, tx) {
  const done = tx.lines.every(l => l.de);
  const inIsland = t => !!sentenceKnown(t);
  const target = textIsland(tx);
  const withDe = tx.lines.filter(l => l.de);
  const openS = withDe.filter(l => !inIsland(l.t)).length;
  const rev = !!settings.cardRev;
  const st = withDe.length && !tx.story ? textStats(tx) : null;
  const lang = LANGS[settings.lang].name;
  const statLine = (x, what) => `${x.total} ${what} · ${x.train} im Training · <b>${x.sure}</b> sitzen${x.due ? ` · <b>${x.due} fällig</b>` : ''}`;
  root.innerHTML = `
    <a href="${tx.story ? '#listen/stories' : '#texts'}" class="small">‹ ${tx.story ? 'Alle Dialoge' : 'Alle Texte'}</a>
    <input type="text" id="tx-name" value="${esc(tx.title)}" style="font-size:20px;font-weight:700;margin:8px 0 12px">
    ${textBusy === tx.id ? `<div class="card"><p class="typing" id="tx-status">🤖 Ordne in ganze Sätze und übersetze …</p></div>` : done ? '' : `<div class="card"><p class="small">${tx.lines.filter(l => !l.de).length} Sätze ohne Übersetzung.</p>
      ${talkCfg.key ? '<button class="btn primary" id="tx-tr">🌐 Übersetzen</button>' : '<p class="muted small">Ohne Claude-Schlüssel wird nur an Punkt/Fragezeichen geteilt und nicht übersetzt. Schlüssel unter <a href="#talk/setup">Reden → ⚙️</a>.</p>'}</div>`}
    ${tx.story ? `<p class="muted small">🎭 ${tx.story.speakers.map(x => esc(x.name)).join(', ')} · ${esc(tx.story.situation)} · Niveau ${esc(tx.story.stage)}</p>` : ''}
    ${talkCfg.key && textBusy !== tx.id && !tx.story ? '<button class="btn small" id="tx-reseg" style="margin-bottom:8px">🔄 Neu in Sätze ordnen & übersetzen</button>' : ''}
    ${tx.original ? '<button class="btn small" id="tx-orig" style="margin-bottom:8px">↩ Ursprüngliche Zeilen wiederherstellen</button>' : ''}
    ${withDe.length && !tx.story ? '<button class="btn small primary" id="tx-golearn" style="margin-bottom:8px">🃏 Lernen ↓</button>' : ''}
    <div class="row" style="margin-bottom:8px">
      <button class="btn grow" id="tx-play">▶ Alles vorlesen</button>
      <label class="inline small" style="margin:0"><input type="checkbox" id="tx-show" ${tx.showDe ? 'checked' : ''}> Deutsch zeigen</label>
      <label class="inline small" style="margin:0"><input type="checkbox" id="tx-loop" ${tx.loop ? 'checked' : ''}> 🔁 Schleife</label>
      ${tx.story ? `<label class="inline small" style="margin:0"><input type="checkbox" id="tx-hide" ${tx.hideT ? 'checked' : ''}> Text verbergen</label>` : ''}
    </div>
    ${sentRepSelect('tx-rep')}
    <ul class="list card ${tx.story && tx.hideT ? 'tx-hidden' : ''}" id="tx-list">
      ${tx.lines.map((l, i) => `
        <li data-i="${i}">
          <div class="grow">
            ${tx.story && l.sp >= 0 && tx.story.speakers[l.sp] ? `<div class="muted small">${esc(tx.story.speakers[l.sp].name)}</div>` : ''}
            <div class="t">${esc(l.t)}</div>
            <div class="tx-de" ${tx.showDe ? '' : 'hidden'}>
              ${l.de ? `<div class="d">${esc(l.de)}</div>` : ''}
              ${l.words && l.words.length ? glossRow(l.words.map(w => ({ t: w.t, de: w.de })), false) : ''}
              ${l.note ? `<div class="d" style="margin-top:4px">💬 ${esc(l.note)}</div>` : ''}
              ${(l.words || []).filter(w => w.ctx || w.base).map(w => `<div class="small muted">💡 <b>${esc(w.t.replace(/[.,!?;:«»"“”()…]+/g, ''))}</b>: ${esc(w.ctx)}${w.base ? `${w.ctx ? ' · ' : ''}Grundform ${esc(w.base)}` : ''}</div>`).join('')}
              ${l.words && l.words.length ? `<details style="margin-top:6px"><summary class="small">＋ Wörter übernehmen</summary><div class="tools" style="margin-top:6px">${l.words.map((w, j) => `<button class="btn small" data-tw="${i}-${j}">＋ ${esc(w.t.replace(/[.,!?;:«»"“”()…]+/g, ''))}</button>`).join('')}</div></details>` : ''}
            </div>
          </div>
          <div class="stack" style="flex:none">
            <button class="btn small" data-tp="${i}">🔊</button>
            <button class="btn small" data-td="${i}">DE</button>
            ${l.de ? `<button class="btn small" data-ta="${i}" ${inIsland(l.t) ? 'disabled' : ''} title="In die Wiederholung">➕</button>` : ''}
          </div>
        </li>`).join('')}
    </ul>
    ${withDe.length && !tx.story ? `<div class="card" id="tx-learn">
      <b>🃏 Diesen Text lernen</b>
      <p class="muted small">Wie die normale Abfrage: ehrlich bewerten (Nochmal / Schwer / Gut / Leicht). Pro Runde nur ${TEXT_NEW_W} neue Wörter bzw. ${TEXT_NEW_S} neue Sätze plus alles, was fällig ist. Kleine Wörter (der, die, ihn, von …) kommen nicht als Wortkarte, die lernst du in den Satz-Karten. Die Karten kommen danach auch in Wörter → Abfragen und in der Satz-Abfrage.</p>
      <b class="small">Wörter</b>
      <div class="chips" style="margin:4px 0">
        <button class="chip ${rev ? '' : 'on'}" data-dir="0">Deutsch → ${lang}</button>
        <button class="chip ${rev ? 'on' : ''}" data-dir="1">${lang} → Deutsch</button>
      </div>
      <p class="small">${statLine(st.w, 'Wörter')}</p>
      ${st.w.total ? `<a class="btn primary" href="#texts/${tx.id}~cards" style="margin-bottom:10px">Wörter-Runde starten</a>` : ''}
      <div><b class="small">Sätze</b> <span class="muted small">(Deutsch → ${lang}, wie die Satz-Abfrage)</span></div>
      <p class="small">${statLine(st.s, 'Sätze')}</p>
      <a class="btn primary" href="#texts/${tx.id}~sents" style="margin-bottom:10px">Sätze-Runde starten</a>
      <label for="tx-isl">Sätze kommen in die Insel</label>
      <select id="tx-isl">
        <option value="">Texte (Sammelinsel)</option>
        ${state.islands.filter(i => !i.id.startsWith('txt-')).map(i => `<option value="${esc(i.id)}" ${target && target.id === i.id ? 'selected' : ''}>${esc(i.title)}</option>`).join('')}
        <option value="new">＋ Neue Insel „${esc(tx.title)}“</option>
      </select>
      <button class="btn" id="tx-all" style="margin-top:8px;width:100%" ${openS ? '' : 'disabled'}>${openS ? `➕ Alle ${openS} Sätze in die Insel` : '✓ Alle Sätze sind in deinen Inseln'}</button>
    </div>` : ''}
    <button class="btn danger" id="tx-del" style="width:100%">Text löschen</button>`;
  $('#tx-name', root).onchange = e => { tx.title = e.target.value.trim() || tx.title; tx.ts = Date.now(); persist(); };
  const rerender = () => { if (location.hash === '#texts/' + tx.id) textDetail(root, tx); };
  // Ordnen + Übersetzen in einem Rutsch (automatisch nach dem Speichern oder per „Neu ordnen“)
  const runAuto = async () => {
    textBusy = tx.id;
    rerender();
    try {
      await segmentText(tx);
      rerender();
      await translateText(tx, (k, n) => { const el = $('#tx-status'); if (el) el.textContent = `🤖 Übersetze … (${k}/${n})`; });
      toast('In Sätze geordnet und übersetzt');
    } catch (e) { toast(e.message); }
    textBusy = null;
    rerender();
  };
  if (tx.autoSeg && textBusy !== tx.id) {
    delete tx.autoSeg;
    persist();
    if (talkCfg.key) { runAuto(); return; }
    localSegment(tx);
    rerender();
    return;
  }
  if ($('#tx-reseg', root)) {
    $('#tx-reseg', root).onclick = () => {
      if (tx.lines.some(l => l.de) && !confirm('Neu ordnen? Die bisherigen Übersetzungen werden ersetzt (kostet einmalig ein paar Cent).')) return;
      runAuto();
    };
  }
  if ($('#tx-orig', root)) {
    $('#tx-orig', root).onclick = () => {
      if (!confirm('Ursprüngliche Zeilen wiederherstellen? Übersetzungen gehen dabei verloren.')) return;
      tx.lines = tx.original.map(t => ({ id: 'l' + uid(), t, de: '', words: [], note: '' }));
      delete tx.original;
      tx.grouped = false;
      tx.ts = Date.now();
      persist();
      rerender();
    };
  }
  if ($('#tx-tr', root)) {
    $('#tx-tr', root).onclick = async () => {
      const b = $('#tx-tr', root);
      b.disabled = true;
      try {
        await translateText(tx, (k, n) => { b.textContent = `Übersetze … (${k}/${n})`; });
        toast('Übersetzt');
      } catch (e) { toast(e.message); }
      if (location.hash === '#texts/' + tx.id) textDetail(root, tx);
    };
  }
  $('#tx-show', root).onchange = e => { tx.showDe = e.target.checked; persist(); $$('.tx-de', root).forEach(x => { x.hidden = !tx.showDe; }); };
  $$('[data-td]', root).forEach(b => { b.onclick = () => { const el = $(`li[data-i="${b.dataset.td}"] .tx-de`, root); el.hidden = !el.hidden; }; });
  // Vorlesen stoppen (ganzer Text oder einzelner Satz) und Knöpfe zurücksetzen
  const stopPlay = () => {
    if (textPlayToken) textPlayToken.stop = true;
    textPlayToken = null;
    stopSpeech();
    listening = false;
    $('#tx-play', root).textContent = '▶ Alles vorlesen';
    $$('[data-tp]', root).forEach(x => { x.textContent = '🔊'; });
    $$('#tx-list li', root).forEach(x => x.classList.remove('now'));
  };
  $('#tx-rep', root).onchange = e => { settings.sentRep = Number(e.target.value); saveSettings(); };
  $$('[data-tp]', root).forEach(b => {
    b.onclick = async () => {
      const i = Number(b.dataset.tp);
      const same = textPlayToken && textPlayToken.line === i;
      stopPlay();
      if (same) return;
      const token = { stop: false, line: i };
      textPlayToken = token;
      listening = true;
      b.textContent = '■';
      $(`#tx-list li[data-i="${i}"]`, root).classList.add('now');
      await repeatSentence(tx.lines[i].t, storyVoice(tx, tx.lines[i].sp), token);
      if (textPlayToken === token) stopPlay();
    };
  });
  $('#tx-loop', root).onchange = e => { tx.loop = e.target.checked; persist(); };
  if ($('#tx-hide', root)) $('#tx-hide', root).onchange = e => { tx.hideT = e.target.checked; persist(); $('#tx-list', root).classList.toggle('tx-hidden', tx.hideT); };
  $$('[data-ta]', root).forEach(b => {
    b.onclick = () => {
      lineToIsland(tx, tx.lines[b.dataset.ta]);
      persist();
      b.disabled = true;
      toast(`In Insel „${textIsland(tx).title}“ – kommt in Satz-Abfrage & Shadowing`);
    };
  });
  if ($('#tx-golearn', root)) $('#tx-golearn', root).onclick = () => $('#tx-learn', root).scrollIntoView({ behavior: 'smooth' });
  $$('[data-dir]', root).forEach(c => { c.onclick = () => { settings.cardRev = c.dataset.dir === '1'; saveSettings(); rerender(); }; });
  if ($('#tx-isl', root)) {
    $('#tx-isl', root).onchange = e => {
      const v = e.target.value;
      if (v === 'new') {
        const n = { id: uid(), title: tx.title, sentences: [], ts: Date.now() };
        state.islands.push(n);
        tx.island = n.id;
      } else if (v) tx.island = v;
      else delete tx.island;
      tx.ts = Date.now();
      persist();
      rerender();
    };
    $('#tx-all', root).onclick = () => {
      const n = withDe.filter(l => !inIsland(l.t)).length;
      withDe.forEach(l => lineToIsland(tx, l));
      persist();
      toast(`${n} Sätze in Insel „${textIsland(tx).title}“ – kommen in die Satz-Abfrage`);
      rerender();
    };
  }
  $$('[data-tw]', root).forEach(b => {
    b.onclick = () => {
      const [i, j] = b.dataset.tw.split('-').map(Number);
      const w = tx.lines[i].words[j];
      const t = w.t.replace(/[.,!?;:«»"“”()…]+/g, '').trim();
      const d = wordMeaning(Object.assign({}, w, { de: w.de.replace(/[.,!?;:]+$/g, '') }));
      if (!t) return;
      if (allWords().some(x => x.t.toLowerCase() === t.toLowerCase())) { toast('Wort gibt es schon'); return; }
      state.words.push({ id: 'u:' + uid(), t, d, ts: Date.now() });
      persist();
      b.disabled = true;
      toast(`„${t}“ zu deinen Wörtern – Bedeutung ggf. mit ✎ anpassen`);
    };
  });
  // Mitlesen: alle Zeilen nacheinander vorlesen, aktuelle Zeile markieren
  $('#tx-play', root).onclick = async () => {
    const btn = $('#tx-play', root);
    const wasAll = textPlayToken && textPlayToken.line === undefined;
    stopPlay();
    if (wasAll) return;
    const token = { stop: false };
    textPlayToken = token;
    listening = true;
    btn.textContent = '■ Stopp';
    do {
      for (let i = 0; i < tx.lines.length && !token.stop; i++) {
        $$('#tx-list li', root).forEach(x => x.classList.toggle('now', Number(x.dataset.i) === i));
        const li = $(`#tx-list li[data-i="${i}"]`, root);
        if (li) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        await speakP(tx.lines[i].t, storyVoice(tx, tx.lines[i].sp));
        if (!token.stop) await wait(700);
      }
      if (tx.loop && !token.stop) await wait(2500); // kurze Pause vor der nächsten Runde
    } while (tx.loop && !token.stop);
    if (textPlayToken === token) stopPlay();
  };
  $('#tx-del', root).onclick = () => {
    if (!confirm(`Text „${tx.title}“ löschen?`)) return;
    state.texts = state.texts.filter(x => x !== tx);
    markDeleted(tx.id);
    persist();
    location.hash = '#texts';
  };
}

// ---------- Orte-Karte: Inseln als Kacheln mit Bild, echtem Ort und Fortschritt ----------
// Idee: Sätze an echte Orte im eigenen Alltag binden (wie ein Gedächtnispalast) – „📍 Ich bin hier“ holt sie vor Ort hervor.
const PLACE_ICONS = [
  [/caf|restaur|bar\b|essen|kneipe/i, '☕'], [/unterwegs|reise|bahn|zug|verkehr|auto/i, '🚆'], [/über mich/i, '🙋'],
  [/smalltalk|gespräch|kennenlernen/i, '💬'], [/arbeit|job|büro|kolleg/i, '💼'], [/famil/i, '👨‍👩‍👧'],
  [/einkauf|markt|laden|shop/i, '🛒'], [/arzt|gesund|apothe|kranken/i, '🩺'], [/wohnung|zuhause|haus|küche/i, '🏠'],
  [/hobby|freizeit|sport|fitness|training/i, '⚽'], [/schule|uni/i, '🏫'], [/freund/i, '🧑‍🤝‍🧑'], [/hotel|urlaub/i, '🏨'],
  [/wetter/i, '🌦️'], [/telefon|handy/i, '📞'], [/meinung/i, '🗣️'], [/wochenende/i, '🛋️'],
];
function islandIcon(isl) {
  if (isl.icon) return isl.icon;
  if (isl.id.startsWith('txt-')) return '📄';
  if (isl.id.startsWith('read-')) return '📖';
  if (isl.id.startsWith('ex-')) return '✏️';
  const hit = PLACE_ICONS.find(([re]) => re.test(isl.title));
  return hit ? hit[1] : '🏝️';
}
// Sitzt = 2× Gut/Leicht an verschiedenen Tagen (wie bei „Schwierige Sätze“) oder ≥ 3 Wochen Abstand
function sentenceSits(c) { return !!c && (c.iv >= 21 || goodStreak(c) >= SENT_KNOWN); }
function islandProgress(isl) {
  const ss = isl.sentences.filter(s => !s.partOf);
  const cs = ss.map(s => state.srs[s.id]);
  return { n: ss.length, train: cs.filter(Boolean).length, sits: cs.filter(sentenceSits).length };
}
views.islands = function (root, id) {
  const isl = id && state.islands.find(i => i.id === id);
  if (isl) { islandDetail(root, isl); return; }
  root.innerHTML = `
    ${islandsSeg('islands')}
    <p class="muted small">Deine Orte: 10–20 Sätze pro Situation, die du im echten Leben sagst. Trag bei jeder Insel ein, <b>wo</b> du das brauchst (z. B. „Bar an der Ecke“) – und tipp dort auf <b>📍 Ich bin hier</b>.</p>
    <div class="places">
      ${state.islands.map(i => { const pr = islandProgress(i); return `
        <div class="place">
          <a href="#islands/${i.id}" class="place-main">
            <div class="place-icon" aria-hidden="true">${islandIcon(i)}</div>
            <b>${esc(i.title)}</b>
            ${i.where ? `<span class="meta">📍 ${esc(i.where)}</span>` : ''}
            <div class="progress thin"><div style="width:${pr.n ? Math.round(pr.sits / pr.n * 100) : 0}%"></div></div>
            <span class="meta">${pr.sits} von ${pr.n} sitzen</span>
          </a>
          ${pr.n ? `<a class="btn small" href="#here/${i.id}">📍 Ich bin hier</a>` : ''}
        </div>`; }).join('')}
    </div>
    <div class="card">
      <b>Neue Insel</b>
      <p class="muted small">Ideen: Arbeit, Fitnessstudio, Familie, Wohnung, Wochenende, Arztbesuch, Einkaufen, Meinungen.</p>
      <div class="row"><input type="text" id="i-title" class="grow" placeholder="Thema"><button class="btn primary" id="i-add">Anlegen</button></div>
    </div>`;
  bindGo(root);
  $('#i-add', root).onclick = () => {
    const title = $('#i-title', root).value.trim();
    if (!title) return;
    const n = { id: uid(), title, sentences: [], ts: Date.now() };
    state.islands.push(n);
    persist();
    location.hash = '#islands/' + n.id;
  };
};

// „📍 Ich bin hier“: ein paar Sätze dieses Ortes jetzt sagen (laut oder im Kopf). Ohne Bewertung – die bleibt in der Satz-Abfrage.
const HERE_COUNT = 5;
views.here = function (root, id) {
  const isl = state.islands.find(i => i.id === id);
  if (!isl) { location.hash = '#islands'; return; }
  const ss = isl.sentences.filter(s => !s.partOf);
  // Was schon im Training ist, zuerst (das soll raus in den Alltag), davon die wackligen; Rest zufällig
  const trained = shuffle(ss.filter(s => state.srs[s.id])).sort((a, b) => sentenceSits(state.srs[a.id]) - sentenceSits(state.srs[b.id]));
  const list = trained.concat(shuffle(ss.filter(s => !state.srs[s.id]))).slice(0, HERE_COUNT);
  root.innerHTML = `
    <a href="#islands/${isl.id}" class="small">‹ ${esc(isl.title)}</a>
    <h1>${islandIcon(isl)} ${esc(isl.where || isl.title)}</h1>
    <p class="muted small">Du bist gerade hier: Sag diese Sätze jetzt – laut oder im Kopf. Erst selbst versuchen, dann antippen.</p>
    <div class="stack">
      ${list.map((s, k) => `<button class="card here-item" data-k="${k}"><div class="native">${esc(s.d)}</div><div class="sentence" hidden>${esc(numText(s.t))}</div></button>`).join('')}
    </div>
    <button class="btn primary big" id="here-done" style="width:100%;margin-top:12px">✅ Gesagt</button>
    <p class="muted small">Zählt als Tagesauftrag, wenn der heute „📍 Ich bin hier“ heißt.</p>`;
  $$('.here-item', root).forEach(b => {
    b.onclick = () => { const t = $('.sentence', b); t.hidden = false; speak(list[Number(b.dataset.k)].t); };
  });
  $('#here-done', root).onclick = () => {
    const l = dayLog();
    l.here = (l.here || 0) + 1;
    addXP(list.length);
    missionCheck('here');
    persist();
    toast('Stark – genau so kommt es raus in den Alltag.');
    location.hash = '#home';
  };
};

function islandDetail(root, isl) {
  const code = LANGS[settings.lang].name;
  root.innerHTML = `
    <a href="#islands" class="small">‹ Alle Inseln</a>
    <div class="row" style="margin:8px 0 4px"><button class="btn place-icon-btn" id="i-icon" title="Bild ändern">${islandIcon(isl)}</button><input type="text" id="i-name" class="grow" value="${esc(isl.title)}" style="font-size:20px;font-weight:700"></div>
    <label for="i-where">📍 Wo brauchst du das im echten Leben?</label>
    <div class="row" style="margin-bottom:12px"><input type="text" id="i-where" class="grow" value="${esc(isl.where || '')}" placeholder="z. B. Bar an der Ecke, im Auto, Fitnessstudio">${isl.sentences.length ? `<a class="btn" href="#here/${isl.id}">📍 Ich bin hier</a>` : ''}</div>
    ${isl.id.startsWith('txt-') ? '<p class="muted small">Sätze aus deinen eigenen Texten. Einen ganzen Text einfügen und übersetzen lassen: <a href="#texts">📄 Texte</a>.</p>' : ''}
    <div class="card">
      <b>Satz hinzufügen</b>
      <label for="s-d">Deutsch – was willst du sagen?</label><input type="text" id="s-d">
      <label for="s-t">${code}</label><input type="text" id="s-t" autocapitalize="sentences">
      <p class="muted small">Übersetzung selbst schreiben oder aus DeepL/Google kopieren – bei Unsicherheit von einer Muttersprachlerin prüfen lassen.</p>
      <button class="btn primary" id="s-add">Hinzufügen</button>
    </div>
    <ul class="list card">
      ${isl.sentences.map(s => `
        <li><button class="btn small" data-play="${s.id}">🔊</button>
          <div class="grow"><div class="t">${s.partOf ? '<span class="muted">↳ </span>' : ''}${esc(s.t)}</div><div class="d">${esc(s.d)}</div>${photoEditor(s.id)}</div>
          ${talkCfg.key && canSplit(s.id) ? `<button class="btn small" data-split="${s.id}" title="In Teile zerlegen (≈ 1–3 Cent)">✂️</button>` : ''}
          ${varLink(s.id, true)}
          <button class="btn small" data-edit="${s.id}">✎</button>
          <button class="btn small danger" data-del="${s.id}">✕</button></li>`).join('') || '<li class="muted">Noch keine Sätze.</li>'}
    </ul>
    <details class="card">
      <summary><b>Mehrere Sätze einfügen</b></summary>
      <p class="muted small">Eine Zeile pro Satz: <code>${code} | Deutsch</code>. Ganzen Text ohne Übersetzung? → <a href="#texts">📄 Texte</a> übersetzt ihn und legt die Sätze hier ab.</p>
      <textarea id="s-bulk"></textarea>
      <button class="btn" id="s-import" style="margin-top:8px">Einfügen</button>
    </details>
    <button class="btn danger" id="i-del" style="width:100%">Insel löschen</button>`;
  const find = id => isl.sentences.find(s => s.id === id);
  bindPhotoEditors(root);
  $('#i-name', root).onchange = e => { isl.title = e.target.value.trim() || isl.title; isl.ts = Date.now(); persist(); };
  $('#i-where', root).onchange = e => { isl.where = e.target.value.trim(); isl.ts = Date.now(); persist(); };
  $('#i-icon', root).onclick = () => {
    const v = prompt('Ein Emoji für diesen Ort (z. B. ☕ 🏋️ 🚗 🛒):', islandIcon(isl));
    if (v === null) return;
    isl.icon = v.trim().slice(0, 8); // leer = automatisch nach dem Titel
    isl.ts = Date.now();
    persist();
    islandDetail(root, isl);
  };
  $('#s-add', root).onclick = () => {
    const d = $('#s-d', root).value.trim(), t = $('#s-t', root).value.trim();
    if (!d || !t) { toast('Beide Felder ausfüllen'); return; }
    isl.sentences.push({ id: 's:' + uid(), t, d, ts: Date.now() });
    persist();
    islandDetail(root, isl);
    $('#s-d', root).focus();
  };
  $('#s-import', root).onclick = () => {
    const pairs = parseLines($('#s-bulk', root).value);
    pairs.forEach(([t, d]) => isl.sentences.push({ id: 's:' + uid(), t, d, ts: Date.now() }));
    persist();
    toast(`${pairs.length} Sätze eingefügt`);
    islandDetail(root, isl);
  };
  $$('[data-play]', root).forEach(b => { b.onclick = () => speak(find(b.dataset.play).t); });
  $$('[data-split]', root).forEach(b => { b.onclick = async () => { if (await splitSentenceUI(b.dataset.split, b)) islandDetail(root, isl); }; });
  $$('[data-edit]', root).forEach(b => {
    b.onclick = () => {
      const s = find(b.dataset.edit);
      const t = prompt(code + ':', s.t);
      if (t === null) return;
      const d = prompt('Deutsch:', s.d);
      if (d === null) return;
      if (t.trim() && t.trim() !== s.t) delete s.gloss; // Wort-für-Wort-Hilfe passt nicht mehr
      if (t.trim()) s.t = t.trim();
      if (d.trim()) s.d = d.trim();
      s.ts = Date.now();
      persist();
      islandDetail(root, isl);
    };
  });
  $$('[data-del]', root).forEach(b => {
    b.onclick = () => {
      isl.sentences = isl.sentences.filter(s => s.id !== b.dataset.del);
      delete state.srs[b.dataset.del];
      markDeleted(b.dataset.del);
      photoDB.del(photoKey(b.dataset.del)).catch(() => {});
      persist();
      islandDetail(root, isl);
    };
  });
  $('#i-del', root).onclick = () => {
    if (!confirm(`Insel „${isl.title}“ mit ${isl.sentences.length} Sätzen löschen?`)) return;
    isl.sentences.forEach(s => { delete state.srs[s.id]; markDeleted(s.id); });
    markDeleted(isl.id);
    state.islands = state.islands.filter(i => i !== isl);
    persist();
    location.hash = '#islands';
  };
}

// ---------- Niveau & Einstufungstest ----------
// Häufigkeitsstufen der mitgelieferten Wortliste (sortiert: Grundwörter, dann nach Häufigkeit)
const BANDS = [[0, 100], [100, 250], [250, 500], [500, 800], [800, 1150], [1150, 1500]];
const PER_BAND = 6;

views.level = function (root, arg) {
  if (arg === 'test') { levelTest(root); return; }
  const li = levelInfo();
  const lv = state.level;
  const acc = li.acc;
  root.innerHTML = `
    <h1>📈 Dein Niveau</h1>
    <div class="card">
      <div class="row between"><b style="font-size:22px">${li.stage.id}</b><span class="muted small">${li.words} sichere Wörter</span></div>
      <p>${li.stage.text}</p>
      ${li.next ? `<div class="progress"><div style="width:${Math.round(li.progress * 100)}%"></div></div>
        <p class="muted small">Noch ${li.next.min - li.words} sichere Wörter bis ${li.next.id}.</p>` : ''}
      <p class="muted small">Grobe Einschätzung nur über den Wortschatz – kein offizielles Sprachniveau. „Sicher“ = mehrmals richtig abgerufen oder im Test bestätigt.</p>
    </div>
    <div class="card">
      <b>Trefferquote (7 Tage)</b>
      <p>${acc.total ? `${Math.round(acc.rate * 100)} % richtig bei ${acc.total} Wortabfragen` : 'Noch keine Abfragen.'}</p>
      <label class="inline"><input type="checkbox" id="lv-auto" ${settings.autoTempo ? 'checked' : ''}> Tempo automatisch anpassen</label>
      <p class="muted small">Heute: ${newWordTempo().n} neue Wörter${newWordTempo().reason ? ' – ' + esc(newWordTempo().reason) : ''}. Unter 75 % Treffern wird es weniger, über 90 % mehr.</p>
    </div>
    <div class="card">
      <b>Einstufungstest</b>
      ${lv ? `<p class="small">Zuletzt am ${new Date(lv.ts).toLocaleDateString('de-DE')}: ca. <b>${lv.estimate}</b> Wörter der Liste bekannt.</p>
        ${lv.bands.map((b, i) => `<div class="band"><span>Stufe ${i + 1}</span><div class="progress"><div style="width:${b === null ? 0 : Math.round(b * 100)}%"></div></div><span>${b === null ? '–' : Math.round(b * 100) + '%'}</span></div>`).join('')}` :
        '<p class="muted small">Etwa 5 Minuten. Du bekommst deutsche Wörter aus immer selteneren Häufigkeitsstufen, sagst sie auf ' + LANGS[settings.lang].name + ' und bewertest dich ehrlich. Stufen, die du sicher kannst, werden als bekannt übernommen und nur noch gelegentlich geprüft.</p>'}
      <a class="btn primary" href="#level/test" style="display:inline-block;margin-top:8px">${lv ? 'Test wiederholen' : 'Test starten'}</a>
    </div>
    <div class="card">
      <b>Gespräche</b>
      <p class="small">Der Gesprächspartner spricht auf Stufe <b>${STAGES[Math.max(0, Math.min(STAGES.length - 1, li.idx + (state.talkAdjust || 0)))].id}</b>${state.talkAdjust ? ` (angepasst: ${state.talkAdjust > 0 ? '+' : ''}${state.talkAdjust})` : ''}.</p>
      <div class="row"><button class="btn grow" id="lv-easier">Einfacher</button><button class="btn grow" id="lv-harder">Schwieriger</button></div>
    </div>`;
  $('#lv-auto', root).onchange = e => { settings.autoTempo = e.target.checked; saveSettings(); route(); };
  const adj = d => {
    state.talkAdjust = Math.max(-2, Math.min(2, (state.talkAdjust || 0) + d));
    state.talkAdjustTs = Date.now();
    persist();
    route();
  };
  $('#lv-easier', root).onclick = () => adj(-1);
  $('#lv-harder', root).onclick = () => adj(1);
};

function levelTest(root) {
  const words = starterWords(settings.lang);
  const bands = BANDS.map(([a, b]) => words.slice(a, Math.min(b, words.length))).filter(b => b.length);
  const results = bands.map(() => null);
  let bi = 0, qi = 0, known = 0, sample = [];
  const newSample = () => {
    const pool = bands[bi].slice();
    sample = [];
    while (sample.length < PER_BAND && pool.length) sample.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  };
  newSample();
  function show() {
    const w = sample[qi];
    root.innerHTML = `
      <h1>📈 Einstufungstest</h1>
      <div class="row between muted small"><span>Stufe ${bi + 1} von ${bands.length}</span><span>Wort ${qi + 1}/${sample.length}</span></div>
      <div class="progress" style="margin:6px 0 12px"><div style="width:${(bi * PER_BAND + qi) / (bands.length * PER_BAND) * 100}%"></div></div>
      <div class="card flash">
        <div class="muted small">Wie heißt das auf ${LANGS[settings.lang].name}?</div>
        <div class="target" style="font-size:26px">${esc(w.d)}</div>
        <div id="answer" hidden><div class="sentence">${esc(w.t)}</div></div>
      </div>
      <div class="row" id="pre"><button class="btn grow" id="skip">Weiß ich nicht</button><button class="btn primary grow" id="reveal">Aufdecken</button></div>
      <div id="post" hidden>
        <p class="muted small">Hattest du es (fast) richtig? Kleine Fehler beim Artikel zählen als richtig.</p>
        <div class="row"><button class="btn grow" id="no">✗ Nein</button><button class="btn primary grow" id="yes">✓ Ja, gewusst</button></div>
      </div>
      <p class="muted small">Ehrlich bewerten – sonst bekommst du zu schwere Wörter und Gespräche.</p>`;
    $('#reveal', root).onclick = () => { $('#answer', root).hidden = false; $('#pre', root).hidden = true; $('#post', root).hidden = false; speak(w.t); };
    const answer = ok => {
      if (ok) known++;
      qi++;
      if (qi < sample.length) { show(); return; }
      results[bi] = known / sample.length;
      const stop = results[bi] < 0.34;
      bi++; qi = 0; known = 0;
      if (stop || bi >= bands.length) { finish(); return; }
      newSample();
      show();
    };
    $('#skip', root).onclick = () => answer(false);
    $('#no', root).onclick = () => answer(false);
    $('#yes', root).onclick = () => answer(true);
  }
  function finish() {
    const estimate = Math.round(bands.reduce((sum, b, i) => sum + b.length * (results[i] || 0), 0));
    const sure = bands.map((b, i) => (results[i] !== null && results[i] >= 5 / 6 ? i : -1)).filter(i => i >= 0);
    const toMark = [].concat(...sure.map(i => bands[i])).filter(w => !state.srs[w.id]);
    state.level = { ts: Date.now(), estimate, bands: results };
    persist();
    root.innerHTML = `
      <h1>📈 Ergebnis</h1>
      <div class="card">
        <p>Du kennst geschätzt <b>${estimate}</b> der ${words.length} mitgelieferten Wörter.</p>
        ${results.map((b, i) => `<div class="band"><span>Stufe ${i + 1}</span><div class="progress"><div style="width:${b === null ? 0 : Math.round(b * 100)}%"></div></div><span>${b === null ? '–' : Math.round(b * 100) + '%'}</span></div>`).join('')}
        ${results.includes(null) ? '<p class="muted small">Seltenere Stufen übersprungen, weil die vorherige unter einem Drittel lag.</p>' : ''}
      </div>
      ${toMark.length ? `<div class="card">
        <p>In ${sure.length === 1 ? 'Stufe ' + (sure[0] + 1) : 'den Stufen ' + sure.map(i => i + 1).join(', ')} hast du fast alles gewusst. <b>${toMark.length}</b> Wörter daraus als bekannt übernehmen?</p>
        <p class="muted small">Sie werden in den nächsten 1–2 Wochen verteilt kurz geprüft. Was du doch nicht kannst, kommt über „Nochmal“ zurück ins Training.</p>
        <button class="btn primary big" id="apply">Übernehmen</button></div>` : '<p class="muted small">Keine Stufe fast vollständig gewusst – du startest mit den häufigsten Wörtern. Das ist genau richtig.</p>'}
      <a class="btn big" href="#level" style="display:block;margin-top:8px">Zur Übersicht</a>`;
    if (toMark.length) {
      $('#apply', root).onclick = () => {
        const t = today();
        toMark.forEach(w => { state.srs[w.id] = { iv: 7, ef: 2.5, reps: 1, lapses: 0, due: t + 3 + Math.floor(Math.random() * 12), ts: Date.now(), placed: true }; });
        persist();
        toast(`${toMark.length} Wörter übernommen`);
        location.hash = '#level';
      };
    }
  }
  show();
}

// ---------- Gespräche mit KI ----------
const TALK_MODELS = {
  'claude-opus-5-5': { name: 'Claude Opus 5.5 (beste Qualität)', in: 4, out: 20, fallback: true, effort: true },
  'claude-sonnet-5-5': { name: 'Claude Sonnet 5.5 (günstiger)', in: 2, out: 10, fallback: true, effort: true },
  'claude-haiku-5-5': { name: 'Claude Haiku 5.5 (am günstigsten)', in: 0.1, out: 0.5, fallback: false, effort: true },
  'claude-haiku-4-5': { name: 'Claude Haiku 4.5 (älter)', in: 1, out: 5, fallback: false, effort: false },
};
const SCENARIOS = {
  describe: { label: '🔎 Beschreiben', it: 'Description practice ("describe what you see"). Give the learner a small real-world mission: ask them to look around them or go outside and find one concrete thing that suits their level (e.g. the grass, a tree, a cup, the sky, their shoes, a car). Ask them to describe it in 2–3 short sentences: colour, where it is, size or shape, and whether they like it. After each description: react briefly and naturally, then ask ONE follow-up question about the same thing (Where exactly is it? What is next to it? Is it big or small? What is it for?). After 2–3 follow-up questions, give a new mission with a different thing. If the learner sends a photo, use it and ask about details you can actually see in it.' },
  free: { label: 'Freies Gespräch', it: 'Casual small talk as a friendly acquaintance: ask about the learner\'s day, life, work and hobbies.' },
  meet: { label: 'Kennenlernen', it: 'You meet the learner for the first time at a friend\'s party. Get to know each other.' },
  cafe: { label: 'Im Café', it: 'You work at a café in {city}. The learner is the customer and orders. Stay in role.' },
  way: { label: 'Nach dem Weg fragen', it: 'You are a local passer-by in {city}. The learner asks for directions. Stay in role.' },
  shop: { label: 'Einkaufen', it: 'You are a shop assistant in a clothes shop in {city}. The learner is the customer. Stay in role.' },
  hotel: { label: 'Im Hotel', it: 'You are a hotel receptionist in {city}. The learner is checking in. Stay in role.' },
  doctor: { label: 'Beim Arzt', it: 'You are a doctor. The learner describes how they feel. Keep it light, simple and not alarming. Stay in role.' },
  weekend: { label: 'Wochenende', it: 'You are a friend. Talk about what the learner did last weekend and plans for the next one.' },
};
const TALK_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['reply', 'translation', 'correction', 'new_words', 'suggestion'],
  properties: {
    reply: { type: 'string' },
    translation: { type: 'string' },
    correction: {
      type: 'object', additionalProperties: false, required: ['needed', 'corrected', 'explanation'],
      properties: { needed: { type: 'boolean' }, corrected: { type: 'string' }, explanation: { type: 'string' } },
    },
    new_words: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['t', 'd'], properties: { t: { type: 'string' }, d: { type: 'string' } } },
    },
    suggestion: {
      type: 'object', additionalProperties: false, required: ['answer', 'words'],
      properties: {
        answer: { type: 'string' },
        words: {
          type: 'array',
          items: { type: 'object', additionalProperties: false, required: ['t', 'de'], properties: { t: { type: 'string' }, de: { type: 'string' } } },
        },
      },
    },
  },
};
const FEEDBACK_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['summary', 'mistakes', 'sentences'],
  properties: {
    summary: { type: 'string' },
    mistakes: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['wrong', 'right', 'explanation'], properties: { wrong: { type: 'string' }, right: { type: 'string' }, explanation: { type: 'string' } } },
    },
    sentences: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['t', 'd'], properties: { t: { type: 'string' }, d: { type: 'string' } } },
    },
  },
};
const talkCfg = Object.assign({ key: '' }, load('sl.talkcfg', {}));
function saveTalkCfg() { save('sl.talkcfg', talkCfg); }
let sdkModule = null;
async function claudeClient() {
  if (!sdkModule) sdkModule = await import('./vendor/anthropic-sdk.js');
  const Anthropic = sdkModule.default;
  // Der Schlüssel bleibt auf diesem Gerät; die Anfrage geht direkt vom Browser an die Claude-API.
  return { Anthropic, client: new Anthropic({ apiKey: talkCfg.key, dangerouslyAllowBrowser: true, maxRetries: 2 }) };
}
// ---------- Abgelehnter Claude-Schlüssel (27.12.2026, Rückmeldung Ricky: Fehlermeldung beim Start „zum Kotzen“) ----------
// Merker talkCfg.badAt: ab der ersten Ablehnung zeigen die Startseite und „Was jetzt?“ einen kleinen Hinweis mit Link,
// und die neuen Wege laufen ohne Claude weiter. Nächste erfolgreiche Antwort löscht den Merker.
// Prüfen kostet nichts: Token-Zählen (count_tokens) ist bei der Claude-API kostenlos.
const KEY_BAD_MSG = 'Dein Claude-Schlüssel wird abgelehnt (gelöscht oder falsch). Neuen Schlüssel unter Reden → ⚙️ eintragen.';
function keyBad() { return !!(talkCfg.key && talkCfg.badAt); }
function keyMarkBad() { if (!talkCfg.badAt) { talkCfg.badAt = Date.now(); saveTalkCfg(); } }
function keyMarkOk() { if (talkCfg.badAt) { delete talkCfg.badAt; saveTalkCfg(); } }
function isKeyError(msg) { return msg === KEY_BAD_MSG; }
function keyNotice() { return keyBad() ? `<div class="notice warn small" id="key-bad">⚠️ Claude-Schlüssel wird abgelehnt – <a href="#talk/setup">neuen eintragen</a>. Alles ohne Claude geht weiter.</div>` : ''; }
// 'ok' | 'bad' | 'unknown' (kein Netz o. Ä.)
async function keyCheck(key) {
  if (!key) return 'bad';
  try {
    if (!sdkModule) sdkModule = await import('./vendor/anthropic-sdk.js');
    const A = sdkModule.default;
    try {
      await new A({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 0 }).messages.countTokens({ model: SPEAK_MODEL, messages: [{ role: 'user', content: 'ciao' }] });
      return 'ok';
    } catch (e) { return e instanceof A.AuthenticationError ? 'bad' : 'unknown'; }
  } catch (e) { return 'unknown'; }
}
function talkError(e, Anthropic) {
  if (Anthropic && e instanceof Anthropic.AuthenticationError) { keyMarkBad(); return KEY_BAD_MSG; }
  if (Anthropic && e instanceof Anthropic.PermissionDeniedError) return 'Keine Berechtigung für dieses Modell.';
  if (Anthropic && e instanceof Anthropic.RateLimitError) return 'Zu viele Anfragen – kurz warten und nochmal versuchen.';
  if (Anthropic && e instanceof Anthropic.BadRequestError) return /credit/i.test(e.message) ? 'Guthaben aufgebraucht – auf console.anthropic.com aufladen.' : 'Anfrage abgelehnt: ' + e.message;
  if (Anthropic && e instanceof Anthropic.APIConnectionError) return 'Keine Verbindung – Gespräche brauchen Internet.';
  if (Anthropic && e instanceof Anthropic.APIError) return 'Claude-Fehler ' + (e.status || '') + ': ' + e.message;
  return 'Fehler: ' + (e && e.message ? e.message : e);
}
function knownWordList(max) {
  return Object.entries(state.srs)
    .filter(([id]) => isWordId(id))
    .sort((a, b) => b[1].iv - a[1].iv)
    .slice(0, max)
    .map(([id]) => { const w = wordById(id); return w ? w.t : null; })
    .filter(Boolean);
}
function talkStage() {
  const li = levelInfo();
  return STAGES[Math.max(0, Math.min(STAGES.length - 1, li.idx + (state.talkAdjust || 0)))];
}
// Jugend-Modus: zusätzliche Regeln für Claude (Lernende ist minderjährig)
const TEEN_RULES = `The learner is a teenager (about 14). Keep everything age-appropriate: no romantic or sexual content, no alcohol, drugs, gambling or graphic violence. Stay on language practice and everyday teen topics (school, friends, hobbies, music, sport, family, holidays). Never ask for or encourage sharing personal details (full name, address, school name, phone number, social media, photos of themselves), and never suggest meeting anyone. If the learner brings up something unsafe or a serious personal problem, respond kindly and briefly, suggest talking to a parent or another trusted adult, and gently return to the practice. Do not comment on anyone's looks or body.`;
function scenarios() { return settings.teen ? window.TEEN.scenarios : SCENARIOS; }

function talkSystem(scenarioKey, custom) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  const stage = talkStage();
  const p = settings.profile;
  const city = settings.lang === 'it' ? 'Rome' : 'London';
  const scen = scenarioKey === 'custom' ? `Talk about this topic chosen by the learner: ${custom}` : (scenarios()[scenarioKey] || SCENARIOS.free).it.replace('{city}', city);
  const known = knownWordList(400);
  const length = { A0: 'one very short, simple sentence plus a question', A1: '1–2 short, simple sentences (present tense)', A2: '2–3 simple sentences', B1: 'up to 4 natural sentences', B2: 'natural, conversational length (max 5 sentences)' }[stage.id];
  return `You are a warm, patient conversation partner helping a German-speaking learner practise spoken ${lang}. The conversation is spoken aloud: your reply is read out by text-to-speech and the learner answers by voice.

Learner: ${p.name || 'unknown name'}${settings.lang === 'it' ? `, ${p.gender === 'f' ? 'female' : 'male'} (use matching adjective endings when you talk about them)` : ''}.
Estimated level: ${stage.id} – vocabulary-based estimate, adapt if the learner clearly understands more or less.
Words the learner already knows (${known.length}) – for orientation only: ${known.length ? known.join(', ') : 'almost none – keep sentences very short and simple'}.
Scenario: ${scen}

${settings.teen ? TEEN_RULES + '\n\n' : ''}Most important rule: everything you write in ${lang} – "reply", "correction.corrected" and "suggestion.answer" – must be natural, idiomatic ${lang} exactly as a native speaker would say it in this situation. Never build an unnatural or word-by-word sentence just to use words from the list above. If the natural way needs words the learner doesn't know yet, use them and list them in "new_words". Keep it simple through short sentences and everyday phrasing, not through odd word choices.${settings.lang === 'it' ? ' Drop subject pronouns (io, tu …) unless a native speaker would use them for emphasis.' : ''}

How to reply:
- "reply": only ${lang}. Length: ${length}. Prefer words the learner knows where that stays natural; at most 2–3 new words per reply.
- Always end with a question or a clear prompt so the learner has to speak again.
- The learner's messages come from speech recognition: ignore missing punctuation or capitals and obvious recognition glitches.
- If the learner answers in German or mixes languages, respond kindly and give the ${lang} version in "correction".
- "correction": needed=true only for a real grammar or vocabulary mistake in the learner's last message; "corrected" = the natural full sentence in ${lang}; "explanation" = one short sentence in German. Otherwise needed=false with empty strings.
- "translation": German translation of your reply.
- "new_words": up to 3 words from your reply the learner probably does not know yet, in base form, with the German meaning.
- "suggestion": a model answer the learner could give to your reply – hidden and only shown if they get stuck. "answer": one natural, short ${lang} answer at the learner's level, mostly with words they know, true to what you know about them (otherwise plausible). "words": that answer split into its words in their original order (punctuation stays attached), each with a literal word-for-word German gloss in "de" – keep the ${lang} word order, do not make it natural German; join several German words with hyphens when one word needs them (e.g. ${settings.lang === 'it' ? 'Vorrei → "ich-hätte-gern", un → "einen", per → "für", favore → "Gefallen"' : 'I\'d → "ich-würde", like → "mögen", a → "einen", coffee → "Kaffee"'}).
- A note in square brackets from the learner, such as [einfacher] or [schwieriger], means: adjust your difficulty from now on.`;
}
function loadTalk() { return load('sl.talk.' + settings.lang, null); }
function saveTalk(t) { if (t) save('sl.talk.' + settings.lang, t); else localStorage.removeItem('sl.talk.' + settings.lang); }
function addUsage(model, usage) {
  const m = TALK_MODELS[model] || TALK_MODELS['claude-opus-5-5'];
  const inTok = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) * 1.25 + (usage.cache_read_input_tokens || 0) * 0.1;
  const usd = (inTok * m.in + (usage.output_tokens || 0) * m.out) / 1e6;
  const month = new Date().toISOString().slice(0, 7);
  const u = load('sl.usage', {});
  u[month] = (u[month] || 0) + usd;
  save('sl.usage', u);
  return usd;
}
// opts.model / opts.effort: für einzelne Funktionen fest vorgegeben (z. B. „Sprechen“ immer mit dem günstigsten Modell)
async function callClaude(system, messages, schema, maxTokens, opts = {}) {
  const { Anthropic, client } = await claudeClient();
  const model = TALK_MODELS[opts.model] ? opts.model : TALK_MODELS[settings.talkModel] ? settings.talkModel : 'claude-opus-5-5';
  const m = TALK_MODELS[model];
  const params = {
    model,
    max_tokens: maxTokens,
    system,
    messages,
    cache_control: { type: 'ephemeral' },
    // Mittlerer Denkaufwand: sorgfältigere, natürlichere Sätze (etwas teurer und langsamer als „low“)
    output_config: Object.assign({ format: { type: 'json_schema', schema } }, m.effort ? { effort: opts.effort || 'medium' } : {}),
  };
  let res;
  try {
    // Server-seitiger Fallback: lehnt das Modell eine Anfrage ab, übernimmt automatisch ein anderes.
    res = m.fallback
      ? await client.beta.messages.create(Object.assign(params, { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }))
      : await client.messages.create(params);
  } catch (e) {
    throw new Error(talkError(e, Anthropic));
  }
  keyMarkOk();
  const cost = addUsage(model, res.usage || {});
  if (res.stop_reason === 'refusal') throw new Error('Claude hat diese Anfrage abgelehnt. Formuliere es anders oder starte ein neues Gespräch.');
  if (res.stop_reason === 'max_tokens') throw new Error('Antwort abgeschnitten – bitte nochmal senden.');
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('Antwort nicht lesbar – bitte nochmal senden.'); }
  return { data, content: res.content, cost };
}

let talkBusy = false;
views.talk = function (root, arg) {
  if (!talkCfg.key || arg === 'setup') { talkSetup(root); return; }
  const t = loadTalk();
  if (arg === 'feedback' && t) { talkFeedback(root, t); return; }
  if (!t) { talkStart(root); return; }
  talkChat(root, t);
};

function talkSetup(root) {
  const month = new Date().toISOString().slice(0, 7);
  const spent = load('sl.usage', {})[month] || 0;
  root.innerHTML = `
    <h1>💬 Gespräche – Einrichtung</h1>
    <div class="card stack">
      <p>Der Gesprächspartner ist Claude. Du brauchst einen eigenen API-Schlüssel:</p>
      <p class="small">1. Auf <b>console.anthropic.com</b> anmelden.<br>2. Unter „Billing“ Guthaben aufladen (Prepaid) und ein Monatslimit setzen.<br>3. Unter „API Keys“ einen Schlüssel erstellen und hier einfügen.</p>
      <input type="password" id="k" name="claude-api-key" placeholder="sk-ant-…" value="${esc(talkCfg.key)}" autocomplete="new-password" data-lpignore="true" data-1p-ignore>
      ${talkCfg.key ? `<p class="small" id="k-state">${keyBad() ? '⚠️ Wird zurzeit abgelehnt.' : ''} <button class="btn small" id="k-check">Schlüssel prüfen (kostenlos)</button></p>` : ''}
      <label for="m">Modell</label>
      <select id="m">${Object.entries(TALK_MODELS).map(([id, m]) => `<option value="${id}" ${settings.talkModel === id ? 'selected' : ''}>${m.name} – $${m.in}/$${m.out} pro 1 Mio. Tokens</option>`).join('')}</select>
      <p class="muted small">Ein Gespräch mit 15–20 Wechseln kostet mit Opus 5.5 grob 30–80 Cent (Schätzung, nicht gemessen), mit Sonnet etwa die Hälfte, mit Haiku ein Viertel – je länger das Gespräch, desto teurer jeder weitere Wechsel. Diesen Monat geschätzt verbraucht: <b>$${spent.toFixed(2)}</b> (auf diesem Gerät).</p>
      <p class="muted small">Der Schlüssel wird nur in diesem Browser gespeichert (nicht im Sync, nicht im Backup) und direkt an die Claude-API geschickt. Wer Zugriff auf dein entsperrtes Gerät hat, könnte ihn auslesen – deshalb ein Limit in der Console setzen.</p>
      <div class="row"><button class="btn primary grow" id="save">Speichern</button>${talkCfg.key ? '<button class="btn danger" id="del">Schlüssel löschen</button>' : ''}</div>
    </div>
    <div class="card stack" id="gtts">
      <b>🔊 Natürliche Stimmen fürs Vorlesen (Google, optional)</b>
      <p class="small">Geschichten klingen wie ein Hörbuch: ein Erzähler und für jede Person eine eigene Stimme. Ohne Schlüssel liest die Handy-Stimme.</p>
      <p class="small">1. Auf <b>console.cloud.google.com</b> anmelden, ein Projekt anlegen und ein Abrechnungskonto verbinden (Google verlangt es auch für die Gratis-Menge).<br>2. Unter „APIs &amp; Dienste“ die <b>Cloud Text-to-Speech API</b> aktivieren.<br>3. Unter „Anmeldedaten“ einen <b>API-Schlüssel</b> erstellen. Beim Schlüssel „Websites“ einschränken auf <b>boddah82.github.io/*</b> und nur die Text-to-Speech API erlauben.<br>4. Optional: unter „Abrechnung → Budgets“ ein Budget mit Warnung setzen.<br>5. Schlüssel hier einfügen.</p>
      <input type="password" id="gk" placeholder="AIza…" value="${esc(talkCfg.gkey || '')}" autocomplete="off">
      <p class="muted small">Kosten: 1 Mio. Zeichen im Monat gratis (grob 500 Kapitel), danach 30 $ pro 1 Mio. Zeichen, also grob 5 Cent pro Kapitel (Preis von Google, Stand 22.12.2026). Einmal gehörte Sätze werden gespeichert und kosten beim Wiederholen nichts. Diesen Monat neu vertont: <b>${gttsChars().toLocaleString('de-DE')} Zeichen</b>. Alte Kapitel: Claude Haiku ordnet einmal zu, wer spricht (geschätzt unter 0,1 Cent).</p>
      <div class="row"><button class="btn primary grow" id="gsave">Speichern</button><button class="btn" id="gtest" ${talkCfg.gkey ? '' : 'disabled'}>▶ Probe</button>${talkCfg.gkey ? '<button class="btn danger" id="gdel">Löschen</button>' : ''}</div>
    </div>
    ${talkCfg.key || talkCfg.gkey ? `<div class="card stack" id="xfer">
      <b>📱 Schlüssel aufs Handy übertragen</b>
      <p class="small">Hier am Computer den QR-Code zeigen, mit der Handy-Kamera scannen, Link öffnen – fertig, nichts abtippen. Überträgt ${[talkCfg.key && 'den Claude-Schlüssel', talkCfg.gkey && 'den Google-Schlüssel'].filter(Boolean).join(' und ')}.</p>
      <button class="btn primary" id="xfer-show">QR-Code zeigen</button>
      <div id="xfer-qr" hidden></div>
    </div>` : ''}`;
  $('#m', root).onchange = e => { settings.talkModel = e.target.value; saveSettings(); };
  // Browser füllen Passwortfelder manchmal selbst aus (anderes gespeichertes Passwort) → nur echte Claude-Schlüssel annehmen
  $('#save', root).onclick = () => {
    const nk = $('#k', root).value.trim();
    if (nk && !/^sk-ant-/.test(nk)) { toast('Das ist kein Claude-Schlüssel (der beginnt mit sk-ant-). Nichts geändert.'); return; }
    if (nk !== talkCfg.key) delete talkCfg.badAt;
    talkCfg.key = nk;
    saveTalkCfg();
    toast(talkCfg.key ? 'Gespeichert' : 'Kein Schlüssel');
    if (talkCfg.key) keyCheck(talkCfg.key).then(r => { if (r === 'bad') { keyMarkBad(); toast('Gespeichert, aber Claude lehnt diesen Schlüssel ab. Bitte neu kopieren.'); } else if (r === 'ok') { keyMarkOk(); toast('✓ Schlüssel funktioniert'); } });
    const back = sessionStorage.getItem('sl.setupBack');
    if (back && talkCfg.key) { sessionStorage.removeItem('sl.setupBack'); location.hash = back; return; }
    if (talkCfg.key && talkLocked()) location.hash = '#listen/stories';
    else if (talkCfg.key) { if (location.hash === '#talk') route(); else location.hash = '#talk'; }
  };
  if ($('#del', root)) $('#del', root).onclick = () => { talkCfg.key = ''; delete talkCfg.badAt; saveTalkCfg(); route(); };
  if ($('#k-check', root)) $('#k-check', root).onclick = async e => {
    e.target.disabled = true; e.target.textContent = 'Prüfe …';
    const r = await keyCheck(talkCfg.key);
    if (r === 'ok') keyMarkOk(); if (r === 'bad') keyMarkBad();
    $('#k-state', root).textContent = r === 'ok' ? '✓ Schlüssel funktioniert.' : r === 'bad' ? '⚠️ Claude lehnt diesen Schlüssel ab. Auf console.anthropic.com einen neuen erstellen und hier einfügen.' : 'Prüfen ging nicht (kein Internet?).';
  };
  $('#gsave', root).onclick = () => { talkCfg.gkey = $('#gk', root).value.trim(); saveTalkCfg(); toast(talkCfg.gkey ? 'Google-Schlüssel gespeichert' : 'Kein Google-Schlüssel'); talkSetup(root); };
  if ($('#gdel', root)) $('#gdel', root).onclick = () => { talkCfg.gkey = ''; saveTalkCfg(); talkSetup(root); };
  if ($('#xfer-show', root)) $('#xfer-show', root).onclick = async e => {
    const xb = e.target, box = $('#xfer-qr', root);
    if (!box.hidden) { box.hidden = true; box.innerHTML = ''; xb.textContent = 'QR-Code zeigen'; return; }
    const link = keyLink();
    box.innerHTML = `<div class="qr" style="background:#fff;padding:12px;display:inline-block;border-radius:8px"></div>
      <p class="muted small">Der Code enthält deine Schlüssel. Nicht abfotografieren oder weitergeben, danach wieder ausblenden. Am Handy im Browser öffnen, in dem du sonst lernst.</p>`;
    box.hidden = false; xb.textContent = 'QR-Code ausblenden';
    try {
      await loadQR();
      new QRCode($('.qr', box), { text: link, width: 280, height: 280, correctLevel: QRCode.CorrectLevel.L });
    } catch (err) { $('.qr', box).textContent = 'QR-Code ging nicht (offline?). Später nochmal versuchen.'; }
  };
  $('#gtest', root).onclick = async e => {
    const b = e.target; b.disabled = true; b.textContent = '…';
    try {
      const vs = await gttsVoices();
      const it = settings.lang === 'it';
      const tk = { stop: false };
      const demo = { title: '', cast: [{ name: 'A', g: 'f' }, { name: 'B', g: 'm' }] };
      for (const s of (it ? [{ t: 'Era una sera tranquilla.', sp: '' }, { t: '«Ciao, come stai?»', sp: 'A' }, { t: '«Bene, grazie!»', sp: 'B' }] : [{ t: 'It was a quiet evening.', sp: '' }, { t: '“Hi, how are you?”', sp: 'A' }, { t: '“Fine, thanks!”', sp: 'B' }]))
        await readSentence(demo, s, tk);
      if (!tk.gfail) toast(`Google-Stimmen gehen (${vs.m.length + (vs.f === vs.m ? 0 : vs.f.length)} Stimmen)`);
    } catch (err) { toast(err.message); }
    b.disabled = false; b.textContent = '▶ Probe';
  };
}

function talkStart(root) {
  const stage = talkStage();
  root.innerHTML = `
    <h1>💬 Gespräch führen</h1>
    ${!SR ? '<div class="notice warn">Dieser Browser hat keine Spracherkennung – du kannst tippen. Zum Sprechen Chrome (Android/PC) oder Safari (iPhone) nutzen.</div>' : ''}
    <div class="card">
      <div class="row between"><span>Niveau im Gespräch: <b>${stage.id}</b></span><a href="#level" class="small">anpassen</a></div>
      ${!state.level ? '<p class="muted small">Tipp: Mach zuerst den <a href="#level/test">Einstufungstest</a>, damit der Gesprächspartner deine Wörter kennt.</p>' : ''}
    </div>
    <label>Worüber willst du reden?</label>
    ${chips('scen', Object.values(scenarios()), -1, x => x.label)}
    <div class="row" style="margin-top:8px"><input type="text" id="topic" class="grow" placeholder="Eigenes Thema (Deutsch geht)"><button class="btn" id="go-custom">Los</button></div>
    <p class="muted small" style="margin-top:12px">So läuft es: Claude beginnt, liest vor, du antwortest laut (🎙). Korrekturen erscheinen unter deiner Nachricht, die Übersetzung per Tipp. Am Ende gibt es eine Auswertung.<br>🔎 Beschreiben: Claude gibt dir eine Aufgabe („Such etwas Grünes …“), du beschreibst es in 2–3 Sätzen und bekommst Nachfragen. Mit 📷 kannst du ein Foto davon mitschicken – kostet etwas mehr.</p>
    <a href="#talk/setup" class="small">⚙️ Schlüssel & Modell</a>`;
  const begin = async (key, custom) => {
    if (talkBusy) return;
    const system = talkSystem(key, custom);
    const t = { scenario: key, custom: custom || '', system, messages: [], turns: [], cost: 0, started: Date.now(), model: settings.talkModel };
    saveTalk(t);
    route();
    await talkSend(t, settings.lang === 'it' ? 'Inizia tu la conversazione, per favore.' : 'Please start the conversation.', true);
  };
  $$('.chips[data-name="scen"] .chip', root).forEach(c => { c.onclick = () => begin(Object.keys(scenarios())[Number(c.dataset.i)]); });
  $('#go-custom', root).onclick = () => { const v = $('#topic', root).value.trim(); if (v) begin('custom', v); };
}

// Eine Nachricht senden und die Antwort anhängen. hidden: nicht im Chat anzeigen (Start-Anweisung)
async function talkSend(t, text, hidden, note, img) {
  if (talkBusy) return;
  talkBusy = true;
  const blocks = [];
  if (img) blocks.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img.split(',')[1] } });
  blocks.push({ type: 'text', text });
  if (note) blocks.push({ type: 'text', text: `[${note}]` });
  const content = blocks.length === 1 ? text : blocks;
  t.messages.push({ role: 'user', content });
  if (!hidden) t.turns.push({ role: 'me', text, img: img || null });
  saveTalk(t);
  renderTalkIfOpen();
  try {
    const { data, content: reply, cost } = await callClaude(t.system, t.messages, TALK_SCHEMA, 4000);
    // Vollständigen Antwortinhalt anhängen (inkl. Denkblöcken), damit der Verlauf gültig bleibt
    t.messages.push({ role: 'assistant', content: reply });
    t.cost += cost;
    const lastMe = [...t.turns].reverse().find(x => x.role === 'me');
    if (lastMe && data.correction && data.correction.needed && !hidden) lastMe.fix = data.correction;
    if (!hidden) addXP(5);
    t.turns.push({ role: 'ai', text: data.reply, tr: data.translation, words: data.new_words || [], sug: data.suggestion || null, hint: 0 });
    saveTalk(t);
    talkBusy = false;
    renderTalkIfOpen();
    speak(data.reply, { onend: () => { if (talkHandsFree && location.hash.startsWith('#talk')) listenAndSend(); } });
  } catch (e) {
    // Fehlgeschlagene Nutzernachricht wieder entfernen, damit der Verlauf abwechselnd bleibt
    t.messages.pop();
    if (!hidden) t.turns.pop();
    if (!t.messages.length) saveTalk(null); else saveTalk(t);
    talkBusy = false;
    toast(e.message);
    renderTalkIfOpen();
  }
}
let talkHandsFree = false;
// ---------- Schlüssel per QR-Code aufs Handy ----------
// Die Schlüssel stehen nur im Teil nach „#“ – der wird nie an einen Server geschickt. QR-Code entsteht im Browser.
function keyLink() {
  const d = {};
  if (talkCfg.key) d.a = talkCfg.key;
  if (talkCfg.gkey) d.g = talkCfg.gkey;
  if (talkCfg.vkey) d.v = talkCfg.vkey;
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(d)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return location.href.split('#')[0] + '#setup/' + b64;
}
function loadQR() {
  return new Promise((ok, fail) => {
    if (window.QRCode) return ok();
    const el = document.createElement('script');
    el.src = 'vendor/qrcode.min.js'; el.onload = ok; el.onerror = fail;
    document.head.appendChild(el);
  });
}
views.setup = function (root, arg) {
  // Schlüssel sofort aus Adresszeile und Verlauf entfernen
  history.replaceState(null, '', location.href.split('#')[0] + '#home');
  let d = null;
  try { d = JSON.parse(decodeURIComponent(escape(atob((arg || '').replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { /* unten */ }
  if (!d || !(d.a || d.g || d.v)) { toast('Link unvollständig – nochmal scannen'); views.home(root); return; }
  if (d.g) talkCfg.gkey = d.g;
  if (d.v) talkCfg.vkey = d.v;
  saveTalkCfg();
  // Claude-Schlüssel: einen funktionierenden nicht durch einen abgelehnten (z. B. alten vom Computer) ersetzen
  let keyNote = '';
  if (d.a && d.a !== talkCfg.key) {
    const old = talkCfg.key;
    talkCfg.key = d.a; delete talkCfg.badAt; saveTalkCfg();
    if (old) keyCheck(d.a).then(async r => {
      if (r !== 'bad') return;
      if (await keyCheck(old) === 'ok') { talkCfg.key = old; saveTalkCfg(); toast('Der Claude-Schlüssel vom anderen Gerät wird abgelehnt – dein bisheriger bleibt.'); }
      else { keyMarkBad(); toast(KEY_BAD_MSG); }
    });
  } else if (d.a) keyNote = ' (war schon da)';
  root.innerHTML = `<h1>✓ Eingerichtet</h1><div class="card stack">
    <p>${d.a ? `✓ Claude-Schlüssel übernommen${keyNote}<br>` : ''}${d.g ? '✓ Google-Schlüssel übernommen (Stimmen fürs Vorlesen)<br>' : ''}${d.v ? '✓ Video-Geschichten freigeschaltet' : ''}</p>
    <a class="btn primary big" href="#home" style="display:block">Los geht's</a></div>`;
};

function renderTalkIfOpen() { if (location.hash.startsWith('#talk')) views.talk($('#view')); }
let talkNote = null; // „einfacher“ / „schwieriger“ – wird an die nächste Nachricht gehängt
let talkPendingImg = null; // Foto, das mit der nächsten Nachricht mitgeht (Daten-URL)
function talkSendText(text) {
  const t = loadTalk();
  if (!t || talkBusy) return;
  if (!text && !talkPendingImg) return;
  const note = talkNote;
  const img = talkPendingImg;
  talkNote = null;
  talkPendingImg = null;
  talkSend(t, text || '(Foto)', false, note, img);
}
function listenAndSend() {
  const btn = $('#t-mic');
  if (btn && !talkBusy && !activeDictation) btn.click();
}

// Antworthilfe in Stufen – nur auf Wunsch: Wort für Wort (Deutsch) → Einstieg → Lückensatz → ganze Antwort
const HINT_STEPS = ['💡 Hilfe', '💡 Mehr Hilfe', '💡 Noch mehr', '💡 Ganze Antwort'];
function gapWord(w) { return w.replace(/(\p{L})(\p{L}*)/gu, (m, a, b) => a + '_'.repeat(b.length)); }
function hintStart(answer) {
  const words = answer.split(/\s+/);
  return words.slice(0, words.length > 4 ? 2 : 1).join(' ') + ' …';
}
function lastAiTurn(t) {
  const x = t.turns[t.turns.length - 1];
  return x && x.role === 'ai' ? x : null;
}
// Wortpaare untereinander: oben Fremdsprache (ggf. mit Lücken), unten die deutsche Wort-für-Wort-Bedeutung
function glossRow(words, gaps) {
  return `<div class="gloss">${words.map((w, i) => `<span><b>${esc(gaps && i > 0 ? gapWord(w.t) : w.t)}</b><small>${esc(w.de)}</small></span>`).join('')}</div>`;
}
function talkHintBox(t) {
  const ai = lastAiTurn(t);
  if (!ai || talkBusy || !ai.sug) return '';
  const lvl = ai.hint || 0;
  const words = Array.isArray(ai.sug.words) && ai.sug.words.length ? ai.sug.words : null;
  const lines = [];
  if (lvl === 1 || lvl === 2) {
    lines.push(words
      ? `<div><span class="muted">Wort für Wort:</span> ${esc(words.map(w => w.de).join(' '))}</div>`
      : `<div><span class="muted">Idee:</span> ${esc(ai.sug.idea_de || '')}</div>`);
  }
  if (lvl === 2) lines.push(`<div><span class="muted">Einstieg:</span> <b>${esc(hintStart(ai.sug.answer))}</b></div>`);
  if (lvl === 3) lines.push(words ? glossRow(words, true) : `<div><b>${esc(ai.sug.answer.split(/\s+/).map((w, i) => (i ? gapWord(w) : w)).join(' '))}</b></div>`);
  if (lvl >= 4) {
    lines.push(words ? glossRow(words, false) : `<div><b>${esc(ai.sug.answer)}</b></div>`);
    lines.push(`<div class="row" style="margin-top:4px"><button class="btn small" id="t-hint-say">🔊 Anhören</button><span class="muted small">Sag es jetzt selbst – gern mit eigenen Änderungen.</span></div>`);
  }
  return `<div class="card small" id="t-hintbox" style="margin-bottom:6px;padding:10px 12px"${lvl ? '' : ' hidden'}>${lines.join('')}</div>
    ${lvl < 4 ? `<button class="btn small" id="t-help" style="margin-bottom:6px">${HINT_STEPS[lvl]}</button>` : ''}`;
}

function talkChat(root, t) {
  const scen = t.scenario === 'custom' ? t.custom : ((scenarios()[t.scenario] || SCENARIOS[t.scenario] || { label: 'Gespräch' }).label);
  root.innerHTML = `
    <div class="row between"><b>💬 ${esc(scen)}</b><span class="muted small">≈ $${t.cost.toFixed(2)}</span></div>
    <div class="chat" id="chat" style="margin-top:10px">
      ${t.turns.map((x, i) => x.role === 'me' ? `
        <div class="bubble me">${x.img ? `<img class="photo" src="${x.img}" alt="">` : ''}${esc(x.text)}
          ${x.fix ? `<div class="fix">✏️ <b>${esc(x.fix.corrected)}</b><br><span class="muted">${esc(x.fix.explanation)}</span> <button class="btn small" data-say="${i}">🔊</button></div>` : ''}
        </div>` : `
        <div class="bubble">${esc(x.text)}
          <div class="tr" id="tr-${i}" hidden>${esc(x.tr)}</div>
          <div class="tools">
            <button class="btn small" data-play="${i}">🔊</button>
            <button class="btn small" data-tr="${i}">DE</button>
            ${(x.words || []).map((w, j) => `<button class="btn small" data-word="${i}-${j}" title="${esc(w.d)}">＋ ${esc(w.t)}</button>`).join('')}
          </div>
        </div>`).join('')}
      ${talkBusy ? '<div class="typing">… schreibt</div>' : ''}
    </div>
    <div class="talkbar">
      <div id="t-hintwrap">${talkHintBox(t)}</div>
      <div class="row">
        ${SR ? '<button class="btn primary grow" id="t-mic" style="padding:14px">🎙 Sprechen</button>' : ''}
      </div>
      ${SR ? '<p class="muted small" id="t-hint" hidden style="margin:4px 0 0">Nimm dir Zeit – Pausen sind okay. Tippe auf „✓ Fertig“, wenn du fertig bist.</p>' : ''}
      <div id="t-pimg">${talkPendingImg ? `<div class="row" style="margin-top:6px"><img class="photo" src="${talkPendingImg}" style="max-height:80px;margin:0" alt=""><span class="muted small grow">geht mit deiner nächsten Antwort mit</span><button class="btn small danger" id="t-pimg-x">✕</button></div>` : ''}</div>
      <div class="row" style="margin-top:6px"><label class="btn" style="margin:0;color:var(--text);font-size:16px" title="Foto mitschicken">📷<input type="file" accept="image/*" id="t-photo" hidden></label><input type="text" id="t-text" class="grow" placeholder="oder tippen …"><button class="btn" id="t-send">➤</button></div>
      <div class="row" style="margin-top:6px">
        ${SR ? `<label class="inline small" style="margin:0"><input type="checkbox" id="t-hf" ${talkHandsFree ? 'checked' : ''}> Mikro automatisch</label>` : ''}
        <button class="btn small" id="t-easy">Zu schwer</button>
        <button class="btn small" id="t-hard">Zu leicht</button>
        <button class="btn small" id="t-end">Beenden</button>
      </div>
    </div>`;
  window.scrollTo(0, document.body.scrollHeight);
  $$('[data-play]', root).forEach(b => { b.onclick = () => speak(t.turns[b.dataset.play].text); });
  $$('[data-say]', root).forEach(b => { b.onclick = () => speak(t.turns[b.dataset.say].fix.corrected); });
  $$('[data-tr]', root).forEach(b => { b.onclick = () => { const el = $('#tr-' + b.dataset.tr, root); el.hidden = !el.hidden; }; });
  $$('[data-word]', root).forEach(b => {
    b.onclick = () => {
      const [i, j] = b.dataset.word.split('-').map(Number);
      const w = t.turns[i].words[j];
      if (allWords().some(x => x.t.toLowerCase() === w.t.toLowerCase())) { toast('Wort gibt es schon'); return; }
      state.words.push({ id: 'u:' + uid(), t: w.t, d: w.d, ts: Date.now() });
      persist();
      toast(`„${w.t}“ zu deinen Wörtern hinzugefügt`);
      b.disabled = true;
    };
  });
  // Hilfe nur im Hilfe-Bereich aktualisieren – ein laufendes Diktat bleibt erhalten
  const bindHint = () => {
    if ($('#t-help', root)) {
      $('#t-help', root).onclick = () => {
        const ai = lastAiTurn(t);
        if (!ai) return;
        ai.hint = Math.min(4, (ai.hint || 0) + 1);
        t.hintsUsed = (t.hintsUsed || 0) + 1;
        saveTalk(t);
        $('#t-hintwrap', root).innerHTML = talkHintBox(t);
        bindHint();
      };
    }
    if ($('#t-hint-say', root)) $('#t-hint-say', root).onclick = () => speak(lastAiTurn(t).sug.answer);
  };
  bindHint();
  if ($('#t-mic', root)) {
    micToggle($('#t-mic', root), '🎙 Sprechen', text => talkSendText(text), live => { $('#t-text', root).value = live; });
    const hint = $('#t-hint', root);
    $('#t-mic', root).addEventListener('click', () => { if (hint) hint.hidden = !activeDictation; });
  }
  const sendText = () => { const v = $('#t-text', root).value.trim(); if (v && !talkBusy) { cancelDictation(); talkSendText(v); } };
  $('#t-send', root).onclick = sendText;
  // Foto anhängen: verkleinert, damit es wenig Token kostet
  const bindPimg = () => { if ($('#t-pimg-x', root)) $('#t-pimg-x', root).onclick = () => { talkPendingImg = null; $('#t-pimg', root).innerHTML = ''; }; };
  bindPimg();
  $('#t-photo', root).onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      talkPendingImg = await resizeImage(file, 720);
      $('#t-pimg', root).innerHTML = `<div class="row" style="margin-top:6px"><img class="photo" src="${talkPendingImg}" style="max-height:80px;margin:0" alt=""><span class="muted small grow">geht mit deiner nächsten Antwort mit</span><button class="btn small danger" id="t-pimg-x">✕</button></div>`;
      bindPimg();
    } catch (err) { toast(err.message); }
  };
  $('#t-text', root).addEventListener('keydown', e => { if (e.key === 'Enter') sendText(); });
  if ($('#t-hf', root)) $('#t-hf', root).onchange = e => { talkHandsFree = e.target.checked; };
  // Schwierigkeit gilt fürs Gespräch sofort und künftig: Hinweis an die nächste Nachricht hängen
  const adjust = (d, note) => {
    state.talkAdjust = Math.max(-2, Math.min(2, (state.talkAdjust || 0) + d));
    state.talkAdjustTs = Date.now();
    persist();
    talkNote = note;
    toast(d < 0 ? 'Wird einfacher – gilt ab deiner nächsten Antwort' : 'Wird anspruchsvoller – gilt ab deiner nächsten Antwort');
  };
  $('#t-easy', root).onclick = () => adjust(-1, 'einfacher');
  $('#t-hard', root).onclick = () => adjust(1, 'schwieriger');
  $('#t-end', root).onclick = () => { cancelDictation(); stopAudio(); talkHandsFree = false; location.hash = '#talk/feedback'; };
}

async function talkFeedback(root, t) {
  const mine = t.turns.filter(x => x.role === 'me');
  if (!mine.length) { saveTalk(null); location.hash = '#talk'; return; }
  root.innerHTML = `<h1>📝 Auswertung</h1><div class="card"><p class="typing">Claude wertet das Gespräch aus …</p></div>`;
  const transcript = t.turns.map(x => (x.role === 'me' ? 'Learner: ' : 'Partner: ') + x.text).join('\n');
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  let fb;
  try {
    const r = await callClaude(
      `${settings.teen ? TEEN_RULES + '\n\n' : ''}You give short, encouraging feedback to a German-speaking ${lang} learner (level ${talkStage().id}) after a spoken practice conversation. Write "summary" in German (2–3 sentences: what went well, one thing to practise). "mistakes": up to 5 of the learner's most useful mistakes (ignore punctuation, capitals and likely speech-recognition glitches). "sentences": 3–6 useful ${lang} sentences the learner could have said or should keep for next time, adapted to their situation, with German translation.`,
      [{ role: 'user', content: transcript }], FEEDBACK_SCHEMA, 6000);
    fb = r.data;
    t.cost += r.cost;
  } catch (e) {
    root.innerHTML = `<h1>📝 Auswertung</h1><div class="card"><p>${esc(e.message)}</p><div class="row"><button class="btn" id="retry">Nochmal</button><button class="btn danger" id="drop">Ohne Auswertung beenden</button></div></div>`;
    $('#retry', root).onclick = () => route();
    $('#drop', root).onclick = () => { saveTalk(null); location.hash = '#talk'; };
    return;
  }
  const l = dayLog();
  l.talks = (l.talks || 0) + 1;
  persist();
  saveTalk(null);
  root.innerHTML = `
    <h1>📝 Auswertung</h1>
    <div class="card"><p>${esc(fb.summary)}</p><p class="muted small">${mine.length} Antworten von dir · Kosten ≈ $${t.cost.toFixed(2)}</p></div>
    ${fb.mistakes.length ? `<h2>Besser so</h2><ul class="list card">${fb.mistakes.map(m => `<li><div class="grow"><div class="d" style="text-decoration:line-through">${esc(m.wrong)}</div><div class="t">${esc(m.right)}</div><div class="d">${esc(m.explanation)}</div></div></li>`).join('')}</ul>` : ''}
    ${fb.sentences.length ? `<h2>Sätze für dich</h2><ul class="list card">${fb.sentences.map((s, i) => `<li><button class="btn small" data-p="${i}">🔊</button><div class="grow"><div class="t">${esc(s.t)}</div><div class="d">${esc(s.d)}</div></div></li>`).join('')}</ul>
      <button class="btn primary big" id="keep">➕ Sätze in Insel „Gespräche“ (Wiederholung & Shadowing)</button>` : ''}
    <a class="btn big" href="#talk" style="display:block;margin-top:8px">Neues Gespräch</a>`;
  $$('[data-p]', root).forEach(b => { b.onclick = () => speak(fb.sentences[b.dataset.p].t); });
  if ($('#keep', root)) {
    $('#keep', root).onclick = () => {
      const id = 'talk-' + settings.lang;
      let isl = state.islands.find(i => i.id === id);
      if (!isl) { isl = { id, title: 'Gespräche', sentences: [], ts: Date.now() }; state.islands.push(isl); }
      const n = fb.sentences.filter(s => !isl.sentences.some(x => x.t === s.t)).map(s => { isl.sentences.push({ id: 's:' + uid(), t: s.t, d: s.d, ts: Date.now() }); return 1; }).length;
      persist();
      toast(n === 1 ? '1 Satz übernommen' : `${n} Sätze übernommen`);
      $('#keep', root).disabled = true;
    };
  }
}

// ---------- 🎙 Sprechen ----------
// Ein Knopf, kein Auswählen: Claude spielt eine Alltagslage (Bar, Arzt, Vermieter …), du antwortest per Sprache.
// Danach 2–3 Sätze, die besser geklungen hätten → Insel „Sprechen“ → normale Satz-Wiederholung (4 Knöpfe, SM-2).
// Immer das günstigste Modell mit wenig Denkaufwand, kurze Antworten, keine Korrekturen während des Gesprächs.
const SPEAK_MODEL = 'claude-haiku-5-5';
const SPEAK_TURNS = 6; // nach so vielen Antworten beendet Claude die Szene
const SPEAK_MAX = 10; // harte Grenze, falls die Szene nicht endet
const SPEAK_SITUATIONS = [
  { id: 'bar', label: '☕ In der Bar', role: 'You are the barista in a busy bar (café) in {city}. The learner is a customer who wants to order something to drink and maybe to eat, and then pay.' },
  { id: 'doctor', label: '🩺 Beim Arzt', role: 'You are a family doctor in {city}. The learner is a patient with a common, harmless problem (for example back pain, a cold or trouble sleeping). Ask what is wrong and since when, and give simple advice. Keep it light and not alarming.' },
  { id: 'landlord', label: '🏠 Anruf beim Vermieter', role: 'You are the learner\'s landlord in {city}. The learner phones you because something in the flat is broken (heating, washing machine, a leaking tap …). Ask questions and agree on when someone will come.' },
  { id: 'customer', label: '🛍️ Umtauschen im Laden', role: 'You are a shop assistant in {city}. The learner wants to exchange or return something they bought (wrong size, broken). Ask for the receipt and offer options.' },
  { id: 'restaurant', label: '🍝 Im Restaurant', role: 'You are a waiter in a restaurant in {city}. The learner arrives without a reservation, orders food and drinks and later asks for the bill.' },
  { id: 'pharmacy', label: '💊 In der Apotheke', role: 'You are a pharmacist in {city}. The learner needs something for a headache, a cold or a small cut. Ask a few simple questions and explain how to take it.' },
  { id: 'station', label: '🚆 Am Bahnhof', role: 'You work at the ticket counter of the train station in {city}. The learner wants a ticket to a nearby town. Talk about times, platform, price and return ticket.' },
  { id: 'neighbour', label: '👋 Nachbar im Treppenhaus', role: 'You are a friendly neighbour in {city} who meets the learner on the stairs. Small talk: weather, weekend, work, how long they have lived here.' },
  { id: 'phone', label: '📞 Tisch reservieren', role: 'You answer the phone at a restaurant in {city}. The learner calls to book a table: day, time, number of people, name.' },
  { id: 'hotel', label: '🏨 Problem im Hotel', role: 'You are a hotel receptionist in {city}. The learner comes to the desk with a problem in their room (noise, no hot water, wifi not working). Apologise and find a solution.' },
];
const SPEAK_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['reply', 'translation', 'suggestion', 'done'],
  properties: {
    reply: { type: 'string' },
    translation: { type: 'string' },
    suggestion: { type: 'object', additionalProperties: false, required: ['t', 'de'], properties: { t: { type: 'string' }, de: { type: 'string' } } },
    done: { type: 'boolean' },
  },
};
const SPEAK_FB_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['summary', 'sentences'],
  properties: {
    summary: { type: 'string' },
    sentences: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['said', 't', 'd', 'why', 'pattern'], properties: { said: { type: 'string' }, t: { type: 'string' }, d: { type: 'string' }, why: { type: 'string' }, pattern: { type: 'string' } } },
    },
  },
};
let speakBusy = false;
let speakNextId = null; // Lage, die der Startbildschirm gerade anbietet
function loadSpeak() { return load('sl.speak.' + settings.lang, null); }
function saveSpeak(t) { if (t) save('sl.speak.' + settings.lang, t); else localStorage.removeItem('sl.speak.' + settings.lang); }
function speakSit(id) { return SPEAK_SITUATIONS.find(x => x.id === id) || SPEAK_SITUATIONS[0]; }
function speakPick(not) {
  const list = SPEAK_SITUATIONS.filter(x => x.id !== not && x.id !== load('sl.speaklast', ''));
  return list[Math.floor(Math.random() * list.length)].id;
}
// Kosten in US-Cent, deutsch formatiert
function centText(usd) {
  const c = usd * 100;
  return c < 0.1 ? 'unter 0,1 Cent' : '≈ ' + c.toFixed(1).replace('.', ',') + ' Cent';
}
function renderSpeakIfOpen() { if (location.hash.startsWith('#speak')) views.speak($('#view'), location.hash.split('/')[1]); }

views.speak = function (root, arg) {
  if (talkLocked()) { views.locked(root); return; }
  if (!talkCfg.key) { speakNoKey(root); return; }
  const t = loadSpeak();
  if (arg === 'feedback' && t) { speakFeedback(root, t); return; }
  if (t) { speakChat(root, t); return; }
  speakStart(root);
};

function speakNoKey(root) {
  root.innerHTML = `
    <h1>🎙 Sprechen</h1>
    <div class="card stack">
      <p>Hier redest du mit Claude in einer Alltagslage – in der Bar, beim Arzt, mit dem Vermieter. Danach bekommst du 2–3 Sätze, die besser geklungen hätten, und die kommen automatisch in deine Wiederholung.</p>
      <p>Dafür braucht die App einmal deinen API-Schlüssel (Guthaben auf console.anthropic.com).</p>
      <p class="muted small">Ein Gespräch kostet geschätzt unter 1 Cent (günstigstes Modell Claude Haiku 5.5: 0,10 $ pro 1 Mio. Wörter-Teile rein, 0,50 $ raus).</p>
      <a class="btn primary big" href="#talk/setup" id="sp-setup">Schlüssel einrichten</a>
    </div>`;
  $('#sp-setup', root).onclick = () => sessionStorage.setItem('sl.setupBack', '#speak');
}

function speakStart(root) {
  if (!speakNextId) speakNextId = speakPick();
  const sit = speakSit(speakNextId);
  const month = new Date().toISOString().slice(0, 7);
  const spent = load('sl.usage', {})[month] || 0;
  root.innerHTML = `
    <h1>🎙 Sprechen</h1>
    ${!SR ? '<div class="notice warn">Dieser Browser hat keine Spracherkennung – du kannst tippen. Zum Sprechen Chrome (Android/PC) oder Safari (iPhone) nutzen.</div>' : ''}
    <div class="card" style="text-align:center">
      <div class="muted small">Deine Lage</div>
      <div style="font-size:26px;font-weight:700;margin:8px 0">${esc(sit.label)}</div>
      <div class="muted small">${LANGS[settings.lang].flag} auf ${LANGS[settings.lang].name} · ${SPEAK_TURNS} Antworten von dir · Claude fängt an</div>
    </div>
    <button class="btn primary big" id="sp-go" style="padding:20px;font-size:20px">▶ Los</button>
    <button class="btn big" id="sp-other" style="margin-top:8px">🎲 Andere Lage</button>
    <p class="muted small" style="margin-top:12px">Claude spricht, dann geht dein Mikro an. Antworte, so gut es geht – Fehler sind egal, Pausen auch. Tippe „✓ Fertig“, wenn du fertig bist. Am Ende: 2–3 Sätze, die besser geklungen hätten. Die kommen automatisch in deine Satz-Wiederholung.</p>
    <p class="muted small">Kosten: geschätzt unter 1 Cent pro Gespräch (Claude Haiku 5.5). Diesen Monat auf diesem Gerät: ${centText(spent)}.</p>`;
  $('#sp-other', root).onclick = () => { speakNextId = speakPick(speakNextId); speakStart(root); };
  $('#sp-go', root).onclick = () => {
    if (speakBusy) return;
    save('sl.speaklast', sit.id);
    speakNextId = null;
    const t = { sit: sit.id, system: speakSystem(sit), messages: [], turns: [], cost: 0, n: 0, started: Date.now() };
    saveSpeak(t);
    route();
    speakSend(t, settings.lang === 'it' ? 'Inizia tu, per favore.' : 'Please start.', true);
  };
}

function speakSystem(sit) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  const p = settings.profile;
  const known = knownWordList(200);
  return `You play a short spoken role-play with a German-speaking learner of ${lang} (estimated level ${talkStage().id}). Everything is spoken: your reply is read aloud by text-to-speech and the learner answers by voice through speech recognition, so ignore missing punctuation, capitals and obvious recognition glitches.
Learner: ${p.name || 'unknown name'}${settings.lang === 'it' ? `, ${p.gender === 'f' ? 'female' : 'male'} (use matching endings)` : ''}. The learner plays themselves.
Situation: ${sit.role.replace('{city}', settings.lang === 'it' ? 'Rome' : 'London')} Stay in role the whole time.
Some words the learner knows (orientation only): ${known.length ? known.join(', ') : 'very few'}.
${settings.teen ? '\n' + TEEN_RULES + '\n' : ''}
Rules:
- "reply": only ${lang}, natural and idiomatic, exactly as a native speaker would say it in this situation; naturalness comes before using known words. Short: 1–2 sentences, at most about 25 words. End with a question or something the learner has to react to.
- Do not correct the learner during the conversation; carry on naturally. If you did not understand, ask back as a real person would. If the learner uses German, react in role and continue in ${lang}.
- "translation": German translation of "reply".
- "suggestion": one short, natural ${lang} answer the learner could give next, at their level ("t"), with its German translation ("de"). It is only shown if they get stuck.
- "done": true only when you have closed the scene, otherwise false.${(() => { const top = errTop(); return top.length ? `\n- The learner keeps making these mistakes (German labels with a correct example): ${top.map(x => `"${x.k}" (e.g. "${x.t}")`).join('; ')}. Within the role-play, naturally create 1–2 moments where the learner needs exactly these structures (e.g. ask a question whose natural answer uses them). Never mention the mistakes during the conversation.` : ''; })()}`;
}

async function speakSend(t, text, hidden) {
  if (speakBusy) return;
  speakBusy = true;
  if (!hidden) { t.n = (t.n || 0) + 1; t.turns.push({ role: 'me', text }); }
  const close = !hidden && t.n >= SPEAK_TURNS;
  t.messages.push({ role: 'user', content: close ? [{ type: 'text', text }, { type: 'text', text: '[This was the learner\'s last answer: close the scene now, in role, in one or two sentences, and set "done" to true.]' }] : text });
  saveSpeak(t);
  renderSpeakIfOpen();
  try {
    const { data, content, cost } = await callClaude(t.system, t.messages, SPEAK_SCHEMA, 3000, { model: SPEAK_MODEL, effort: 'low' });
    t.messages.push({ role: 'assistant', content });
    t.cost += cost;
    t.turns.push({ role: 'ai', text: data.reply, tr: data.translation });
    t.sug = data.suggestion && data.suggestion.t ? data.suggestion : null;
    t.hint = false;
    t.done = !!data.done || close || t.n >= SPEAK_MAX;
    if (!hidden) addXP(5);
    saveSpeak(t);
    speakBusy = false;
    renderSpeakIfOpen();
    speak(data.reply, {
      onend: () => {
        if (!location.hash.startsWith('#speak') || location.hash === '#speak/feedback' || speakBusy) return;
        const cur = loadSpeak();
        if (!cur) return;
        if (cur.done) { location.hash = '#speak/feedback'; return; }
        const b = $('#sp-mic');
        if (b && !activeDictation) b.click();
      },
    });
  } catch (e) {
    t.messages.pop();
    if (!hidden) { t.turns.pop(); t.n--; }
    if (!t.messages.length) saveSpeak(null); else saveSpeak(t);
    speakBusy = false;
    toast(e.message);
    renderSpeakIfOpen();
  }
}

function speakChat(root, t) {
  const sit = speakSit(t.sit);
  root.innerHTML = `
    <div class="row between"><b>🎙 ${esc(sit.label)}</b><span class="muted small">${t.n || 0}/${SPEAK_TURNS} · ${centText(t.cost)}</span></div>
    <div class="chat" id="chat" style="margin-top:10px">
      ${t.turns.map((x, i) => x.role === 'me' ? `<div class="bubble me">${esc(x.text)}</div>` : `
        <div class="bubble">${esc(x.text)}
          <div class="tr" id="sp-tr-${i}" hidden>${esc(x.tr)}</div>
          <div class="tools"><button class="btn small" data-play="${i}">🔊</button><button class="btn small" data-tr="${i}">DE</button></div>
        </div>`).join('')}
      ${speakBusy ? '<div class="typing">… antwortet</div>' : ''}
    </div>
    <div class="talkbar">
      ${t.done ? '<button class="btn primary big" id="sp-fb">📝 Auswertung: bessere Sätze</button>' : `
        ${t.sug && !speakBusy ? `<div class="card small" id="sp-hintbox" style="margin-bottom:6px;padding:10px 12px"${t.hint ? '' : ' hidden'}><b>${esc(t.sug.t)}</b> <button class="btn small" id="sp-hint-say">🔊</button><br><span class="muted">${esc(t.sug.de)}</span></div>
          ${t.hint ? '' : '<button class="btn small" id="sp-help" style="margin-bottom:6px">💡 Hilfe</button>'}` : ''}
        ${SR ? '<button class="btn primary big" id="sp-mic" style="padding:18px;font-size:20px">🎙 Antworten</button><p class="muted small" id="sp-live" style="margin:4px 0 0">Pausen sind okay – tippe „✓ Fertig“, wenn du fertig bist.</p>' : ''}
        <div class="row" style="margin-top:6px"><input type="text" id="sp-text" class="grow" placeholder="oder tippen …"><button class="btn" id="sp-send">➤</button></div>
        <div class="row" style="margin-top:6px"><button class="btn small" id="sp-end">Beenden & auswerten</button><button class="btn small danger" id="sp-drop">Abbrechen</button></div>`}
    </div>`;
  window.scrollTo(0, document.body.scrollHeight);
  $$('[data-play]', root).forEach(b => { b.onclick = () => speak(t.turns[b.dataset.play].text); });
  $$('[data-tr]', root).forEach(b => { b.onclick = () => { const el = $('#sp-tr-' + b.dataset.tr, root); el.hidden = !el.hidden; }; });
  if ($('#sp-fb', root)) { $('#sp-fb', root).onclick = () => { location.hash = '#speak/feedback'; }; return; }
  if ($('#sp-help', root)) $('#sp-help', root).onclick = () => { t.hint = true; saveSpeak(t); $('#sp-hintbox', root).hidden = false; $('#sp-help', root).remove(); };
  if ($('#sp-hint-say', root)) $('#sp-hint-say', root).onclick = () => speak(t.sug.t);
  const answer = text => { const cur = loadSpeak(); if (cur && !speakBusy && text) speakSend(cur, text); };
  if ($('#sp-mic', root)) micToggle($('#sp-mic', root), '🎙 Antworten', answer, live => { $('#sp-live', root).textContent = live || '…'; });
  const sendText = () => { const v = $('#sp-text', root).value.trim(); if (v && !speakBusy) { cancelDictation(); answer(v); } };
  $('#sp-send', root).onclick = sendText;
  $('#sp-text', root).addEventListener('keydown', e => { if (e.key === 'Enter') sendText(); });
  $('#sp-end', root).onclick = () => {
    cancelDictation(); stopAudio();
    if (t.n) location.hash = '#speak/feedback'; else { saveSpeak(null); route(); }
  };
  $('#sp-drop', root).onclick = () => { cancelDictation(); stopAudio(); saveSpeak(null); route(); };
}

async function speakFeedback(root, t) {
  if (!t.n) { saveSpeak(null); location.hash = '#speak'; return; }
  const sit = speakSit(t.sit);
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  root.innerHTML = `<h1>📝 Bessere Sätze</h1><div class="card"><p class="typing">Claude sucht die Sätze heraus …</p></div>`;
  const transcript = t.turns.map(x => (x.role === 'me' ? 'Learner: ' : 'Partner: ') + x.text).join('\n');
  let fb;
  try {
    const r = await callClaude(
      `${settings.teen ? TEEN_RULES + '\n\n' : ''}You coach a German-speaking ${lang} learner (level ${talkStage().id}) after a short spoken role-play. The goal is everyday speaking, not grammar knowledge.
Pick the 2–3 learner answers where a better sentence helps most in real life (mistakes, unnatural or German-sounding phrasing, German words, or answers that were too short). For each:
- "said": what the learner said, verbatim.
- "t": how a native speaker would naturally say THE SAME THING in this situation – one short, reusable ${lang} sentence (max. about 12 words), natural and idiomatic. Keep the learner's meaning and content: do not add things they did not say (no extra drinks, dishes, names …). Write numbers as words.
- "d": natural German translation of "t".
- "why": explanation in simple German like a good teacher, du-Form, 1–2 short sentences: a rule of thumb or an aha moment (for example "avevo: -vo heißt ich, früher"). No grammar jargon; if a grammar word is unavoidable, explain it in brackets.
Ignore punctuation, capitals and likely speech-recognition glitches. Think about what the learner probably MEANT: a word that sounds similar to the right one may be a recognition error (e.g. "bisogna" for "ho bisogno di" = ich brauche). Then say in "why" what they probably wanted to say and that it was nearly right, instead of only explaining the wrong word. If the learner spoke very well, still give 2 sentences that would sound even more native.
${errPatternRule()}
"summary": 1–2 encouraging German sentences: what went well and one thing to watch.`,
      [{ role: 'user', content: `Situation: ${sit.role.replace('{city}', settings.lang === 'it' ? 'Rome' : 'London')}\n\n${transcript}` }],
      SPEAK_FB_SCHEMA, 3000, { model: SPEAK_MODEL, effort: 'low' });
    fb = r.data;
    t.cost += r.cost;
  } catch (e) {
    root.innerHTML = `<h1>📝 Bessere Sätze</h1><div class="card"><p>${esc(e.message)}</p><div class="row"><button class="btn" id="retry">Nochmal</button><button class="btn danger" id="drop">Ohne Auswertung beenden</button></div></div>`;
    $('#retry', root).onclick = () => route();
    $('#drop', root).onclick = () => { saveSpeak(null); location.hash = '#speak'; };
    return;
  }
  // Sätze sofort in die Insel „Sprechen“ – neue Sätze daraus kommen in der Satz-Wiederholung zuerst dran (prio)
  const id = 'speak-' + settings.lang;
  let isl = state.islands.find(i => i.id === id);
  if (!isl) { isl = { id, title: 'Sprechen', icon: '🎙', sentences: [], ts: Date.now() }; state.islands.push(isl); }
  const sents = (fb.sentences || []).filter(s => s.t && s.t.trim()).slice(0, 3);
  const ids = sents.map(s => {
    const old = isl.sentences.find(x => x.t === s.t.trim());
    if (old) return old.id;
    const x = { id: 's:' + uid(), t: s.t.trim(), d: s.d.trim(), why: s.why.trim(), said: s.said, prio: 1, ts: Date.now() };
    isl.sentences.push(x);
    return x.id;
  });
  isl.ts = Date.now();
  errNote(sents);
  const l = dayLog();
  l.talks = (l.talks || 0) + 1;
  persist();
  saveSpeak(null);
  root.innerHTML = `
    <h1>📝 Bessere Sätze</h1>
    <div class="card"><p>${esc(fb.summary)}</p><p class="muted small">${esc(sit.label)} · ${t.n} Antworten von dir · Kosten ${centText(t.cost)}</p></div>
    ${sents.length ? `<ul class="list card">${sents.map((s, i) => `<li><button class="btn small" data-p="${i}">🔊</button><div class="grow">
        ${s.said ? `<div class="d" style="text-decoration:line-through">${esc(s.said)}</div>` : ''}
        <div class="t">${esc(s.t)}</div><div class="d">${esc(s.d)}</div>
        <div class="why small">💡 <b>Warum so?</b> ${esc(s.why)}</div></div></li>`).join('')}</ul>
      <p class="muted small">✓ Schon in deiner Satz-Wiederholung (Insel „Sprechen“) – kommen bei den neuen Sätzen zuerst dran.</p>
      <button class="btn primary big" id="sp-practice">▶ Gleich üben</button>` : ''}
    <a class="btn big" href="#speak" style="display:block;margin-top:8px">🎙 Noch ein Gespräch</a>
    <a class="btn big" href="#home" style="display:block;margin-top:8px">Fertig</a>`;
  $$('[data-p]', root).forEach(b => { b.onclick = () => speak(sents[b.dataset.p].t); });
  if ($('#sp-practice', root)) $('#sp-practice', root).onclick = () => {
    root.innerHTML = '<h1>▶ Gleich üben</h1><div id="pane"></div>';
    recallSession($('#pane', root), ids, {
      big: 'sentence', introNew: true, wordHelp: true, typing: true,
      emptyText: 'Diese Sätze sind schon in der Wiederholung.',
      doneExtra: '<a class="btn big" href="#speak">🎙 Noch ein Gespräch</a>',
      get: sid => { const s = findSentence(sid); return s && { t: s.t, d: s.d, why: s.why, isNew: !state.srs[sid], note: state.notes[sid] }; },
      gloss: sid => { const s = findSentence(sid); return s && s.gloss && s.gloss.length ? s.gloss : null; },
      check: checkSentenceUI,
    });
  };
}


// ---------- 🔁 Dauerfehler (01.01.2027, 4-Wochen-Plan) ----------
// Bei jeder Rückmeldung (🎙 Sprechen, 🎤 Sprech-Probe) nennt Claude zu jedem besseren Satz die Gewohnheit dahinter
// („pattern“, kurzes deutsches Stichwort). Die App zählt sie in state.errs = { Stichwort: { n, ts, t, d, why } }.
// Was 2× oder öfter vorkommt, ist ein Dauerfehler: Claude baut in 🎙 Sprechen gezielt Momente ein, in denen genau das
// gebraucht wird, und die Karte „Deine Dauerfehler“ zeigt den richtigen Satz. Keine Mehrkosten (ein paar Wörter mehr).
function errPatternRule() {
  const known = Object.keys(state.errs || {}).slice(-30);
  return `"pattern": the underlying habit behind this mistake as a short German label (2–6 words, e.g. "sono statt ho bei Bewegung", "Verb-Endung für ich: -o", "deutsche Wortstellung"), so repeated mistakes can be counted. ${known.length ? `If it is the same habit as one of these existing labels, copy that label exactly: ${JSON.stringify(known)}. ` : ''}Use "" if the sentence only sounds more natural and there was no real mistake.`;
}
function errNote(sents) {
  const e = state.errs || (state.errs = {});
  (sents || []).forEach(x => {
    const k = String(x.pattern || '').trim().slice(0, 60);
    if (!k || !x.t) return;
    const o = e[k] || (e[k] = { n: 0 });
    Object.assign(o, { n: o.n + 1, ts: Date.now(), t: x.t, d: x.d || '', why: x.why || '' });
  });
}
function errTop(n = 3) {
  return Object.entries(state.errs || {}).filter(([, v]) => v.n >= 2).sort((a, b) => b[1].n - a[1].n || b[1].ts - a[1].ts).slice(0, n).map(([k, v]) => Object.assign({ k }, v));
}
function errCard() {
  const top = errTop();
  if (!top.length) return '';
  return `<div class="card" id="err-card"><b>🔁 Deine Dauerfehler</b><p class="muted small" style="margin:2px 0 6px">Kam beim Sprechen mehrmals vor. 🎙 Sprechen baut genau dafür Gelegenheiten ein.</p>
    <ul class="list">${top.map((x, i) => `<li><button class="btn small" data-err="${i}">🔊</button><div class="grow"><div class="small"><b>${esc(x.k)}</b> <span class="muted">· ${x.n}×</span></div>
      <div class="t">${esc(x.t)}</div><div class="d">${esc(x.d)}</div>${x.why ? `<div class="why small">💡 ${esc(x.why)}</div>` : ''}</div></li>`).join('')}</ul></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-err]');
  if (!b) return;
  const x = errTop()[Number(b.dataset.err)];
  if (x) speak(x.t);
});

// ---------- ▶ Los (01.01.2027, 4-Wochen-Plan): ein Knopf, die App entscheidet ----------
// Ricky lernt spontan zwischendurch und verliert sich bei zu viel Auswahl. Er wählt nur, wie viel Zeit er hat
// (3 / 10 / 30 Min., gemerkt in settings.losMin), die App stellt die Schritte zusammen, das Erledigte bekommt ✓.
// Reihenfolge nach dem 4-Wochen-Plan: Sprech-Probe (wenn fällig) → Häppchen → 🎙 Sprechen → Karten. Kostenlos
// (Sprechen und die Rückmeldung der Sprech-Probe nutzen Claude wie bisher).
const LOS_MINS = [30, 10, 3];
function dayStartMs() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
function losSteps(min) {
  const l = dayLog(), t0 = dayStartMs(), out = [];
  const sp = speakTests(), lastSp = sp[sp.length - 1];
  const spDue = SR && (!lastSp || spDays(lastSp.ts) >= 7);
  const spToday = lastSp && lastSp.ts >= t0;
  if (min >= 30 && (spDue || spToday)) out.push({ id: 'probe', href: '#sprechprobe', title: '🎤 Sprech-Probe', why: '3 Min. erzählen – deine Messlatte für diese Woche', done: !!spToday });
  const ser = bitesActive();
  if (ser && min >= 10) {
    const b = bitesBook(ser.id), ok = bitesOk(b && b.chapters[0]);
    const doneToday = Object.values(ok).some(ts => ts >= t0);
    const k = b && b.chapters[0].chain && b.chapters[0].chain.k < ser.bites.length ? b.chapters[0].chain.k : 0;
    out.push({ id: 'bite', href: `#bites/${ser.id}`, title: `🍬 Häppchen: ${ser.bites[k].title}`, why: `${ser.title} · 4 Zeilen, nur Ton, ca. 5 Min.`, done: doneToday });
  }
  if (talkCfg.key && !talkLocked() && min >= 10) out.push({ id: 'speak', href: '#speak', title: '🎙 Sprechen', why: 'kurzes Alltagsgespräch, danach 2–3 bessere Sätze', done: (l.talks || 0) > 0 });
  const dueW = Math.min(dueIds(isWordId).length, wordBudget()), dueS = dueIds(id => id.startsWith('s:')).length;
  if (dueS && (min >= 30 || min === 3)) out.push({ id: 'sent', href: '#review', title: `🔁 Sätze: ${Math.min(dueS, 10)} fällige`, why: 'die verbesserten Sätze aus dem Sprechen kommen zuerst', done: false });
  if (dueW) out.push({ id: 'words', href: '#vocab/recall', title: `🃏 Wörter: ${bitesText(Math.min(dueW, min === 3 ? settings.bite : dueW))}`, why: 'fällige Karten, je Häppchen wenige Minuten', done: false });
  if (!out.some(x => !x.done) && ser && min < 10) {
    out.push({ id: 'bite', href: `#bites/${ser.id}`, title: '🍬 Ein Häppchen', why: `${ser.title} · eher 5 Min.`, done: false });
  }
  return out.slice(0, min === 3 ? 1 : min === 10 ? 3 : 5);
}
// 01.01.2027 (Ricky: „Was heute am besten dran ist, soll auf einen Blick oben stehen, ein Tipp und ich bin da“):
// Standard = „Heute“ (alle Schritte, auch Sprech-Probe); ganz oben genau eine Empfehlung mit Grund. Zeitwahl nur zweitrangig.
// „Gerade unterwegs?“: Übungen nur über Ton (Häppchen, Auto-Modus). Kein Druck nach Pausen: es gibt nichts nachzuholen.
const LOS_LABEL = { 30: 'Heute', 10: 'nur 10 Min.', 3: 'nur 3 Min.' };
function losCard() {
  const min = LOS_MINS.includes(settings.losMin) ? settings.losMin : 30;
  const steps = losSteps(min), next = steps.find(x => !x.done), rest = steps.filter(x => x !== next);
  const ser = bitesActive();
  const onTheGo = [ser && next && next.id !== 'bite' ? `<a href="#bites/${ser.id}">🍬 Häppchen (nur Ton)</a>` : '', '<a href="#drive">🚗 Auto-Modus</a>'].filter(Boolean).join(' · ');
  return `<div class="card plan" id="los">
    <div style="margin-bottom:6px"><b>${next ? '👉 Heute dran' : 'Heute'}</b></div>
    ${next ? `<a class="btn primary big" id="los-go" href="${next.href}" style="display:block;text-align:center">▶ ${esc(next.title)}</a>
      <p class="small" id="los-why" style="margin:6px 0 0">${esc(next.why)}</p>`
      : '<p style="margin:4px 0"><b>✅ Das Wichtigste für heute ist geschafft.</b> <span class="small">Mehr geht immer, muss aber nicht.</span></p>'}
    ${rest.length ? `<details style="margin-top:8px"><summary class="small">Danach (${rest.length})</summary>${rest.map(st => `<a class="plan-step" href="${st.href}"><span class="num">${st.done ? '✓' : '·'}</span><span class="grow"><b>${esc(st.title)}</b><span class="meta">${esc(st.why)}</span></span><span>›</span></a>`).join('')}</details>` : ''}
    ${(() => { const sp = speakTests(), last = sp[sp.length - 1]; return last && last.ts >= dayStartMs() ? `<p class="small" id="los-sp" style="margin:8px 0 0">🎤 Deine Sprech-Probe von heute: <a href="#sprechprobe/last">📝 Ergebnis ansehen</a> · <a href="#sprechprobe">🔁 nochmal erzählen</a></p>` : ''; })()}
    <p class="small" id="los-go-away" style="margin:8px 0 0">🚶 Gerade unterwegs? ${onTheGo}</p>
    <div class="chips" style="margin:8px 0 0">${LOS_MINS.map(m => `<button class="chip${m === min ? ' on' : ''}" data-los="${m}">${LOS_LABEL[m]}</button>`).join('')}</div>
  </div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-los]');
  if (!b) return;
  settings.losMin = Number(b.dataset.los); saveSettings();
  const c = $('#los'); if (c) c.outerHTML = losCard();
});

// ---------- 🎤 Sprech-Probe (01.01.2027, Ricky: Ziel „in 4 Wochen sprechen“, braucht eine Messlatte) ----------
// Immer dieselbe Frage („Wie war dein Tag?“), 3 Minuten frei erzählen. Die App zählt Wörter, Wörter pro Minute und
// verschiedene Wörter; mit Claude-Schlüssel gibt Claude Haiku 3 bessere Sätze (geschätzt unter 1 Cent), die in die
// Satz-Wiederholung kommen (Insel „Sprech-Probe“). Am besten einmal pro Woche, aber nicht gesperrt (eigenes Tempo).
// Gespeichert: state.speakTests = [{ ts, secs, said, words, uniq, wpm, fb: { summary, sentences }, cost }]
const SPTEST_SECS = 180;
const SPTEST_Q = {
  it: { t: 'Com’è andata la tua giornata? Raccontami cosa hai fatto oggi e cosa fai ancora.', de: 'Wie war dein Tag? Erzähl, was du heute gemacht hast und was du noch machst.' },
  en: { t: 'How was your day? Tell me what you did today and what you are still going to do.', de: 'Wie war dein Tag? Erzähl, was du heute gemacht hast und was du noch machst.' },
};
const SPTEST_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['summary', 'sentences'],
  properties: {
    summary: { type: 'string' },
    sentences: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['said', 't', 'd', 'why', 'pattern'], properties: { said: { type: 'string' }, t: { type: 'string' }, d: { type: 'string' }, why: { type: 'string' }, pattern: { type: 'string' } } } },
  },
};
function speakTests() { return state.speakTests || (state.speakTests = []); }
function uniqWords(t) { return new Set((t || '').toLowerCase().replace(/\[DE:[^\]]*\]/g, ' ').match(/\p{L}+/gu) || []).size; }
function spDays(ts) { return Math.floor((Date.now() - ts) / 864e5); }
function speakTestLine() {
  const l = speakTests();
  if (!l.length) return '';
  const a = l[0], z = l[l.length - 1];
  return l.length >= 2
    ? `🎤 Sprech-Probe (3 Min.): <b>${a.words}</b> → <b>${z.words}</b> Wörter <span class="muted">(${l.length} Proben)</span>`
    : `🎤 Sprech-Probe (3 Min.): <b>${a.words}</b> Wörter <span class="muted">(dein Startwert)</span>`;
}
function speakTestHomeCard() {
  if (!SR) return '';
  const l = speakTests(), last = l[l.length - 1];
  const due = !last || spDays(last.ts) >= 7;
  const meta = !last ? '3 Minuten erzählen, wie dein Tag war – dein Startwert, kostenlos zu messen'
    : due ? `letzte vor ${spDays(last.ts)} Tagen: ${last.words} Wörter – Zeit für die nächste`
    : `zuletzt ${last.words} Wörter · nächste in ${7 - spDays(last.ts)} Tag${7 - spDays(last.ts) === 1 ? '' : 'en'}`;
  return `<a class="card step${due ? '' : ' done'}" id="home-sptest" href="#sprechprobe"><div class="num">🎤</div><div class="grow"><b>Sprech-Probe${due ? '' : ' ✓'}</b><div class="meta">${meta}</div></div><div>›</div></a>`;
}
function islandAdd(id, title, icon, sents) {
  let isl = state.islands.find(i => i.id === id);
  if (!isl) { isl = { id, title, icon, sentences: [], ts: Date.now() }; state.islands.push(isl); }
  (sents || []).filter(s => s.t && s.t.trim()).slice(0, 3).forEach(s => {
    if (isl.sentences.some(x => x.t === s.t.trim())) return;
    isl.sentences.push({ id: 's:' + uid(), t: s.t.trim(), d: (s.d || '').trim(), why: (s.why || '').trim(), said: s.said, prio: 1, ts: Date.now() });
  });
  isl.ts = Date.now();
}
async function speakTestFeedback(said) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  const q = SPTEST_Q[settings.lang] || SPTEST_Q.it;
  return callClaude(
    `${settings.teen ? TEEN_RULES + '\n\n' : ''}You coach a German-speaking ${lang} learner (level ${talkStage().id}). Once a week the learner answers the same question by voice for up to 3 minutes, to measure progress in free everyday speaking. Input comes from speech recognition: ignore punctuation, capitals and obvious recognition glitches. The goal is everyday speaking, not grammar knowledge.
- "sentences": exactly 3 places where a better sentence helps most for talking about one's own day. "said" = the learner's words verbatim (short), "t" = one short, reusable, natural, idiomatic ${lang} sentence in first person (max. about 12 words) that says what the learner meant – never add content the learner did not say, "d" = natural German translation, "why" = simple German like a good teacher, du-Form, 1–2 short sentences: a rule of thumb or an aha moment (e.g. "ho fatto: so sagst du, was du heute schon gemacht hast"). No grammar jargon; if a grammar word is unavoidable, explain it in brackets. Write numbers as words. "t" is ALWAYS ${lang}.
- If the learner said almost nothing or mostly German, give 3 simple ${lang} sentences about a normal day that fit what they tried to say.
- ${errPatternRule()}
- "summary": 1–2 honest, encouraging German sentences, du-Form: what went well and the one thing to practise next. No empty praise.`,
    [{ role: 'user', content: `Question: ${q.t}\n\nLearner's answer:\n${said}` }],
    SPTEST_SCHEMA, 3000, { model: SPEAK_MODEL, effort: 'low' });
}
views.sprechprobe = function (root, arg) {
  const q = SPTEST_Q[settings.lang] || SPTEST_Q.it;
  const lang = LANGS[settings.lang].name;
  const l = speakTests();
  const chart = () => {
    const xs = speakTests();
    if (!xs.length) return '';
    const max = Math.max(...xs.map(x => x.words), 1);
    return `<div class="card" id="sp-hist"><b>Deine Proben</b><ul class="list" style="margin-top:6px">${xs.map((x, i) => `<li style="display:block"><div class="row between small"><span>${i ? `Probe ${i + 1}` : 'Start'} · ${new Date(x.ts).toLocaleDateString('de-DE')}</span><b>${x.words} Wörter</b></div>
      <div class="progress" style="margin:2px 0;height:8px"><div style="width:${Math.round(x.words / max * 100)}%"></div></div>
      <div class="muted small">${x.wpm} pro Minute · ${x.uniq} verschiedene Wörter · ${Math.round(x.secs / 60 * 10) / 10} Min.</div></li>`).join('')}</ul></div>`;
  };
  const intro = () => {
    const last = l[l.length - 1];
    root.innerHTML = `<h1>🎤 Sprech-Probe</h1>
      <div class="card"><p>Einmal pro Woche dieselbe Frage. Du erzählst bis zu <b>3 Minuten</b> auf ${lang}. Die App zählt, wie viel du sagst – so siehst du schwarz auf weiß, ob es vorwärtsgeht.</p>
        <p class="muted small">Fehler und Pausen sind egal. Einfach weiterreden, auch mit ganz einfachen Sätzen. Nicht vorher üben, sonst stimmt die Messung nicht.</p></div>
      <div class="card"><div class="muted small">Die Frage</div><p class="reader" style="font-size:19px;margin:4px 0" id="sp-q">${esc(q.t)}</p><p class="muted small" style="margin:0">${esc(q.de)}</p>
        <button class="btn small" id="sp-hear" style="margin-top:6px">🔊 Anhören</button></div>
      ${!SR ? '<div class="notice warn">Dieser Browser hat keine Spracherkennung. Bitte Chrome (Android/PC) oder Safari (iPhone) nutzen.</div>'
        : `<button class="btn primary big" id="sp-start" style="padding:18px;font-size:20px;display:block;width:100%">▶ Los (3 Min.)</button>`}
      ${last ? `<p class="muted small">Letzte Probe vor ${spDays(last.ts)} Tag${spDays(last.ts) === 1 ? '' : 'en'}. Am besten misst du im Abstand von etwa einer Woche.</p>` : ''}
      ${chart()}
      ${l.length ? `<a class="btn" href="#sprechprobe" id="sp-lastfb" style="display:block;margin-top:8px">📝 Letzte Probe ansehen: was du gesagt hast${l[l.length - 1].fb ? ' + bessere Sätze' : ''}</a>` : ''}`;
    $('#sp-hear', root).onclick = () => speak(q.t);
    if ($('#sp-start', root)) $('#sp-start', root).onclick = run;
    if ($('#sp-lastfb', root)) $('#sp-lastfb', root).onclick = e => { e.preventDefault(); result(l[l.length - 1], true); };
  };
  const run = () => {
    stopSpeech(); cancelDictation();
    const hash = location.hash, t0 = Date.now();
    let said = '', finished = false;
    root.innerHTML = `<h1>🎤 Erzähl …</h1>
      <div class="card" style="text-align:center"><p class="small" style="margin:0 0 6px">${esc(q.t)}</p>
        <div style="font-size:34px;font-weight:700" id="sp-clock">3:00</div>
        <div class="progress" style="margin-top:8px"><div id="sp-bar" style="width:0%"></div></div>
        <div class="muted small" id="sp-count" style="margin-top:6px">0 Wörter</div></div>
      <p class="muted small" id="sp-live" style="min-height:3em"></p>
      <button class="btn primary big" id="sp-done" style="display:block;width:100%">✓ Fertig</button>
      <button class="btn small" id="sp-cancel" style="margin-top:8px">Abbrechen (nicht speichern)</button>`;
    const d = dictation(t => {
      said = t;
      const c = $('#sp-count'); if (c) c.textContent = countWords(t) + ' Wörter';
      const lv = $('#sp-live'); if (lv) lv.textContent = t.split(/\s+/).slice(-14).join(' ');
    }, null, (SPTEST_SECS + 3) * 1000);
    activeDictation = d;
    const tick = setInterval(() => {
      const s = Math.min(SPTEST_SECS, Math.round((Date.now() - t0) / 1000)), left = SPTEST_SECS - s;
      const c = $('#sp-clock'), b = $('#sp-bar');
      if (c) c.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      if (b) b.style.width = Math.round(s / SPTEST_SECS * 100) + '%';
    }, 500);
    const end = async save => {
      if (finished) return;
      finished = true;
      clearInterval(tick);
      let text = said;
      try { if (save) { d.stop(); text = (await d.done) || said; } else d.cancel(); } catch (e) { toast(e.message); }
      activeDictation = null;
      if (navigator.vibrate) navigator.vibrate(200);
      if (location.hash !== hash) return;
      if (!save) { intro(); return; }
      if (!text.trim()) { toast('Nichts erkannt – nochmal versuchen'); intro(); return; }
      const secs = Math.max(10, Math.min(SPTEST_SECS, Math.round((Date.now() - t0) / 1000)));
      const words = countWords(text);
      const x = { ts: Date.now(), secs, said: text, words, uniq: uniqWords(text), wpm: Math.round(words / (secs / 60)) };
      speakTests().push(x);
      addXP(10); persist();
      result(x);
    };
    d.done.then(() => end(true), e => { toast(e.message); end(false); });
    $('#sp-done', root).onclick = () => end(true);
    $('#sp-cancel', root).onclick = () => end(false);
  };
  const result = async (x, old) => {
    const xs = speakTests(), i = xs.indexOf(x), first = xs[0], prev = i > 0 ? xs[i - 1] : null;
    const cmp = prev ? `<p>Letztes Mal: <b>${prev.words}</b> Wörter → jetzt <b>${x.words}</b>${first !== prev ? ` <span class="muted">(Start: ${first.words})</span>` : ''}</p>
      <p class="small">${x.words > prev.words ? 'Mehr gesagt als letztes Mal. Genau das ist Fortschritt.' : 'Diesmal nicht mehr als letztes Mal. Das passiert: Tagesform, müde, wenig erlebt. Wichtig ist die Richtung über mehrere Wochen.'}</p>`
      : '<p class="small">Das ist dein Startwert. In einer Woche dieselbe Frage nochmal – dann siehst du den Unterschied.</p>';
    root.innerHTML = `<h1>🎤 ${old ? 'Letzte Probe' : 'Geschafft'}</h1>
      <div class="card flash" id="sp-result"><div class="target">${x.words} Wörter</div>
        <p class="small" style="margin:4px 0">${x.wpm} pro Minute · ${x.uniq} verschiedene Wörter · ${Math.round(x.secs / 60 * 10) / 10} Min.</p>${cmp}
        <p class="muted small">Grobe Zählung über die Spracherkennung, nicht genau.</p></div>
      <div class="card small" id="sp-said"><b>Das hast du gesagt</b> <span class="muted">(so hat die App es verstanden)</span><p style="margin:4px 0 0">${esc(x.said)}</p></div>
      <div id="sp-fb">${x.fb ? '' : talkCfg.key && !keyBad() ? '<div class="card">🤖 Claude sucht 3 bessere Sätze für dich …</div>' : '<p class="muted small">Mit Claude-Schlüssel bekämst du hier 3 bessere Sätze (geschätzt unter 1 Cent).</p>'}</div>
      ${chart()}
      <div id="sp-err">${errCard()}</div>
      <a class="btn primary big" href="#home" style="display:block">Fertig</a>`;
    const show = () => {
      const fb = x.fb, box = $('#sp-fb', root);
      if (!fb || !box) return;
      box.innerHTML = `<div class="card"><p>${esc(fb.summary)}</p>${x.cost ? `<p class="muted small">Kosten ${centText(x.cost)}</p>` : ''}</div>
        <ul class="list card">${(fb.sentences || []).map((s, k) => `<li><button class="btn small" data-sp="${k}">🔊</button><div class="grow">
          ${s.said ? `<div class="d" style="text-decoration:line-through">${esc(s.said)}</div>` : ''}<div class="t">${esc(s.t)}</div><div class="d">${esc(s.d)}</div>
          <div class="why small">💡 <b>Warum so?</b> ${esc(s.why)}</div></div></li>`).join('')}</ul>
        <p class="muted small">✓ Diese Sätze sind in deiner Satz-Wiederholung (Insel „Sprech-Probe“) und kommen zuerst dran.</p>`;
      $$('[data-sp]', box).forEach(b => { b.onclick = () => speak(fb.sentences[b.dataset.sp].t); });
    };
    if (x.fb) { show(); return; }
    if (!talkCfg.key || keyBad()) return;
    const hash = location.hash;
    try {
      const r = await speakTestFeedback(x.said);
      x.fb = r.data; x.cost = r.cost;
      islandAdd('sptest-' + settings.lang, 'Sprech-Probe', '🎤', r.data.sentences);
      errNote(r.data.sentences);
      persist();
      if (location.hash === hash) { show(); const ec = $('#sp-err', root); if (ec) ec.innerHTML = errCard(); }
    } catch (e) {
      const box = $('#sp-fb', root);
      if (box) { box.innerHTML = `<div class="notice warn">${esc(e.message)} <button class="btn small" id="sp-retry">Nochmal versuchen</button></div>`; $('#sp-retry', box).onclick = () => result(x, old); }
    }
  };
  // #sprechprobe/last: direkt das letzte Ergebnis (Text + bessere Sätze), z. B. aus „Heute dran“
  if (arg === 'last' && l.length) { result(l[l.length - 1], true); return; }
  intro();
};

views.awards = function (root) {
  checkBadges(true);
  const xp = totalXP();
  const r = rankOf(xp);
  const si = streakInfo();
  root.innerHTML = `
    <h1>⭐ Punkte & Abzeichen</h1>
    <div class="card">
      <div class="row between"><b style="font-size:20px">${r.cur.name}</b><span><b>${xp}</b> Punkte</span></div>
      ${r.next ? `<div class="progress" style="margin-top:8px"><div style="width:${Math.round((xp - r.cur.min) / (r.next.min - r.cur.min) * 100)}%"></div></div>
        <p class="muted small">Noch ${r.next.min - xp} Punkte bis ${r.next.name}.</p>` : ''}
      <p class="small">🔥 ${si.days} Tage in Folge · 🃏 noch ${si.jokersLeft} Joker diese Woche</p>
      <p class="muted small">Punkte gibt es fürs Abrufen (gleich viel für jede Bewertung – ehrlich bewerten lohnt sich), für neue Wörter, Drill, Shadowing, Gespräche, je Lernminute und +20 fürs Tagesziel. Joker: bis zu ${JOKERS_PER_WEEK} verpasste Tage pro Woche halten die Serie.</p>
    </div>
    <div class="badges">
      ${BADGES.map(b => { const got = (state.badges || {})[b.id]; return `<div class="badge ${got ? 'got' : ''}"><span class="bi">${b.icon}</span><b>${esc(b.name)}</b><span class="muted small">${esc(b.desc)}</span>${got ? `<span class="small">✓ ${new Date(got).toLocaleDateString('de-DE')}</span>` : ''}</div>`; }).join('')}
    </div>
    <a class="btn big" href="#week" style="display:block;margin-top:12px">📅 Wochenrückblick</a>`;
};

views.week = function (root, arg) {
  if (arg === 'test') { weekTest(root); return; }
  const cur = weekStart(today());
  const wt = (state.weekTests || {})[cur], wtPrev = (state.weekTests || {})[cur - 7];
  const gDone = grammarList().filter(x => { const s = grammarState()[x.id]; return s && s.done && (s.doneTs || 0) >= cur * 86400000; });
  const a = weekStats(cur), b = weekStats(cur - 7);
  const cmp = (x, y) => (y ? (x > y ? ' <span style="color:var(--good)">▲</span>' : x < y ? ' <span style="color:var(--bad)">▼</span>' : '') : '');
  const row = (label, x, y, f = v => v) => `<tr><td>${label}</td><td><b>${f(x)}</b>${cmp(x, y)}</td><td class="muted">${f(y)}</td></tr>`;
  const newBadges = BADGES.filter(x => (state.badges || {})[x.id] && (state.badges[x.id] / 86400000) >= cur);
  root.innerHTML = `
    <h1>📅 Wochenrückblick</h1>
    <p class="muted small">${LANGS[settings.lang].flag} ${fmtDay(cur)} – heute, verglichen mit der Vorwoche</p>
    <div class="card">
      <table class="wk"><tr><th></th><th>Diese Woche</th><th>Vorwoche</th></tr>
        ${row('⭐ Punkte', a.xp, b.xp)}
        ${row('⏱ Lernzeit', a.minutes, b.minutes, fmtMin)}
        ${row('📅 Lerntage', a.days, b.days)}
        ${row('🧠 Neue Wörter', a.newWords, b.newWords)}
        ${row('🔁 Abfragen', a.reviews, b.reviews)}
        ${row('🎯 Treffer Wörter', a.acc ?? '–', b.acc ?? '–', v => (v === '–' ? v : v + ' %'))}
        ${row('💬 Neue Sätze', a.newSent, b.newSent)}
        ${row('🎙️ Gespräche', a.talks, b.talks)}
        ${row('🌍 Tagesaufträge', a.missionDone, b.missionDone)}
      </table>
    </div>
    <div class="card">
      <b>📝 Wochen-Check</b>
      <p class="small">${wt ? `Diese Woche: <b>${wt.last} %</b>${wt.best > wt.last ? ` (bestes ${wt.best} %)` : ''}${wtPrev ? ` · Vorwoche ${wtPrev.last} %` : ''}` : 'Ca. 15 Fragen, 5 Minuten: Wörter, Hören, Sätze, Grammatik. Ohne KI.'}</p>
      <a class="btn ${wt ? '' : 'primary'}" href="#week/test">${wt ? 'Nochmal machen' : 'Check starten'}</a>
    </div>
    <div class="card">
      <b>Das kannst du jetzt</b>
      <ul class="small" style="margin:6px 0 0;padding-left:18px">
        <li>${secureWordCount()} Wörter sicher (Abstand ≥ 3 Tage) – Stufe ${levelInfo().stage.id}</li>
        <li>${Object.keys(state.srs).filter(id => id.startsWith('s:')).length} Sätze im Training</li>
        ${gDone.length ? `<li>Neu diese Woche: ${gDone.map(x => esc(x.title)).join(', ')}</li>` : ''}
        <li>${grammarList().filter(x => (grammarState()[x.id] || {}).done).length} von ${grammarList().length} Grammatik-Lektionen geschafft</li>
      </ul>
    </div>
    ${newBadges.length ? `<div class="card"><b>Neu diese Woche:</b> ${newBadges.map(x => x.icon + ' ' + esc(x.name)).join(', ')}</div>` : ''}
    <button class="btn primary big" id="wk-share">📤 Woche teilen</button>
    <p class="muted small">Teilt eine kurze Zusammenfassung, z. B. per WhatsApp – gut für ein Familien-Duell.</p>`;
  $('#wk-share', root).onclick = async () => {
    const name = settings.profile.name ? settings.profile.name + ' – ' : '';
    const text = `📚 ${name}Sprachtraining ${LANGS[settings.lang].flag} Woche ab ${fmtDay(cur)}\n⭐ ${a.xp} Punkte · ⏱ ${fmtMin(a.minutes)} · 📅 ${a.days} Tage\n🧠 ${a.newWords} neue Wörter · 🔁 ${a.reviews} Abfragen${a.acc !== null ? ` (${a.acc} % richtig)` : ''}\n💬 ${a.newSent} neue Sätze · 🎙️ ${a.talks} Gespräche · 🔥 Serie ${streakInfo().days} Tage\n${rankOf(totalXP()).cur.name}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('In die Zwischenablage kopiert'); }
    } catch (e) { /* Teilen abgebrochen */ }
  };
};

views.settings = function (root) {
  const voiceOpts = lang => {
    const list = voicesFor(lang);
    if (!list.length) return '<option value="">(keine Stimme gefunden)</option>';
    return `<option value="">Automatisch</option>` + list.map(v => `<option ${settings.voices[lang] === v.name ? 'selected' : ''} value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('');
  };
  root.innerHTML = `
    <h1>⚙️ Einstellungen</h1>
    <div class="card">
      <label for="o-new">Neue Wörter pro Tag</label><input type="number" id="o-new" min="5" max="200" value="${settings.newWords}">
      <label for="o-sent">Neue Sätze pro Tag (Wiederholung)</label><input type="number" id="o-sent" min="0" max="100" value="${settings.newSentences}">
      <label for="o-bite">Häppchen-Größe (Karten, dann kurze Pause)</label><select id="o-bite">${[10, 15, 20, 25].map(n => `<option ${n === settings.bite ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <label>Eigenes Ziel (optional): sichere Wörter bis Datum</label>
      <div class="row"><input type="number" id="o-gw" min="0" max="20000" placeholder="z. B. 1000" value="${settings.goalWords || ''}" class="grow"><input type="date" id="o-gd" value="${esc(settings.goalDate || '')}" class="grow"></div>
      <label for="o-rate">Sprechtempo: <span id="o-rate-v">${settings.rate}</span></label><input type="range" id="o-rate" min="0.5" max="1.2" step="0.05" value="${settings.rate}" style="width:100%">
      <label for="o-var">Englisch-Variante</label>
      <select id="o-var"><option value="en-GB" ${settings.enVariant === 'en-GB' ? 'selected' : ''}>Britisch (en-GB)</option><option value="en-US" ${settings.enVariant === 'en-US' ? 'selected' : ''}>Amerikanisch (en-US)</option></select>
      <label for="o-vit">Stimme Italienisch</label><select id="o-vit">${voiceOpts('it')}</select>
      <label for="o-ven">Stimme Englisch</label><select id="o-ven">${voiceOpts('en')}</select>
      <button class="btn" id="o-test" style="margin-top:10px">🔊 Stimme testen</button>
      <label class="inline" style="margin-top:12px"><input type="checkbox" id="o-emoji" ${settings.emoji === false ? '' : 'checked'}> Emoji auf Wortkarten (nur konkrete Wörter: 🍞 Brot, 🚉 Bahnhof)</label>
    </div>
    <div class="card">
      <b>Über dich</b> <span class="muted small">(für Satzbaukasten & Dialoge)</span>
      <label class="inline" style="margin-top:8px"><input type="checkbox" id="p-teen" ${settings.teen ? 'checked' : ''} ${talkLocked() ? 'disabled' : ''}> Jugend-Modus${talkLocked() ? ' 🔒' : ''}</label>
      <p class="muted small">Altersgerechte Gesprächsthemen und Regeln für Claude, Vorlage-Inseln „Schule“ und „Freunde & Freizeit“, passender Satzbaukasten.</p>
      <label for="p-goal">Tagesziel (Minuten)</label><select id="p-goal">${[10, 15, 20, 30, 45, 60].map(n => `<option ${n === goalMin() ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <label for="p-name">Vorname</label><input type="text" id="p-name" value="${esc(settings.profile.name)}">
      <label for="p-gender">Ich bin</label>
      <select id="p-gender"><option value="m" ${settings.profile.gender === 'm' ? 'selected' : ''}>männlich (sono stanco)</option><option value="f" ${settings.profile.gender === 'f' ? 'selected' : ''}>weiblich (sono stanca)</option></select>
    </div>
    <div class="card" id="lock-card">
      <b>👪 Eltern-Sperre</b>
      ${talkLocked()
        ? `<p class="small">Aktiv: KI-Gespräche (Reden) sind aus, Jugend-Modus ist fest an. Hör-Dialoge, Prüfen und Texte funktionieren weiter, wenn ein <a href="#talk/setup">Claude-Schlüssel</a> eingetragen ist.</p>
          <div class="row"><input type="password" id="lk-pin" inputmode="numeric" placeholder="PIN" class="grow" autocomplete="off"><button class="btn" id="lk-off">Entsperren</button></div>`
        : `<p class="muted small">Für Kinder: schaltet die KI-Gespräche (Reden) ab und den Jugend-Modus fest an. Aufheben nur mit PIN. Gilt nur für dieses Gerät.</p>
          <div class="row"><input type="password" id="lk-pin" inputmode="numeric" placeholder="PIN (mind. 4 Ziffern)" class="grow" autocomplete="off"><input type="password" id="lk-pin2" inputmode="numeric" placeholder="wiederholen" class="grow" autocomplete="off"></div>
          <button class="btn" id="lk-on" style="margin-top:8px">🔒 Sperre einschalten</button>`}
      <p class="muted small">Hinweis: Wer die Browserdaten löscht, löscht auch die Sperre (und den Lernstand).</p>
    </div>
    <div class="card">
      <b>Sync zwischen Geräten (GitHub Gist)</b>
      ${syncCfg.token ? `
        <p class="small">Verbunden${syncCfg.last ? ' · zuletzt ' + new Date(syncCfg.last).toLocaleString('de-DE') : ''}${syncCfg.error ? `<br><span style="color:var(--bad)">Fehler: ${esc(syncCfg.error)}</span>` : ''}</p>
        <div class="row"><button class="btn primary grow" id="y-now">🔄 Jetzt synchronisieren</button><button class="btn danger" id="y-off">Trennen</button></div>
        <p class="muted small">Synchronisiert automatisch beim Start, beim Verlassen der App und alle 10 Minuten.</p>` : `
        <p class="muted small">Dein Fortschritt wird als privates Gist in deinem GitHub-Konto gespeichert. Einmalig: auf github.com → Settings → Developer settings → Personal access tokens → <b>Tokens (classic)</b> → „Generate new token“, nur Haken bei <b>gist</b>, Ablaufdatum wählen. Token auf jedem Gerät hier einfügen.</p>
        <input type="password" id="y-token" placeholder="ghp_…" autocomplete="off">
        <button class="btn primary" id="y-connect" style="margin-top:8px">Verbinden</button>
        <p class="muted small">Das Token liegt im Browserspeicher dieses Geräts und erlaubt nur Zugriff auf deine Gists. Nicht weitergeben.</p>`}
    </div>
    <div class="card">
      <b>Backup</b>
      <p class="muted small">Ohne Sync liegen alle Daten nur in diesem Browser. Browserdaten löschen = Fortschritt weg. Die Backup-Datei enthält kein Token.</p>
      <div class="row"><button class="btn grow" id="o-export">⬇ Exportieren</button><label class="btn grow" style="margin:0;color:var(--text);font-size:16px">⬆ Importieren<input type="file" id="o-import" accept=".json,application/json" hidden></label></div>
    </div>
    <div class="card">
      <b>Zurücksetzen</b>
      <p class="muted small">Löscht Fortschritt, eigene Wörter und Inseln für ${LANGS[settings.lang].name}.</p>
      <button class="btn danger" id="o-reset">${LANGS[settings.lang].name} zurücksetzen</button>
    </div>`;
  const num = (el, min, max, fallback) => { const v = parseInt(el.value, 10); return isNaN(v) ? fallback : Math.min(max, Math.max(min, v)); };
  $('#o-new', root).onchange = e => { settings.newWords = num(e.target, 5, 200, 30); saveSettings(); };
  $('#o-bite', root).onchange = e => { settings.bite = Number(e.target.value); saveSettings(); };
  $('#o-emoji', root).onchange = e => { settings.emoji = e.target.checked; saveSettings(); };
  $('#o-gw', root).onchange = e => { settings.goalWords = Math.max(0, Math.min(20000, Number(e.target.value) || 0)); saveSettings(); };
  $('#o-gd', root).onchange = e => { settings.goalDate = e.target.value; saveSettings(); };
  $('#o-sent', root).onchange = e => { settings.newSentences = num(e.target, 0, 100, 10); saveSettings(); };
  $('#o-rate', root).oninput = e => { settings.rate = Number(e.target.value); $('#o-rate-v', root).textContent = settings.rate; saveSettings(); };
  $('#o-var', root).onchange = e => { settings.enVariant = e.target.value; saveSettings(); };
  $('#o-vit', root).onchange = e => { settings.voices.it = e.target.value; saveSettings(); };
  $('#o-ven', root).onchange = e => { settings.voices.en = e.target.value; saveSettings(); };
  const saveProfile = () => {
    settings.profile.name = $('#p-name', root).value.trim();
    settings.profile.gender = $('#p-gender', root).value;
    settings.profile.ts = Date.now();
    saveSettings();
  };
  $('#p-name', root).onchange = saveProfile;
  $('#p-teen', root).onchange = e => {
    settings.teen = e.target.checked;
    saveSettings();
    if (settings.teen) { const n = ensureTeenIslands(); toast(n ? `Jugend-Modus an – ${n} Vorlage-Inseln hinzugefügt` : 'Jugend-Modus an'); }
    else toast('Jugend-Modus aus');
  };
  $('#p-goal', root).onchange = e => { settings.dailyGoal = Number(e.target.value); saveSettings(); };
  if ($('#lk-on', root)) $('#lk-on', root).onclick = async () => {
    const a = $('#lk-pin', root).value.trim(), b = $('#lk-pin2', root).value.trim();
    if (!/^\d{4,}$/.test(a)) { toast('PIN: mindestens 4 Ziffern'); return; }
    if (a !== b) { toast('PINs stimmen nicht überein'); return; }
    settings.lock = { pin: await pinHash(a) };
    if (!settings.teen) { settings.teen = true; ensureTeenIslands(); }
    saveSettings();
    toast('Sperre aktiv');
    route();
  };
  if ($('#lk-off', root)) $('#lk-off', root).onclick = async () => {
    if ((await pinHash($('#lk-pin', root).value.trim())) !== settings.lock.pin) { toast('Falsche PIN'); return; }
    delete settings.lock;
    saveSettings();
    toast('Sperre aufgehoben');
    route();
  };
  $('#p-gender', root).onchange = saveProfile;
  if ($('#y-connect', root)) {
    $('#y-connect', root).onclick = async () => {
      const token = $('#y-token', root).value.trim();
      if (!token) return;
      syncCfg.token = token;
      syncCfg.gistId = '';
      $('#y-connect', root).textContent = 'Verbinde …';
      await syncNow({ manual: true });
      if (syncCfg.error) { syncCfg.token = ''; saveSync(); } else toast('Sync eingerichtet');
      route();
    };
  } else {
    $('#y-now', root).onclick = async () => {
      $('#y-now', root).textContent = 'Synchronisiere …';
      await syncNow({ manual: true });
      if (!syncCfg.error) toast('Synchronisiert');
      route();
    };
    $('#y-off', root).onclick = () => {
      if (!confirm('Sync auf diesem Gerät trennen? Die Daten im Gist bleiben erhalten.')) return;
      syncCfg.token = ''; syncCfg.gistId = ''; syncCfg.error = '';
      saveSync();
      route();
    };
  }
  $('#o-test', root).onclick = () => speak(settings.lang === 'it' ? 'Ciao! Come stai oggi?' : 'Hello! How are you today?');
  $('#o-export', root).onclick = () => {
    persist();
    const data = { app: 'sprachtraining', version: 1, exported: new Date().toISOString(), settings, data: {} };
    Object.keys(LANGS).forEach(l => { data.data[l] = load(stateKey(l), null); });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `sprachtraining-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#o-import', root).onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'sprachtraining') throw new Error('falsches Format');
      if (!confirm('Aktuelle Daten durch das Backup ersetzen?')) return;
      Object.keys(LANGS).forEach(l => { if (data.data[l]) save(stateKey(l), data.data[l]); });
      Object.assign(settings, data.settings);
      saveSettings();
      state = loadState(settings.lang);
      toast('Backup importiert');
      renderLangSwitch();
      route();
    } catch (err) { toast('Import fehlgeschlagen: ' + err.message); }
  };
  $('#o-reset', root).onclick = () => {
    if (!confirm(`Wirklich alle ${LANGS[settings.lang].name}-Daten löschen?`)) return;
    localStorage.removeItem(stateKey(settings.lang));
    state = loadState(settings.lang);
    state.resetAt = Date.now();
    persist();
    // Mit Sync: zurückgesetzten Stand hochladen, statt ihn wieder mit dem alten zusammenzuführen
    if (syncCfg.token) syncNow({ overwriteLang: settings.lang, manual: true });
    toast('Zurückgesetzt');
    location.hash = '#home';
  };
};

// ---------- Sync über ein privates GitHub-Gist ----------
const SYNC_FILE = 'sprachtraining.json';
const SYNC_DESC = 'Sprachtraining Sync (nicht löschen)';
const syncCfg = Object.assign({ token: '', gistId: '', last: 0, error: '' }, load('sl.sync', {}));
function saveSync() { save('sl.sync', syncCfg); }
let syncing = false;

// Zwei Stände zusammenführen: pro Eintrag gewinnt der neuere Zeitstempel, Gelöschtes bleibt gelöscht.
function mergeState(a, b) {
  a = Object.assign(emptyState(), a);
  b = Object.assign(emptyState(), b);
  // Wurde eine Seite zurückgesetzt, zählt von der anderen nur, was danach entstanden ist.
  if (a.resetAt !== b.resetAt) {
    const [nw, old] = a.resetAt > b.resetAt ? [a, b] : [b, a];
    const keep = x => (x.ts || 0) > nw.resetAt;
    const keepObj = o => Object.fromEntries(Object.entries(o).filter(([, v]) => keep(v)));
    a = nw;
    b = Object.assign(emptyState(), {
      words: old.words.filter(keep),
      builderVerbs: old.builderVerbs.filter(keep),
      islands: old.islands.filter(keep).map(i => Object.assign({}, i, { sentences: i.sentences.filter(keep) })),
      srs: keepObj(old.srs), overrides: keepObj(old.overrides), examples: keepObj(old.examples || {}), log: old.log, deleted: old.deleted, resetAt: nw.resetAt,
    });
  }
  const deleted = {};
  [a.deleted, b.deleted].forEach(d => Object.entries(d).forEach(([k, v]) => { deleted[k] = Math.max(deleted[k] || 0, v); }));
  const alive = (id, ts) => !(deleted[id] && deleted[id] >= (ts || 0));
  const newer = (x, y) => ((y.ts || 0) > (x.ts || 0) ? y : x);
  const byTs = (x = {}, y = {}) => { const o = Object.assign({}, x); Object.entries(y || {}).forEach(([k, v]) => { if (!o[k] || (v.ts || 0) > (o[k].ts || 0)) o[k] = v; }); return o; };
  const mergeList = (la, lb) => {
    const m = new Map();
    la.concat(lb).forEach(x => m.set(x.id, m.has(x.id) ? newer(m.get(x.id), x) : x));
    return [...m.values()].filter(x => alive(x.id, x.ts));
  };
  const im = new Map();
  a.islands.concat(b.islands).forEach(isl => {
    const prev = im.get(isl.id);
    if (!prev) { im.set(isl.id, Object.assign({}, isl)); return; }
    im.set(isl.id, Object.assign({}, newer(prev, isl), { sentences: mergeList(prev.sentences, isl.sentences) }));
  });
  const islands = [...im.values()].filter(i => alive(i.id, i.ts))
    .map(i => Object.assign(i, { sentences: i.sentences.filter(s => alive(s.id, s.ts)) }));
  const srs = {};
  new Set(Object.keys(a.srs).concat(Object.keys(b.srs))).forEach(id => {
    if (!alive(id, 0)) return;
    const x = a.srs[id], y = b.srs[id];
    srs[id] = !x ? y : !y ? x : (y.ts || 0) > (x.ts || 0) ? y : x;
  });
  const notes = {}, noteTs = {};
  new Set(Object.keys(a.notes).concat(Object.keys(b.notes), Object.keys(a.noteTs), Object.keys(b.noteTs))).forEach(id => {
    const useB = (b.noteTs[id] || 0) > (a.noteTs[id] || 0);
    const v = useB ? b.notes[id] : a.notes[id];
    if (v) notes[id] = v;
    noteTs[id] = Math.max(a.noteTs[id] || 0, b.noteTs[id] || 0);
  });
  const overrides = Object.assign({}, a.overrides);
  Object.entries(b.overrides).forEach(([k, v]) => { if (!overrides[k] || (v.ts || 0) > (overrides[k].ts || 0)) overrides[k] = v; });
  const log = {};
  new Set(Object.keys(a.log).concat(Object.keys(b.log))).forEach(day => {
    const x = a.log[day] || { sec: {} }, y = b.log[day] || { sec: {} };
    const out = { sec: {} };
    new Set(Object.keys(x.sec || {}).concat(Object.keys(y.sec || {}))).forEach(k => { out.sec[k] = Math.max((x.sec || {})[k] || 0, (y.sec || {})[k] || 0); });
    new Set(Object.keys(x).concat(Object.keys(y))).forEach(k => { if (k !== 'sec') out[k] = Math.max(x[k] || 0, y[k] || 0); });
    log[day] = out;
  });
  // Unbekannte Felder nicht wegwerfen: erst alles von beiden Seiten übernehmen, dann die gemischten Felder darüber
  return Object.assign({}, b, a, {
    words: mergeList(a.words, b.words), islands, srs, notes, noteTs, overrides, log, deleted, resetAt: a.resetAt,
    badges: Object.assign({}, b.badges || {}, a.badges || {}),
    level: !a.level ? b.level : !b.level ? a.level : (b.level.ts || 0) > (a.level.ts || 0) ? b.level : a.level,
    talkAdjust: (b.talkAdjustTs || 0) > (a.talkAdjustTs || 0) ? b.talkAdjust : a.talkAdjust,
    talkAdjustTs: Math.max(a.talkAdjustTs || 0, b.talkAdjustTs || 0),
    builderVerbs: mergeList(a.builderVerbs, b.builderVerbs),
    texts: mergeList(a.texts || [], b.texts || []),
    grammar: byTs(a.grammar, b.grammar),
    books: mergeList(a.books || [], b.books || []),
    weekTests: byTs(a.weekTests, b.weekTests),
    examples: byTs(a.examples, b.examples),
    rest: byTs(a.rest, b.rest),
    // 01.01.2027: Sprech-Proben und Dauerfehler gingen beim Sync verloren (Schlüssel fehlten hier). Neue Felder bitte hier ergänzen.
    speakTests: (() => { const m = new Map(); (a.speakTests || []).concat(b.speakTests || []).forEach(x => { const o = m.get(x.ts); m.set(x.ts, o && o.fb && !x.fb ? o : x); }); return [...m.values()].sort((x, y) => x.ts - y.ts); })(),
    errs: byTs(a.errs, b.errs),
  });
}

async function gh(path, opts = {}) {
  const res = await fetch('https://api.github.com' + path, Object.assign({}, opts, {
    headers: { Authorization: 'Bearer ' + syncCfg.token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
  }));
  if (res.status === 401) throw new Error('Token ungültig oder abgelaufen');
  if (res.status === 403) throw new Error('Keine Berechtigung – Token braucht „gist“');
  if (res.status === 404) throw new Error('Gist nicht gefunden');
  if (!res.ok) throw new Error('GitHub-Fehler ' + res.status);
  return res.json();
}
function syncPayload() {
  const data = {};
  Object.keys(LANGS).forEach(l => { data[l] = load(stateKey(l), null); });
  return { app: 'sprachtraining', version: 2, updated: new Date().toISOString(), profile: settings.profile, data };
}
async function findOrCreateGist() {
  for (let page = 1; page <= 5; page++) {
    const list = await gh(`/gists?per_page=100&page=${page}`);
    const hit = list.find(g => g.description === SYNC_DESC && g.files[SYNC_FILE]);
    if (hit) return hit.id;
    if (list.length < 100) break;
  }
  const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: SYNC_DESC, public: false, files: { [SYNC_FILE]: { content: JSON.stringify(syncPayload()) } } }) });
  return g.id;
}
// overwriteLang: diese Sprache nicht zusammenführen, sondern lokalen Stand hochladen (nach Zurücksetzen)
async function syncNow(opts = {}) {
  if (!syncCfg.token || syncing) return false;
  syncing = true;
  persist();
  const before = JSON.stringify(state);
  try {
    if (!syncCfg.gistId) syncCfg.gistId = await findOrCreateGist();
    const g = await gh('/gists/' + syncCfg.gistId);
    const f = g.files[SYNC_FILE];
    let remote = null;
    if (f) {
      const text = f.truncated ? await (await fetch(f.raw_url)).text() : f.content;
      remote = JSON.parse(text);
    }
    if (remote && remote.data) {
      Object.keys(LANGS).forEach(l => {
        if (l === opts.overwriteLang) return;
        const loc = load(stateKey(l), null), rem = remote.data[l];
        if (rem) save(stateKey(l), loc ? mergeState(loc, rem) : rem);
      });
      if (remote.profile && (remote.profile.ts || 0) > (settings.profile.ts || 0)) { settings.profile = remote.profile; saveSettings(); }
    }
    state = loadState(settings.lang);
    await gh('/gists/' + syncCfg.gistId, { method: 'PATCH', body: JSON.stringify({ files: { [SYNC_FILE]: { content: JSON.stringify(syncPayload()) } } }) });
    syncCfg.last = Date.now();
    syncCfg.error = '';
    saveSync();
    return JSON.stringify(state) !== before;
  } catch (e) {
    syncCfg.error = e.message;
    saveSync();
    if (opts.manual) toast('Sync fehlgeschlagen: ' + e.message);
    return false;
  } finally {
    syncing = false;
  }
}
// Nach einem Sync, der Daten geändert hat, die Ansicht neu aufbauen (sonst arbeitet sie mit altem Stand).
// ---------- 🧭 „Was jetzt?“-Coach (26.12.2026) ----------
// Wunsch Ricky: ein verlässlicher Ansprechpartner in der App. Man schildert die Lage („bin mit dem Hund draußen, komme beim
// Nacherzählen nicht weiter“), der Coach kennt den Lernstand, sagt kurz, was jetzt hilft, gibt bei Bedarf 1–3 Sätze zum
// Üben und startet genau eine passende Übung. Antwort wird vorgelesen (unterwegs ohne Hinsehen). Claude Haiku, geschätzt
// unter 0,1 Cent pro Frage. Verlauf nur im Browser (sl.coach), die letzten Nachrichten gehen als Gespräch mit.
const COACH_ACTIONS = {
  chain: { icon: '🎧', label: 'Geschichte mitsprechen', what: 'audio only, no screen needed: the current chapter in small pieces – listen, repeat, say it from a German hint, retell; the story grows piece by piece. Best when the learner is out walking or stuck at retelling.' },
  drive: { icon: '🚗', label: 'Auto-Modus', what: 'audio only: due flashcards (words + sentences) and new words by voice. For driving or walking.' },
  dialog: { icon: '🗣️', label: 'Gespräche mitsprechen', what: 'audio only: 12 fixed everyday dialogues to listen to and speak along. No microphone.' },
  read: { icon: '📖', label: 'Kapitel lesen / hören', what: 'needs the screen: read or listen to the current chapter, then 3 questions.' },
  retell: { icon: '🗣', label: 'Nacherzählen', what: 'needs the screen: retell the chapter freely with keywords, Claude corrects it.' },
  flow: { icon: '⏱', label: '4-3-2', what: 'retell the same chapter in 4, 3 and 2 minutes for fluency (only after retelling once).' },
  vocab: { icon: '🃏', label: 'Wörter abfragen', what: 'needs the screen: flashcard round with due and new words.' },
  review: { icon: '🔁', label: 'Sätze wiederholen', what: 'needs the screen: flashcard round with sentences.' },
  speak: { icon: '🎙', label: 'Sprechen mit Claude', what: 'short spoken role play (bar, doctor …) with Claude, then better sentences.' },
  none: { icon: '', label: '', what: 'no exercise now (e.g. the learner should rest or has done enough).' },
};
function coachHref(a) {
  const ct = chainTarget(), b = ct && ct.book, ch = ct && ct.ch;
  return { chain: ct && ct.href, drive: '#drive', dialog: dialoge().length ? '#dialog' : null, read: ch && `#read/${b.id}~${ch.n}`, retell: ch && `#read/${b.id}~${ch.n}~retell`,
    flow: ch && ch.retell && (ch.retell.fb || ch.retell.ok) ? `#read/${b.id}~${ch.n}~flow` : null, vocab: '#vocab', review: '#review', speak: '#speak', none: null }[a] || null;
}
// Lernstand in Kurzform für den Coach
function coachState() {
  const ct = chainTarget();
  const out = {
    language: LANGS[settings.lang].name, level: talkStage().id, safeWords: levelInfo().words,
    now: new Date().toLocaleString('de-DE', { weekday: 'long', hour: '2-digit', minute: '2-digit' }),
    daysSinceLastPractice: pauseDays() || 0, minutesPracticedToday: minutesToday(),
    dueWords: Math.min(dueIds(isWordId).length, wordBudget()), dueSentences: dueIds(id => id.startsWith('s:')).length, newWordsLeftToday: newWordsLeft(),
    availableActions: Object.keys(COACH_ACTIONS).filter(a => a === 'none' || coachHref(a)),
  };
  if (ct) {
    const { book, ch } = ct, st = storyState(book), r = ch.retell || {};
    out.story = {
      title: book.title, chapter: `${ch.n} of ${st.goal}`, chapterTitle: ch.title,
      steps: chapterSteps(book, ch).map(s => (s.done ? 'done: ' : 'open: ') + s.title),
      chapterRead: !!ch.readTs, mitsprechen: chainInfo(ch),
      lastRetelling: r.said ? r.said.slice(0, 400) : r.draft ? r.draft.slice(0, 400) : '',
      text: ch.sentences.map(s => s.t + ' = ' + s.de).join('\n').slice(0, 5000),
    };
  }
  return out;
}
const COACH_SCHEMA = { type: 'object', additionalProperties: false, required: ['reply', 'practice', 'action'], properties: {
  reply: { type: 'string' },
  practice: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['t', 'de'], properties: { t: { type: 'string' }, de: { type: 'string' } } } },
  action: { type: 'string', enum: Object.keys(COACH_ACTIONS) },
} };
function coachSystem(stateObj) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  return `You are the learner's personal language coach inside a ${lang} learning app – a reliable, warm, honest person they can always ask "what now?". The learner is German, a beginner, learns for everyday speaking (not grammar), often spontaneously in short moments (walking the dog, on the way to work, in the car). They get stuck when there are too many options, so always give exactly ONE clear next step.
Facts you may use: short, spontaneous sessions spread over the day are fine and often better than one long block. After a break of a few days it is normal that a retelling only gives 2–3 sentences; the jump from listening to free retelling is big, so make the step smaller (repeat, then say it from a German hint, then retell a small piece). Do not invent facts about the learner beyond the data below.
Answer:
- "reply": German, du-Form, plain words, no jargon, max. 4 short sentences – it is read aloud while the learner may be walking. First react to their situation (honest, encouraging, not flattering), then say the one next step. If they ask a question, answer it.
- "practice": 0–3 short ${lang} sentences (max. ~8 words each, ideally from the current chapter text, simplified if needed) the learner can say right now, with natural German "de". Only when it helps (e.g. stuck at retelling); otherwise [].
- "action": exactly one of availableActions that fits the situation. If they cannot look at the screen, choose an audio-only action (chain, drive, dialog). "none" only if no exercise fits.
Available exercises: ${Object.entries(COACH_ACTIONS).map(([k, v]) => `${k} = ${v.what}`).join(' | ')}
Learner data (JSON): ${JSON.stringify(stateObj)}`;
}
const COACH_KEEP = 8; // so viele Nachrichten gehen als Verlauf mit
const COACH_CHIPS = ['🐕 Bin unterwegs, kann nicht aufs Handy schauen', '😩 Komme beim Nacherzählen nicht weiter', '⏱ Hab nur 5 Minuten', '🤷 Wenig Lust, aber ein bisschen geht'];
let coachBusy = false, coachTok = null;
function coachLoad() { return load('sl.coach.' + settings.lang, []); }
async function coachSpeak(m) {
  const tok = coachTok = {};
  const alive = () => coachTok === tok && location.hash.startsWith('#coach');
  await speakP(m.reply, { lang: 'de' });
  for (const p of m.practice || []) {
    if (!alive()) return;
    await speakP(p.de, { lang: 'de' });
    if (!alive()) return;
    await speakP(p.t);
    if (!alive()) return;
    await wait(1500);
  }
}
// opts.screen: sichtbarer Text der Seite (Chatfenster); opts.onUpdate statt Coach-Seite neu zeichnen; opts.quiet: nicht vorlesen
async function coachAsk(root, text, opts = {}) {
  text = String(text || '').trim();
  if (!text || coachBusy) return;
  const hist = coachLoad();
  hist.push({ role: 'user', text, ts: Date.now() });
  save('sl.coach.' + settings.lang, hist);
  const redraw = () => { if (opts.onUpdate) opts.onUpdate(); else if (location.hash.startsWith('#coach')) views.coach(root); };
  coachBusy = true; redraw();
  try {
    const msgs = hist.slice(-COACH_KEEP).map(m => ({ role: m.role, content: m.role === 'user' ? m.text : JSON.stringify({ reply: m.reply, practice: m.practice || [], action: m.action }) }));
    while (msgs.length && msgs[0].role !== 'user') msgs.shift();
    const sys = coachSystem(coachState()) + (opts.screen ? `\nThe learner opened the chat on this app page (${opts.screen.page}). Visible screen text (it may contain a card, sentence, correction by the app or a chapter):\n---\n${opts.screen.text}\n---\nIf they ask about something on the screen, answer that directly like a good teacher, honestly. If an earlier correction by the app was wrong, missed what they meant, or was based on a speech-recognition mistake (e.g. "bisogna" heard instead of "ho bisogno"), say so plainly. Only suggest an action if it really helps; "none" is fine here.` : '');
    const r = await callClaude(sys, msgs, COACH_SCHEMA, 1500, { model: SPEAK_MODEL, effort: 'low' });
    const d = r.data;
    hist.push({ role: 'assistant', reply: d.reply, practice: (d.practice || []).slice(0, 3), action: coachHref(d.action) ? d.action : 'none', cost: r.cost, ts: Date.now() });
    save('sl.coach.' + settings.lang, hist.slice(-30));
    coachBusy = false;
    if (opts.onUpdate) { opts.onUpdate(); return; }
    if (!location.hash.startsWith('#coach')) return;
    views.coach(root);
    if (!opts.quiet) coachSpeak(hist[hist.length - 1]);
  } catch (e) {
    coachBusy = false;
    if (!isKeyError(e.message)) toast(e.message); // abgelehnter Schlüssel: kleiner Hinweis oben statt Fehlermeldung
    redraw();
  }
}
// ---------- „Was jetzt?“ – zwei schnelle Wege nur über Ton (27.12.2026) ----------
// Wunsch Ricky: neben dem Gespräch mit dem Coach (1) mit einem Tipp kurz an der eigenen Geschichte weitermachen, nach
// 1–2 Tagen Pause erst in Schwung kommen statt aus dem Nichts nacherzählen; (2) „Wo bin ich gerade?“: Umgebung auf Deutsch
// schildern, dann eine kurze Abfrage dazu auf seinem Stand („Was heißt Baum?“ + einfache Fragen zur Lage).
// Gemeinsamer Ton-Baukasten wie im Auto-Modus/Mitsprechen: driveRun, Piep, Antwort nicht bewertet, „Pause“/„Stopp“.
function audioPanel(prefix, extra = '') {
  return `<div class="drive" id="${prefix}-box">
      <div class="drive-main">
        <div id="${prefix}-phase" class="drive-phase"></div>
        <div id="${prefix}-text" class="drive-text"></div>
        <div id="${prefix}-de" class="muted"></div>
        <div id="dv-heard" class="muted small"></div>
        <div id="dv-err" class="notice warn" role="alert" hidden></div>
      </div>
      <div class="row" id="${prefix}-ctl">
        <button class="btn drive-btn grow" id="${prefix}-pause">Pause</button>
        <button class="btn drive-btn grow" id="${prefix}-skip">⏭</button>
        <button class="btn drive-btn grow" id="${prefix}-end">Beenden</button>
      </div>${extra}
    </div>`;
}
// Startet eine Ton-Runde im Panel; fn bekommt Hilfsfunktionen. Ergebnis: true = zu Ende, false = abgebrochen/verlassen.
// opts.ctl: Runde lässt sich über Knöpfe/Chat steuern (quizCmd): nochmal, leichter, langsamer
async function audioSession(root, prefix, fn, opts = {}) {
  driveStop();
  const run = driveRun = { stop: false, paused: false, abort: null, wake: null, skip: false, again: false, ctl: !!opts.ctl };
  listening = true;
  // 🐢 Langsamer: Sprechtempo nur für diese Runde senken (nicht gespeichert, am Ende zurück)
  const baseRate = settings.rate;
  run.setRate = () => { settings.rate = load('sl.quickopt', {}).slow ? (baseRate || 1) * 0.8 : baseRate; };
  if (run.ctl) run.setRate();
  const set = (id, t) => { const e = $(id, root); if (e) e.textContent = t || ''; };
  const paint = (phase, t, de, live) => {
    set(`#${prefix}-phase`, phase); set(`#${prefix}-text`, t); set(`#${prefix}-de`, de); set('#dv-heard', '');
    const p = $(`#${prefix}-phase`, root); if (p) p.classList.toggle('live', !!live);
  };
  const heard = t => set('#dv-heard', '„' + t + '“');
  const btnP = $(`#${prefix}-pause`, root);
  $(`#${prefix}-ctl`, root).hidden = false;
  btnP.onclick = () => { run.paused = !run.paused; btnP.textContent = run.paused ? 'Weiter' : 'Pause'; run.abort && run.abort(); };
  $(`#${prefix}-skip`, root).onclick = () => { run.skip = true; run.abort && run.abort(); };
  $(`#${prefix}-end`, root).onclick = () => { run.stop = true; run.abort && run.abort(); };
  await driveWake();
  const alive = () => driveRun === run && !run.stop;
  const cut = () => !alive() || run.paused || run.skip || run.again || run.easier;
  const gap = ms => new Promise(res => { const end = () => { clearTimeout(t); if (run.abort === end) run.abort = null; res(); }; const t = setTimeout(end, ms); run.abort = end; });
  const k = {
    run, paint, alive, cut, gap,
    sayDe: async t => { if (!cut()) await driveSay(t, true); },
    sayIt: async t => { if (!cut()) await driveSay(t, false); },
    // Satz einer Geschichte: Google-Stimmen mit Personen, wenn eingerichtet
    sayLine: async (book, s, next) => {
      if (cut()) return;
      const token = { stop: false }, stop = () => { token.stop = true; stopSpeech(); };
      run.abort = stop;
      await readSentence(book, s, token, next);
      if (run.abort === stop) run.abort = null;
    },
    // Piep → zuhören (Lernsprache), nur „Pause“/„Stopp“ zählen
    turn: async (maxMs, settle = DRIVE_SETTLE_MS, talkMax = DRIVE_TALK_MAX, lang = langCode()) => {
      if (cut()) return '';
      if (!SR) { await driveBeep('answer'); if (!cut()) await gap(maxMs + 3000); return ''; }
      const t = await driveHear(maxMs, lang, heard, settle, true, false, 'answer', talkMax);
      const cmd = driveParseCommand(t, true);
      if (cmd === 'stop') run.stop = true;
      if (cmd === 'pause') run.paused = true;
      return t;
    },
    step: async f => {
      do {
        if (run.paused && alive()) {
          paint('Pausiert – sag „weiter“', '', '');
          await driveSay('Pausiert. Sag weiter, wenn es weitergehen soll.', true);
          while (run.paused && alive()) {
            if (!SR) { await wait(300); continue; }
            const cmd = driveParseCommand(await driveHear(30000, 'de-DE', heard));
            if (cmd === 'stop') run.stop = true;
            if (cmd === 'resume') run.paused = false;
          }
          btnP.textContent = 'Pause';
        }
        if (!alive()) return;
        run.skip = false; run.again = false;
        await f();
      } while ((run.paused || run.again) && alive()); // 🔁 Nochmal: Schritt von vorn
      run.skip = false; run.again = false;
    },
  };
  let ok = false;
  try { await fn(k); ok = alive(); } finally {
    settings.rate = baseRate;
    const still = driveRun === run;
    driveStop();
    persist();
    if (!still) ok = false;
  }
  const c = $(`#${prefix}-ctl`, root); if (c) c.hidden = true;
  return ok;
}

// ---- (1) 📖 Kurz meine Geschichte (Umbau 27.12.2026, Rückmeldung Ricky)
// Vorher: „Was passiert dann?“ verlangte den nächsten Satz auswendig, Aufwärmen ohne Pause, monotone gleiche Ansagen.
// Jetzt: nie etwas aus dem Nichts sagen müssen – die Antwort steckt in der Frage. Pro Runde 2–3 Sätze der Geschichte:
// ① hören (Lernsprache + Deutsch) → nachsprechen (Piep, wartet bis gesprochen; Stille → nochmal vorsagen statt weiterrennen)
// ② Ja/Nein-Frage („Luigi vive in Toscana?“ → „Sì“) ③ eins von beiden („triste o felice?“ → „triste“) ④ kleine W-Frage
// („Chi è triste?“ → „Mario è triste“). Schwerer erst, wenn das Leichte sitzt: Stufe pro Satz in ch.quiz.lv (grobe Prüfung
// der erkannten Antwort); falsch/still → Lösung hören, nachsprechen, Rest der Stufen für diesen Satz kommt nächstes Mal.
// Fragen schreibt Claude Haiku einmal pro Kapitel (geschätzt unter 1 Cent), danach gespeichert und kostenlos.
// Ohne Schlüssel: nur hören + nachsprechen. Steuerung: 🐢 Langsamer, ⏳ Mehr Zeit, 🔁 Nochmal, 🪶 Leichter (Knöpfe + 💬 Chat).
const QUIZ_SCHEMA = { type: 'object', additionalProperties: false, required: ['items'], properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false,
  required: ['i', 'yn_q', 'yn_a', 'yn_full', 'or_q', 'or_a', 'wh_q', 'wh_a', 'wh_key', 'hint'], properties: {
    i: { type: 'integer' }, yn_q: { type: 'string' }, yn_a: { type: 'string', enum: ['sì', 'no', 'yes'] }, yn_full: { type: 'string' },
    or_q: { type: 'string' }, or_a: { type: 'string' }, wh_q: { type: 'string' }, wh_a: { type: 'string' }, wh_key: { type: 'string' }, hint: { type: 'string' } } } } } };
async function chapterQuiz(book, ch) {
  if (ch.quiz && ch.quiz.items && ch.quiz.items.length) return ch.quiz;
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  const r = await callClaude(`You make very easy spoken comprehension questions for a German beginner (level ${talkStage().id}) who listens to a ${lang} story. The answer must always be contained in the question, so the learner never has to remember anything by heart.
For EVERY numbered sentence write, in ${lang}, short and natural (max. ~7 words per question):
- yn_q: a yes/no question about this sentence; yn_a: ${settings.lang === 'it' ? '"sì" or "no"' : '"yes" or "no"'} (mix both over the chapter); yn_full: short full answer, e.g. "Sì, Luigi vive in Toscana." / "No, Mario è triste."
- or_q: an either-or question offering the right word and one wrong word, e.g. "Mario è triste o felice?"; or_a: just the right word(s).
- wh_q: a simple who/what/where question whose answer is a short sentence with words from the question, e.g. "Chi è triste?"; wh_a: the short answer sentence, e.g. "Mario è triste."; wh_key: the 1–2 key words that must appear in a good answer, e.g. "Mario".
- hint: a German teacher's tip for when the learner is stuck on this sentence, du-Form, max. 2 short sentences, spoken aloud: a vivid picture to imagine, a memory hook, a related word the learner may know, or what happened just before in the story (e.g. "Stell dir Mario allein am Fenster vor – triste klingt wie traurig."). Word relations must be TRUE (e.g. triste ~ trist, villaggio ~ Village) – if you are not sure, use a picture or the story context instead; never invent an etymology. Do not give away the answer word directly.
Use only everyday words from the story. Numbers as words.`,
    [{ role: 'user', content: ch.sentences.map((x, i) => `${i}: ${x.t}`).join('\n') }], QUIZ_SCHEMA, 8000, { model: SPEAK_MODEL, effort: 'low' });
  ch.quiz = { items: (r.data.items || []).filter(x => ch.sentences[x.i]), lv: {}, pos: 0, cost: r.cost };
  book.ts = Date.now(); persist();
  return ch.quiz;
}
// Grobe Prüfung der gesprochenen Antwort (Spracherkennung ist ungenau, darum großzügig)
function quizNorm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
function quizHit(heard, want, yn) {
  const h = ' ' + quizNorm(heard) + ' ';
  if (!h.trim()) return null; // nichts gehört
  if (yn) { const w = quizNorm(want); const yes = /\b(si|yes|yeah|certo|esatto)\b/.test(h), no = /\bno\b/.test(h); return w === 'no' ? no && !yes : yes && !no; }
  const keys = quizNorm(want).split(' ').filter(x => x.length > 2);
  return keys.length ? keys.every(k => h.includes(k.slice(0, Math.max(3, k.length - 1)))) : h.includes(quizNorm(want));
}
// Wie ein Mensch, der dabei ist: abwechselnde, kurze Sätze; Lob nur, wenn die Antwort passte
const QUIZ_SAY = {
  start: ['Okay, kurz in deine Geschichte.', 'Na, dann los. Ganz entspannt.', 'Schön, dass du da bist. Kurz und locker.', 'Komm, wir machen ein kleines Stück.'],
  back: ['Lange nicht gehört. Erst mal nur reinhören.', 'Kurz auffrischen, ganz ohne Druck.', 'Wir hören erst mal rein.'],
  listen: ['Hör mal.', 'Pass auf.', 'Hier.', 'Hör zu.', ''],
  repeat: ['Sag du mal.', 'Jetzt du.', 'Sprich mit.', 'Einfach nachsagen.', 'Du bist dran.'],
  again: ['Ich sag es nochmal, ganz ruhig.', 'Nochmal, langsam.', 'Hör nochmal hin.'],
  good: ['Genau.', 'Ja, super.', 'Richtig.', 'Passt.', 'Sehr gut.', 'Stimmt.'],
  near: ['Fast. So heißt es:', 'Knapp. Hör mal:', 'Beinahe. Richtig ist:'],
  silent: ['Kein Problem. Die Antwort ist:', 'Macht nichts. Hör mal:', 'Alles gut. So geht es:'],
  copy: ['Sag es einfach nach.', 'Nachsagen reicht.', 'Einmal nachsagen.'],
  questions: ['Jetzt ein paar leichte Fragen. Die Antwort steckt immer in der Frage.', 'Und jetzt ein paar Fragen dazu. Ein Wort reicht.', 'Kleine Fragen. Ganz einfach.'],
  end: ['Das war\'s schon. Vielleicht schaffst du noch eine?', 'Fertig für jetzt. Noch eine kleine Runde?', 'Gut gemacht. Wenn du magst, noch eine.', 'Schon vorbei. Lust auf noch eine?'],
  endHard: ['Für heute reicht das. Nächstes Mal wird es leichter.', 'Okay, das war viel. Beim nächsten Mal sitzt mehr.'],
};
const quizLast = {};
function quizLine(kind) { const a = QUIZ_SAY[kind]; let x; do { x = a[Math.floor(Math.random() * a.length)]; } while (a.length > 1 && x === quizLast[kind]); quizLast[kind] = x; return x; }
// Nächste 2–3 Sätze, die noch nicht ganz sitzen (Stufe < 3), ab der gemerkten Stelle
function quizPick(ch, quiz, n = 3) {
  const S = ch.sentences, lv = quiz.lv || {}, total = S.length;
  const out = [];
  for (let k = 0; k < total && out.length < n; k++) { const i = ((quiz.pos || 0) + k) % total; if ((lv[i] || 0) < 3 && wordCount(S[i].t) > 1) out.push(i); }
  return out.sort((a, b) => a - b);
}
function quickStoryView(root) {
  const ct = chainTarget();
  if (!ct) { root.innerHTML = `<h1>📖 Kurz meine Geschichte</h1><p>Du hast noch keine Geschichte.</p><a class="btn primary big" href="#read">📖 Geschichte aussuchen</a>`; return; }
  const { book, ch } = ct, S = ch.sentences;
  const opt = Object.assign({ slow: false, time: false }, load('sl.quickopt', {}));
  root.innerHTML = `<div class="row between small"><a href="#coach">‹ Was jetzt?</a><a href="${ct.href}">🎧 Mitsprechen</a></div>
    <h1>📖 Kurz meine Geschichte</h1>
    <p class="muted small" id="qs-status">${esc(book.title)} · ${esc(ch.title)}</p>
    ${audioPanel('qs', `<div class="chips" id="qs-tune" style="margin-top:8px">
        <button class="chip ${opt.slow ? 'on' : ''}" data-q="slow">🐢 Langsamer</button><button class="chip ${opt.time ? 'on' : ''}" data-q="time">⏳ Mehr Zeit</button>
        <button class="chip" data-q="again">🔁 Nochmal</button><button class="chip" data-q="easier">🪶 Leichter</button></div>
      <div id="qs-after" hidden style="margin-top:10px">
      <button class="btn primary big" id="qs-more" style="width:100%">🔁 Noch eine</button>
      <a class="btn big" href="${ct.href}" id="qs-chain" style="display:block;margin-top:8px;text-align:center">🎧 Mitsprechen (frei erzählen)</a>
      <a class="btn small" href="#coach" style="margin-top:8px">Fertig</a></div>`)}
    <p class="muted small" id="qs-note">Etwa 2 Minuten, nur Ton. Ein Wort reicht als Antwort.</p>`;
  $$('#qs-tune [data-q]', root).forEach(b => { b.onclick = () => quizCmd(b.dataset.q); });
  const go = async first => {
    $('#qs-after', root).hidden = true;
    let quiz = null;
    if (talkCfg.key && !keyBad()) {
      $('#qs-phase', root).textContent = ch.quiz ? '' : '🤖 Fragen werden vorbereitet …';
      try { quiz = await chapterQuiz(book, ch); } catch (e) { if (!isKeyError(e.message)) toast(e.message + ' – heute nur hören und nachsprechen.'); }
      if (!location.hash.startsWith('#coach/story')) return;
    }
    if (!quiz) { ch.quiz = ch.quiz || { items: [], lv: {}, pos: 0 }; quiz = ch.quiz; $('#qs-note', root).textContent = 'Ohne Claude-Schlüssel heute nur hören und nachsprechen (kostenlos).'; }
    const byI = Object.fromEntries((quiz.items || []).map(x => [x.i, x]));
    quiz.lv = quiz.lv || {};
    if (!quizPick(ch, quiz).length) { quiz.lv = {}; quiz.pos = 0; } // alles sitzt → von vorn, nächste Runde
    const pick = quizPick(ch, quiz);
    const last = Math.max((ch.chain && ch.chain.ts) || 0, quiz.ts || 0, ch.readTs || 0);
    const away = last && Date.now() - last > 86400000;
    let wrong = 0;
    const done = await audioSession(root, 'qs', async k => {
      const f = () => (load('sl.quickopt', {}).time ? 1.7 : 1); // Zeitfenster
      const listenSent = async i => { k.paint('Hör zu', S[i].t, S[i].de); await k.sayLine(book, S[i]); await k.sayDe(S[i].de); };
      // Nachsprechen: wartet, bis gesprochen wurde; Stille → einmal nochmal vorsagen
      const repeatSent = async (i, line = 'repeat') => {
        for (let t = 0; t < 2 && !k.cut(); t++) {
          k.paint(quizLine(t ? 'again' : line), S[i].t, S[i].de, true);
          const heard = await k.turn((4000 + 400 * wordCount(S[i].t)) * f(), 1800 * f(), DRIVE_TALK_MAX * f());
          if (heard || k.cut()) return;
          await k.sayDe(quizLine('again')); await k.sayLine(book, S[i]);
        }
      };
      // Hängt es, hilft zuerst ein Lehrer-Tipp (Bild, Eselsbrücke, Zusammenhang) und ein zweiter Versuch, dann erst die Lösung
      const ask = async (q, want, full, yn, hint) => {
        k.paint('Frage', q, '', true);
        await k.sayIt(q);
        if (k.cut()) return false;
        let heard = await k.turn(6000 * f(), 1500 * f());
        if (k.cut()) return false;
        let ok = quizHit(heard, want, yn);
        if (!ok && hint && !k.run.hintUsed) {
          k.run.hintUsed = true; // ein Tipp pro Satz reicht
          k.paint('Tipp', q, hint);
          await k.sayDe(hint); if (k.cut()) return false;
          await k.sayIt(q); if (k.cut()) return false;
          k.paint('Frage', q, hint, true);
          heard = await k.turn(6000 * f(), 1500 * f());
          if (k.cut()) return false;
          ok = quizHit(heard, want, yn);
        }
        if (ok) { k.paint(quizLine('good'), full, ''); await k.sayDe(quizLine('good')); await k.sayIt(full); return true; }
        k.paint(ok === null ? 'Macht nichts' : 'Fast', full, '');
        await k.sayDe(quizLine(ok === null ? 'silent' : 'near')); await k.sayIt(full);
        k.paint(quizLine('copy'), full, '', true);
        await k.turn(4000 * f(), 1500 * f());
        return false;
      };
      await k.step(async () => { k.paint('', '', ''); await k.sayDe(first ? quizLine(away ? 'back' : 'start') : quizLine('listen') || 'Weiter geht\'s.'); });
      for (const i of pick) {
        if (!k.alive()) break;
        k.run.easier = false; k.run.hintUsed = false;
        const basic = async () => { await k.step(async () => { const l = quizLine('listen'); if (l) await k.sayDe(l); await listenSent(i); }); await k.step(async () => { await repeatSent(i); }); };
        // 🪶 Leichter: diesen Satz nur nochmal hören und nachsagen, Fragen erst nächstes Mal
        const easy = async () => { k.run.easier = false; quiz.lv[i] = 0; persist(); await basic(); };
        await basic();
        if (k.run.easier) { await easy(); continue; }
        const q = byI[i];
        if (!q) continue;
        if (pick.indexOf(i) === 0) await k.step(async () => { await k.sayDe(quizLine('questions')); });
        const stages = [[q.yn_q, q.yn_a, q.yn_full, true, q.hint], [q.or_q, q.or_a, q.or_a, false, q.hint], [q.wh_q, q.wh_key || q.wh_a, q.wh_a, false, q.hint]];
        for (let st = quiz.lv[i] || 0; st < 3 && k.alive() && !k.run.easier; st++) {
          let ok = false;
          await k.step(async () => { ok = await ask(...stages[st]); });
          if (k.run.easier) break;
          if (!ok) { wrong++; break; }
          quiz.lv[i] = st + 1;
        }
        if (k.run.easier) await easy();
        persist();
      }
      if (k.alive()) { const l = quizLine(wrong > pick.length ? 'endHard' : 'end'); k.paint('Geschafft', '', l); await k.sayDe(l); }
    }, { ctl: true });
    if (!location.hash.startsWith('#coach/story')) return;
    if (done && pick.length) { quiz.pos = (pick[pick.length - 1] + 1) % S.length; quiz.ts = Date.now(); dayLog().quick = (dayLog().quick || 0) + 1; addXP(2); book.ts = Date.now(); persist(); }
    $('#qs-after', root).hidden = false;
    $('#qs-more', root).onclick = () => go(false);
  };
  go(true);
}
// Steuerung während einer Ton-Runde (Knöpfe und 💬 Chat): langsamer/mehr Zeit bleiben gespeichert, nochmal/leichter wirken sofort
function quizCmd(c) {
  const o = load('sl.quickopt', {});
  if (c === 'slow' || c === 'time') {
    o[c] = !o[c]; save('sl.quickopt', o);
    $$(`#qs-tune [data-q="${c}"]`).forEach(b => b.classList.toggle('on', !!o[c]));
    if (c === 'slow' && driveRun && driveRun.ctl) driveRun.setRate && driveRun.setRate();
    toast(c === 'slow' ? (o.slow ? '🐢 Langsamer' : 'Normales Tempo') : (o.time ? '⏳ Mehr Zeit' : 'Normale Zeit'));
    return true;
  }
  const r = driveRun;
  if (!r || !r.ctl) return false;
  if (c === 'again') { r.again = true; r.abort && r.abort(); toast('🔁 Nochmal'); }
  else if (c === 'easier') { r.easier = true; r.abort && r.abort(); toast('🪶 Leichter: nur hören und nachsagen'); }
  else if (c === 'pause') { r.paused = true; r.abort && r.abort(); }
  else if (c === 'skip') { r.skip = true; r.abort && r.abort(); }
  else if (c === 'stop') { r.stop = true; r.abort && r.abort(); }
  else return false;
  return true;
}
// Freitext aus dem Chat in einen Befehl übersetzen (ohne Claude)
function quizCmdFromText(t) {
  const s = String(t || '').toLowerCase();
  if (/langsam/.test(s)) return 'slow';
  if (/mehr zeit|zu schnell|schneller nicht|zeit lassen/.test(s)) return 'time';
  if (/nochmal|noch mal|wiederhol/.test(s)) return 'again';
  if (/leicht|einfach|zu schwer|schwierig/.test(s)) return 'easier';
  if (/^\s*(pause|stopp?|beenden|weiter|überspringen)\s*$/.test(s)) return { pause: 'pause', stop: 'stop', stopp: 'stop', beenden: 'stop', weiter: 'skip', 'überspringen': 'skip' }[s.trim()];
  return null;
}

// ---- (2) 📍 Wo bin ich gerade? Lage auf Deutsch → Claude Haiku macht 6–8 kurze Aufgaben dazu (geschätzt etwa 0,1 Cent)
const HERE_SCHEMA = { type: 'object', additionalProperties: false, required: ['intro', 'items'], properties: {
  intro: { type: 'string' },
  items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'ask', 't', 'de', 'known'], properties: {
    kind: { type: 'string', enum: ['word', 'question'] }, ask: { type: 'string' }, t: { type: 'string' }, de: { type: 'string' }, known: { type: 'boolean' } } } },
} };
function knownWordsSample(max = 150) {
  return Object.keys(state.srs).filter(id => isWordId(id) && (state.srs[id].reps || 0) > 0).map(wordById).filter(Boolean).slice(-max).map(w => w.t);
}
async function hereQuiz(place) {
  const lang = settings.lang === 'it' ? 'Italian' : 'British English';
  return callClaude(`You make a tiny spoken practice round for a German beginner learning ${lang} (level ${talkStage().id}) for everyday speaking. The learner is out and about and told you in German where they are and what they see. It runs audio-only (they cannot look at the screen).
Make 6–8 items about exactly this place and moment, easy first:
- about 5 "word" items: things they can see or do there. "ask" = German question to be read aloud, e.g. "Was heißt der Baum?" (with article). "t" = the ${lang} answer with article, numbers as words. "de" = German meaning.
- 2–3 "question" items: a very simple ${lang} question about the situation (max. ~6 words) they can answer, e.g. "Che tempo fa oggi?". "ask" = that ${lang} question, "t" = a short natural sample answer in ${lang} (max. ~8 words) using the place, "de" = German translation of the question.
Prefer words the learner already knows (list below) mixed with a few useful new ones; set "known" = true if the answer word is in the list. Natural, idiomatic language.
"intro": one short, warm German sentence (du-Form) that reacts to the place, e.g. "Schön, eine Runde im Park! Los geht's."
Known words: ${JSON.stringify(knownWordsSample())}`,
    [{ role: 'user', content: place }], HERE_SCHEMA, 2000, { model: SPEAK_MODEL, effort: 'low' });
}
// Ohne (funktionierenden) Claude-Schlüssel: Abfrage mit Wörtern, die schon im Training sind – kostenlos
function hereOffline() {
  const ws = shuffle(Object.keys(state.srs).filter(id => isWordId(id) && (state.srs[id].reps || 0) > 0).map(wordById).filter(w => w && w.t && w.d));
  const pool = ws.length >= 4 ? ws : shuffle(allWords().filter(w => w.t && w.d)).slice(0, 20);
  return { intro: 'Heute ohne Claude: Ich frage dich Wörter ab, die du schon kennst.', items: pool.slice(0, 7).map(w => { const it = numberCard({ t: w.t, d: w.d }); const de = String(splitMeaning(it.d, w.id).de || '').replace(/\s*\(.*?\)/g, '').trim(); return { kind: 'word', ask: 'Was heißt ' + de + '?', t: it.t, de, known: true }; }) };
}
let hereBusy = false;
function hereView(root) {
  const last = load('sl.herequiz.' + settings.lang, null);
  root.innerHTML = `<div class="small"><a href="#coach">‹ Was jetzt?</a></div>
    <h1>📍 Wo bin ich gerade?</h1>
    <div id="hq-ask">
      <p class="muted">Erzähl auf Deutsch, wo du bist und was du siehst – zum Beispiel „Ich bin mit dem Hund im Wald, es regnet“. Dann frage ich dich ein paar Sachen dazu, auf deinem Stand, nur über Ton.</p>
      ${SR ? '<button class="btn primary big" id="hq-mic" style="padding:18px;font-size:20px;width:100%">🎙 Sag, wo du bist</button>' : ''}
      <textarea id="hq-text" rows="2" placeholder="z. B. im Park mit dem Hund, viele Bäume, ein Café" style="margin-top:8px">${esc(last ? last.place : '')}</textarea>
      <button class="btn big" id="hq-go" ${hereBusy ? 'disabled' : ''}>${hereBusy ? '🤖 Moment …' : '▶ Los'}</button>
      <p class="muted small">${talkCfg.key && !keyBad() ? 'Claude Haiku, geschätzt etwa 0,1 Cent pro Runde.' : 'Ohne funktionierenden Claude-Schlüssel frage ich Wörter ab, die du schon kennst (kostenlos).'}</p>
      ${keyNotice()}
    </div>
    <div id="hq-run" hidden>${audioPanel('hq')}<div id="hq-result"></div></div>`;
  const ta = $('#hq-text', root);
  const start = async place => {
    place = String(place || '').trim();
    if (!place || hereBusy) { if (!place) toast('Erst sagen, wo du bist'); return; }
    hereBusy = true; $('#hq-go', root).disabled = true; $('#hq-go', root).textContent = '🤖 Moment …';
    let r = null;
    if (talkCfg.key && !keyBad()) { try { r = await hereQuiz(place); } catch (e) { if (!isKeyError(e.message)) toast(e.message + ' – ich frage dich bekannte Wörter ab.'); } }
    if (!r) r = { data: hereOffline(), cost: 0 }; // nie mit Fehlermeldung stehen bleiben
    hereBusy = false;
    if (!location.hash.startsWith('#coach/here')) return;
    const items = (r.data.items || []).filter(x => x.ask && x.t).slice(0, 8);
    save('sl.herequiz.' + settings.lang, { place, items, ts: Date.now(), cost: r.cost });
    $('#hq-ask', root).hidden = true; $('#hq-run', root).hidden = false;
    await audioSession(root, 'hq', async k => {
      await k.step(async () => { k.paint('📍 ' + place, '', r.data.intro); await k.sayDe(r.data.intro); });
      for (const it of items) {
        if (!k.alive()) break;
        await k.step(async () => {
          const isQ = it.kind === 'question';
          k.paint(isQ ? 'Antworte' : 'Was heißt …?', isQ ? it.ask : '', isQ ? it.de : it.ask);
          if (isQ) await k.sayIt(it.ask); else await k.sayDe(it.ask);
          k.paint(isQ ? 'Antworte' : 'Was heißt …?', isQ ? it.ask : '', isQ ? it.de : it.ask, true);
          await k.turn(isQ ? CHAIN_HINT_MS : DRIVE_ANSWER_MS);
          if (k.cut()) return;
          k.paint(isQ ? 'Zum Beispiel' : 'Lösung', it.t, it.de); await k.sayIt(it.t);
        });
      }
      if (k.alive()) { k.paint('Fertig', '', ''); await k.sayDe('Fertig. Gut gemacht.'); }
    });
    if (!location.hash.startsWith('#coach/here')) return;
    dayLog().here = (dayLog().here || 0) + 1; addXP(2); persist();
    const exists = t => allWords().some(w => w.t.toLowerCase() === t.toLowerCase());
    const fresh = items.filter(x => x.kind === 'word' && !exists(x.t));
    $('#hq-result', root).innerHTML = `<ul class="list card">${items.map(x => `<li><div class="grow"><div class="t">${esc(x.t)}</div><div class="d">${esc(x.kind === 'question' ? x.ask + ' – ' + x.de : x.de)}</div></div></li>`).join('')}</ul>
      ${fresh.length ? `<button class="btn primary big" id="hq-add" style="width:100%">➕ ${fresh.length} ${fresh.length === 1 ? 'neues Wort' : 'neue Wörter'} in meine Karten</button>` : ''}
      <button class="btn big" id="hq-again" style="width:100%;margin-top:8px">📍 Neuer Ort</button>`;
    const add = $('#hq-add', root);
    if (add) add.onclick = () => { fresh.forEach(x => { if (!exists(x.t)) state.words.push({ id: 'u:' + uid(), t: x.t, d: x.de, ts: Date.now() }); }); persist(); add.disabled = true; add.textContent = '✓ In deinen Karten'; };
    $('#hq-again', root).onclick = () => hereView(root);
  };
  $('#hq-go', root).onclick = () => { cancelDictation(); start(ta.value); };
  const mic = $('#hq-mic', root);
  if (mic) micToggle(mic, '🎙 Sag, wo du bist', t => { ta.value = t; start(t); }, live => { ta.value = live || ''; }, 'de-DE');
}

views.coach = function (root, arg) {
  if (talkLocked()) { views.locked(root); return; }
  if (arg === 'story') { quickStoryView(root); return; }
  if (arg === 'here') { hereView(root); return; }
  if (!talkCfg.key) {
    root.innerHTML = `<h1>🧭 Was jetzt?</h1><div class="card stack"><p>Hier erzählst du, wo du gerade bist und was los ist – der Coach kennt deinen Lernstand und sagt dir, was jetzt am meisten bringt.</p>
      <p>Dafür braucht die App einmal deinen Claude-Schlüssel.</p><a class="btn primary big" href="#talk/setup" id="co-setup">Schlüssel einrichten</a></div>
      ${chainTarget() ? `<a class="btn big" id="co-story" href="#coach/story">📖 Ohne Schlüssel: Kurz meine Geschichte</a>` : ''}
      <a class="btn big" id="co-here" href="#coach/here" style="margin-top:8px">📍 Wo bin ich gerade? (ohne Schlüssel: bekannte Wörter)</a>`;
    $('#co-setup', root).onclick = () => sessionStorage.setItem('sl.setupBack', '#coach');
    return;
  }
  const hist = coachLoad();
  const last = hist.slice(-6);
  const spent = hist.reduce((n, m) => n + (m.cost || 0), 0);
  root.innerHTML = `<h1>🧭 Was jetzt?</h1>
    <div class="row" id="co-quick" style="gap:8px;margin-bottom:12px">
      ${chainTarget() ? `<a class="btn primary big grow" id="co-story" href="#coach/story" style="text-align:center">📖 Kurz meine Geschichte<br><span class="small">Stand + kurze Übung, nur Ton</span></a>` : ''}
      <a class="btn big grow" id="co-here" href="#coach/here" style="text-align:center">📍 Wo bin ich gerade?<br><span class="small">kurze Abfrage zu deiner Umgebung</span></a>
    </div>
    ${keyNotice()}
    <p class="small muted" style="margin:0 0 6px">Oder erzähl mir, was los ist:</p>
    ${last.length ? `<div class="stack" id="co-hist">${last.map((m, i) => m.role === 'user' ? `<div class="card small" style="margin-left:24px"><b>Du:</b> ${esc(m.text)}</div>`
      : `<div class="card coach-a"><p style="margin:0">${esc(m.reply)}</p>
        ${(m.practice || []).length ? `<ul class="list" style="margin-top:8px">${m.practice.map((p, j) => `<li><button class="btn small" data-cp="${i}-${j}">🔊</button><div class="grow"><div class="t">${esc(p.t)}</div><div class="d">${esc(p.de)}</div></div></li>`).join('')}</ul>` : ''}
        ${coachHref(m.action) && i === last.length - 1 ? `<a class="btn primary big" id="co-go" href="${coachHref(m.action)}" style="display:block;margin-top:10px;text-align:center">▶ ${COACH_ACTIONS[m.action].icon} ${esc(COACH_ACTIONS[m.action].label)}</a>` : ''}
        ${i === last.length - 1 ? '<button class="btn small" id="co-again" style="margin-top:8px">🔊 Nochmal vorlesen</button>' : ''}</div>`).join('')}</div>`
      : '<p class="muted">Sag mir, wo du gerade bist und was los ist. Ich kenne deinen Stand und sage dir, was jetzt am meisten bringt – und starte es.</p>'}
    ${coachBusy ? '<div class="card muted">🤖 Moment …</div>' : ''}
    <div class="chips" id="co-chips" style="margin:8px 0">${COACH_CHIPS.map((c, i) => `<button class="chip" data-cc="${i}">${esc(c)}</button>`).join('')}</div>
    ${SR ? '<button class="btn primary big" id="co-mic" style="padding:18px;font-size:20px">🎙 Erzähl mir, was los ist</button>' : ''}
    <textarea id="co-text" rows="3" placeholder="z. B. „Bin mit dem Hund draußen, komme beim Nacherzählen nicht weiter“" style="margin-top:8px"></textarea>
    <button class="btn big" id="co-send" ${coachBusy ? 'disabled' : ''}>Fragen</button>
    <p class="muted small">Claude Haiku, geschätzt unter 0,1 Cent pro Frage${spent ? ` · bisher ${centText(spent)}` : ''}. ${hist.length ? '<button class="btn small" id="co-clear">Verlauf löschen</button>' : ''}</p>`;
  const ta = $('#co-text', root);
  $$('[data-cc]', root).forEach(b => { b.onclick = () => coachAsk(root, COACH_CHIPS[b.dataset.cc].replace(/^\S+\s/, '')); });
  $('#co-send', root).onclick = () => { cancelDictation(); coachAsk(root, ta.value); };
  const mic = $('#co-mic', root);
  if (mic) micToggle(mic, '🎙 Erzähl mir, was los ist', t => coachAsk(root, t), live => { ta.value = live || ''; }, 'de-DE');
  $$('[data-cp]', root).forEach(b => { b.onclick = () => { const [i, j] = b.dataset.cp.split('-').map(Number); speak(last[i].practice[j].t); }; });
  const again = $('#co-again', root);
  if (again) again.onclick = () => coachSpeak(last[last.length - 1]);
  const clr = $('#co-clear', root);
  if (clr) clr.onclick = () => { save('sl.coach.' + settings.lang, []); views.coach(root); };
};

// ---------- 💬 Chatfenster auf jeder Seite (27.12.2026) ----------
// Wunsch Ricky: „ein Chat, der über der ganzen App steht“ – z. B. nach einer Korrektur fragen „Ich dachte, bisogno heißt
// ich brauche?“. Derselbe Ansprechpartner wie „Was jetzt?“ (gleicher Verlauf sl.coach.*, gleiche Antwortform), dazu sieht
// er den sichtbaren Text der aktuellen Seite (verdeckte Lösungen nicht, innerText). Claude Haiku, geschätzt unter 0,1 Cent.
const CHAT_SCREEN_MAX = 3500;
let chatOpen = false, chatScreen = null, chatHash = '';
function chatScreenText() {
  const v = $('#view');
  const t = (v ? v.innerText : '').replace(/\n{3,}/g, '\n\n').trim();
  return { page: location.hash || '#home', text: t.length > CHAT_SCREEN_MAX ? t.slice(0, CHAT_SCREEN_MAX) + ' …' : t };
}
function chatInit() {
  if ($('#chat-fab')) return;
  const fab = document.createElement('button');
  fab.id = 'chat-fab'; fab.className = 'chat-fab'; fab.type = 'button'; fab.title = 'Frag mich'; fab.textContent = '💬';
  const panel = document.createElement('div');
  panel.id = 'chat-panel'; panel.className = 'chat-panel'; panel.hidden = true;
  document.body.append(fab, panel);
  fab.onclick = () => { if (chatOpen) chatClose(); else { chatScreen = chatScreenText(); chatOpen = true; chatRender(); } };
}
function chatClose() { chatOpen = false; cancelDictation(); const p = $('#chat-panel'); if (p) p.hidden = true; }
// Auf „Was jetzt?“ (dort ist der Coach schon groß), bei Kindersperre und während einer Ton-Runde ausgeblendet
function chatFabUpdate() {
  chatInit();
  const hide = talkLocked() || (location.hash.startsWith('#coach') && !location.hash.startsWith('#coach/story')) || !!(driveRun && !driveRun.ctl);
  $('#chat-fab').hidden = hide;
  if (hide || (chatOpen && chatHash !== location.hash)) chatClose();
  chatHash = location.hash;
}
function chatRender() {
  const panel = $('#chat-panel');
  if (!panel || !chatOpen) return;
  panel.hidden = false;
  if (!talkCfg.key) {
    panel.innerHTML = `<div class="row between"><b>💬 Frag mich</b><button class="btn small" id="ch-x">✕</button></div>
      <p class="small">Hier kannst du zu allem fragen, was du gerade siehst. Dafür braucht die App einmal deinen Claude-Schlüssel.</p>
      <a class="btn primary" href="#talk/setup" id="ch-setup">Schlüssel einrichten</a>`;
    $('#ch-x', panel).onclick = chatClose;
    return;
  }
  const hist = coachLoad().slice(-6);
  const live = !!(driveRun && driveRun.ctl);
  panel.innerHTML = `<div class="row between"><b>💬 Frag mich</b><button class="btn small" id="ch-x">✕</button></div>
    ${live ? `<div class="chips" id="ch-cmds" style="margin-top:6px">${[['slow', '🐢 Langsamer'], ['time', '⏳ Mehr Zeit'], ['again', '🔁 Nochmal'], ['easier', '🪶 Leichter']].map(([c, l]) => `<button class="chip" data-cmd="${c}">${l}</button>`).join('')}</div>` : ''}
    ${keyNotice()}
    <div class="chat-msgs" id="ch-msgs">${hist.length ? hist.map((m, i) => m.role === 'user' ? `<div class="chat-me">${esc(m.text)}</div>`
      : `<div class="chat-bot">${esc(m.reply)}${(m.practice || []).map((p, j) => `<div class="small" style="margin-top:4px"><button class="btn small" data-chp="${i}-${j}">🔊</button> <b>${esc(p.t)}</b> – ${esc(p.de)}</div>`).join('')}
        ${coachHref(m.action) && i === hist.length - 1 ? `<a class="btn small primary" href="${coachHref(m.action)}" style="margin-top:6px">▶ ${COACH_ACTIONS[m.action].icon} ${esc(COACH_ACTIONS[m.action].label)}</a>` : ''}</div>`).join('')
      : '<p class="muted small">Frag mich zu allem, was du gerade siehst – zum Beispiel „Ich dachte, bisogno heißt ich brauche?“</p>'}
      ${coachBusy ? '<div class="chat-bot muted">🤖 Moment …</div>' : ''}</div>
    <div class="row" style="gap:6px;margin-top:8px">
      <input type="text" id="ch-in" class="grow" placeholder="Deine Frage …" autocomplete="off">
      ${SR ? '<button class="btn" id="ch-mic" title="Sprechen">🎙</button>' : ''}
      <button class="btn primary" id="ch-send" ${coachBusy ? 'disabled' : ''}>➤</button>
    </div>`;
  const box = $('#ch-msgs', panel); box.scrollTop = box.scrollHeight;
  const inp = $('#ch-in', panel);
  const send = () => { cancelDictation(); const t = inp.value.trim(); if (t) chatAsk(t); };
  $('#ch-x', panel).onclick = chatClose;
  $('#ch-send', panel).onclick = send;
  inp.onkeydown = e => { if (e.key === 'Enter') send(); };
  const mic = $('#ch-mic', panel);
  if (mic) micToggle(mic, '🎙', t => { inp.value = t; send(); }, live => { inp.value = live || ''; }, 'de-DE');
  $$('[data-cmd]', panel).forEach(b => { b.onclick = () => quizCmd(b.dataset.cmd); });
  $$('[data-chp]', panel).forEach(b => { b.onclick = () => { const [i, j] = b.dataset.chp.split('-').map(Number); speak(hist[i].practice[j].t); }; });
}
async function chatAsk(text) {
  // Läuft gerade eine steuerbare Übung: „langsamer“, „nochmal“, „leichter“ … sofort umsetzen, ohne Claude
  const cmd = driveRun && driveRun.ctl ? quizCmdFromText(text) : null;
  if (cmd && quizCmd(cmd)) { const i = $('#ch-in'); if (i) i.value = ''; return; }
  // Andere Frage während der Übung: anhalten, damit man in Ruhe lesen kann (weiter mit „Weiter“)
  if (driveRun && driveRun.ctl && !driveRun.paused) quizCmd('pause');
  await coachAsk(null, text, { screen: chatScreen || chatScreenText(), onUpdate: chatRender, quiet: true });
}

async function autoSync() {
  // Laufenden Auto-Modus nicht durch Neuaufbau abbrechen – grade() arbeitet ohnehin mit dem neuen state
  // Auch nicht während einer Aufnahme oder auf der Sprech-Probe (01.01.2027: Ergebnis verschwand nach dem Erzählen)
  if (await syncNow() && !driveRun && !activeDictation && !location.hash.startsWith('#sprechprobe')) route();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) autoSync(); });
setInterval(() => { if (!document.hidden && Date.now() - syncCfg.last > 10 * 60000) autoSync(); }, 60000);

// ---------- Router ----------
function renderLangSwitch() {
  $$('#lang-switch button').forEach(b => b.classList.toggle('on', b.dataset.lang === settings.lang));
}
function route() {
  setTimeout(() => checkBadges(true), 300);
  cancelDictation();
  stopAudio();
  if (recorder && recorder.state === 'recording') recorder.stop();
  keyHandler = null;
  persist();
  const [name, arg] = location.hash.slice(1).split('/');
  let view = views[name] ? name : 'home';
  if (view === 'talk' && talkLocked() && arg !== 'setup') view = 'locked';
  if ((view === 'speak' || view === 'coach') && talkLocked()) view = 'locked';
  applyLock();
  activeStep = view === 'builder' || view === 'grammar' || view === 'here' ? 'islands' : view === 'texts' || view === 'read' || view === 'dialog' ? 'listen' : view === 'talk' || view === 'speak' ? 'talk' : STEPS.some(s => s.key === view) ? view : null;
  const tab = view === 'builder' || view === 'texts' || view === 'grammar' || view === 'here' ? 'islands' : view === 'week' || view === 'speak' || view === 'coach' || view === 'sprechprobe' ? 'home' : view === 'dialog' ? 'listen' : view;
  $$('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  const root = $('#view');
  views[view](root, arg);
  window.scrollTo(0, 0);
  chatFabUpdate();
}
$$('#lang-switch button').forEach(b => {
  b.onclick = () => {
    if (b.dataset.lang === settings.lang) return;
    persist();
    settings.lang = b.dataset.lang;
    saveSettings();
    state = loadState(settings.lang);
    renderLangSwitch();
    // Insel-IDs gehören zur Sprache – Detailansicht verlassen
    if (location.hash.startsWith('#islands/')) location.hash = '#islands'; else route();
  };
});
window.addEventListener('hashchange', route);
renderLangSwitch();
route();
if (syncCfg.token) autoSync();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
