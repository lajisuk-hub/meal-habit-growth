'use client';
import { useEffect, useState } from 'react';
import { api, addDays } from '@/lib/client';
import { today } from '@/lib/shared';
import ReportView from './ReportView';

function preset(k) {
  const t = today();
  const [y, m] = t.split('-').map(Number);
  const first = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}-01`;
  const lastOf = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}-${String(new Date(yy, mm, 0).getDate()).padStart(2, '0')}`;
  if (k === 'this') return [first(y, m), t];
  if (k === 'last') {
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    return [first(py, pm), lastOf(py, pm)];
  }
  if (k === '3m') return [addDays(t, -90), t];
  return [addDays(t, -30), t];
}

export default function Reports({ info, onCredit }) {
  const classes = [...new Set(info.children.map((c) => c.cls))];
  const [cls, setCls] = useState(classes[0] || '');
  const [childId, setChildId] = useState('');
  const [[from, to], setRange] = useState(preset('last'));
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const kids = info.children.filter((c) => c.cls === cls);

  const loadList = () => api('/api/report').then((r) => setList(r.reports)).catch(() => {});
  useEffect(() => {
    loadList();
  }, []);

  async function make() {
    const kid = info.children.find((c) => c.id === childId);
    if (!kid) return setMsg('아이를 골라 주세요.');
    if (!confirm(`${kid.name}의 ${from} ~ ${to} 식습관 변화 보고서를 만들까요?\n\n이용권 1장을 써요. (같은 아이·같은 기간을 7일 안에 다시 만들면 추가로 쓰지 않아요)`)) return;
    setBusy(true);
    setMsg('준비하는 중이에요…');
    try {
      const st = await api('/api/report', { method: 'POST', body: { action: 'start', childId, from, to } });
      onCredit();
      let n = 0;
      const fails = [];
      for (const date of st.todo) {
        setMsg(`식판 사진을 보고 먹은 양을 살펴보는 중이에요… ${++n}/${st.todo.length}일`);
        try {
          await api('/api/report', { method: 'POST', body: { action: 'analyze', id: st.id, date } });
        } catch (e) {
          fails.push(date);
        }
      }
      setMsg('보고서 글을 쓰는 중이에요… (20~40초)');
      const rep = await api('/api/report', { method: 'POST', body: { action: 'write', id: st.id } });
      setMsg(fails.length ? `${fails.length}일은 사진을 읽지 못해 빠졌어요(${fails.join(', ')}). 보고서 아래 「날짜별 기록」에서 직접 넣을 수 있어요.` : '');
      setOpen(rep);
      loadList();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (open) return <ReportView report={open} info={info} onBack={() => { setOpen(null); loadList(); }} notice={msg} />;

  return (
    <>
      <div className="card">
        <h3>새 변화 보고서 만들기</h3>
        <div className="bar">
          <label>
            반
            <select value={cls} onChange={(e) => { setCls(e.target.value); setChildId(''); }}>
              {classes.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            아이
            <select value={childId} onChange={(e) => setChildId(e.target.value)}>
              <option value="">고르기</option>
              {kids.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="bar">
          <label>
            시작
            <input type="date" value={from} onChange={(e) => setRange([e.target.value, to])} />
          </label>
          <label>
            끝
            <input type="date" value={to} max={today()} onChange={(e) => setRange([from, e.target.value])} />
          </label>
          <div className="seg">
            <button onClick={() => setRange(preset('last'))}>지난달</button>
            <button onClick={() => setRange(preset('this'))}>이번 달</button>
            <button onClick={() => setRange(preset('3m'))}>최근 3개월</button>
          </div>
        </div>
        <button className="btn primary big" disabled={busy || !childId} onClick={make}>
          🎫 이용권 1장 써서 보고서 만들기
        </button>
        <p className="small muted">남은 이용권 {info.credits.balance}장 · 기간 안에 사진이 2일 이상 있어야 해요 · 1~2분 걸려요</p>
        {msg && <p className="msg">{msg}</p>}
      </div>
      <div className="card">
        <h3>만든 보고서</h3>
        {!list.length && <p className="muted">아직 없어요.</p>}
        <ul className="rep-list">
          {list.map((r) => (
            <li key={r.id}>
              <button className="link" onClick={async () => setOpen(await api(`/api/report?id=${r.id}`))}>
                {r.cls} {r.childName} · {r.from} ~ {r.to}
              </button>
              <span className="small muted"> {r.createdAt && new Date(r.createdAt).toLocaleDateString('ko-KR')}</span>
            </li>
          ))}
        </ul>
      </div>
      {info.credits.log.length > 0 && (
        <div className="card">
          <h3>이용권 기록</h3>
          <ul className="small">
            {info.credits.log.map((l, i) => (
              <li key={i}>
                {new Date(l.at).toLocaleDateString('ko-KR')} {l.delta > 0 ? `+${l.delta}` : l.delta}장 · {l.note}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
