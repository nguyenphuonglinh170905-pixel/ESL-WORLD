'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb, api, all } from '@/lib/client';
import { WORLDS, QTYPES, DEFAULT_AVATAR, studentStats, levelFor, BADGES, fmt, signed, fmtDate, wordCount } from '@/lib/shared';
import PixelWorld, { Sprite, AvatarView } from './PixelWorld';
import AssignmentEditor from './AssignmentEditor';
import { Modal, Toast, OutcomeChip, timeLeft, Logo, Tokens } from './ui';
import { Rules } from './StudentApp';

export default function TeacherApp({ me, onSignOut }) {
  const [d, setD] = useState(null);
  const [tab, setTab] = useState('overview');
  const [cls, setCls] = useState('');
  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);

  const load = useCallback(async () => {
    const s = sb();
    const [classes, students, asg, subs, tx, pl, items, notes] = await Promise.all([
      all(() => s.from('classes').select('*').order('name')),
      all(() => s.from('profiles').select('*').eq('role', 'student').order('display_name')),
      all(() => s.from('assignments').select('id,class_id,kind,title,instructions,due_at,reward,questions,created_at').order('due_at', { ascending: false })),
      all(() => s.from('submissions').select('*')),
      all(() => s.from('transactions').select('*').order('created_at', { ascending: false })),
      all(() => s.from('placements').select('*')),
      all(() => s.from('items').select('*').order('sort')),
      all(() => s.from('notifications').select('*').order('created_at', { ascending: false })),
    ]);
    setD({ classes, students, asg, subs, tx, pl, items, notes });
  }, []);

  useEffect(() => { (async () => { try { await api('sync'); } catch (e) { /* show stored data */ } await load(); })(); }, [load]);

  const run = useCallback(async (fn, ok) => {
    setBusy(true);
    try { const r = await fn(); await load(); if (ok) setToast({ text: ok, kind: 'ok' }); return r || true; }
    catch (e) { setToast({ text: e.message, kind: 'bad' }); return null; }
    finally { setBusy(false); }
  }, [load]);

  const info = useMemo(() => {
    if (!d) return null;
    const now = Date.now();
    const per = {};
    for (const s of d.students) {
      const subs = d.subs.filter((x) => x.student_id === s.id);
      const subsByA = Object.fromEntries(subs.map((x) => [x.assignment_id, x]));
      const asg = d.asg.filter((a) => a.class_id === s.class_id);
      const st = studentStats(asg, subsByA, new Date(s.created_at).getTime(), now);
      const pl = d.pl.filter((p) => p.student_id === s.id);
      const value = pl.reduce((t, p) => t + p.price_paid, 0);
      const balance = d.tx.filter((t) => t.student_id === s.id).reduce((t, x) => t + x.amount, 0);
      const badges = BADGES.filter((b) => b.val({ ...st, items: pl.length, value }) >= b.goal).length;
      per[s.id] = { st, subsByA, pl, value, balance, badges };
    }
    return { per, pending: d.subs.filter((x) => x.status === 'pending_review') };
  }, [d]);

  if (!d || !info) return <div className="center-page"><p className="muted">Loading the teacher dashboard…</p></div>;

  const inClass = (id) => !cls || id === cls;
  const students = d.students.filter((s) => inClass(s.class_id));
  const className = (id) => d.classes.find((c) => c.id === id)?.name || 'No class';
  const studentName = (id) => d.students.find((s) => s.id === id)?.display_name || 'Student';
  const ctx = { d, info, cls, busy, run, setModal, setToast, className, studentName, students, inClass, setTab };

  return (
    <div className="app teacher">
      <header className="topbar">
        <div className="topbar-in">
          <Logo />
          <div className="player-card"><b>Teacher dashboard</b><span>{me.display_name}</span></div>
          <label className="class-pick">Class
            <select value={cls} onChange={(e) => setCls(e.target.value)}>
              <option value="">All classes</option>
              {d.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <button className="btn ghost small" onClick={onSignOut}>Sign out</button>
        </div>
        <nav className="tabs">{[['overview', 'Overview'], ['homework', 'Homework'], ['students', 'Classes & students'], ['shop', 'Shop']].map(([k, n]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{n}{k === 'overview' && info.pending.length > 0 && <span className="badge">{info.pending.length}</span>}</button>))}
        </nav>
      </header>
      <main className="page">
        {tab === 'overview' && <Overview {...ctx} />}
        {tab === 'homework' && <HomeworkAdmin {...ctx} />}
        {tab === 'students' && <StudentsAdmin {...ctx} setCls={setCls} />}
        {tab === 'shop' && <ShopAdmin {...ctx} />}
      </main>
      {modal}
      <Toast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}

// ---------- Overview ----------
function Overview({ d, info, students, busy, run, setModal, className, studentName, inClass, setTab }) {
  const now = Date.now();
  const open = d.asg.filter((a) => inClass(a.class_id) && new Date(a.due_at) > now);
  const warned = students.filter((s) => info.per[s.id].st.recentMissed > 0);
  const pending = info.pending.filter((p) => inClass(d.students.find((s) => s.id === p.student_id)?.class_id));
  const board = [...students].sort((a, b) => info.per[b.id].value - info.per[a.id].value);
  return (
    <div className="stack-lg">
      <div className="stat-row">
        <div className="card stat"><b>{students.length}</b>students</div>
        <div className="card stat"><b>{open.length}</b>homework open</div>
        <div className="card stat"><b>{pending.length}</b>writing to review</div>
        <div className="card stat"><b className={warned.length ? 'neg' : ''}>{warned.length}</b>students with warnings</div>
      </div>
      {d.classes.length === 0 && <div className="card empty"><h2>Start by creating a class</h2><p className="muted">Create ESL Stage 6, 7, 8… then add students with a username and password.</p><button className="btn primary" onClick={() => setTab('students')}>Go to classes</button></div>}
      {pending.length > 0 && (
        <section className="card">
          <h2>Writing to review</h2>
          <table className="table"><thead><tr><th>Student</th><th>Homework</th><th>Handed in</th><th></th></tr></thead><tbody>
            {pending.map((p) => { const a = d.asg.find((x) => x.id === p.assignment_id); return (
              <tr key={p.id}><td>{studentName(p.student_id)}</td><td>{a?.title}</td><td>{fmtDate(p.submitted_at)}{p.late ? ' · late' : ''}</td>
                <td><button className="btn small primary" onClick={() => setModal(<ReviewModal a={a} sub={p} name={studentName(p.student_id)} run={run} busy={busy} close={() => setModal(null)} />)}>Review</button></td></tr>); })}
          </tbody></table>
        </section>
      )}
      <section className="card">
        <h2>Leaderboard</h2>
        <table className="table"><thead><tr><th>#</th><th>Student</th><th>Class</th><th>World</th><th className="num">Tokens</th><th className="num">Streak</th><th className="num">Done</th><th className="num">Missed</th><th className="num">Badges</th><th className="num">World value</th></tr></thead><tbody>
          {board.map((s, i) => { const p = info.per[s.id]; return (
            <tr key={s.id}><td>{i + 1}</td><td className="who"><AvatarView avatar={{ ...DEFAULT_AVATAR, ...(s.avatar || {}) }} size={30} /><button className="link" onClick={() => setModal(<StudentLog s={s} {...{ d, info, run, busy, className }} close={() => setModal(null)} />)}>{s.display_name}</button>{p.st.recentMissed > 0 && <span className="chip bad">warning</span>}</td>
              <td>{className(s.class_id)}</td><td>{s.world_type ? WORLDS[s.world_type].name : '—'}</td><td className={'num' + (p.balance < 0 ? ' neg' : '')}>{fmt(p.balance)}</td><td className="num">{p.st.streak}</td><td className="num">{p.st.done}</td><td className="num">{p.st.missed}</td><td className="num">{p.badges}</td><td className="num">{fmt(p.value)}</td></tr>); })}
        </tbody></table>
        {!board.length && <p className="muted">No students yet.</p>}
      </section>
    </div>
  );
}

function ReviewModal({ a, sub, name, run, busy, close, full: fullIn }) {
  const [full, setFull] = useState(fullIn || null);
  const [feedback, setFeedback] = useState(sub?.feedback || '');
  useEffect(() => { if (!full && a) sb().from('assignment_keys').select('full_questions').eq('assignment_id', a.id).maybeSingle().then(({ data }) => setFull(data?.full_questions || [])); }, [a, full]);
  if (!a) return null;
  const ans = sub?.answers || [];
  const show = (q, x) => {
    if (x === undefined || x === null || x === '') return <i className="muted">(blank)</i>;
    if (q.type === 'mc') return q.options?.[x];
    if (q.type === 'tf') return x ? 'True' : 'False';
    if (Array.isArray(x)) return x.join(' · ');
    return String(x);
  };
  const set = async (result) => { const r = await run(() => api('setResult', { student_id: sub.student_id, assignment_id: a.id, result, feedback }), 'Saved.'); if (r) close(); };
  return (
    <Modal title={`${name} · ${a.title}`} onClose={close} wide>
      <p className="muted">{sub?.submitted_at ? `Handed in ${fmtDate(sub.submitted_at)}${sub.late ? ' (late)' : ''}` : 'Not handed in'}{sub?.max_score ? ` · auto-marked ${sub.score}/${sub.max_score}` : ''}</p>
      {!full ? <p className="muted">Loading…</p> : full.map((q, i) => {
        if (q.type === 'passage' || q.type === 'audio') return null;
        const m = sub?.marks?.[i];
        const ok = Array.isArray(m) ? m.every(Boolean) : m;
        return (
          <div key={i} className="review-q">
            <p className="small muted">{QTYPES[q.type]}</p>
            <p className="pre"><b>{q.prompt || q.pairs?.map((p) => p.left).join(' / ')}</b></p>
            <p className={'pre answer ' + (ok === true ? 'pos' : ok === false ? 'neg' : '')}>{show(q, ans[i])}{q.type === 'writing' && ` (${wordCount(ans[i])} words)`}</p>
            {ok === false && <p className="small muted">Correct: {q.type === 'mc' ? q.options[q.answer] : q.type === 'tf' ? (q.answer ? 'True' : 'False') : q.type === 'match' ? q.pairs.map((p) => p.right).join(' · ') : q.type === 'gap' ? q.prompt : q.answer}</p>}
          </div>
        );
      })}
      <label className="field">Feedback for the student (optional)<textarea rows={2} value={feedback} onChange={(e) => setFeedback(e.target.value)} /></label>
      <div className="row end wrap">
        <button className="btn ghost" disabled={busy} onClick={() => set('auto')}>Automatic</button>
        <button className="btn" disabled={busy} onClick={() => set('excused')}>Excuse</button>
        <button className="btn danger" disabled={busy} onClick={() => set('failed')}>Fail</button>
        <button className="btn primary" disabled={busy} onClick={() => set('passed')}>Pass</button>
      </div>
    </Modal>
  );
}

// ---------- Homework ----------
function HomeworkAdmin({ d, info, cls, busy, run, setModal, className, inClass }) {
  const [edit, setEdit] = useState(null);
  const [openId, setOpenId] = useState(null);
  if (edit) {
    return <AssignmentEditor key={edit.id || 'new'} initial={edit.id ? edit : null} classes={d.classes} defaultClass={cls} busy={busy}
      onCancel={() => setEdit(null)}
      onSave={async (payload) => { const r = await run(() => api('saveAssignment', payload), payload.id ? 'Homework saved.' : 'Homework set!'); if (r) setEdit(null); }} />;
  }
  if (!d.classes.length) return <div className="card empty"><h2>Create a class first</h2><p className="muted">Go to “Classes & students”.</p></div>;
  const list = d.asg.filter((a) => inClass(a.class_id));
  const startEdit = async (a) => {
    const { data } = await sb().from('assignment_keys').select('full_questions').eq('assignment_id', a.id).maybeSingle();
    setEdit({ ...a, questions: data?.full_questions || [] });
  };
  return (
    <div className="stack">
      <div className="row between"><h2>Homework</h2><button className="btn primary" onClick={() => setEdit({})}>+ New homework</button></div>
      {!list.length && <p className="muted">No homework yet for this class.</p>}
      {list.map((a) => {
        const studs = d.students.filter((s) => s.class_id === a.class_id && info.per[s.id].st.out[a.id] !== 'none');
        const done = studs.filter((s) => info.per[s.id].st.out[a.id] === 'done').length;
        const isOpen = new Date(a.due_at) > Date.now();
        return (
          <div key={a.id} className="card">
            <div className="row between wrap">
              <div><b className="title">{a.title}</b><div className="muted small">{className(a.class_id)} · {a.kind === 'mission' ? 'Side quest' : 'Homework'} · {a.questions.length} items · due {fmtDate(a.due_at)} · reward {fmt(a.reward)}</div></div>
              <span className={'chip ' + (isOpen ? 'open' : '')}>{isOpen ? timeLeft(a.due_at) : 'Closed'}</span>
            </div>
            <div className="row wrap">
              <div className="bar grow"><i style={{ width: (studs.length ? (done / studs.length) * 100 : 0) + '%' }} /></div>
              <span className="small"><b>{done}/{studs.length}</b> done</span>
              <button className="btn small" onClick={() => setOpenId(openId === a.id ? null : a.id)}>{openId === a.id ? 'Hide' : 'Results'}</button>
              <button className="btn small" onClick={() => startEdit(a)}>Edit</button>
              <button className="btn small ghost" onClick={() => setModal(<Confirm text={`Delete “${a.title}”? Tokens linked to it will be recalculated for every student.`} ok="Delete" onOk={() => run(() => api('deleteAssignment', { id: a.id }), 'Deleted.')} close={() => setModal(null)} />)}>Delete</button>
            </div>
            {openId === a.id && (
              <table className="table"><thead><tr><th>Student</th><th>Result</th><th>Handed in</th><th className="num">Score</th><th></th></tr></thead><tbody>
                {studs.map((s) => { const sub = info.per[s.id].subsByA[a.id]; return (
                  <tr key={s.id}><td>{s.display_name}</td><td><OutcomeChip o={info.per[s.id].st.out[a.id]} />{sub && ['passed', 'failed', 'excused'].includes(sub.status) && <span className="small muted"> set by you</span>}</td>
                    <td>{sub?.submitted_at ? fmtDate(sub.submitted_at) + (sub.late ? ' · late' : '') : '—'}</td><td className="num">{sub?.max_score ? `${sub.score}/${sub.max_score}` : '—'}</td>
                    <td><button className="btn small" onClick={() => setModal(<ReviewModal a={a} sub={sub || { student_id: s.id }} name={s.display_name} run={run} busy={busy} close={() => setModal(null)} />)}>{sub?.submitted_at ? 'View / mark' : 'Mark'}</button></td></tr>); })}
              </tbody></table>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Confirm({ text, ok, onOk, close }) {
  return <Modal title="Are you sure?" onClose={close}><p>{text}</p><div className="row end"><button className="btn ghost" onClick={close}>Cancel</button><button className="btn danger" onClick={() => { close(); onOk(); }}>{ok}</button></div></Modal>;
}

// ---------- Classes & students ----------
function StudentsAdmin({ d, info, cls, setCls, students, busy, run, setModal, className }) {
  const [newClass, setNewClass] = useState('');
  const [bulk, setBulk] = useState('');
  const [created, setCreated] = useState(null);
  const current = d.classes.find((c) => c.id === cls);

  const add = async () => {
    const rows = bulk.split('\n').map((l) => l.split(/[,\t;]/).map((x) => x.trim())).filter((r) => r[0]).map(([name, username, password]) => ({
      name, username: (username || name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '')), password: password || '',
    }));
    if (!rows.length) return;
    const r = await run(() => api('addStudents', { class_id: cls, students: rows }));
    if (r?.results) { setCreated(r.results); if (r.results.every((x) => x.ok)) setBulk(''); }
  };

  return (
    <div className="stack-lg">
      <section className="card">
        <h2>Classes</h2>
        <div className="row wrap">
          {d.classes.map((c) => <button key={c.id} className={'pill' + (cls === c.id ? ' on' : '')} onClick={() => setCls(c.id)}>{c.name} <small>{d.students.filter((s) => s.class_id === c.id).length}</small></button>)}
          <input className="input narrow" placeholder="New class, e.g. ESL Stage 8" value={newClass} onChange={(e) => setNewClass(e.target.value)} />
          <button className="btn" disabled={busy || !newClass.trim()} onClick={async () => { const r = await run(() => api('createClass', { name: newClass }), 'Class created.'); if (r?.class) { setCls(r.class.id); setNewClass(''); } }}>+ Add class</button>
        </div>
        {current && <div className="row wrap">
          <button className="btn small ghost" onClick={() => setModal(<PromptModal title="Rename class" initial={current.name} onOk={(name) => run(() => api('renameClass', { id: current.id, name }), 'Renamed.')} close={() => setModal(null)} />)}>Rename “{current.name}”</button>
          <button className="btn small ghost" onClick={() => setModal(<Confirm text={`Delete the class “${current.name}”? Its homework is deleted; students stay but have no class.`} ok="Delete class" onOk={() => { setCls(''); run(() => api('deleteClass', { id: current.id }), 'Class deleted.'); }} close={() => setModal(null)} />)}>Delete class</button>
        </div>}
      </section>

      {current && (
        <section className="card">
          <h2>Add students to {current.name}</h2>
          <p className="muted small">One student per line: <code>Full name, username, password</code>. Leave username or password empty and they are made for you. Students sign in with the username.</p>
          <textarea rows={5} value={bulk} placeholder={'Emma Nguyen, emma.n, sunflower8\nMinh Tran, minh.t\nLinh Pham'} onChange={(e) => setBulk(e.target.value)} />
          <div className="row end"><button className="btn primary" disabled={busy || !bulk.trim()} onClick={add}>Create accounts</button></div>
          {created && (
            <div className="created">
              <p><b>Copy these sign-in details now — passwords are not shown again.</b></p>
              <table className="table"><thead><tr><th>Name</th><th>Username</th><th>Password</th><th></th></tr></thead><tbody>
                {created.map((c, i) => <tr key={i}><td>{c.name}</td><td><code>{c.username}</code></td><td>{c.ok ? <code>{c.password}</code> : ''}</td><td className={c.ok ? 'pos' : 'neg'}>{c.ok ? 'Created' : c.error}</td></tr>)}
              </tbody></table>
              <button className="btn small" onClick={() => { navigator.clipboard?.writeText(created.filter((c) => c.ok).map((c) => `${c.name}\t${c.username}\t${c.password}`).join('\n')); }}>Copy list</button>
            </div>
          )}
        </section>
      )}

      <section className="card">
        <h2>{current ? current.name : 'All students'}</h2>
        {!cls && <p className="muted small">Choose a class above to add students.</p>}
        <table className="table"><thead><tr><th>Student</th><th>Username</th><th>Class</th><th className="num">Tokens</th><th className="num">Streak</th><th className="num">Missed</th><th></th></tr></thead><tbody>
          {students.map((s) => { const p = info.per[s.id]; return (
            <tr key={s.id}><td>{s.display_name}{p.st.recentMissed > 0 && <span className="chip bad">warning</span>}</td><td><code>{s.username}</code></td><td>{className(s.class_id)}</td>
              <td className={'num' + (p.balance < 0 ? ' neg' : '')}>{fmt(p.balance)}</td><td className="num">{p.st.streak}</td><td className="num">{p.st.missed}</td>
              <td><div className="row wrap">
                <button className="btn small" onClick={() => setModal(<StudentLog s={s} {...{ d, info, run, busy, className }} close={() => setModal(null)} />)}>Activity</button>
                <button className="btn small" onClick={() => setModal(<TokensModal s={s} run={run} busy={busy} close={() => setModal(null)} />)}>Tokens / warning</button>
                <button className="btn small ghost" onClick={() => setModal(<EditStudent s={s} classes={d.classes} run={run} busy={busy} close={() => setModal(null)} />)}>Edit</button>
              </div></td></tr>); })}
        </tbody></table>
        {!students.length && <p className="muted">No students here yet.</p>}
      </section>
    </div>
  );
}

function PromptModal({ title, initial, onOk, close }) {
  const [v, setV] = useState(initial || '');
  return <Modal title={title} onClose={close}><input className="input" value={v} onChange={(e) => setV(e.target.value)} autoFocus /><div className="row end"><button className="btn ghost" onClick={close}>Cancel</button><button className="btn primary" onClick={() => { close(); onOk(v); }}>Save</button></div></Modal>;
}

function TokensModal({ s, run, busy, close }) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  return (
    <Modal title={s.display_name} onClose={close}>
      <h3>Add or remove tokens</h3>
      <div className="grid-2">
        <label className="field">Amount (use − to remove)<input className="input" type="number" value={amount} placeholder="500 or -500" onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field">Reason<input className="input" value={reason} placeholder="Great speaking test / refund" onChange={(e) => setReason(e.target.value)} /></label>
      </div>
      <div className="row end"><button className="btn primary" disabled={busy || !Number(amount)} onClick={async () => { if (await run(() => api('adjustTokens', { student_id: s.id, amount, reason }), 'Tokens updated.')) close(); }}>Apply</button></div>
      <h3>Send a warning</h3>
      <textarea rows={2} value={msg} placeholder="Please hand in your homework on time." onChange={(e) => setMsg(e.target.value)} />
      <div className="row end"><button className="btn danger" disabled={busy || !msg.trim()} onClick={async () => { if (await run(() => api('warn', { student_id: s.id, message: msg }), 'Warning sent.')) close(); }}>Send warning</button></div>
    </Modal>
  );
}

function EditStudent({ s, classes, run, busy, close }) {
  const [name, setName] = useState(s.display_name);
  const [classId, setClassId] = useState(s.class_id || '');
  const [password, setPassword] = useState('');
  const [sure, setSure] = useState(false);
  return (
    <Modal title={`Edit ${s.display_name}`} onClose={close}>
      <label className="field">Name<input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field">Class<select value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">No class</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="field">New password (leave empty to keep)<input className="input" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <div className="row between wrap">
        {!sure ? <button className="btn ghost" onClick={() => setSure(true)}>Remove student…</button>
          : <button className="btn danger" disabled={busy} onClick={async () => { if (await run(() => api('deleteStudent', { id: s.id }), 'Student removed.')) close(); }}>Yes, delete {s.username} and all their data</button>}
        <button className="btn primary" disabled={busy} onClick={async () => { if (await run(() => api('updateStudent', { id: s.id, name, class_id: classId, ...(password ? { password } : {}) }), 'Saved.')) close(); }}>Save</button>
      </div>
    </Modal>
  );
}

function StudentLog({ s, d, info, close, className }) {
  const p = info.per[s.id];
  const events = [
    ...d.tx.filter((t) => t.student_id === s.id).map((t) => ({ at: t.created_at, what: t.reason, amount: t.amount })),
    ...d.subs.filter((x) => x.student_id === s.id && x.submitted_at).map((x) => ({ at: x.submitted_at, what: `Handed in “${d.asg.find((a) => a.id === x.assignment_id)?.title || 'homework'}”${x.max_score ? ` · ${x.score}/${x.max_score}` : ''}${x.late ? ' · late' : ''}` })),
    ...d.notes.filter((n) => n.student_id === s.id && n.type === 'warning').map((n) => ({ at: n.created_at, what: 'Warning: ' + n.message, warn: true })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at));
  return (
    <Modal title={s.display_name} onClose={close} wide>
      <p className="muted">{className(s.class_id)} · <code>{s.username}</code> · {s.world_type ? `${s.world_name || WORLDS[s.world_type].name} (${WORLDS[s.world_type].name})` : 'has not chosen a world yet'} · {levelFor(p.value).name}</p>
      <div className="stats"><span><Tokens n={p.balance} /></span><span><b>{p.st.streak}</b> streak</span><span><b>{p.st.done}</b> done</span><span><b>{p.st.missed}</b> missed</span><span><b>{p.st.quests}</b> side quests</span><span><b>{p.badges}</b> badges</span></div>
      {s.world_type && <PixelWorld world={s.world_type} placements={p.pl} weeds={p.st.recentMissed} seed={s.id} avatar={{ ...DEFAULT_AVATAR, ...(s.avatar || {}) }} />}
      <h3>Activity log</h3>
      <table className="table"><thead><tr><th>Date</th><th>What happened</th><th className="num">Tokens</th></tr></thead><tbody>
        {events.slice(0, 200).map((e, i) => <tr key={i} className={e.warn ? 'warn-row' : ''}><td>{fmtDate(e.at)}</td><td>{e.what}</td><td className={'num ' + (e.amount > 0 ? 'pos' : e.amount < 0 ? 'neg' : '')}>{e.amount !== undefined ? signed(e.amount) : ''}</td></tr>)}
      </tbody></table>
    </Modal>
  );
}

// ---------- Shop ----------
function ShopAdmin({ d, run, busy }) {
  const [edits, setEdits] = useState({});
  const groups = ['all', 'garden', 'house', 'farm', 'town'];
  return (
    <div className="stack-lg">
      <Rules />
      <p className="muted">Buildings with an income earn tokens every day. Students tap “Collect” in their world; earnings wait up to 3 days and are halved while a student has missed homework.</p>
      {groups.map((g) => (
        <section key={g} className="card">
          <h2>{g === 'all' ? 'Items for every world' : WORLDS[g].name}</h2>
          <div className="shop-admin">
            {d.items.filter((i) => i.world === g).map((i) => {
              const e = edits[i.id] || { price: i.price, income: i.income || 0, enabled: i.enabled };
              const changed = Number(e.price) !== i.price || Number(e.income) !== (i.income || 0) || e.enabled !== i.enabled;
              return (
                <div key={i.id} className={'shop-admin-item' + (e.enabled ? '' : ' off')}>
                  <Sprite id={i.id} size={56} />
                  <b>{i.name}</b>
                  <label className="mini-field">Price<input className="input" type="number" min={0} value={e.price} onChange={(ev) => setEdits({ ...edits, [i.id]: { ...e, price: ev.target.value } })} /></label>
                  <label className="mini-field">Income / day<input className="input" type="number" min={0} value={e.income} onChange={(ev) => setEdits({ ...edits, [i.id]: { ...e, income: ev.target.value } })} /></label>
                  <label className="check"><input type="checkbox" checked={e.enabled} onChange={(ev) => setEdits({ ...edits, [i.id]: { ...e, enabled: ev.target.checked } })} /> For sale</label>
                  {changed && <button className="btn small primary" disabled={busy} onClick={async () => { if (await run(() => api('saveItem', { id: i.id, price: e.price, income: e.income, enabled: e.enabled }), 'Saved.')) { const n = { ...edits }; delete n[i.id]; setEdits(n); } }}>Save</button>}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
