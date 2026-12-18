'use client';
import { useEffect, useRef, useState } from 'react';
import { api, shortDate } from '@/lib/client';
import { buildStats, monthsBetween, fmt, PCTS } from '@/lib/shared';

// 미리보기에서 글을 눌러 바로 고치는 칸 — 다른 곳을 누르는 순간 저장(growth-report-semester2 방식)
function EditableText({ value, onChange, as = 'p' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && ref.current.innerText !== value) ref.current.innerText = value || '';
  }, [value]);
  const Tag = as;
  return (
    <Tag
      ref={ref}
      className="editable"
      contentEditable
      suppressContentEditableWarning
      title="눌러서 고칠 수 있어요"
      onBlur={(e) => {
        const v = e.currentTarget.innerText.replace(/\n+$/, '');
        if (v !== value) onChange(v);
      }}
      onPaste={(e) => {
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      }}
    />
  );
}

function Bars({ rows }) {
  return (
    <div className="bars">
      {rows.map((r) => (
        <div key={r.name} className="bar-row">
          <span className="bar-name">{r.name}</span>
          <span className="bar-track">
            <span className="bar-fill" style={{ width: `${Math.round(r.avg || 0)}%`, background: (r.avg ?? 0) >= 75 ? '#6fae7f' : (r.avg ?? 0) >= 45 ? '#e6b44c' : '#e08a6d' }} />
          </span>
          <span className="bar-val">{fmt(r.avg)}</span>
        </div>
      ))}
    </div>
  );
}

function Line({ daily }) {
  if (daily.length < 2) return null;
  const W = 640, H = 170, L = 34, R = 10, T = 10, B = 26;
  const x = (i) => L + (i * (W - L - R)) / (daily.length - 1);
  const y = (v) => T + (H - T - B) * (1 - v / 100);
  const pts = daily.map((d, i) => `${x(i).toFixed(1)},${y(d.avg).toFixed(1)}`).join(' ');
  const step = Math.ceil(daily.length / 8);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="line" role="img" aria-label="날짜별 평균 먹은 양">
      {[0, 50, 100].map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e7e2d8" />
          <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#8a8478">{t}</text>
        </g>
      ))}
      <polyline points={pts} fill="none" stroke="#d98a4e" strokeWidth="2.5" strokeLinejoin="round" />
      {daily.map((d, i) => (
        <g key={d.date}>
          <circle cx={x(i)} cy={y(d.avg)} r="3" fill="#d98a4e" />
          {(i % step === 0 || i === daily.length - 1) && (
            <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#8a8478">{d.date.slice(5).replace('-', '/')}</text>
          )}
        </g>
      ))}
    </svg>
  );
}

// 같은 아이 파일에 동시에 쓰면 덮이므로 차례로 보낸다
let chain = Promise.resolve();

const SECTIONS = [
  ['good', '😊 잘 먹고 있어요'],
  ['picky', '🥕 더 친해질 음식'],
  ['change', '📈 이렇게 바뀌었어요'],
  ['balance', '🥗 식품군 균형'],
  ['allergy', '⚠ 알레르기 관리'],
  ['home', '🏠 가정에서 함께해요'],
];

