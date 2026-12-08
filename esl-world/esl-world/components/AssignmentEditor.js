'use client';
import { useState } from 'react';
import { QTYPES, RULES, validateQuestion, parseGap } from '@/lib/shared';
import { sb } from '@/lib/client';

const blank = {
  mc: () => ({ type: 'mc', prompt: '', options: ['', '', '', ''], answer: 0 }),
  tf: () => ({ type: 'tf', prompt: '', answer: true }),
  gap: () => ({ type: 'gap', prompt: '', hint: '' }),
  error: () => ({ type: 'error', prompt: '', answer: '' }),
  transform: () => ({ type: 'transform', prompt: '', start: '', answer: '' }),
  match: () => ({ type: 'match', prompt: 'Match each word with its meaning.', pairs: [{ left: '', right: '' }, { left: '', right: '' }, { left: '', right: '' }] }),
  passage: () => ({ type: 'passage', title: '', text: '' }),
  audio: () => ({ type: 'audio', url: '', text: '' }),
  writing: () => ({ type: 'writing', prompt: '', min_words: 80 }),
};

const pad = (n) => String(n).padStart(2, '0');
const toLocal = (d) => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`; };
const tomorrow = () => { const x = new Date(); x.setDate(x.getDate() + 1); x.setHours(20, 0, 0, 0); return x; };

export default function AssignmentEditor({ initial, classes, defaultClass, onSave, onCancel, busy }) {
  const [a, setA] = useState(() => initial ? { ...initial, due_local: toLocal(initial.due_at) } : {
    class_id: defaultClass || classes[0]?.id || '', kind: 'homework', title: '', instructions: '', due_local: toLocal(tomorrow()), reward: RULES.homework,
    questions: [blank.mc(), blank.gap()],
  });
  const [error, setError] = useState('');
  const [imp, setImp] = useState({ open: !initial, busy: false, msg: '', paste: '', showPaste: false });

  const runImport = async (file) => {
    setImp((p) => ({ ...p, busy: true, msg: '' }));
    try {
      let body;
      if (file) {
        const buf = await file.arrayBuffer();
        let bin = ''; const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        body = { name: file.name, data: btoa(bin) };
      } else body = { name: 'pasted.txt', text: imp.paste };
      const { data: { session } } = await sb().auth.getSession();
      const r = await fetch('/api/import', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (session?.access_token || '') }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({ error: 'The server did not answer. Try a smaller file.' }));
      if (!r.ok || j.error) throw new Error(j.error || 'Import failed.');
      setA((p) => {
        const untouched = p.questions.every((q) => !String(q.prompt || q.text || '').trim());
        return { ...p, title: p.title || j.title || (file ? file.name.replace(/\.[^.]+$/, '') : ''), questions: untouched ? j.questions : [...p.questions, ...j.questions] };
      });
      const n = j.questions.length, c = j.questions.filter((q) => q._check).length;
      setImp((p) => ({ ...p, busy: false, open: false, paste: '', msg: `Imported ${n} item${n === 1 ? '' : 's'}${j.mode === 'ai' ? ' with AI' : ''}. ${c ? `${c} marked in yellow need you to check or fill in the answer.` : 'Check them before setting the homework.'}` }));
    } catch (e) { setImp((p) => ({ ...p, busy: false, msg: e.message, err: true })); }
  };
  const set = (k, val) => setA((p) => ({ ...p, [k]: val }));
  const setQ = (i, patch) => setA((p) => ({ ...p, questions: p.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) }));
  const moveQ = (i, d) => setA((p) => { const q = [...p.questions]; const j = i + d; if (j < 0 || j >= q.length) return p; [q[i], q[j]] = [q[j], q[i]]; return { ...p, questions: q }; });
  const delQ = (i) => setA((p) => ({ ...p, questions: p.questions.filter((_, j) => j !== i) }));
  const addQ = (t) => setA((p) => ({ ...p, questions: [...p.questions, blank[t]()] }));

  const save = () => {
    setError('');
    if (!a.title.trim()) return setError('Give the homework a title.');
    for (let i = 0; i < a.questions.length; i++) { const e = validateQuestion(a.questions[i], i); if (e) return setError(e); }
    const questions = a.questions.map(({ _check, ...q }) => q).map((q) => q.type === 'mc' ? (() => {
      const keep = q.options.map((o, j) => [o.trim(), j]).filter((x) => x[0]);
      return { ...q, options: keep.map((x) => x[0]), answer: keep.findIndex((x) => x[1] === q.answer) };
    })() : q.type === 'match' ? { ...q, pairs: q.pairs.filter((p) => p.left.trim() && p.right.trim()) } : q);
    onSave({ id: initial?.id, class_id: a.class_id, kind: a.kind, title: a.title, instructions: a.instructions, due_at: new Date(a.due_local).toISOString(), reward: Number(a.reward), questions });
  };

  return (
    <div className="card editor">
      <h2>{initial ? 'Edit homework' : 'New homework'}</h2>
      <div className="grid-3">
        <label className="field">Class<select value={a.class_id} onChange={(e) => set('class_id', e.target.value)}>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="field">Type<select value={a.kind} onChange={(e) => { set('kind', e.target.value); set('reward', e.target.value === 'mission' ? RULES.mission : RULES.homework); }}>
          <option value="homework">Homework (counts for streak and penalties)</option><option value="mission">Side quest (optional, extra tokens)</option></select></label>
        <label className="field">Deadline<input type="datetime-local" className="input" value={a.due_local} onChange={(e) => set('due_local', e.target.value)} /></label>
      </div>
      <div className="grid-3">
        <label className="field span-2">Title<input className="input" value={a.title} placeholder="ESL Stage 8 – Unit 4 Vocabulary" onChange={(e) => set('title', e.target.value)} /></label>
        <label className="field">Reward (tokens)<input type="number" className="input" value={a.reward} min={0} onChange={(e) => set('reward', e.target.value)} /></label>
      </div>
      <label className="field">Instructions (optional)<textarea rows={2} value={a.instructions} onChange={(e) => set('instructions', e.target.value)} /></label>

      <div className="import-box">
        <div className="row between">
          <b>Import from Word / PDF</b>
          <button className="btn small ghost" onClick={() => setImp((p) => ({ ...p, open: !p.open }))}>{imp.open ? 'Hide' : 'Show'}</button>
        </div>
        {imp.open && <>
          <p className="hint">Upload a worksheet (.docx, .pdf or .txt, up to 3 MB). Questions appear below for you to check and edit before setting the homework.</p>
          <div className="row wrap">
            <label className="btn primary small file-btn">{imp.busy ? 'Reading the file…' : 'Choose file'}
              <input type="file" accept=".docx,.pdf,.txt" disabled={imp.busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) runImport(f); }} />
            </label>
            <button className="btn small ghost" onClick={() => setImp((p) => ({ ...p, showPaste: !p.showPaste }))}>…or paste text</button>
          </div>
          {imp.showPaste && <>
            <textarea rows={6} value={imp.paste} placeholder={'1. She ___ to school every day.\nA. go  B. goes  C. going  D. gone\n\nAnswer key: 1. B'} onChange={(e) => setImp((p) => ({ ...p, paste: e.target.value }))} />
            <div className="row end"><button className="btn small" disabled={imp.busy || !imp.paste.trim()} onClick={() => runImport(null)}>Import text</button></div>
          </>}
        </>}
        {imp.msg && <p className={imp.err ? 'error' : 'import-msg'}>{imp.msg}</p>}
      </div>

      {a.questions.map((q, i) => (
        <div key={i} className={'q-edit' + (q._check ? ' needs-check' : '')}>
          <div className="row between">
            <b>{i + 1}. {QTYPES[q.type]}{q._check && <span className="chip open">Check the answer</span>}</b>
            <div className="row"><button className="btn small ghost" onClick={() => moveQ(i, -1)} aria-label="Move up">↑</button><button className="btn small ghost" onClick={() => moveQ(i, 1)} aria-label="Move down">↓</button>{q._check && <button className="btn small" onClick={() => setQ(i, { _check: false })}>✓ Checked</button>}<button className="btn small ghost" onClick={() => delQ(i)}>Remove</button></div>
          </div>
          {q.type === 'mc' && <>
            <textarea rows={2} placeholder="Question" value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} />
            {q.options.map((o, j) => (
              <label key={j} className="opt-edit"><input type="radio" name={'ans' + i} checked={q.answer === j} onChange={() => setQ(i, { answer: j })} aria-label="Correct answer" />
                <input className="input" value={o} placeholder={'Choice ' + 'ABCDEF'[j]} onChange={(e) => setQ(i, { options: q.options.map((x, k) => (k === j ? e.target.value : x)) })} /></label>
            ))}
            {q.options.length < 6 && <button className="btn small ghost" onClick={() => setQ(i, { options: [...q.options, ''] })}>+ Choice</button>}
            <p className="hint">Tick the correct choice.</p>
          </>}
          {q.type === 'tf' && <>
            <textarea rows={2} placeholder="Statement, e.g. The writer grew up in London." value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} />
            <div className="row">{[true, false].map((v) => <button key={String(v)} className={'btn small' + (q.answer === v ? ' primary' : '')} onClick={() => setQ(i, { answer: v })}>{v ? 'True' : 'False'}</button>)}</div>
          </>}
          {q.type === 'gap' && <>
            <textarea rows={2} placeholder="She [goes] to school every day. I [have been|'ve been] here since 8." value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} />
            <input className="input" placeholder="Word to transform (optional, for word formation), e.g. BEAUTY" value={q.hint} onChange={(e) => setQ(i, { hint: e.target.value })} />
            <p className="hint">Put each answer in [square brackets]. Separate other accepted answers with |. Gaps found: {parseGap(q.prompt).filter((p) => p.blank).length}</p>
          </>}
          {q.type === 'error' && <>
            <input className="input" placeholder="Sentence with a mistake, e.g. She don't like apples." value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} />
            <input className="input" placeholder="Correct sentence(s), e.g. She doesn't like apples.|She does not like apples." value={q.answer} onChange={(e) => setQ(i, { answer: e.target.value })} />
            <p className="hint">Students rewrite the whole sentence. Capital letters and the final full stop are ignored.</p>
          </>}
          {q.type === 'transform' && <>
            <textarea rows={2} placeholder="Instruction and sentence, e.g. Rewrite in the passive: They built the bridge in 1990." value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} />
            <input className="input" placeholder="Start of the answer (optional), e.g. The bridge" value={q.start} onChange={(e) => setQ(i, { start: e.target.value })} />
            <input className="input" placeholder="Accepted answer(s), separated by |" value={q.answer} onChange={(e) => setQ(i, { answer: e.target.value })} />
          </>}
          {q.type === 'match' && <>
            <input className="input" placeholder="Instruction" value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} />
            {q.pairs.map((p, j) => (
              <div key={j} className="pair"><input className="input" placeholder="Left (e.g. paragraph 1 / word)" value={p.left} onChange={(e) => setQ(i, { pairs: q.pairs.map((x, k) => (k === j ? { ...x, left: e.target.value } : x)) })} />
                <span>→</span><input className="input" placeholder="Right (e.g. heading / meaning)" value={p.right} onChange={(e) => setQ(i, { pairs: q.pairs.map((x, k) => (k === j ? { ...x, right: e.target.value } : x)) })} /></div>
            ))}
            <button className="btn small ghost" onClick={() => setQ(i, { pairs: [...q.pairs, { left: '', right: '' }] })}>+ Pair</button>
            <p className="hint">Students see the right side shuffled. Use this for matching headings too.</p>
          </>}
          {q.type === 'passage' && <>
            <input className="input" placeholder="Title (optional)" value={q.title} onChange={(e) => setQ(i, { title: e.target.value })} />
            <textarea rows={8} placeholder="Paste the reading text here. Add questions about it below." value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} />
          </>}
          {q.type === 'audio' && <>
            <input className="input" placeholder="https:// link to an MP3 file" value={q.url} onChange={(e) => setQ(i, { url: e.target.value })} />
            <textarea rows={2} placeholder="Instructions (optional)" value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} />
            <p className="hint">Upload the MP3 to Supabase Storage (public bucket) or any site that gives a direct link, then add listening questions below.</p>
          </>}
          {q.type === 'writing' && <>
            <textarea rows={3} placeholder="Writing task, e.g. Write an email to a friend about your holiday." value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} />
            <label className="field inline">Minimum words<input type="number" className="input" min={0} value={q.min_words} onChange={(e) => setQ(i, { min_words: Number(e.target.value) })} /></label>
            <p className="hint">You review writing and mark it Pass or Fail before the student gets tokens.</p>
          </>}
        </div>
      ))}

      <div className="add-row">{Object.entries(QTYPES).map(([k, n]) => <button key={k} className="btn small" onClick={() => addQ(k)}>+ {n}</button>)}</div>
      {error && <p className="error">{error}</p>}
      <div className="row end"><button className="btn ghost" onClick={onCancel}>Cancel</button><button className="btn primary" disabled={busy} onClick={save}>{initial ? 'Save changes' : 'Set homework'}</button></div>
    </div>
  );
}
