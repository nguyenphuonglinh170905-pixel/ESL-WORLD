import { validateQuestion } from '../shared';

// ---------- Text from files ----------
export async function textFromFile(name, buf) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.docx')) {
    const mammoth = (await import('mammoth')).default;
    return (await mammoth.extractRawText({ buffer: buf })).value;
  }
  if (lower.endsWith('.pdf')) {
    const pdf = (await import('pdf-parse/lib/pdf-parse.js')).default;
    return (await pdf(buf)).text;
  }
  if (lower.endsWith('.txt')) return buf.toString('utf8');
  throw Object.assign(new Error('Use a .docx, .pdf or .txt file. Old .doc files: open in Word and “Save as” .docx first.'), { status: 400 });
}

// ---------- Basic parser (no AI): numbered questions, A–D options, gaps, answer keys ----------
const GAP = /_{3,}|\.{4,}|…{2,}|\(\s*\d+\s*\)\s*_{2,}/g;
const OPT_SPLIT = /(?:^|\s)\(?([A-Da-d])[.)]\s+/g;

function sectionKind(line) {
  if (/true|false|\bT\s*\/\s*F\b/i.test(line)) return 'tf';
  if (/correct|mistake|error/i.test(line)) return 'error';
  if (/rewrite|transform|passive|reported|same meaning|begin with/i.test(line)) return 'transform';
  if (/write (an?|about|a short)|essay|paragraph|email|letter/i.test(line) && !/word|form/i.test(line)) return 'writing';
  if (/form of the word|word formation|correct form/i.test(line)) return 'wordform';
  return null;
}

function parseKey(lines) {
  const key = {};
  const start = lines.findIndex((l) => /^\s*(answer\s*key|answers|key)\s*:?\s*$/i.test(l));
  const zone = start >= 0 ? lines.slice(start + 1) : [];
  for (const l of zone) {
    const hits = [...l.matchAll(/(?:^|[\s,;])(\d{1,3})\s*[.):\-]\s+/g)];
    hits.forEach((m, i) => {
      const from = m.index + m[0].length, to = i + 1 < hits.length ? hits[i + 1].index : l.length;
      key[+m[1]] = l.slice(from, to).replace(/[,;]\s*$/, '').trim();
    });
  }
  return { key, end: start >= 0 ? start : lines.length };
}

export function basicParse(text) {
  const all = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.trim());
  const { key, end } = parseKey(all);
  const lines = all.slice(0, end).filter(Boolean);
  const out = [];
  let section = null, intro = [], cur = null;
  const flush = () => {
    if (!cur) return;
    const num = cur.num, body = cur.lines.join(' ').trim(), k = key[num];
    let opts = [];
    const joined = [cur.lines[0], ...cur.optLines].join('\n');
    const parts = joined.split(OPT_SPLIT);
    if (parts.length >= 5) {
      const stem = parts[0].trim();
      for (let i = 1; i < parts.length; i += 2) opts.push(parts[i + 1].trim());
      const ansLetter = (cur.answer || k || '').trim().charAt(0).toUpperCase();
      const ai = 'ABCDEF'.indexOf(ansLetter);
      out.push({ type: 'mc', prompt: stem || body, options: opts, answer: ai >= 0 ? ai : 0, _check: ai < 0 });
    } else if (section === 'tf' || /\(\s*T\s*\/\s*F\s*\)|\bT\s*\/\s*F\s*$/i.test(body)) {
      const a = (cur.answer || k || '').trim().toLowerCase();
      out.push({ type: 'tf', prompt: body.replace(/\(?\s*T\s*\/\s*F\s*\)?\s*$/i, '').trim(), answer: !/^(f|false)/.test(a), _check: !a });
    } else if (GAP.test(body)) {
      GAP.lastIndex = 0;
      const answers = String(cur.answer || k || '').split(/[,/]/).map((x) => x.trim()).filter(Boolean);
      let i = 0;
      const hint = (body.match(/\(([A-Z]{3,})\)\s*$/) || [])[1] || '';
      const prompt = body.replace(/\(([A-Z]{3,})\)\s*$/, '').replace(GAP, () => `[${answers[i++] || '???'}]`).trim();
      out.push({ type: 'gap', prompt, hint, _check: answers.length < i });
    } else if (section === 'error' || section === 'transform') {
      const a = cur.answer || k || '';
      out.push({ type: section, prompt: body, ...(section === 'transform' ? { start: '' } : {}), answer: a || '???', _check: !a });
    } else if (section === 'writing') {
      out.push({ type: 'writing', prompt: body, min_words: 80 });
    } else {
      const a = cur.answer || k || '';
      out.push({ type: 'transform', prompt: body, start: '', answer: a || '???', _check: true });
    }
    cur = null;
  };

  for (const line of lines) {
    const qm = line.match(/^(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[.)]\s*(.*)$/i);
    const am = line.match(/^(?:answer|ans|đáp án)\s*[:\-]\s*(.+)$/i);
    const om = line.match(/^\(?[A-Da-d][.)]\s+/);
    if (qm && !(cur && om)) {
      flush();
      if (intro.length) {
        const txt = intro.join('\n');
        const k = sectionKind(txt);
        if (k) section = k === 'wordform' ? null : k;
        if (!k && txt.length > 250) out.push({ type: 'passage', title: '', text: txt });
        else if (k === 'writing' && txt.length > 40 && !qm) out.push({ type: 'writing', prompt: txt, min_words: 80 });
        intro = [];
      }
      cur = { num: +qm[1], lines: [qm[2]], optLines: [], answer: '' };
    } else if (am && cur) cur.answer = am[1];
    else if (cur && om) cur.optLines.push(line);
    else if (cur && !sectionKind(line) && line.length < 200 && !/^(exercise|part|section|task)\b/i.test(line)) cur.lines.push(line);
    else { flush(); intro.push(line); }
  }
  flush();
  if (intro.length) {
    const txt = intro.join('\n');
    if (sectionKind(txt) === 'writing') out.push({ type: 'writing', prompt: txt, min_words: 80 });
    else if (txt.length > 250) out.push({ type: 'passage', title: '', text: txt });
  }
  return out;
}

