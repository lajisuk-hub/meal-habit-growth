'use client';
import { useEffect, useRef, useState } from 'react';
import { api, fileToJpeg, uploadPhoto, shortDate } from '@/lib/client';
import { today, ymOf, datesBetween, guessGroup } from '@/lib/shared';

const toText = (foods) => (foods || []).map((f) => f.name).join(', ');
const fromText = (t) =>
  String(t || '')
    .split(/[,，\n]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((name) => ({ name, group: guessGroup(name) }));

export default function Menu() {
  const [ym, setYm] = useState(ymOf(today()));
  const [rows, setRows] = useState({}); // 날짜: 글
  const [groups, setGroups] = useState({}); // 날짜: [{name, group}] (AI가 읽은 식품군 보존)
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const file = useRef(null);

  useEffect(() => {
    setMsg('');
    setDirty(false);
    api(`/api/menu?ym=${ym}`)
      .then((m) => {
        const r = {};
        for (const [d, foods] of Object.entries(m.days || {})) r[d] = toText(foods);
        setRows(r);
        setGroups(m.days || {});
      })
      .catch((e) => setMsg(e.message));
  }, [ym]);

  const [y, m] = ym.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  const days = datesBetween(`${ym}-01`, `${ym}-${String(last).padStart(2, '0')}`).filter((d) => {
    const w = new Date(d + 'T00:00:00').getDay();
    return w !== 0 && w !== 6;
  });

  async function readPhoto(f) {
    setBusy(true);
    setMsg('식단표 사진을 읽는 중이에요… (20~60초)');
    try {
      const url = await uploadPhoto(await fileToJpeg(f, 2400), `${ym}-01`);
      const r = await api('/api/menu', { method: 'POST', body: { ym, url } });
      const n = Object.keys(r.days).length;
      if (!n) throw new Error('식단을 읽지 못했어요. 표가 잘 보이게 다시 찍어 주세요.');
      setRows((p) => {
        const x = { ...p };
        for (const [d, foods] of Object.entries(r.days)) x[d] = toText(foods);
        return x;
      });
      setGroups((p) => ({ ...p, ...r.days }));
      setDirty(true);
      setMsg(`${n}일치 점심을 읽었어요. 틀린 곳을 고친 뒤 꼭 「저장하기」를 눌러 주세요.`);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    try {
      const out = {};
      for (const [d, t] of Object.entries(rows)) {
        const foods = fromText(t).map((f) => groups[d]?.find((g) => g.name === f.name) || f);
        if (foods.length) out[d] = foods;
      }
      const r = await api('/api/menu', { method: 'PUT', body: { ym, days: out } });
      setGroups(r.days);
      setDirty(false);
      setMsg('저장했어요.');
    } catch (e) {
      setMsg('저장하지 못했어요: ' + e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="bar">
        <label>
          달
          <input type="month" value={ym} onChange={(e) => e.target.value && setYm(e.target.value)} />
        </label>
        <button className="btn" disabled={busy} onClick={() => file.current?.click()}>
          📷 식단표 사진으로 채우기
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) readPhoto(f);
          }}
        />
        <button className="btn primary" disabled={busy || !dirty} onClick={save}>
          저장하기
        </button>
      </div>
      <p className="small muted">점심 메뉴만 넣어요. 음식은 쉼표(,)로 나눠 적어요. 예: 쌀밥, 미역국, 닭고기조림, 배추김치</p>
      {msg && <p className="msg">{msg}</p>}
      <div className="menu-list">
        {days.map((d) => (
          <label key={d} className="menu-row">
            <span>{shortDate(d)}</span>
            <input
              value={rows[d] || ''}
              placeholder="(휴원이면 비워 두기)"
              onChange={(e) => {
                const v = e.target.value;
                setRows((p) => ({ ...p, [d]: v }));
                setDirty(true);
              }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
