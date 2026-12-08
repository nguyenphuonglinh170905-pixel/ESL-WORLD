import { NextResponse } from 'next/server';
import { admin, httpError, must } from '@/lib/server/admin';
import { textFromFile, basicParse, aiParse, tidy, guessTitle } from '@/lib/server/importer';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // reading a worksheet with AI can take up to a minute

// Teacher uploads a worksheet (.docx/.pdf/.txt as base64) or pasted text → draft questions for the editor.
export async function POST(req) {
  try {
    const A = admin();
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: { user } = {} } = await A.auth.getUser(token);
    if (!user) throw httpError(401, 'Please sign in again.');
    const me = must(await A.from('profiles').select('role').eq('id', user.id).maybeSingle());
    if (me?.role !== 'teacher') throw httpError(403, 'Teachers only.');

    const b = await req.json();
    const name = String(b.name || 'pasted.txt');
    const buf = b.data ? Buffer.from(b.data, 'base64') : Buffer.from(String(b.text || ''), 'utf8');
    if (!buf.length) throw httpError(400, 'Choose a file or paste the worksheet text.');
    if (buf.length > 3 * 1024 * 1024) throw httpError(400, 'The file is larger than 3 MB. Split it or save a smaller PDF.');

    const useAi = !!process.env.ANTHROPIC_API_KEY && b.mode !== 'basic';
    const isPdf = name.toLowerCase().endsWith('.pdf');
    let text = '';
    if (!(useAi && isPdf)) text = b.data ? await textFromFile(name, buf) : String(b.text || '');

    let title = '', questions;
    if (useAi) {
      const r = await aiParse(isPdf ? { pdfBase64: buf.toString('base64') } : { text });
      title = String(r.title || '');
      questions = tidy(r.questions);
    } else {
      if (!text.trim()) throw httpError(400, 'No text found. Scanned PDFs need the AI import (see README).');
      title = guessTitle(text);
      questions = tidy(basicParse(text));
    }
    if (!questions.length) throw httpError(400, 'No questions were found. Check that questions are numbered (1. 2. 3.) or paste the text instead.');
    return NextResponse.json({ title, questions, mode: useAi ? 'ai' : 'basic' });
  } catch (e) {
    return NextResponse.json({ error: e.message || 'Import failed.' }, { status: e.status || 500 });
  }
}
