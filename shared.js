// Shared rules and helpers — used by both the browser and the server.

export const STUDENT_DOMAIN = 'students.eslworld.app';
export const RULES = { start: 500, homework: 1000, streakEvery: 5, streakBonus: 5000, missed: 1000, mission: 300, sellBack: 0.5 };
export const GRID = { w: 14, h: 10 };

export const WORLDS = {
  garden: { name: 'The Garden', blurb: 'Grow flowers and vegetables, add a gazebo, a fountain and a greenhouse.', icon: 'sunflowers', ground: 'grass' },
  house: { name: 'The Dream House', blurb: 'Build a cottage, a pool and one day a villa.', icon: 'cottage', ground: 'lawn' },
  farm: { name: 'The Farm', blurb: 'Plant crops, raise animals, build a barn and a windmill.', icon: 'barn', ground: 'grass' },
  town: { name: 'Business Town', blurb: 'Open a shop, a café, a restaurant and a hotel.', icon: 'cafe', ground: 'plaza' },
};

export const LEVELS = [[0, 'Newcomer'], [1000, 'Settler'], [4000, 'Builder'], [10000, 'Developer'], [20000, 'Tycoon'], [40000, 'Legend']];
export function levelFor(v) {
  let i = 0;
  LEVELS.forEach((l, k) => { if (v >= l[0]) i = k; });
  return { n: i + 1, name: LEVELS[i][1], next: LEVELS[i + 1] ? LEVELS[i + 1][0] : null };
}

export const fmt = (n) => (n < 0 ? '−' : '') + Math.abs(Math.round(n || 0)).toLocaleString('en-US');
export const signed = (n) => (n > 0 ? '+' : '') + fmt(n);
export const fmtDate = (d) => new Date(d).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const byDue = (a, b) => new Date(a.due_at) - new Date(b.due_at);
export const wordCount = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

export const QTYPES = {
  mc: 'Multiple choice',
  tf: 'True / False',
  gap: 'Gap fill / Word formation',
  error: 'Error correction',
  transform: 'Sentence transformation',
  match: 'Matching',
  passage: 'Reading passage',
  audio: 'Listening (audio)',
  writing: 'Writing',
};

// ---------- Questions ----------
// Gap syntax: answers in [square brackets], alternatives with |  →  "She [goes] to school. I [have been|'ve been] here."
export function parseGap(prompt) {
  return String(prompt || '').split(/\[([^\]]*)\]/).map((p, i) =>
    i % 2 ? { blank: true, alts: p.split('|').map((x) => x.trim()).filter(Boolean) } : { text: p });
}
const blanksOf = (q) => (q.parts ? q.parts.filter((p) => p.blank).length : parseGap(q.prompt).filter((p) => p.blank).length);

