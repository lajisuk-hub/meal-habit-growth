'use client';
import { useEffect, useState, useCallback } from 'react';
import { api, getSession, setSession } from '@/lib/client';
import Capture from './views/Capture';
import Menu from './views/Menu';
import Kids from './views/Kids';
import Reports from './views/Reports';
import Labels from './views/Labels';

const TABS = [
  { k: 'capture', t: '📸 사진 찍기' },
  { k: 'menu', t: '🍱 식단표' },
  { k: 'reports', t: '📊 변화 보고서', director: true },
  { k: 'kids', t: '👧 아이 명단', director: true },
  { k: 'labels', t: '🏷 이름표', director: true },
];

function Login({ onDone }) {
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      const r = await api('/api/login', { method: 'POST', body: { code, pin } });
      setSession(r);
      onDone(r);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <div className="login-card">
        <div className="logo">🍚</div>
        <h1>우리아이 식습관 성장기록</h1>
        <p className="muted">식판 사진을 모아 아이별 식습관 변화 보고서를 만들어요</p>
        <form onSubmit={go}>
          <label>
            기관코드
            <input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="off" autoComplete="off" placeholder="예: hm7k2q" />
          </label>
          <label>
            번호(선생님용 또는 원장용)
            <input value={pin} onChange={(e) => setPin(e.target.value)} inputMode="numeric" type="password" placeholder="숫자 4자리" />
          </label>
          <button className="btn primary big" disabled={busy || !code || !pin}>
            {busy ? '확인하는 중…' : '들어가기'}
          </button>
          {msg && <p className="err">{msg}</p>}
        </form>
        <p className="small muted">
          기관코드는 운영자에게 받아요. · <a href="/privacy">개인정보 처리방침</a>
        </p>
      </div>
    </main>
  );
}

function Consent({ onDone }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await api('/api/org', { method: 'PUT', body: { consent: '보호자 동의 확인 및 식판 사진 보관 위탁에 동의' } });
      onDone();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card notice">
      <h2>처음 한 번만 확인해 주세요</h2>
      <p>
        이 서비스는 아이의 <b>식판 사진</b>과 이름·반·알레르기 정보를 보관해 식습관 보고서를 만들어요. 자세한 내용은{' '}
        <a href="/privacy" target="_blank">개인정보 처리방침</a>에 있어요.
      </p>
      <label className="check">
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
        우리 원은 보호자에게 식사 사진 기록에 대한 동의를 받았고, 식판 사진 보관을 이 서비스에 맡기는 데 동의합니다.
      </label>
      <button className="btn primary" disabled={!ok || busy} onClick={save}>
        확인했어요
      </button>
    </div>
  );
}

export default function Home() {
  const [session, setS] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [info, setInfo] = useState(null);
  const [tab, setTab] = useState('capture');
  const [err, setErr] = useState('');

  const reload = useCallback(async () => {
    try {
      setInfo(await api('/api/org'));
      setErr('');
    } catch (e) {
      setErr(e.message);
    }
  }, []);

  useEffect(() => {
    const s = getSession();
    setS(s);
    setLoaded(true);
    if (s) reload();
  }, [reload]);

  if (!loaded) return null;
  if (!session)
    return (
      <Login
        onDone={(s) => {
          setS(s);
          reload();
        }}
      />
    );

  const director = session.role === 'director';
  const tabs = TABS.filter((t) => !t.director || director);

  return (
    <div className="app">
      <header className="top no-print">
        <div className="brand">
          🍚 <b>{info?.org?.name || session.org?.name}</b>
          <span className="role">{director ? '원장' : '선생님'}</span>
        </div>
        <div className="top-right">
          {director && info && <span className="credit">이용권 {info.credits.balance}장</span>}
          <button
            className="btn ghost small"
            onClick={() => {
              setSession(null);
              setS(null);
              setInfo(null);
            }}
          >
            나가기
          </button>
        </div>
      </header>
      <nav className="tabs no-print">
        {tabs.map((t) => (
          <button key={t.k} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}>
            {t.t}
          </button>
        ))}
      </nav>
      <main className="wrap">
        {err && <p className="err">{err}</p>}
        {!info && !err && <p className="muted">불러오는 중…</p>}
        {info && director && !info.org.consent && <Consent onDone={reload} />}
        {info && info.children.length === 0 && tab === 'capture' && (
          <div className="card notice">
            {director ? (
              <>
                먼저 <button className="link" onClick={() => setTab('kids')}>👧 아이 명단</button>에서 아이들을 등록해 주세요.
              </>
            ) : (
              '아직 등록된 아이가 없어요. 원장님께 아이 명단 등록을 부탁해 주세요.'
            )}
          </div>
        )}
        {info && tab === 'capture' && info.children.length > 0 && <Capture info={info} />}
        {info && tab === 'menu' && <Menu />}
        {info && tab === 'kids' && director && <Kids info={info} onSaved={reload} />}
        {info && tab === 'reports' && director && <Reports info={info} onCredit={reload} />}
        {info && tab === 'labels' && director && <Labels info={info} />}
      </main>
    </div>
  );
}
