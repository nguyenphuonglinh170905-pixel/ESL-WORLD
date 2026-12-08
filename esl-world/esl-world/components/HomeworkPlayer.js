'use client';
import { useMemo, useState } from 'react';
import { isAnswered, answerable, wordCount, fmtDate, parseGap, fmt } from '@/lib/shared';
import { OutcomeChip, timeLeft } from './ui';

// Shows one homework: answer it, hand it in, see which answers were right, and after the deadline the correct answers.
export default function HomeworkPlayer({ a, sub, outcome, review, onSubmit, onReview, onBack, busy }) {
  const [ans, setAns] = useState(() => {
    const a0 = sub?.answers ? JSON.parse(JSON.stringify(sub.answers)) : [];
    (a.questions || []).forEach((q, i) => { if (a0[i] == null && q.type === 'error') a0[i] = q.prompt; if (a0[i] == null && q.type === 'transform' && q.start) a0[i] = q.start; });
    return a0;
  });
  const closed = new Date(a.due_at) < new Date();
  const final = sub && ['passed', 'failed', 'excused'].includes(sub.status);
  const locked = final || (closed && sub?.submitted_at) || busy;
  const qs = a.questions || [];
  const total = qs.filter(answerable).length;
  const done = qs.filter((q, i) => answerable(q) && isAnswered(q, ans[i])).length;
  const set = (i, v) => setAns((p) => { const n = [...p]; n[i] = v; return n; });
  const setPart = (i, j, v) => setAns((p) => { const n = [...p]; const arr = Array.isArray(n[i]) ? [...n[i]] : []; arr[j] = v; n[i] = arr; return n; });
  const marks = sub?.marks || [];
  let num = 0;

  return (
    <div className="player">
      <button className="btn ghost" onClick={onBack}>← All homework</button>
      <div className="card">
        <div className="row between">
          <div>
            <p className="eyebrow">{a.kind === 'mission' ? 'Side quest' : 'Homework'} · reward {fmt(a.reward)} tokens</p>
            <h1>{a.title}</h1>
            <p className="muted">Due {fmtDate(a.due_at)} · {timeLeft(a.due_at)}</p>
          </div>
          <OutcomeChip o={outcome} />
        </div>
        {a.instructions && <p className="pre note">{a.instructions}</p>}
        {sub?.submitted_at && (
          <div className="result">
            Handed in {fmtDate(sub.submitted_at)}{sub.late ? ' (late)' : ''}.
            {sub.max_score > 0 && <> Score: <b>{sub.score}/{sub.max_score}</b>.</>}
            {sub.status === 'pending_review' && ' Your teacher will check your writing.'}
            {sub.feedback && <><br />Teacher feedback: <i>{sub.feedback}</i></>}
            {closed && !review && <> <button className="btn small" onClick={onReview} disabled={busy}>Show correct answers</button></>}
          </div>
        )}
      </div>

      {qs.map((q, i) => {
        const key = review?.[i];
        const m = marks[i];
        if (q.type === 'passage') return <div key={i} className="card passage">{q.title && <h3>{q.title}</h3>}<p className="pre">{q.text}</p></div>;
        if (q.type === 'audio') return <div key={i} className="card passage"><h3>Listen</h3>{/^https:\/\//.test(q.url) && <audio controls src={q.url} preload="none" />}{q.text && <p className="pre">{q.text}</p>}</div>;
        num++;
        const mark = (ok) => (ok === true ? <span className="mark ok">✓</span> : ok === false ? <span className="mark bad">✗</span> : null);
        return (
          <fieldset key={i} className="card q" disabled={locked}>
            <legend><span className="qn">{num}</span>{q.type === 'error' ? 'Find and correct the mistake' : q.type === 'transform' ? 'Rewrite the sentence' : q.type === 'gap' ? 'Fill in the gaps' : q.type === 'match' ? (q.prompt || 'Match the items') : q.type === 'writing' ? 'Writing' : ''} {!Array.isArray(m) && mark(m)}</legend>

            {q.type === 'mc' && <>
              <p className="prompt pre">{q.prompt}</p>
              {q.options.map((o, j) => (
                <label key={j} className={'opt' + (key && key.answer === j ? ' right' : '') + (key && ans[i] === j && key.answer !== j ? ' wrong' : '')}>
                  <input type="radio" name={'q' + i} checked={ans[i] === j} onChange={() => set(i, j)} /> {o}
                </label>
              ))}
            </>}

            {q.type === 'tf' && <>
              <p className="prompt pre">{q.prompt}</p>
              <div className="row">
                {[true, false].map((v) => (
                  <button type="button" key={String(v)} className={'btn' + (ans[i] === v ? ' primary' : '') + (key && key.answer === v ? ' right' : '')} onClick={() => set(i, v)}>{v ? 'True' : 'False'}</button>
                ))}
              </div>
            </>}

            {q.type === 'gap' && <>
              {q.hint && <p className="hint">Use the word: <b>{q.hint}</b></p>}
              <p className="gap">
                {(() => { let b = -1; return q.parts.map((p, j) => {
                  if (!p.blank) return <span key={j} className="pre">{p.text}</span>;
                  b++; const bi = b;
                  const alts = key ? parseGap(key.prompt).filter((x) => x.blank)[bi]?.alts : null;
                  return <span key={j} className="blank-wrap">
                    <input className="blank" value={ans[i]?.[bi] || ''} onChange={(e) => setPart(i, bi, e.target.value)} aria-label={`Gap ${bi + 1}`} size={Math.max(6, (ans[i]?.[bi] || '').length + 1)} />
                    {Array.isArray(m) && mark(m[bi])}
                    {alts && Array.isArray(m) && !m[bi] && <span className="key">{alts.join(' / ')}</span>}
                  </span>;
                }); })()}
              </p>
            </>}

            {(q.type === 'error' || q.type === 'transform') && <>
              <p className="prompt pre">{q.prompt}</p>
              <input className="input" value={ans[i] ?? ''} onChange={(e) => set(i, e.target.value)} placeholder="Write the full sentence" />
              {key && m === false && <p className="key">Answer: {String(key.answer).split('|').join(' / ')}</p>}
            </>}

            {q.type === 'match' && q.lefts.map((l, j) => (
              <div key={j} className="match-row">
                <span className="pre">{l}</span>
                <select value={ans[i]?.[j] || ''} onChange={(e) => setPart(i, j, e.target.value)}>
                  <option value="">Choose…</option>
                  {q.choices.map((c, k) => <option key={k} value={c}>{c}</option>)}
                </select>
                {Array.isArray(m) && mark(m[j])}
                {key && Array.isArray(m) && !m[j] && <span className="key">{key.pairs?.[j]?.right}</span>}
              </div>
            ))}

            {q.type === 'writing' && <>
              <p className="prompt pre">{q.prompt}</p>
              <textarea rows={8} value={ans[i] || ''} onChange={(e) => set(i, e.target.value)} />
              <p className="hint">{wordCount(ans[i])} words{q.min_words ? ` · at least ${q.min_words}` : ''}</p>
            </>}
          </fieldset>
        );
      })}

      {!final && !(closed && sub?.submitted_at) && (
        <div className="submit-bar">
          <span>Answered <b>{done}/{total}</b>{closed ? ' · the deadline has passed, this will count as late' : ''}</span>
          <button className="btn primary" disabled={busy || done < total} onClick={() => onSubmit(ans)}>{sub?.submitted_at ? 'Hand in again' : closed ? 'Hand in late' : 'Hand in'}</button>
        </div>
      )}
    </div>
  );
}
