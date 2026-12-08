'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { sb } from '@/lib/client';
import StudentApp from '@/components/StudentApp';
import TeacherApp from '@/components/TeacherApp';

export default function Home() {
  const router = useRouter();
  const [me, setMe] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: { session } } = await sb().auth.getSession();
      if (!session) return router.replace('/login');
      const { data, error } = await sb().from('profiles').select('*').eq('id', session.user.id).maybeSingle();
      if (!alive) return;
      if (error || !data) { setErr('This account has no profile. Ask your teacher to check it.'); return; }
      setMe(data);
    })();
    const { data: sub } = sb().auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') router.replace('/login'); });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [router]);

  const signOut = async () => { await sb().auth.signOut(); router.replace('/login'); };

  if (err) return <div className="center-page"><div className="card"><p>{err}</p><button className="btn" onClick={signOut}>Sign out</button></div></div>;
  if (!me) return <div className="center-page"><p className="muted">Loading…</p></div>;
  return me.role === 'teacher' ? <TeacherApp me={me} onSignOut={signOut} /> : <StudentApp me={me} onSignOut={signOut} />;
}
