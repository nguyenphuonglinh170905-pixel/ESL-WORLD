import { all, must } from './admin';
import { outcome, byDue, RULES, fmt } from '../shared';

// Recomputes homework rewards, penalties and streak bonuses for these students
// from the current submissions, so teacher changes (pass, fail, excuse,
// editing deadlines) always leave the token ledger correct. Safe to run often.
export async function syncStudents(A, ids) {
  if (!ids.length) return;
  const now = Date.now();
  const chunks = [];
  for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));

  for (const chunk of chunks) {
    const profs = must(await A.from('profiles').select('id,class_id,created_at').in('id', chunk).eq('role', 'student'));
    const classIds = [...new Set(profs.map((p) => p.class_id).filter(Boolean))];
    const asg = classIds.length ? await all(() => A.from('assignments').select('id,class_id,kind,title,due_at,reward').in('class_id', classIds)) : [];
    const subs = await all(() => A.from('submissions').select('assignment_id,student_id,status,late,submitted_at').in('student_id', chunk));
    const txs = await all(() => A.from('transactions').select('id,student_id,kind,ref,amount').in('student_id', chunk).in('kind', ['result', 'streak']));

    const inserts = [], updates = [], deletes = [], notes = [];
    for (const p of profs) {
      const joined = new Date(p.created_at).getTime();
      const mine = asg.filter((a) => a.class_id === p.class_id).sort(byDue);
      const sub = Object.fromEntries(subs.filter((s) => s.student_id === p.id).map((s) => [s.assignment_id, s]));
      const want = new Map();
      let streak = 0;
      for (const a of mine) {
        const s = sub[a.id];
        const o = outcome(a, s, joined, now);
        const at = (s && s.submitted_at) || a.due_at;
        if (a.kind === 'mission') {
          if (o === 'done') want.set('result|' + a.id, { amount: a.reward, reason: 'Side quest: ' + a.title, at, title: a.title });
          continue;
        }
        if (o === 'done') {
          streak++;
          want.set('result|' + a.id, { amount: a.reward, reason: 'Homework done: ' + a.title, at, title: a.title });
          if (streak % RULES.streakEvery === 0) want.set('streak|' + a.id, { amount: RULES.streakBonus, reason: `Streak bonus: ${streak} in a row`, at, title: a.title, streak });
        } else if (o === 'missed') {
          streak = 0;
          want.set('result|' + a.id, { amount: -RULES.missed, reason: 'Missed homework: ' + a.title, at: a.due_at, title: a.title });
        }
      }
      for (const t of txs.filter((t) => t.student_id === p.id)) {
        const key = t.kind + '|' + t.ref;
        const w = want.get(key);
        if (!w) deletes.push(t.id);
        else {
          if (w.amount !== t.amount) updates.push({ id: t.id, amount: w.amount, reason: w.reason });
          want.delete(key);
        }
      }
      for (const [key, w] of want) {
        const [kind, ref] = key.split('|');
        inserts.push({ student_id: p.id, kind, ref, amount: w.amount, reason: w.reason, created_at: w.at });
        if (kind === 'result' && w.amount < 0) notes.push({ student_id: p.id, type: 'warning', message: `Warning: you did not finish "${w.title}" on time. −${fmt(RULES.missed)} tokens.` });
        else if (kind === 'streak') notes.push({ student_id: p.id, type: 'reward', message: `Streak bonus! ${w.streak} homework sessions in a row: +${fmt(RULES.streakBonus)} tokens.` });
      }
    }
    if (inserts.length) must(await A.from('transactions').upsert(inserts, { onConflict: 'student_id,kind,ref', ignoreDuplicates: true }));
    for (const u of updates) must(await A.from('transactions').update({ amount: u.amount, reason: u.reason }).eq('id', u.id));
    if (deletes.length) must(await A.from('transactions').delete().in('id', deletes));
    if (notes.length) must(await A.from('notifications').insert(notes));
  }
}

export async function balanceOf(A, studentId) {
  const rows = await all(() => A.from('transactions').select('amount').eq('student_id', studentId));
  return rows.reduce((s, r) => s + r.amount, 0);
}
