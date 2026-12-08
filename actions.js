import { admin, httpError, must, all } from './admin';
import { syncStudents, balanceOf } from './economy';
import { STUDENT_DOMAIN, GRID, WORLDS, RULES, AVATAR, INCOME, toPublic, grade, isAnswered, validateQuestion, cleanAvatar, pendingIncome, studentStats, fmt } from '../shared';

const USERNAME = /^[a-z0-9._-]{3,30}$/;
const clean = (s, n = 200) => String(s ?? '').trim().slice(0, n);
const randomPassword = () => Array.from({ length: 6 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');

export async function handle(req) {
  const body = await req.json().catch(() => ({}));
  const A = admin();
  if (body.action === 'setup') return setup(A, body);

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw httpError(401, 'Please sign in again.');
  const { data: { user } = {}, error } = await A.auth.getUser(token);
  if (error || !user) throw httpError(401, 'Your session expired. Please sign in again.');
  const me = must(await A.from('profiles').select('*').eq('id', user.id).maybeSingle());
  if (!me) throw httpError(403, 'This account has no profile yet.');

  const table = me.role === 'teacher' ? teacher : student;
  const fn = table[body.action];
  if (!fn) throw httpError(400, 'Unknown action.');
  return (await fn(A, me, body)) || { ok: true };
}

// ---------- First teacher account ----------
async function setup(A, b) {
  const code = process.env.TEACHER_SETUP_CODE;
  if (!code || b.code !== code) throw httpError(403, 'The setup code is not correct.');
  const email = clean(b.email, 120).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw httpError(400, 'Enter a valid email.');
  if (String(b.password || '').length < 8) throw httpError(400, 'Use a password of at least 8 characters.');
  const { data, error } = await A.auth.admin.createUser({ email, password: b.password, email_confirm: true });
  if (error) throw httpError(400, error.message);
  must(await A.from('profiles').insert({ id: data.user.id, role: 'teacher', display_name: clean(b.name, 60) || 'Teacher' }));
  return { ok: true };
}

// ---------- Teacher ----------
const teacher = {
  async sync(A, me, b) {
    let q = A.from('profiles').select('id').eq('role', 'student');
    if (b.class_id) q = q.eq('class_id', b.class_id);
    const ids = (await all(() => q)).map((r) => r.id);
    await syncStudents(A, ids);
  },

  async createClass(A, me, b) {
    const name = clean(b.name, 60);
    if (!name) throw httpError(400, 'Give the class a name.');
    return { class: must(await A.from('classes').insert({ name }).select().single()) };
  },
  async renameClass(A, me, b) {
    const name = clean(b.name, 60);
    if (!name) throw httpError(400, 'Give the class a name.');
    must(await A.from('classes').update({ name }).eq('id', b.id));
  },
  async deleteClass(A, me, b) {
    must(await A.from('classes').delete().eq('id', b.id));
  },

  async addStudents(A, me, b) {
    if (!b.class_id) throw httpError(400, 'Choose a class.');
    const rows = (b.students || []).slice(0, 100);
    const results = [];
    for (const r of rows) {
      const name = clean(r.name, 60);
      const username = clean(r.username, 30).toLowerCase();
      const password = clean(r.password, 60) || randomPassword();
      if (!name || !USERNAME.test(username)) { results.push({ name, username, error: 'Username must be 3–30 letters, numbers, dots or dashes.' }); continue; }
      if (password.length < 6) { results.push({ name, username, error: 'Password must be at least 6 characters.' }); continue; }
      const { data, error } = await A.auth.admin.createUser({ email: `${username}@${STUDENT_DOMAIN}`, password, email_confirm: true });
      if (error) { results.push({ name, username, error: /already/i.test(error.message) ? 'This username is taken.' : error.message }); continue; }
      const id = data.user.id;
      const { error: e2 } = await A.from('profiles').insert({ id, role: 'student', display_name: name, username, class_id: b.class_id });
      if (e2) { await A.auth.admin.deleteUser(id); results.push({ name, username, error: e2.message }); continue; }
      await A.from('transactions').insert({ student_id: id, amount: RULES.start, kind: 'start', reason: 'Starting tokens', ref: 'start' });
      await A.from('notifications').insert({ student_id: id, type: 'info', message: `Welcome to ESL World! You have ${fmt(RULES.start)} tokens to start building.` });
      results.push({ name, username, password, ok: true });
    }
    return { results };
  },

  async updateStudent(A, me, b) {
    const patch = {};
    if (b.name !== undefined) { patch.display_name = clean(b.name, 60); if (!patch.display_name) throw httpError(400, 'Name cannot be empty.'); }
    if (b.class_id !== undefined) patch.class_id = b.class_id || null;
    if (Object.keys(patch).length) must(await A.from('profiles').update(patch).eq('id', b.id).eq('role', 'student'));
    if (b.password) {
      if (String(b.password).length < 6) throw httpError(400, 'Password must be at least 6 characters.');
      const { error } = await A.auth.admin.updateUserById(b.id, { password: b.password });
      if (error) throw httpError(400, error.message);
    }
    if (b.class_id !== undefined) await syncStudents(A, [b.id]);
  },
  async deleteStudent(A, me, b) {
    const p = must(await A.from('profiles').select('role').eq('id', b.id).maybeSingle());
    if (!p || p.role !== 'student') throw httpError(400, 'Not a student.');
    const { error } = await A.auth.admin.deleteUser(b.id);
    if (error) throw httpError(400, error.message);
  },

  async saveAssignment(A, me, b) {
    const title = clean(b.title, 120);
    if (!title) throw httpError(400, 'Give the homework a title.');
    if (!b.class_id) throw httpError(400, 'Choose a class.');
    const due = new Date(b.due_at);
    if (isNaN(due)) throw httpError(400, 'Choose a deadline.');
    const kind = b.kind === 'mission' ? 'mission' : 'homework';
    const reward = Math.max(0, Math.min(100000, Math.round(Number(b.reward) || (kind === 'mission' ? RULES.mission : RULES.homework))));
    const full = Array.isArray(b.questions) ? b.questions.slice(0, 200) : [];
    if (!full.some((q) => !['passage', 'audio'].includes(q.type))) throw httpError(400, 'Add at least one question.');
    for (let i = 0; i < full.length; i++) { const e = validateQuestion(full[i], i); if (e) throw httpError(400, e); }
    const row = { class_id: b.class_id, kind, title, instructions: clean(b.instructions, 4000), due_at: due.toISOString(), reward, questions: full.map(toPublic) };
    let id = b.id;
    if (id) must(await A.from('assignments').update(row).eq('id', id));
    else id = must(await A.from('assignments').insert(row).select('id').single()).id;
    must(await A.from('assignment_keys').upsert({ assignment_id: id, full_questions: full }));
    const ids = must(await A.from('profiles').select('id').eq('class_id', b.class_id)).map((r) => r.id);
    await syncStudents(A, ids);
    return { id };
  },
  async deleteAssignment(A, me, b) {
    const a = must(await A.from('assignments').select('class_id').eq('id', b.id).maybeSingle());
    must(await A.from('assignments').delete().eq('id', b.id));
    if (a) await syncStudents(A, must(await A.from('profiles').select('id').eq('class_id', a.class_id)).map((r) => r.id));
  },

  async setResult(A, me, b) {
    const { student_id, assignment_id, result } = b;
    const feedback = clean(b.feedback, 2000);
    const s = must(await A.from('submissions').select('*').eq('assignment_id', assignment_id).eq('student_id', student_id).maybeSingle());
    if (result === 'auto') {
      if (s && s.submitted_at) must(await A.from('submissions').update({ status: s.auto_status || 'submitted', feedback, updated_at: new Date().toISOString() }).eq('id', s.id));
      else if (s) must(await A.from('submissions').delete().eq('id', s.id));
    } else if (['passed', 'failed', 'excused'].includes(result)) {
      if (s) must(await A.from('submissions').update({ status: result, feedback, updated_at: new Date().toISOString() }).eq('id', s.id));
      else must(await A.from('submissions').insert({ assignment_id, student_id, status: result, feedback }));
      const a = must(await A.from('assignments').select('title').eq('id', assignment_id).single());
      const msg = { passed: `Your teacher marked "${a.title}" as passed.`, failed: `Your teacher marked "${a.title}" as not passed.`, excused: `You were excused from "${a.title}".` }[result];
      await A.from('notifications').insert({ student_id, type: result === 'failed' ? 'warning' : 'info', message: msg + (feedback ? ` Feedback: ${feedback}` : '') });
    } else throw httpError(400, 'Unknown result.');
    await syncStudents(A, [student_id]);
  },

  async adjustTokens(A, me, b) {
    const amount = Math.round(Number(b.amount));
    if (!amount || Math.abs(amount) > 100000) throw httpError(400, 'Enter an amount, for example 500 or -500.');
    const reason = clean(b.reason, 200) || (amount > 0 ? 'Bonus from your teacher' : 'Adjustment by your teacher');
    must(await A.from('transactions').insert({ student_id: b.student_id, amount, kind: 'manual', reason }));
    await A.from('notifications').insert({ student_id: b.student_id, type: amount > 0 ? 'reward' : 'warning', message: `${amount > 0 ? '+' : '−'}${fmt(Math.abs(amount))} tokens: ${reason}` });
  },
  async warn(A, me, b) {
    const message = clean(b.message, 500);
    if (!message) throw httpError(400, 'Write the warning first.');
    must(await A.from('notifications').insert({ student_id: b.student_id, type: 'warning', message }));
  },
  async saveItem(A, me, b) {
    const price = Math.round(Number(b.price));
    if (!(price >= 0 && price <= 1000000)) throw httpError(400, 'Enter a price from 0.');
    const income = Math.round(Number(b.income ?? 0));
    if (!(income >= 0 && income <= 100000)) throw httpError(400, 'Enter a daily income from 0.');
    must(await A.from('items').update({ price, income, enabled: !!b.enabled }).eq('id', b.id));
  },
};

// ---------- Student ----------
async function mustOwnClassAssignment(A, me, id) {
  const a = must(await A.from('assignments').select('*').eq('id', id).maybeSingle());
  if (!a || a.class_id !== me.class_id) throw httpError(404, 'This homework is not for your class.');
  return a;
}

const student = {
  async sync(A, me) { await syncStudents(A, [me.id]); },

  async chooseWorld(A, me, b) {
    if (!WORLDS[b.type]) throw httpError(400, 'Choose a world.');
    if (me.world_type && me.world_type !== b.type) {
      const some = must(await A.from('placements').select('id').eq('student_id', me.id).limit(1));
      if (some.length) throw httpError(400, 'Remove your buildings before changing to a different world.');
    }
    must(await A.from('profiles').update({ world_type: b.type, world_name: clean(b.name, 40) || WORLDS[b.type].name }).eq('id', me.id));
  },

  async submit(A, me, b) {
    const a = await mustOwnClassAssignment(A, me, b.assignment_id);
    const keys = must(await A.from('assignment_keys').select('full_questions').eq('assignment_id', a.id).maybeSingle());
    const full = keys?.full_questions || [];
    const answers = Array.isArray(b.answers) ? b.answers.slice(0, full.length) : [];
    if (!full.every((q, i) => isAnswered(q, answers[i]))) throw httpError(400, 'Answer every question before handing in.');
    const prev = must(await A.from('submissions').select('*').eq('assignment_id', a.id).eq('student_id', me.id).maybeSingle());
    const now = new Date();
    const late = now > new Date(a.due_at);
    if (prev && ['passed', 'failed', 'excused'].includes(prev.status)) throw httpError(400, 'Your teacher has already marked this homework.');
    if (prev && prev.submitted_at && late) throw httpError(400, 'The deadline has passed, so you cannot change your answers.');
    const g = grade(full, answers);
    const status = g.hasWriting ? 'pending_review' : 'submitted';
    const row = { assignment_id: a.id, student_id: me.id, answers, marks: g.marks, score: g.score, max_score: g.max, status, auto_status: status, late, submitted_at: now.toISOString(), updated_at: now.toISOString() };
    must(await A.from('submissions').upsert(row, { onConflict: 'assignment_id,student_id' }));
    await syncStudents(A, [me.id]);
    return { score: g.score, max: g.max, late, status };
  },

  async review(A, me, b) {
    const a = await mustOwnClassAssignment(A, me, b.assignment_id);
    const s = must(await A.from('submissions').select('submitted_at').eq('assignment_id', a.id).eq('student_id', me.id).maybeSingle());
    if (!s?.submitted_at) throw httpError(400, 'Hand in this homework first.');
    if (new Date() <= new Date(a.due_at)) throw httpError(400, 'Correct answers appear after the deadline.');
    const keys = must(await A.from('assignment_keys').select('full_questions').eq('assignment_id', a.id).maybeSingle());
    return { questions: keys?.full_questions || [] };
  },

  async buy(A, me, b) {
    const x = Math.floor(b.x), y = Math.floor(b.y);
    if (!(x >= 0 && x < GRID.w && y >= 0 && y < GRID.h)) throw httpError(400, 'That spot is outside your land.');
    const item = must(await A.from('items').select('*').eq('id', b.item_id).maybeSingle());
    if (!item || !item.enabled) throw httpError(400, 'This item is not for sale.');
    if (item.world !== 'all' && item.world !== me.world_type) throw httpError(400, 'This item belongs to a different world.');
    const bal = await balanceOf(A, me.id);
    if (bal < item.price) throw httpError(400, `You need ${fmt(item.price)} tokens but have ${fmt(bal)}.`);
    const { data: p, error } = await A.from('placements').insert({ student_id: me.id, item_id: item.id, x, y, price_paid: item.price }).select().single();
    if (error) throw httpError(400, /duplicate|unique/i.test(error.message) ? 'Something is already built there.' : error.message);
    must(await A.from('transactions').insert({ student_id: me.id, amount: -item.price, kind: 'purchase', reason: 'Bought ' + item.name, ref: p.id }));
    return { placement: p };
  },
  async sell(A, me, b) {
    const p = must(await A.from('placements').select('*').eq('id', b.placement_id).eq('student_id', me.id).maybeSingle());
    if (!p) throw httpError(404, 'Building not found.');
    const item = must(await A.from('items').select('name').eq('id', p.item_id).maybeSingle());
    const back = Math.floor(p.price_paid * RULES.sellBack);
    must(await A.from('placements').delete().eq('id', p.id));
    must(await A.from('transactions').insert({ student_id: me.id, amount: back, kind: 'sale', reason: 'Sold ' + (item?.name || p.item_id), ref: p.id }));
    return { refund: back };
  },
  async move(A, me, b) {
    const x = Math.floor(b.x), y = Math.floor(b.y);
    if (!(x >= 0 && x < GRID.w && y >= 0 && y < GRID.h)) throw httpError(400, 'That spot is outside your land.');
    const { error } = await A.from('placements').update({ x, y }).eq('id', b.placement_id).eq('student_id', me.id);
    if (error) throw httpError(400, /duplicate|unique/i.test(error.message) ? 'Something is already built there.' : error.message);
  },
  async saveAvatar(A, me, b) {
    const owned = (await all(() => A.from('transactions').select('ref').eq('student_id', me.id).eq('kind', 'avatar'))).map((t) => t.ref);
    must(await A.from('profiles').update({ avatar: cleanAvatar(b.avatar, owned) }).eq('id', me.id));
  },
  async buyAvatarItem(A, me, b) {
    const it = AVATAR.premium[b.id];
    if (!it) throw httpError(400, 'This item does not exist.');
    const bal = await balanceOf(A, me.id);
    if (bal < it.price) throw httpError(400, `You need ${fmt(it.price)} tokens but have ${fmt(bal)}.`);
    const { error } = await A.from('transactions').insert({ student_id: me.id, amount: -it.price, kind: 'avatar', reason: 'Bought ' + it.name, ref: b.id });
    if (error) throw httpError(400, /duplicate|unique/i.test(error.message) ? 'You already own this.' : error.message);
    const owned = (await all(() => A.from('transactions').select('ref').eq('student_id', me.id).eq('kind', 'avatar'))).map((t) => t.ref);
    must(await A.from('profiles').update({ avatar: cleanAvatar({ ...(me.avatar || {}), [it.slot]: b.id }, owned) }).eq('id', me.id));
  },
  async collectIncome(A, me) {
    const now = Date.now();
    const pl = await all(() => A.from('placements').select('item_id,created_at').eq('student_id', me.id));
    const items = must(await A.from('items').select('id,income'));
    const asg = me.class_id ? await all(() => A.from('assignments').select('id,kind,due_at').eq('class_id', me.class_id)) : [];
    const subs = await all(() => A.from('submissions').select('assignment_id,status,late,submitted_at').eq('student_id', me.id));
    const st = studentStats(asg, Object.fromEntries(subs.map((s) => [s.assignment_id, s])), new Date(me.created_at).getTime(), now);
    const factor = st.recentMissed > 0 ? INCOME.warningFactor : 1;
    const { amount } = pendingIncome(pl, items, me.income_at, now, factor);
    // Move the clock first so a double tap cannot collect twice.
    const { data: moved } = await A.from('profiles').update({ income_at: new Date(now).toISOString() }).eq('id', me.id).eq('income_at', me.income_at).select('id');
    if (!moved || !moved.length) throw httpError(409, 'Already collected. Try again in a moment.');
    if (amount > 0) must(await A.from('transactions').insert({ student_id: me.id, amount, kind: 'income', reason: `Income from your buildings${factor < 1 ? ' (halved: missed homework)' : ''}` }));
    return { amount, halved: factor < 1 };
  },
  async readAll(A, me) {
    must(await A.from('notifications').update({ read: true }).eq('student_id', me.id).eq('read', false));
  },
};
