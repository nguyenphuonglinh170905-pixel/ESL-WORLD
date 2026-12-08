'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb, api, all } from '@/lib/client';
import { WORLDS, GRID, RULES, BADGES, AVATAR, DEFAULT_AVATAR, INCOME, levelFor, studentStats, pendingIncome, fmt, signed, fmtDate, byDue } from '@/lib/shared';
import PixelWorld, { Sprite, AvatarView, avatarSpot } from './PixelWorld';
import HomeworkPlayer from './HomeworkPlayer';
import { Tokens, Modal, Toast, OutcomeChip, timeLeft, Logo, Coin } from './ui';

export default function StudentApp({ me, onSignOut }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('world');
  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const s = sb();
    const [p, cls, asg, subs, tx, pl, notes, items, mates] = await Promise.all([
      s.from('profiles').select('*').eq('id', me.id).single(),
      me.class_id ? s.from('classes').select('*').eq('id', me.class_id).maybeSingle() : Promise.resolve({ data: null }),
      all(() => s.from('assignments').select('id,class_id,kind,title,instructions,due_at,reward,questions').order('due_at')),
      all(() => s.from('submissions').select('*').eq('student_id', me.id)),
      all(() => s.from('transactions').select('*').eq('student_id', me.id).order('created_at', { ascending: false })),
      all(() => s.from('placements').select('*').order('created_at')),
      s.from('notifications').select('*').eq('student_id', me.id).order('created_at', { ascending: false }).limit(30),
      s.from('items').select('*').order('sort'),
      all(() => s.from('profiles').select('id,display_name,world_type,world_name,avatar').eq('role', 'student')),
    ]);
    if (p.error) throw p.error;
    setD({ p: p.data, cls: cls.data, asg, subs, tx, pl, notes: notes.data || [], items: items.data || [], mates });
  }, [me.id, me.class_id]);

  useEffect(() => {
    (async () => {
      try { await api('sync'); } catch (e) { /* keep going with what is stored */ }
      try { await load(); } catch (e) { setErr(e.message || 'Could not load your world.'); }
    })();
  }, [load]);

  const run = useCallback(async (fn) => {
    setBusy(true);
    try { const r = await fn(); await load(); return r; }
    catch (e) { setToast({ text: e.message, kind: 'bad' }); return null; }
    finally { setBusy(false); }
  }, [load]);

  const v = useMemo(() => {
    if (!d) return null;
    const subsByA = Object.fromEntries(d.subs.map((s) => [s.assignment_id, s]));
    const joined = new Date(d.p.created_at).getTime();
    const st = studentStats(d.asg, subsByA, joined);
    const mine = d.pl.filter((p) => p.student_id === me.id);
    const value = mine.reduce((s, p) => s + p.price_paid, 0);
    const balance = d.tx.reduce((s, t) => s + t.amount, 0);
    const stats = { ...st, items: mine.length, value };
    const owned = d.tx.filter((t) => t.kind === 'avatar').map((t) => t.ref);
    const avatar = { ...DEFAULT_AVATAR, ...(d.p.avatar || {}) };
    const factor = st.recentMissed > 0 ? INCOME.warningFactor : 1;
    const income = pendingIncome(mine, d.items, d.p.income_at, Date.now(), factor);
    return { subsByA, st, mine, value, balance, stats, owned, avatar, income, factor, level: levelFor(value), unread: d.notes.filter((n) => !n.read) };
  }, [d, me.id]);

  if (err) return <div className="center-page"><div className="card"><h2>Something went wrong</h2><p>{err}</p><button className="btn" onClick={onSignOut}>Sign out</button></div></div>;
  if (!d || !v) return <div className="center-page"><p className="muted">Loading your world…</p></div>;
  if (!d.p.world_type) return <WorldPicker name={d.p.display_name} busy={busy} onPick={(type, name) => run(() => api('chooseWorld', { type, name }))} />;

  const openCount = d.asg.filter((a) => v.st.out[a.id] === 'open').length;
  const tabs = [['world', 'My world'], ['homework', 'Homework'], ['character', 'Character'], ['badges', 'Badges'], ['village', 'Class village'], ['wallet', 'Wallet']];

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-in">
          <Logo />
          <AvatarView avatar={v.avatar} size={42} />
          <div className="player-card">
            <b>{d.p.display_name}</b>
            <span>{d.cls?.name || 'No class yet'} · Level {v.level.n} {v.level.name}</span>
          </div>
          <Tokens n={v.balance} big />
          <div className="streak" title="Homework streak">
            <div className="blocks">{[0, 1, 2, 3, 4].map((i) => <i key={i} className={i < v.st.streak % 5 ? 'on' : ''} />)}</div>
            <small>Streak {v.st.streak} · {5 - (v.st.streak % 5)} more for +{fmt(RULES.streakBonus)}</small>
          </div>
          <button className="btn ghost small" onClick={onSignOut}>Sign out</button>
        </div>
        <nav className="tabs">{tabs.map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{n}{k === 'homework' && openCount > 0 && <span className="badge">{openCount}</span>}</button>)}</nav>
      </header>

      <main className="page">
        {v.unread.length > 0 && tab !== 'homework' && (
          <div className={'notice ' + (v.unread.some((n) => n.type === 'warning') ? 'warn' : '')}>
            <ul>{v.unread.slice(0, 4).map((n) => <li key={n.id}>{n.message}</li>)}</ul>
            <button className="btn small" disabled={busy} onClick={() => run(() => api('readAll'))}>Got it</button>
          </div>
        )}
        {tab === 'world' && <WorldTab d={d} v={v} me={me} busy={busy} run={run} setToast={setToast} />}
        {tab === 'homework' && <HomeworkTab d={d} v={v} busy={busy} run={run} setToast={setToast} />}
        {tab === 'character' && <CharacterTab v={v} busy={busy} run={run} setToast={setToast} />}
        {tab === 'badges' && <BadgesTab stats={v.stats} />}
        {tab === 'village' && <Village d={d} me={me} />}
        {tab === 'wallet' && <Wallet d={d} v={v} />}
      </main>
      <Toast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function WorldPicker({ name, onPick, busy }) {
  const [type, setType] = useState('garden');
  const [wname, setWname] = useState('');
  return (
    <div className="center-page">
      <div className="card picker">
        <Logo />
        <h1>Welcome, {name}!</h1>
        <p>Choose the world you want to build. Every homework you finish gives you tokens to make it grow.</p>
        <div className="world-grid">
          {Object.entries(WORLDS).map(([k, w]) => (
            <button key={k} className={'world-card' + (type === k ? ' on' : '')} onClick={() => setType(k)} aria-pressed={type === k}>
              <Sprite id={w.icon} size={96} />
              <b>{w.name}</b><span>{w.blurb}</span>
            </button>
          ))}
        </div>
        <label className="field">Name your world<input className="input" value={wname} maxLength={40} placeholder={WORLDS[type].name} onChange={(e) => setWname(e.target.value)} /></label>
        <button className="btn primary big" disabled={busy} onClick={() => onPick(type, wname)}>Start building</button>
      </div>
    </div>
  );
}