export function guessTitle(text) {
  for (const l of String(text || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 6)) {
    if (/^(name|class|date|họ tên|lớp)\b/i.test(l) || /^\d+[.)]/.test(l) || /^(exercise|part)\b/i.test(l)) continue;
    if (l.length <= 90) return l.replace(/_{2,}.*$/, '').trim();
  }
  return '';
}

// ---------- Claude API (optional, set ANTHROPIC_API_KEY) ----------
const PROMPT = `You convert an ESL worksheet into online homework for a website. Return ONLY a JSON object, no other text:
{"title": "short title", "questions": [ ... ]}
Each question is one of these objects (keep the worksheet's wording and order):
{"type":"passage","title":"","text":"reading text"}  — a reading text; put its questions right after it
{"type":"mc","prompt":"question","options":["A text","B text","C text","D text"],"answer":0}  — answer is the 0-based index
{"type":"tf","prompt":"statement","answer":true}
{"type":"gap","prompt":"She [goes] to school. I [have been|'ve been] here.","hint":""}  — every gap becomes [answer]; alternatives separated by |; for word formation put the given word (e.g. BEAUTY) in "hint", one gap per question
{"type":"error","prompt":"sentence with the mistake","answer":"corrected sentence|other accepted version"}
{"type":"transform","prompt":"instruction + original sentence","start":"given beginning or empty","answer":"full correct sentence|other accepted version"}
{"type":"match","prompt":"instruction","pairs":[{"left":"item","right":"its match"}]}  — use for matching words/meanings and matching headings
{"type":"writing","prompt":"the writing task","min_words":80}
Rules: one object per numbered item (a gap-fill paragraph with several numbered gaps may stay one "gap" object). Skip page headers, names/date lines and pictures you cannot use. If the worksheet includes an answer key, use it. If not, work out the correct answer yourself and add "_check": true to that question so the teacher checks it. Listening tasks: make the questions and add "_check": true (the teacher will attach the audio).`;

export async function aiParse({ pdfBase64, text }) {
  const key = process.env.ANTHROPIC_API_KEY;
  const content = pdfBase64
    ? [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfBase64 } }, { type: 'text', text: PROMPT }]
    : [{ type: 'text', text: 'WORKSHEET:\n"""\n' + String(text).slice(0, 80000) + '\n"""\n\n' + PROMPT }];
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 16000, messages: [{ role: 'user', content }] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error('AI import failed: ' + (j.error?.message || r.status)), { status: 502 });
  const raw = (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  const s = raw.indexOf('{'), e = raw.lastIndexOf('}');
  if (s < 0 || e < 0) throw Object.assign(new Error('AI import returned no questions.'), { status: 502 });
  return JSON.parse(raw.slice(s, e + 1));
}

// Keeps only questions the editor can show, so the teacher can fix the rest.
export function tidy(list) {
  const ok = [];
  for (const q of Array.isArray(list) ? list : []) {
    if (!q || typeof q !== 'object' || !q.type) continue;
    if (q.type === 'mc') { q.options = (q.options || []).map(String); if (!Number.isInteger(q.answer)) { q.answer = 0; q._check = true; } }
    if (q.type === 'match') q.pairs = (q.pairs || []).map((p) => ({ left: String(p.left || ''), right: String(p.right || '') }));
    if (q.type === 'writing') q.min_words = Number(q.min_words) || 80;
    if (q.type === 'transform' && q.start == null) q.start = '';
    if (q.type === 'gap' && q.hint == null) q.hint = '';
    if (q.type === 'audio') { q._check = true; }
    if (validateQuestion(q, 0) && !q._check) q._check = true;
    ok.push(q);
  }
  return ok;
}
