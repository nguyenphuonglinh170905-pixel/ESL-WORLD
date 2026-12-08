'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/ui';

// One-time page to create a teacher account with the secret TEACHER_SETUP_CODE.
export default function Setup() {
  const [f, setF] = useState({ name: '', email: '', password: '', code: '' });
  const [msg, setMsg] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault(); setMsg(''); setBusy(true);
    const r = await fetch('/api/action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'setup', ...f }) });
    const j = await r.json().catch(() => ({ error: 'The server did not answer.' }));
    setBusy(false);
    if (j.error) setMsg(j.error); else setOk(true);
  };

  return (
    <div className="center-page">
      <form className="card login" onSubmit={submit}>
        <Logo />
        <h1>Create a teacher account</h1>
        {ok ? <><p>Your teacher account is ready.</p><Link className="btn primary big" href="/login">Go to sign in</Link></> : <>
          <p className="muted">Use the setup code you put in TEACHER_SETUP_CODE on Vercel.</p>
          <label className="field">Your name<input className="input" value={f.name} onChange={set('name')} required /></label>
          <label className="field">Email<input className="input" type="email" value={f.email} onChange={set('email')} required /></label>
          <label className="field">Password (8+ characters)<input className="input" type="password" value={f.password} onChange={set('password')} required minLength={8} /></label>
          <label className="field">Setup code<input className="input" value={f.code} onChange={set('code')} required /></label>
          {msg && <p className="error">{msg}</p>}
          <button className="btn primary big" disabled={busy}>Create teacher account</button>
        </>}
      </form>
    </div>
  );
}