function WorldTab({ d, v, me, busy, run, setToast }) {
  const [mode, setMode] = useState({ t: 'idle' });
  const world = d.p.world_type;
  const shop = d.items.filter((i) => i.enabled && (i.world === world || i.world === 'all'));
  const own = shop.filter((i) => i.world === world), common = shop.filter((i) => i.world === 'all');
  const itemName = (id) => d.items.find((i) => i.id === id)?.name || id;
  const at = (x, y) => v.mine.find((p) => p.x === x && p.y === y);
  const selected = mode.t === 'selected' || mode.t === 'move' ? v.mine.find((p) => p.id === mode.id) : null;

  const onTile = async (x, y) => {
    const here = at(x, y);
    if (mode.t === 'build') {
      if (here) return setToast({ text: `There is already a ${itemName(here.item_id)} here.` });
      const item = d.items.find((i) => i.id === mode.item);
      if (item.price > v.balance) return setToast({ text: `You need ${fmt(item.price)} tokens. Finish homework to earn more!`, kind: 'bad' });
      const r = await run(() => api('buy', { item_id: item.id, x, y }));
      if (r) setToast({ text: `Built ${item.name} (−${fmt(item.price)} tokens)`, kind: 'ok' });
      return;
    }
    if (mode.t === 'avatar') {
      const r = await run(() => api('saveAvatar', { avatar: { ...v.avatar, pos: { x, y } } }));
      if (r) setMode({ t: 'idle' });
      return;
    }
    if (mode.t === 'move') {
      if (here) return setToast({ text: 'Pick an empty tile.' });
      const r = await run(() => api('move', { placement_id: mode.id, x, y }));
      if (r) setMode({ t: 'selected', id: mode.id });
      return;
    }
    if (here) setMode({ t: 'selected', id: here.id }); else setMode({ t: 'idle' });
  };

  const ghost = mode.t === 'avatar' ? { avatar: true } : mode.t === 'build' ? { itemId: mode.item } : mode.t === 'move' && selected ? { itemId: selected.item_id, move: true, placementId: selected.id } : null;
  const status = mode.t === 'build' ? `Building ${itemName(mode.item)} — tap an empty tile. Tap the item again to stop.`
    : mode.t === 'move' ? 'Tap an empty tile to move it there.'
    : mode.t === 'avatar' ? 'Tap the tile where your character should stand.'
    : selected ? `${itemName(selected.item_id)} · bought for ${fmt(selected.price_paid)} tokens`
    : 'Pick something from the shop, then tap your land to build. Tap a building to move or sell it.';

  return (
    <div className="world-layout">
      <section className="card world-card-main">
        <div className="row between">
          <div><h2>{d.p.world_name || WORLDS[world].name}</h2><p className="muted small">{WORLDS[world].name} · {v.mine.length}/{GRID.w * GRID.h} tiles built · worth {fmt(v.value)} tokens</p></div>
          {v.level.next && <div className="level"><small>Level {v.level.n + 1} at {fmt(v.level.next)}</small><div className="bar"><i style={{ width: Math.min(100, (v.value / v.level.next) * 100) + '%' }} /></div></div>}
        </div>
        <div className="income">
          <Coin size={22} />
          <span>Your buildings earn <b>{fmt(v.income.perDay)}</b> tokens a day{v.factor < 1 ? ' (halved until your homework is back on track)' : ''}. Ready to collect: <b>{fmt(v.income.amount)}</b> <span className="muted small">· stores up to 3 days</span></span>
          <button className="btn small primary" disabled={busy || v.income.amount < 1} onClick={async () => { const r = await run(() => api('collectIncome')); if (r) setToast({ text: `Collected ${fmt(r.amount)} tokens!`, kind: 'ok' }); }}>Collect</button>
        </div>
        {v.st.recentMissed > 0 && <p className="warn-line">Weeds are growing because you missed {v.st.recentMissed} of your last 5 homework sessions. Hand in on time to clear them.</p>}
        <PixelWorld world={world} placements={v.mine} weeds={v.st.recentMissed} seed={me.id} ghost={ghost} selectedId={selected?.id} onTile={busy ? () => {} : onTile} avatar={v.avatar} />
        <div className="toolbar">
          <span className="status">{status}</span>
          {selected && mode.t === 'selected' && <>
            <button className="btn small" onClick={() => setMode({ t: 'move', id: selected.id })}>Move</button>
            <button className="btn small danger" disabled={busy} onClick={async () => { const r = await run(() => api('sell', { placement_id: selected.id })); if (r) { setToast({ text: `Sold for ${fmt(r.refund)} tokens` }); setMode({ t: 'idle' }); } }}>Sell (+{fmt(Math.floor(selected.price_paid * RULES.sellBack))})</button>
          </>}
          {mode.t === 'idle' && <button className="btn small ghost" onClick={() => setMode({ t: 'avatar' })}>Move my character</button>}
          {mode.t !== 'idle' && <button className="btn small ghost" onClick={() => setMode({ t: 'idle' })}>Cancel</button>}
        </div>
      </section>
      <aside className="card shop">
        <h2>Shop</h2>
        <p className="muted small">You have <b>{fmt(v.balance)}</b> tokens.</p>
        <h3>{WORLDS[world].name}</h3>
        <ShopGrid items={own} mode={mode} setMode={setMode} balance={v.balance} />
        <h3>For every world</h3>
        <ShopGrid items={common} mode={mode} setMode={setMode} balance={v.balance} />
      </aside>
    </div>
  );
}

