'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { sb, loginEmail } from '@/lib/client';
import { Logo } from '@/components/ui';
import { Sprite } from '@/components/PixelWorld';

export default function Login() {
  const router = useRouter();
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    const { error } = await sb().auth.signInWithPassword({ email: loginEmail(id), password: pw });
    setBusy(false);
    if (error) setErr('Wrong username or password. Ask your teacher if you forgot it.');
    else router.replace('/');
  };

  return (
    <div className="login-page">
      <div className="login-art" aria-hidden="true">{['fruit_tree', 'cottage', 'windmill', 'cafe', 'sunflowers'].map((s) => <Sprite key={s} id={s} size={110} />)}</div>
      <form className="card login" onSubmit={submit}>
        <Logo />
        <h1>Learn today, build tomorrow</h1>
        <p className="muted">Finish your English homework to earn tokens and grow your own pixel world.</p>
        <label className="field">Username<input className="input" autoComplete="username" autoCapitalize="none" value={id} onChange={(e) => setId(e.target.value)} required /></label>
        <label className="field">Password<input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
        {err && <p className="error">{err}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="small muted">Teachers sign in with their email.</p>
      </form>
    </div>
  );
}
