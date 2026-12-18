'use client';
import { useState } from 'react';
import { api } from '@/lib/client';

// 아이 명단: 엑셀에서 「반 · 이름 · 알레르기」 세 칸을 복사해 붙여 넣거나 한 줄씩 고친다
export default function Kids({ info, onSaved }) {
  const [list, setList] = useState(() => info.children.map((c) => ({ ...c, allergies: (c.allergies || []).join(', ') })));
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  function addPaste() {
    const rows = paste
      .split(/\r?\n/)
      .map((l) => l.split(/\t|,(?![^()]*\))/).map((x) => x.trim()))
      .filter((r) => r[0] && r[1] && !/^반/.test(r[0]));
    if (!rows.length) return setMsg('붙여 넣은 줄에서 「반, 이름」을 찾지 못했어요.');
    setList((p) => [...p, ...rows.map((r) => ({ cls: r[0], name: r[1], allergies: r.slice(2).join(', ') }))]);
    setPaste('');
    setMsg(`${rows.length}명을 아래 목록에 넣었어요. 확인한 뒤 「저장하기」를 눌러 주세요.`);
  }

  async function save() {
    setBusy(true);
    try {
      await api('/api/org', { method: 'PUT', body: { children: list } });
      setMsg('저장했어요.');
      onSaved();
    } catch (e) {
      setMsg('저장하지 못했어요: ' + e.message);
    } finally {
      setBusy(false);
    }
  }

  const set = (i, k, v) => setList((p) => p.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  return (
    <>
      <div className="card">
        <h3>엑셀에서 한꺼번에 넣기</h3>
        <p className="small muted">엑셀에서 「반 · 이름 · 알레르기」 세 칸을 골라 복사(Ctrl+C)한 뒤 아래에 붙여 넣으세요. 알레르기가 여러 개면 쉼표로 나눠요.</p>
        <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'햇살반\t김하늘\t우유, 달걀\n햇살반\t이바다\t\n꽃잎반\t박나무\t땅콩'} />
        <button className="btn" onClick={addPaste} disabled={!paste.trim()}>
          목록에 넣기
        </button>
      </div>
      <div className="card">
        <div className="bar">
          <h3 style={{ flex: 1 }}>아이 명단 ({list.length}명)</h3>
          <button className="btn" onClick={() => setList((p) => [...p, { cls: p.at(-1)?.cls || '', name: '', allergies: '' }])}>
            + 한 명 더
          </button>
          <button className="btn primary" disabled={busy} onClick={save}>
            저장하기
          </button>
        </div>
        {msg && <p className="msg">{msg}</p>}
        <table className="kids">
          <thead>
            <tr>
              <th>반</th>
              <th>이름</th>
              <th>알레르기 음식</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((c, i) => (
              <tr key={c.id || `n${i}`}>
                <td>
                  <input value={c.cls} onChange={(e) => set(i, 'cls', e.target.value)} />
                </td>
                <td>
                  <input value={c.name} onChange={(e) => set(i, 'name', e.target.value)} />
                </td>
                <td>
                  <input value={c.allergies} onChange={(e) => set(i, 'allergies', e.target.value)} placeholder="예: 우유, 달걀" />
                </td>
                <td>
                  <button className="link small" onClick={() => setList((p) => p.filter((_, j) => j !== i))}>
                    빼기
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted">명단에서 뺀 아이의 지난 기록은 지우지 않고 보관해요.</p>
      </div>
    </>
  );
}