function ShopGrid({ items, mode, setMode, balance }) {
  return (
    <div className="shop-grid">
      {items.map((i) => {
        const on = mode.t === 'build' && mode.item === i.id;
        return (
          <button key={i.id} className={'shop-item' + (on ? ' on' : '') + (i.price > balance ? ' poor' : '')} aria-pressed={on} onClick={() => setMode(on ? { t: 'idle' } : { t: 'build', item: i.id })}>
            <Sprite id={i.id} size={64} />
            <span>{i.name}</span>
            <b>{fmt(i.price)}</b>
            {i.income > 0 && <small className="earn">+{fmt(i.income)}/day</small>}
          </button>
        );
      })}
    </div>
  );
}

function HomeworkTab({ d, v, busy, run, setToast }) {
  const [openId, setOpenId] = useState(null);
  const [review, setReview] = useState(null);
  const a = d.asg.find((x) => x.id === openId);
  if (a) {
    return (
      <HomeworkPlayer
        key={a.id + (v.subsByA[a.id]?.updated_at || '')}
        a={a} sub={v.subsByA[a.id]} outcome={v.st.out[a.id]} review={review} busy={busy}
        onBack={() => { setOpenId(null); setReview(null); }}
        onReview={async () => { const r = await run(() => api('review', { assignment_id: a.id })); if (r) setReview(r.questions); }}
        onSubmit={async (answers) => {
          const before = v.balance;
          const r = await run(() => api('submit', { assignment_id: a.id, answers }));
          if (!r) return;
          const data = await all(() => sb().from('transactions').select('amount').eq('student_id', d.p.id));
          const gain = data.reduce((s, t) => s + t.amount, 0) - before;
          setToast({
            long: true, kind: gain > 0 ? 'ok' : '',
            text: r.late ? 'Handed in late. This still counts as missed unless your teacher changes it.'
              : r.status === 'pending_review' ? `Handed in! ${r.max ? `Score ${r.score}/${r.max}. ` : ''}Your teacher will check your writing before you get your tokens.`
              : gain > 0 ? `Great job! ${r.max ? `Score ${r.score}/${r.max}. ` : ''}+${fmt(gain)} tokens.` : `Answers saved. ${r.max ? `Score ${r.score}/${r.max}.` : ''}`,
          });
        }}
      />
    );
  }
  const now = Date.now();
  const hw = d.asg.filter((x) => x.kind !== 'mission' && v.st.out[x.id] !== 'none');
  const quests = d.asg.filter((x) => x.kind === 'mission' && v.st.out[x.id] !== 'none');
  const open = hw.filter((x) => new Date(x.due_at) > now).sort(byDue);
  const past = hw.filter((x) => new Date(x.due_at) <= now).sort((p, q) => -byDue(p, q));
  const Card = ({ x }) => (
    <button className="card hw-card" onClick={() => setOpenId(x.id)}>
      <div><b>{x.title}</b><span className="muted small">{x.questions.filter((q) => !['passage', 'audio'].includes(q.type)).length} questions · due {fmtDate(x.due_at)} · {timeLeft(x.due_at)}</span></div>
      <div className="row"><span className="reward">+{fmt(x.reward)}</span><OutcomeChip o={v.st.out[x.id]} /></div>
    </button>
  );
  return (
    <div className="stack-lg">
      <section><h2>To do</h2><div className="list">{open.length ? open.map((x) => <Card key={x.id} x={x} />) : <p className="muted">No open homework. Well done!</p>}</div></section>
      <section><h2>Side quests</h2><p className="muted small">Optional practice. Finish them to earn extra tokens — a great way to recover after a missed homework.</p><div className="list">{quests.filter((x) => new Date(x.due_at) > now || v.st.out[x.id] === 'done').map((x) => <Card key={x.id} x={x} />)}{!quests.length && <p className="muted">No side quests right now.</p>}</div></section>
      <section><h2>Past homework</h2><div className="list">{past.length ? past.map((x) => <Card key={x.id} x={x} />) : <p className="muted">Nothing yet.</p>}</div></section>
    </div>
  );
}

