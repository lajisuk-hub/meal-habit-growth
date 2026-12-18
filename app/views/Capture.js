'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { api, fileToJpeg, cropJpeg, uploadPhoto, shortDate } from '@/lib/client';
import { allergyHits, today, ymOf } from '@/lib/shared';

function PhotoButton({ label, onPick, done }) {
  const ref = useRef(null);
  return (
    <>
      <button className={`btn photo ${done ? 'done' : ''}`} onClick={() => ref.current?.click()}>
        {done ? '✓ ' : '📷 '}
        {label}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onPick(f);
        }}
      />
    </>
  );
}

// ── 반 전체를 한 번에 ──────────────────────────────
function ClassShot({ date, kids, onSaved }) {
  const [before, setBefore] = useState(null); // {data, url}
  const [after, setAfter] = useState(null);
  const [trays, setTrays] = useState(null); // [{kid, before, after, afterThumb}]
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function pick(which, f) {
    setMsg('사진을 준비하는 중이에요…');
    try {
      const data = await fileToJpeg(f, 2000);
      const url = await uploadPhoto(data, date);
      (which === 'before' ? setBefore : setAfter)({ data, url });
      setTrays(null);
      setMsg('');
    } catch (e) {
      setMsg('사진을 올리지 못했어요: ' + e.message);
    }
  }

  async function split() {
    setBusy(true);
    setMsg('식판을 찾아 아이별로 나누는 중이에요… (10~30초)');
    try {
      const r = await api('/api/split', { method: 'POST', body: { beforeUrl: before?.url, afterUrl: after.url, kids: kids.map((k) => k.name) } });
      if (!r.trays.length) throw new Error('식판을 찾지 못했어요. 위에서 조금 더 멀리, 식판이 다 보이게 다시 찍어 주세요.');
      const used = new Set();
      const list = [];
      for (const t of r.trays) {
        let kid = kids.find((k) => k.name === t.kid && !used.has(k.id));
        if (kid) used.add(kid.id);
        const afterThumb = await cropJpeg(after.data, t.after, 500);
        list.push({ ...t, kidId: kid?.id || '', afterThumb });
      }
      setTrays(list);
      setMsg(`식판 ${list.length}개를 찾았어요. 아이 이름이 맞는지 확인해 주세요.`);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const chosen = trays.filter((t) => t.kidId);
    const ids = chosen.map((t) => t.kidId);
    if (new Set(ids).size !== ids.length) {
      setMsg('같은 아이가 두 번 골라졌어요. 이름을 다시 확인해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const entries = [];
      let n = 0;
      for (const t of chosen) {
        setMsg(`아이별 사진을 저장하는 중이에요… ${++n}/${chosen.length}`);
        const afterUrl = await uploadPhoto(await cropJpeg(after.data, t.after), date);
        const beforeUrl = before && t.before ? await uploadPhoto(await cropJpeg(before.data, t.before), date) : undefined;
        entries.push({ childId: t.kidId, patch: { after: afterUrl, ...(beforeUrl ? { before: beforeUrl } : {}), absent: false } });
      }
      await api('/api/meals', { method: 'POST', body: { date, entries } });
      setMsg(`${entries.length}명의 식판 사진을 저장했어요. 아래에서 「한 번 더!」·「새 음식」을 눌러 둘 수 있어요.`);
      setBefore(null);
      setAfter(null);
      setTrays(null);
      onSaved();
    } catch (e) {
      setMsg('저장하지 못했어요: ' + e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <p className="hint">책상 위 식판들이 모두 보이게 <b>위에서</b> 찍어 주세요. 아이 얼굴은 나오지 않게, 식판에 <b>이름표</b>를 붙이면 더 정확해요.</p>
      <div className="row">
        <PhotoButton label="먹기 전" done={!!before} onPick={(f) => pick('before', f)} />
        <PhotoButton label="먹은 뒤" done={!!after} onPick={(f) => pick('after', f)} />
      </div>
      <div className="row thumbs">
        {before && <img src={before.data} alt="먹기 전 반 사진" />}
        {after && <img src={after.data} alt="먹은 뒤 반 사진" />}
      </div>
      {after && !trays && (
        <button className="btn primary" disabled={busy} onClick={split}>
          아이별로 나누기
        </button>
      )}
      {!before && after && !trays && <p className="small muted">먹기 전 사진이 없어도 되지만, 있으면 먹은 양을 더 정확히 봐요.</p>}
      {trays && (
        <>
          <div className="tray-grid">
            {trays.map((t, i) => (
              <div key={i} className={`tray ${t.kidId ? '' : 'none'}`}>
                <img src={t.afterThumb} alt={`식판 ${i + 1}`} />
                <div className="small muted">
                  {i + 1}. {t.pos}
                  {t.label ? ` · 이름표 「${t.label}」` : ''}
                </div>
                <select
                  value={t.kidId}
                  onChange={(e) => setTrays((p) => p.map((x, j) => (j === i ? { ...x, kidId: e.target.value } : x)))}
                >
                  <option value="">(빼기 — 저장 안 함)</option>
                  {kids.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div className="row">
            <button className="btn primary" disabled={busy} onClick={save}>
              {trays.filter((t) => t.kidId).length}명 저장하기
            </button>
            <button className="btn ghost" disabled={busy} onClick={() => setTrays(null)}>
              다시 나누기
            </button>
          </div>
        </>
      )}
      {msg && <p className="msg">{msg}</p>}
    </div>
  );
}

// ── 한 명씩 ──────────────────────────────
function OneShot({ date, kids, meals, onSaved }) {
  const [kidId, setKidId] = useState('');
  const [msg, setMsg] = useState('');
  async function pick(which, f) {
    if (!kidId) return setMsg('먼저 아이를 골라 주세요.');
    setMsg('사진을 저장하는 중이에요…');
    try {
      const url = await uploadPhoto(await fileToJpeg(f, 1400), date);
      await api('/api/meals', { method: 'POST', body: { date, entries: [{ childId: kidId, patch: { [which]: url, absent: false } }] } });
      setMsg(which === 'before' ? '먹기 전 사진을 저장했어요. 다 먹은 뒤 한 장 더 찍어 주세요.' : '먹은 뒤 사진을 저장했어요.');
      onSaved();
    } catch (e) {
      setMsg('저장하지 못했어요: ' + e.message);
    }
  }
  const day = meals[kidId]?.[date] || {};
  return (
    <div className="card">
      <label>
        아이
        <select value={kidId} onChange={(e) => setKidId(e.target.value)}>
          <option value="">고르기</option>
          {kids.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <PhotoButton label="먹기 전" done={!!day.before} onPick={(f) => pick('before', f)} />
        <PhotoButton label="먹은 뒤" done={!!day.after} onPick={(f) => pick('after', f)} />
      </div>
      <div className="row thumbs">
        {day.before && <img src={day.before} alt="먹기 전" />}
        {day.after && <img src={day.after} alt="먹은 뒤" />}
      </div>
      {msg && <p className="msg">{msg}</p>}
    </div>
  );
}

let saveChain = Promise.resolve();

// ── 오늘 현황 + 「한 번 더!」·「새 음식」 ──────────────────────────────
function Status({ date, kids, meals, foods, onChange, latest }) {
  const [open, setOpen] = useState(null);
  async function patch(kidId, p) {
    onChange(kidId, p); // 화면 먼저(빠르게 두 번 눌러도 앞의 것이 지워지지 않게 최신 값 기준)
    // 서버는 「읽고-고치고-쓰기」라 동시에 보내면 앞의 것이 덮인다 → 차례로 한 번에 하나씩 보낸다
    saveChain = saveChain
      .then(() => api('/api/meals', { method: 'POST', body: { date, entries: [{ childId: kidId, patch: p }] } }))
      .catch((e) => alert('저장하지 못했어요: ' + e.message));
  }
  const done = kids.filter((k) => meals[k.id]?.[date]?.after || meals[k.id]?.[date]?.absent).length;
  return (
    <div className="card">
      <h3>
        오늘 현황 <span className="muted small">{done}/{kids.length}명 끝</span>
      </h3>
      <div className="status">
        {kids.map((k) => {
          const d = meals[k.id]?.[date] || {};
          const toggle = (key, f) => {
            const cur = latest(k.id)?.[key] || [];
            patch(k.id, { [key]: cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f] });
          };
          return (
            <div key={k.id} className={`st ${d.absent ? 'absent' : ''}`}>
              <div className="st-head">
                <b>{k.name}</b>
                <span className={d.before ? 'ok' : 'no'}>전{d.before ? '✓' : '·'}</span>
                <span className={d.after ? 'ok' : 'no'}>후{d.after ? '✓' : '·'}</span>
                {d.after && <img src={d.after} alt="" className="mini" />}
                <label className="absent-box">
                  <input type="checkbox" checked={!!d.absent} onChange={(e) => patch(k.id, { absent: e.target.checked })} /> 결석
                </label>
                {!d.absent && foods.length > 0 && (
                  <button className="link small" onClick={() => setOpen(open === k.id ? null : k.id)}>
                    {open === k.id ? '접기' : `한 번 더·새 음식${(d.more?.length || 0) + (d.newFood?.length || 0) ? ` (${(d.more?.length || 0) + (d.newFood?.length || 0)})` : ''}`}
                  </button>
                )}
              </div>
              {open === k.id && (
                <div className="chips-box">
                  <div>
                    <span className="small">🙋 한 번 더!</span>
                    {foods.map((f) => (
                      <button key={f.name} className={`chip ${d.more?.includes(f.name) ? 'on' : ''}`} onClick={() => toggle('more', f.name)}>
                        {f.name}
                      </button>
                    ))}
                  </div>
                  <div>
                    <span className="small">🌱 새 음식 도전</span>
                    {foods.map((f) => (
                      <button key={f.name} className={`chip green ${d.newFood?.includes(f.name) ? 'on' : ''}`} onClick={() => toggle('newFood', f.name)}>
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Capture({ info }) {
  const classes = info.org.classes.length ? info.org.classes : [...new Set(info.children.map((c) => c.cls))];
  const [cls, setCls] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('mh-cls')) || classes[0] || '');
  const [date, setDate] = useState(today());
  const [mode, setMode] = useState('class');
  const [foods, setFoods] = useState([]);
  const [meals, setMeals] = useState({});
  const mealsRef = useRef({});
  mealsRef.current = meals;
  const kids = info.children.filter((c) => c.cls === cls);

  const load = useCallback(async () => {
    if (!kids.length) return;
    const ym = ymOf(date);
    const [m, ml] = await Promise.all([
      api(`/api/menu?ym=${ym}`).catch(() => ({ days: {} })),
      api(`/api/meals?ym=${ym}&ids=${kids.map((k) => k.id).join(',')}`).catch(() => ({ meals: {} })),
    ]);
    setFoods(m.days?.[date] || []);
    setMeals(ml.meals || {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, cls, info]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (cls) localStorage.setItem('mh-cls', cls);
  }, [cls]);

  const warns = [];
  for (const k of kids) for (const f of foods) {
    const h = allergyHits(f.name, k.allergies);
    if (h.length) warns.push(`${k.name}: ${f.name} (${h.join(', ')})`);
  }

  return (
    <>
      <div className="card bar">
        <label>
          반
          <select value={cls} onChange={(e) => setCls(e.target.value)}>
            {classes.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          날짜
          <input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </label>
        <div className="seg">
          <button className={mode === 'class' ? 'on' : ''} onClick={() => setMode('class')}>
            반 전체 한 번에
          </button>
          <button className={mode === 'one' ? 'on' : ''} onClick={() => setMode('one')}>
            한 명씩
          </button>
        </div>
      </div>
      <div className="card menu-today">
        <b>{shortDate(date)} 점심</b>{' '}
        {foods.length ? foods.map((f) => f.name).join(' · ') : <span className="muted">식단이 없어요 — 🍱 식단표에서 넣어 주세요(없어도 사진은 찍을 수 있어요)</span>}
      </div>
      {warns.length > 0 && (
        <div className="card alert">
          <b>⚠ 알레르기 확인</b>
          <ul>
            {warns.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      {mode === 'class' ? <ClassShot date={date} kids={kids} onSaved={load} /> : <OneShot date={date} kids={kids} meals={meals} onSaved={load} />}
      <Status
        date={date}
        kids={kids}
        meals={meals}
        foods={foods}
        latest={(id) => mealsRef.current[id]?.[date]}
        onChange={(id, p) => {
          const m = mealsRef.current;
          const next = { ...m, [id]: { ...(m[id] || {}), [date]: { ...(m[id]?.[date] || {}), ...p } } };
          mealsRef.current = next;
          setMeals(next);
        }}
      />
    </>
  );
}
