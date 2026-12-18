'use client';
import { useState } from 'react';

// 식판에 붙일 이름표 인쇄(반 사진에서 아이를 정확히 찾게)
export default function Labels({ info }) {
  const classes = [...new Set(info.children.map((c) => c.cls))];
  const [cls, setCls] = useState(classes[0] || '');
  const kids = info.children.filter((c) => c.cls === cls);
  return (
    <>
      <div className="card no-print bar">
        <label>
          반
          <select value={cls} onChange={(e) => setCls(e.target.value)}>
            {classes.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <button className="btn primary" onClick={() => window.print()}>
          🖨 인쇄하기
        </button>
        <p className="small muted" style={{ flexBasis: '100%' }}>
          라벨지나 종이에 인쇄해 잘라서 식판 가장자리(사진에 보이는 곳)에 붙여 주세요. 글씨가 크고 굵을수록 AI가 잘 읽어요.
        </p>
      </div>
      <div className="label-sheet">
        {kids.flatMap((k) =>
          [0, 1].map((i) => (
            <div key={k.id + i} className="label">
              {k.name}
            </div>
          ))
        )}
      </div>
    </>
  );
}