function BadgesTab({ stats }) {
  return (
    <div>
      <h2>Badges</h2>
      <div className="badge-grid">
        {BADGES.map((b) => {
          const val = b.val(stats), got = val >= b.goal;
          return (
            <div key={b.id} className={'card badge-card' + (got ? '' : ' locked')}>
              <Sprite id={got ? 'medal_' + b.tier : 'medal_locked'} size={80} />
              <b>{b.name}</b><span className="small muted">{b.desc}</span>
              {!got && <div className="bar"><i style={{ width: Math.min(100, (val / b.goal) * 100) + '%' }} /></div>}
              <span className="small">{got ? 'Earned' : `${fmt(Math.min(val, b.goal))} / ${fmt(b.goal)}`}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Village({ d, me }) {
  const [view, setView] = useState(null);
  const mates = d.mates.filter((m) => m.world_type).map((m) => {
    const pl = d.pl.filter((p) => p.student_id === m.id);
    return { ...m, pl, value: pl.reduce((s, p) => s + p.price_paid, 0) };
  }).sort((a, b) => b.value - a.value);
  return (
    <div>
      <h2>Class village</h2>
      <p className="muted">Visit your classmates' worlds. Ranked by the value of their buildings.</p>
      <div className="village">
        {mates.map((m, i) => (
          <button key={m.id} className="card village-card" onClick={() => setView(m)}>
            <PixelWorld world={m.world_type} placements={m.pl} small avatar={{ ...DEFAULT_AVATAR, ...(m.avatar || {}) }} />
            <div><b>{i + 1}. {m.display_name}{m.id === me.id ? ' (you)' : ''}</b><span className="small muted">{m.world_name || WORLDS[m.world_type].name} · {fmt(m.value)} tokens · {levelFor(m.value).name}</span></div>
          </button>
        ))}
      </div>
      {view && <Modal title={`${view.display_name}'s world`} onClose={() => setView(null)} wide><p className="muted">{view.world_name} · {view.pl.length} buildings · {fmt(view.value)} tokens</p><PixelWorld world={view.world_type} placements={view.pl} avatar={{ ...DEFAULT_AVATAR, ...(view.avatar || {}) }} /></Modal>}
    </div>
  );
}

function Wallet({ d, v }) {
  return (
    <div className="stack-lg">
      <div className="card wallet-top">
        <div><p className="muted">Balance</p><Tokens n={v.balance} big /></div>
        <div className="stats"><span><b>{v.st.done}</b> done</span><span><b>{v.st.missed}</b> missed</span><span><b>{v.st.best}</b> best streak</span><span><b>{v.st.quests}</b> side quests</span></div>
      </div>
      <Rules />
      <section className="card">
        <h2>Token history</h2>
        <table className="table">
          <thead><tr><th>Date</th><th>What</th><th className="num">Tokens</th></tr></thead>
          <tbody>{d.tx.map((t) => <tr key={t.id}><td>{fmtDate(t.created_at)}</td><td>{t.reason}</td><td className={'num ' + (t.amount >= 0 ? 'pos' : 'neg')}>{signed(t.amount)}</td></tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}

export function Rules() {
  return (
    <div className="rules">
      <div className="rule"><b>{fmt(RULES.start)}</b>Starting tokens</div>
      <div className="rule"><b className="pos">+{fmt(RULES.homework)}</b>Homework finished before the deadline</div>
      <div className="rule"><b className="pos">+{fmt(RULES.streakBonus)}</b>Bonus for every {RULES.streakEvery} in a row</div>
      <div className="rule"><b className="neg">−{fmt(RULES.missed)}</b>Missed homework, plus a warning</div>
      <div className="rule"><b>50%</b>Back when you sell a building</div>
      <div className="rule"><b className="pos">+/day</b>Buildings earn income — collect it in your world</div>
    </div>
  );
}

function CharacterTab({ v, busy, run, setToast }) {
  const [a, setA] = useState(v.avatar);
  const changed = JSON.stringify(a) !== JSON.stringify(v.avatar);
  const set = (k, val) => setA((p) => ({ ...p, [k]: val }));
  const Swatches = ({ k, list }) => (
    <div className="swatches">{list.map((c, i) => <button key={i} className={'swatch' + (a[k] === i ? ' on' : '')} style={{ background: c }} onClick={() => set(k, i)} aria-label={`${k} ${i + 1}`} aria-pressed={a[k] === i} />)}</div>
  );
  return (
    <div className="character">
      <section className="card char-preview">
        <AvatarView avatar={a} size={240} />
        <div className="row wrap">
          <button className="btn primary" disabled={busy || !changed} onClick={async () => { if (await run(() => api('saveAvatar', { avatar: a }))) setToast({ text: 'Your character is saved.', kind: 'ok' }); }}>Save look</button>
          {changed && <button className="btn ghost" onClick={() => setA(v.avatar)}>Undo</button>}
        </div>
      </section>
      <section className="card">
        <h2>Your look</h2>
        <h3>Skin</h3><Swatches k="skin" list={AVATAR.skins} />
        <h3>Hair</h3>
        <div className="row wrap">{AVATAR.hairStyles.map((h) => <button key={h} className={'pill' + (a.hair === h ? ' on' : '')} onClick={() => set('hair', h)}>{h}</button>)}</div>
        <Swatches k="hairColor" list={AVATAR.hairColors} />
        <h3>Shirt</h3><Swatches k="shirt" list={AVATAR.shirts} />
        <h3>Trousers</h3><Swatches k="pants" list={AVATAR.pants} />
        <h2 style={{ marginTop: 22 }}>Style shop</h2>
        <p className="muted small">Buy once, wear any time. You have {fmt(v.balance)} tokens.</p>
        <div className="style-grid">
          {Object.entries(AVATAR.premium).map(([id, it]) => {
            const own = v.owned.includes(id), on = a[it.slot] === id;
            return (
              <div key={id} className={'style-item' + (on ? ' on' : '')}>
                <AvatarView avatar={{ ...a, hat: it.slot === 'hat' ? id : null, face: it.slot === 'face' ? id : null, back: it.slot === 'back' ? id : null }} size={72} />
                <b>{it.name}</b>
                {own ? <button className="btn small" onClick={() => set(it.slot, on ? null : id)}>{on ? 'Take off' : 'Wear'}</button>
                  : <button className="btn small primary" disabled={busy || v.balance < it.price} onClick={async () => { if (await run(() => api('buyAvatarItem', { id }))) { setA((p) => ({ ...p, [it.slot]: id })); setToast({ text: `You bought the ${it.name}!`, kind: 'ok' }); } }}>{fmt(it.price)} tokens</button>}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
