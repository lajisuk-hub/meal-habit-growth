'use client';
import { useEffect, useState } from 'react';

// 운영자(원장님) 화면: 기관 만들기 · 이용권 충전 · 사용 현황
async function call(pw, method, body) {
  const r = await fetch('/api/admin', {
    method,
    headers: { 'Content-Type': 'application/json', 'x-admin-pw': pw },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `오류(${r.status})`);
  return d;
}

export default function Admin() {
  const [pw, setPw] = useState('');
  const [ok, setOk] = useState(false);
  const [orgs, setOrgs] = useState([]);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [charge, setCharge] = useState({});

  useEffect(() => {
    const s = sessionStorage.getItem('mh-admin');
    if (s) {
      setPw(s);
      load(s);
    }
  }, []);

  async function load(p = pw) {
    try {
      const r = await call(p, 'GET');
      setOrgs(r.orgs);
      setOk(true);
      sessionStorage.setItem('mh-admin', p);
    } catch (e) {
      setMsg(e.message);
      setOk(false);
    }
  }

  async function create() {
    try {
      const r = await call(pw, 'POST', { action: 'create', name, free: 5 });
      setMsg(`「${r.org.name}」을 만들었어요. 기관코드 ${r.org.code} · 선생님 번호 ${r.org.pins.teacher} · 원장 번호 ${r.org.pins.director} (시험용 이용권 5장)`);
      setName('');
      load();
    } catch (e) {
      setMsg(e.message);
    }
  }

  async function credit(code) {
    const c = charge[code] || {};
    if (!c.n) return;
    if (!confirm(`${code}에 이용권 ${c.n}장을 ${Number(c.n) > 0 ? '넣을까요' : '뺄까요'}?`)) return;
    try {
      await call(pw, 'POST', { action: 'credit', code, n: Number(c.n), note: c.note || '' });
      setCharge((p) => ({ ...p, [code]: {} }));
      load();
    } catch (e) {
      setMsg(e.message);
    }
  }

  if (!ok)
    return (
      <main className="login">
        <div className="login-card">
          <h1>운영자 화면</h1>
          <form onSubmit={(e) => { e.preventDefault(); load(); }}>
            <label>
              운영자 비밀번호
              <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
            </label>
            <button className="btn primary big">들어가기</button>
            {msg && <p className="err">{msg}</p>}
          </form>
        </div>
      </main>
    );

  const site = typeof window !== 'undefined' ? window.location.origin : '';
  return (
    <main className="wrap">
      <h1>🍚 운영자 화면</h1>
      <div className="card">
        <h3>새 기관 만들기</h3>
        <p className="small muted">우리아이들 사용 기관인지 확인한 뒤 만들어 주세요. 기관코드·번호가 자동으로 생기고, 시험용 이용권 5장이 들어가요.</p>
        <div className="bar">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 해오라기어린이집" />
          <button className="btn primary" disabled={!name.trim()} onClick={create}>만들기</button>
        </div>
        {msg && <p className="msg">{msg}</p>}
      </div>
      <div className="card">
        <h3>기관 {orgs.length}곳</h3>
        <table className="kids admin">
          <thead>
            <tr>
              <th>기관</th>
              <th>들어가는 법</th>
              <th>아이</th>
              <th>보고서</th>
              <th>남은 이용권</th>
              <th>충전(입금 확인 후)</th>
            </tr>
          </thead>
          <tbody>
            {orgs.map((o) => (
              <tr key={o.code}>
                <td>
                  <b>{o.name}</b>
                  <div className="small muted">{o.createdAt && new Date(o.createdAt).toLocaleDateString('ko-KR')} {o.consent ? '· 동의✓' : '· 동의 전'}</div>
                </td>
                <td className="small">
                  코드 <b>{o.code}</b>
                  <br />선생님 {o.pins.teacher} · 원장 {o.pins.director}
                  <br />
                  <button
                    className="link small"
                    onClick={() =>
                      navigator.clipboard.writeText(
                        `[우리아이 식습관 성장기록]\n주소: ${site}\n기관코드: ${o.code}\n선생님 번호: ${o.pins.teacher}\n원장 번호: ${o.pins.director}\n(원장 번호는 원장님만 쓰세요)`
                      )
                    }
                  >
                    안내문 복사
                  </button>
                </td>
                <td>{o.kids}명</td>
                <td>{o.reports}장</td>
                <td>
                  <b>{o.balance}장</b>
                  {o.lastCharge && <div className="small muted">최근 충전 {new Date(o.lastCharge.at).toLocaleDateString('ko-KR')} +{o.lastCharge.delta}</div>}
                </td>
                <td>
                  <div className="bar">
                    <input
                      style={{ width: 70 }}
                      type="number"
                      placeholder="장수"
                      value={charge[o.code]?.n || ''}
                      onChange={(e) => setCharge((p) => ({ ...p, [o.code]: { ...p[o.code], n: e.target.value } }))}
                    />
                    <input
                      style={{ width: 130 }}
                      placeholder="메모(예: 1/5 입금)"
                      value={charge[o.code]?.note || ''}
                      onChange={(e) => setCharge((p) => ({ ...p, [o.code]: { ...p[o.code], note: e.target.value } }))}
                    />
                    <button className="btn small" onClick={() => credit(o.code)}>넣기</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