function shuffle(a) {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

// Strip answers so students never receive them.
export function toPublic(q) {
  switch (q.type) {
    case 'mc': return { type: 'mc', prompt: q.prompt, options: q.options };
    case 'tf': return { type: 'tf', prompt: q.prompt };
    case 'gap': return { type: 'gap', hint: q.hint || '', parts: parseGap(q.prompt).map((p) => (p.blank ? { blank: true } : p)) };
    case 'error': return { type: 'error', prompt: q.prompt };
    case 'transform': return { type: 'transform', prompt: q.prompt, start: q.start || '' };
    case 'match': return { type: 'match', prompt: q.prompt || '', lefts: q.pairs.map((p) => p.left), choices: shuffle(q.pairs.map((p) => p.right)) };
    case 'passage': return { type: 'passage', title: q.title || '', text: q.text || '' };
    case 'audio': return { type: 'audio', url: q.url || '', text: q.text || '' };
    case 'writing': return { type: 'writing', prompt: q.prompt, min_words: Number(q.min_words) || 0 };
    default: return { type: 'passage', title: '', text: '' };
  }
}

export const answerable = (q) => !['passage', 'audio'].includes(q.type);

export function isAnswered(q, a) {
  switch (q.type) {
    case 'mc': return Number.isInteger(a);
    case 'tf': return typeof a === 'boolean';
    case 'gap': { const n = blanksOf(q); return Array.isArray(a) && a.length >= n && a.slice(0, n).every((x) => String(x || '').trim()); }
    case 'error': case 'transform': return !!String(a || '').trim();
    case 'match': { const n = q.lefts ? q.lefts.length : q.pairs.length; return Array.isArray(a) && a.length >= n && a.slice(0, n).every((x) => String(x || '').trim()); }
    case 'writing': return wordCount(a) >= Math.max(1, Number(q.min_words) || 0);
    default: return true;
  }
}

export function normalize(s) {
  return String(s ?? '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '').trim();
}

export function grade(full, answers) {
  const marks = []; let score = 0, max = 0, hasWriting = false;
  full.forEach((q, i) => {
    const a = answers?.[i]; let m = null;
    switch (q.type) {
      case 'mc': case 'tf': m = a === q.answer; break;
      case 'gap': m = parseGap(q.prompt).filter((p) => p.blank).map((b, j) => b.alts.some((x) => normalize(x) === normalize(a?.[j]))); break;
      case 'error': case 'transform': m = String(q.answer || '').split('|').some((x) => normalize(x) && normalize(x) === normalize(a)); break;
      case 'match': m = (q.pairs || []).map((p, j) => normalize(p.right) === normalize(a?.[j])); break;
      case 'writing': hasWriting = true; break;
      default: break;
    }
    if (Array.isArray(m)) { max += m.length; score += m.filter(Boolean).length; } else if (m !== null) { max++; if (m) score++; }
    marks.push(m);
  });
  return { marks, score, max, hasWriting };
}

export function validateQuestion(q, i) {
  const n = `Question ${i + 1}`;
  switch (q.type) {
    case 'mc':
      if (!String(q.prompt || '').trim()) return `${n} has no question text.`;
      if ((q.options || []).filter((o) => String(o).trim()).length < 2) return `${n} needs at least 2 choices.`;
      if (!String(q.options?.[q.answer] || '').trim()) return `${n}: the correct choice is empty.`;
      return null;
    case 'tf': return String(q.prompt || '').trim() ? (typeof q.answer === 'boolean' ? null : `${n}: choose True or False.`) : `${n} has no statement.`;
    case 'gap': {
      const bl = parseGap(q.prompt).filter((p) => p.blank);
      if (!bl.length || bl.some((p) => !p.alts.length)) return `${n}: put each answer in [square brackets].`;
      if (bl.some((p) => p.alts.includes('???'))) return `${n}: replace [???] with the correct answer.`;
      return null;
    }
    case 'error': case 'transform':
      if (!String(q.prompt || '').trim() || !String(q.answer || '').trim()) return `${n} needs a prompt and an accepted answer.`;
      return String(q.answer).includes('???') ? `${n}: replace ??? with the correct answer.` : null;
    case 'match': return (q.pairs || []).filter((p) => p.left.trim() && p.right.trim()).length >= 2 ? null : `${n} needs at least 2 complete pairs.`;
    case 'passage': return String(q.text || '').trim() ? null : `${n}: the passage is empty.`;
    case 'audio': return /^https:\/\//.test(q.url || '') ? null : `${n}: paste an https:// link to an audio file.`;
    case 'writing': return String(q.prompt || '').trim() ? null : `${n} has no writing task.`;
    default: return `${n} has an unknown type.`;
  }
}

// ---------- Homework outcomes & streaks ----------
// done | missed | pending (writing waiting for teacher) | excused | open | none (set before the student joined) | expired (side quest)
export function outcome(a, s, joinedMs, nowMs) {
  const due = new Date(a.due_at).getTime();
  if (s) {
    if (s.status === 'excused') return 'excused';
    if (s.status === 'passed') return 'done';
    if (s.status === 'failed') return 'missed';
    if (!s.late && s.submitted_at) {
      if (s.status === 'submitted') return 'done';
      if (s.status === 'pending_review') return 'pending';
    }
  }
  if (due <= joinedMs) return 'none';
  if (a.kind === 'mission') return nowMs > due ? 'expired' : 'open';
  return nowMs > due ? 'missed' : 'open';
}

export function studentStats(assignments, subsByA, joinedMs, nowMs = Date.now()) {
  let streak = 0, best = 0, done = 0, missed = 0, quests = 0, perfect = 0;
  const seq = [], out = {}, bonusAt = [];
  for (const a of assignments.filter((x) => x.kind !== 'mission').sort(byDue)) {
    const o = outcome(a, subsByA[a.id], joinedMs, nowMs); out[a.id] = o;
    if (o === 'done') { done++; streak++; best = Math.max(best, streak); seq.push(1); if (streak % RULES.streakEvery === 0) bonusAt.push({ id: a.id, streak }); }
    else if (o === 'missed') { missed++; streak = 0; seq.push(0); }
  }
  for (const a of assignments.filter((x) => x.kind === 'mission')) {
    const o = outcome(a, subsByA[a.id], joinedMs, nowMs); out[a.id] = o; if (o === 'done') quests++;
  }
  for (const s of Object.values(subsByA)) if (s.max_score > 0 && s.score === s.max_score) perfect++;
  return { streak, best, done, missed, quests, perfect, recentMissed: seq.slice(-5).filter((x) => !x).length, out, bonusAt };
}

export const BADGES = [
  { id: 'first', name: 'First Steps', desc: 'Finish your first homework', goal: 1, val: (s) => s.done, tier: 'bronze' },
  { id: 'perfect', name: 'Perfect Score', desc: 'Get every answer right in one homework', goal: 1, val: (s) => s.perfect, tier: 'silver' },
  { id: 'streak5', name: 'On Fire', desc: '5 homework sessions in a row', goal: 5, val: (s) => s.best, tier: 'silver' },
  { id: 'quest3', name: 'Adventurer', desc: 'Complete 3 side quests', goal: 3, val: (s) => s.quests, tier: 'bronze' },
  { id: 'build10', name: 'Master Builder', desc: 'Place 10 buildings in your world', goal: 10, val: (s) => s.items, tier: 'bronze' },
  { id: 'done10', name: 'Bookworm', desc: 'Finish 10 homework sessions', goal: 10, val: (s) => s.done, tier: 'silver' },
  { id: 'streak10', name: 'Unstoppable', desc: '10 homework sessions in a row', goal: 10, val: (s) => s.best, tier: 'gold' },
  { id: 'tycoon', name: 'Tycoon', desc: 'Own a world worth 10,000 tokens', goal: 10000, val: (s) => s.value, tier: 'gold' },
];

// ---------- Avatars ----------
export const AVATAR = {
  skins: ['#f9d7b5', '#f1c27d', '#e0ac69', '#c68642', '#8d5524'],
  hairStyles: ['short', 'long', 'spiky', 'bun', 'curly', 'none'],
  hairColors: ['#2b1d14', '#6b3e1a', '#c98b3c', '#f2d16b', '#d9534f', '#4a6fd1'],
  shirts: ['#2f6fde', '#e53935', '#43a047', '#fbc02d', '#8e24aa', '#ff7043', '#00897b', '#37474f'],
  pants: ['#263238', '#3949ab', '#6d4c41', '#7b8794'],
  premium: {
    cap: { name: 'Baseball Cap', price: 400, slot: 'hat' },
    glasses: { name: 'Cool Glasses', price: 600, slot: 'face' },
    straw: { name: 'Straw Hat', price: 700, slot: 'hat' },
    headphones: { name: 'Headphones', price: 800, slot: 'hat' },
    backpack: { name: 'Backpack', price: 900, slot: 'back' },
    wizard: { name: 'Wizard Hat', price: 2000, slot: 'hat' },
    cape: { name: 'Hero Cape', price: 2500, slot: 'back' },
    crown: { name: 'Golden Crown', price: 5000, slot: 'hat' },
  },
};
export const DEFAULT_AVATAR = { skin: 0, hair: 'short', hairColor: 0, shirt: 0, pants: 0, hat: null, face: null, back: null, pos: null };
export function cleanAvatar(a, owned = []) {
  const v = { ...DEFAULT_AVATAR, ...(a && typeof a === 'object' ? a : {}) };
  const idx = (k, list) => (Number.isInteger(v[k]) && v[k] >= 0 && v[k] < list.length ? v[k] : 0);
  const out = {
    skin: idx('skin', AVATAR.skins), hairColor: idx('hairColor', AVATAR.hairColors), shirt: idx('shirt', AVATAR.shirts), pants: idx('pants', AVATAR.pants),
    hair: AVATAR.hairStyles.includes(v.hair) ? v.hair : 'short', hat: null, face: null, back: null, pos: null,
  };
  for (const slot of ['hat', 'face', 'back']) {
    const id = v[slot];
    if (id && AVATAR.premium[id]?.slot === slot && owned.includes(id)) out[slot] = id;
  }
  if (v.pos && Number.isInteger(v.pos.x) && Number.isInteger(v.pos.y) && v.pos.x >= 0 && v.pos.x < GRID.w && v.pos.y >= 0 && v.pos.y < GRID.h) out.pos = { x: v.pos.x, y: v.pos.y };
  return out;
}

// ---------- Building income ----------
export const INCOME = { capHours: 72, warningFactor: 0.5 };
// Tokens waiting to be collected: each building earns its daily income since it was built or since the last collection, up to 3 days.
export function pendingIncome(placements, items, incomeAt, nowMs = Date.now(), factor = 1) {
  const per = Object.fromEntries(items.map((i) => [i.id, i.income || 0]));
  const since = new Date(incomeAt || 0).getTime();
  let total = 0, perDay = 0;
  for (const p of placements) {
    const inc = per[p.item_id] || 0; if (!inc) continue;
    perDay += inc;
    const start = Math.max(new Date(p.created_at).getTime(), since);
    const hours = Math.min(INCOME.capHours, Math.max(0, (nowMs - start) / 36e5));
    total += (inc * hours) / 24;
  }
  return { amount: Math.floor(total * factor), perDay: Math.round(perDay * factor) };
}