export default function ReportView({ report, info, onBack, notice }) {
  const [rep, setRep] = useState(report);
  const [days, setDays] = useState(null);
  const [showDays, setShowDays] = useState(false);
  const [copied, setCopied] = useState('');
  const child = info.children.find((c) => c.id === rep.childId) || { name: rep.childName, cls: rep.cls, allergies: [] };

  useEffect(() => {
    const yms = monthsBetween(rep.from, rep.to).join(',');
    api(`/api/meals?ym=${yms}&ids=${rep.childId}`).then((r) => {
      const all = r.meals[rep.childId] || {};
      const d = {};
      for (const [k, v] of Object.entries(all)) if (k >= rep.from && k <= rep.to) d[k] = v;
      setDays(d);
    });
  }, [rep.childId, rep.from, rep.to]);

  async function editText(k, v) {
    setRep((r) => ({ ...r, text: { ...r.text, [k]: v } }));
    await api('/api/report', { method: 'PUT', body: { id: rep.id, text: { [k]: v } } }).catch((e) => alert('저장하지 못했어요: ' + e.message));
  }

  async function editAmount(date, food, pct) {
    setDays((d) => ({ ...d, [date]: { ...d[date], amounts: { ...(d[date].amounts || {}), [food]: pct } } }));
    chain = chain
      .then(() => api('/api/meals', { method: 'POST', body: { date, entries: [{ childId: rep.childId, patch: { amounts: { [food]: pct } } }] } }))
      .catch((e) => alert('저장하지 못했어요: ' + e.message));
  }

  function copyText() {
    const t = rep.text || {};
    const body = [
      `[식습관 변화 보고서] ${child.name} · ${rep.from} ~ ${rep.to}`,
      t.summary,
      ...SECTIONS.filter(([k]) => t[k]).map(([k, h]) => `${h.replace(/^\S+\s/, '')}: ${t[k]}`),
      t.observation ? `관찰: ${t.observation}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    navigator.clipboard.writeText(body).then(() => setCopied('복사했어요. 우리아이들 관찰일지에 붙여 넣으세요.'));
  }

  const st = days ? buildStats(days, child.allergies) : null;
  const t = rep.text || {};

  return (
    <>
      <div className="card no-print bar">
        <button className="btn ghost" onClick={onBack}>← 목록</button>
        <button className="btn" onClick={copyText}>📋 우리아이들에 붙여 넣기(글 복사)</button>
        <button className="btn primary" onClick={() => window.print()}>🖨 인쇄 / PDF</button>
        {copied && <span className="small ok-text">{copied}</span>}
      </div>
      {notice && <p className="msg no-print">{notice}</p>}
      <p className="edit-tip no-print">✏️ 보고서의 글을 누르면 바로 고칠 수 있어요. 다른 곳을 누르면 저장돼요.</p>

      <table className="print-frame">
        <thead><tr><td className="pf-space" /></tr></thead>
        <tfoot><tr><td className="pf-space" /></tr></tfoot>
        <tbody><tr><td>
      <article className="report print-area">
        <header className="rep-head">
          <div>
            <div className="rep-kicker">식습관 변화 보고서</div>
            <h2>
              {child.name} <small>{child.cls}</small>
            </h2>
          </div>
          <div className="rep-meta">
            {rep.from} ~ {rep.to}
            <br />
            {info.org.name}
          </div>
        </header>

        {!st && <p className="muted">기록을 불러오는 중…</p>}
        {st && (
          <>
            <section className="kpis">
              <div><b>{st.days}일</b><span>기록한 날</span></div>
              <div><b>{fmt(st.overall)}</b><span>평균 먹은 양</span></div>
              <div><b>{fmt(st.firstAvg)} → {fmt(st.lastAvg)}</b><span>앞쪽 → 뒤쪽 기간</span></div>
              <div><b>{st.more.reduce((a, m) => a + m.n, 0)}번</b><span>「한 번 더!」</span></div>
            </section>
            {t.summary && (
              <section className="rep-sec lead">
                <EditableText value={t.summary} onChange={(v) => editText('summary', v)} />
              </section>
            )}
            <section className="rep-sec">
              <h3>날짜별 평균 먹은 양</h3>
              <Line daily={st.daily} />
            </section>
            {(rep.firstPhoto || rep.lastPhoto) && (
              <section className="rep-sec photos">
                {[rep.firstPhoto, rep.lastPhoto].filter(Boolean).map((p, i) => (
                  <figure key={p.date}>
                    <img src={p.url} alt={`${p.date} 먹은 뒤 식판`} />
                    <figcaption>{i === 0 ? '처음' : '지금'} · {shortDate(p.date)} 먹은 뒤</figcaption>
                  </figure>
                ))}
              </section>
            )}
            <div className="two">
              <section className="rep-sec">
                <h3>음식별 먹은 양 (많이 먹은 순)</h3>
                <Bars rows={st.foods.slice(0, 10)} />
              </section>
              <section className="rep-sec">
                <h3>식품군별 먹은 양</h3>
                <Bars rows={st.groups} />
                {(st.more.length > 0 || st.newFood.length > 0) && (
                  <div className="badges">
                    {st.more.slice(0, 5).map((m) => (
                      <span key={m.name} className="badge">🙋 {m.name} 한 번 더 {m.n}번</span>
                    ))}
                    {st.newFood.slice(0, 5).map((n, i) => (
                      <span key={i} className="badge green">🌱 {n.food} 도전 {shortDate(n.date)}</span>
                    ))}
                  </div>
                )}
              </section>
            </div>
            {SECTIONS.filter(([k]) => t[k]).map(([k, h]) => (
              <section key={k} className="rep-sec">
                <h3>{h}</h3>
                <EditableText value={t[k]} onChange={(v) => editText(k, v)} />
              </section>
            ))}
            <section className="rep-sec obs">
              <h3>📝 관찰일지용 문장</h3>
              <EditableText value={t.observation || ''} onChange={(v) => editText('observation', v)} />
            </section>
            <section className={`rep-sec ${t.teacher ? '' : 'no-print'}`}>
              <h3>선생님 한마디</h3>
              <EditableText value={t.teacher || '(눌러서 적어 주세요)'} onChange={(v) => editText('teacher', v)} />
            </section>
            <p className="rep-foot">식판 사진을 보고 AI가 어림한 기록을 선생님이 확인해 만든 자료예요. 실제 먹은 양과 조금 다를 수 있어요.</p>
          </>
        )}
      </article>
        </td></tr></tbody>
      </table>

      {st && (
        <div className="card no-print">
          <button className="link" onClick={() => setShowDays((v) => !v)}>
            {showDays ? '▲ 날짜별 기록 접기' : '▼ 날짜별 기록 보기·고치기 (AI가 잘못 본 날 고치기)'}
          </button>
          {showDays && (
            <div className="days">
              <p className="small muted">숫자를 고치면 위 그래프가 바로 바뀌어요. 글은 직접 고쳐 주세요. 「?」는 AI가 자신 없다고 한 음식이에요.</p>
              {Object.keys(days)
                .sort()
                .filter((d) => days[d].after || days[d].amounts)
                .map((d) => (
                  <div key={d} className="day">
                    <div className="day-photos">
                      {days[d].before && <img src={days[d].before} alt="먹기 전" />}
                      {days[d].after && <img src={days[d].after} alt="먹은 뒤" />}
                    </div>
                    <div>
                      <b>{shortDate(d)}</b> {days[d].absent && '(결석)'}
                      {Object.entries(days[d].amounts || {}).map(([food, pct]) => (
                        <label key={food} className="amt">
                          {food}
                          {days[d].sure?.[food] === false ? ' ?' : ''}
                          <select value={pct ?? ''} onChange={(e) => editAmount(d, food, e.target.value === '' ? null : Number(e.target.value))}>
                            <option value="">-</option>
                            {PCTS.map((p) => (
                              <option key={p} value={p}>{p}%</option>
                            ))}
                          </select>
                        </label>
                      ))}
                      {!days[d].amounts && <span className="small muted"> 아직 안 살펴본 날이에요</span>}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
