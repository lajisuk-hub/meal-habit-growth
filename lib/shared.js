// 화면과 서버가 함께 쓰는 기준들

export const PCTS = [0, 25, 50, 75, 100];
export const GROUPS = ['밥·곡류', '국·찌개', '고기·생선·달걀·콩', '채소', '과일', '우유·유제품', '간식·기타'];

export const snapPct = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return PCTS.reduce((b, c) => (Math.abs(c - n) < Math.abs(b - n) ? c : b), 100);
};

// 알레르기 이름 → 음식 이름에 들어 있으면 의심되는 글자들
const ALLERGY_WORDS = {
  우유: ['우유', '치즈', '요거트', '요구르트', '크림', '버터', '라떼', '분유', '밀크'],
  달걀: ['달걀', '계란', '에그', '오믈렛', '마요', '지단', '스크램블'],
  계란: ['달걀', '계란', '에그', '오믈렛', '마요', '지단', '스크램블'],
  밀: ['밀', '빵', '국수', '면', '수제비', '만두', '부침', '전', '튀김', '파스타', '스파게티', '케이크', '쿠키', '카스테라', '돈까스', '돈가스'],
  땅콩: ['땅콩', '피넛'],
  대두: ['콩', '두부', '된장', '간장', '두유'],
  콩: ['콩', '두부', '된장', '두유'],
  새우: ['새우', '쉬림프'],
  게: ['게', '꽃게', '크랩'],
  고등어: ['고등어'],
  복숭아: ['복숭아', '황도', '백도'],
  토마토: ['토마토', '케찹', '케첩'],
  돼지고기: ['돼지', '돈육', '햄', '소시지', '베이컨', '돈까스', '돈가스', '제육'],
  쇠고기: ['쇠고기', '소고기', '불고기', '우육'],
  소고기: ['쇠고기', '소고기', '불고기', '우육'],
  닭고기: ['닭', '치킨'],
  오징어: ['오징어'],
  조개: ['조개', '바지락', '홍합', '굴', '전복'],
  호두: ['호두'],
  잣: ['잣'],
  메밀: ['메밀'],
  키위: ['키위'],
};

/** 음식 이름이 아이 알레르기와 겹치면 그 알레르기 이름을 돌려준다 */
export function allergyHits(food, allergies = []) {
  const f = String(food || '');
  const hits = [];
  for (const a0 of allergies) {
    const a = String(a0 || '').trim();
    if (!a) continue;
    const words = ALLERGY_WORDS[a] || [a];
    if (words.some((w) => w && f.includes(w))) hits.push(a);
  }
  return hits;
}

export const ymOf = (date) => String(date).slice(0, 7);
export const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜

export function datesBetween(from, to) {
  const out = [];
  const d = new Date(from + 'T00:00:00Z');
  const end = new Date(to + 'T00:00:00Z');
  while (d <= end && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export function monthsBetween(from, to) {
  const s = new Set(datesBetween(from, to).map(ymOf));
  return [...s];
}

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/**
 * 하루하루 기록(days: {날짜: 기록})을 모아 보고서 숫자를 만든다.
 * 기록 하나: { amounts: {음식: %}, groups: {음식: 식품군}, more: [음식], newFood: [음식], absent }
 */
export function buildStats(days, allergies = []) {
  const dates = Object.keys(days).filter((d) => days[d] && !days[d].absent && days[d].amounts && Object.keys(days[d].amounts).length).sort();
  const food = {}; // 음식별 [%]
  const group = {}; // 식품군별 [%]
  const daily = []; // {date, avg}
  const more = {};
  const newFood = [];
  const allergyLog = [];
  for (const d of dates) {
    const r = days[d];
    const vals = [];
    for (const [name, pct] of Object.entries(r.amounts)) {
      if (pct == null) continue;
      (food[name] ??= []).push(pct);
      const g = r.groups?.[name] || '간식·기타';
      (group[g] ??= []).push(pct);
      vals.push(pct);
      const hits = allergyHits(name, allergies);
      if (hits.length) allergyLog.push({ date: d, food: name, allergy: hits.join(', ') });
    }
    if (vals.length) daily.push({ date: d, avg: avg(vals) });
    for (const m of r.more || []) more[m] = (more[m] || 0) + 1;
    for (const n of r.newFood || []) newFood.push({ date: d, food: n, pct: r.amounts?.[n] ?? null });
  }
  const foods = Object.entries(food)
    .map(([name, a]) => ({ name, avg: avg(a), n: a.length }))
    .sort((x, y) => y.avg - x.avg);
  const half = Math.ceil(daily.length / 2);
  const firstAvg = avg(daily.slice(0, half).map((x) => x.avg));
  const lastAvg = avg(daily.slice(half).map((x) => x.avg));
  // 앞쪽 절반과 뒤쪽 절반에서 음식별로 얼마나 달라졌는지(두 번 이상 나온 음식만)
  const firstDates = new Set(daily.slice(0, half).map((x) => x.date));
  const changes = [];
  for (const name of Object.keys(food)) {
    const a = [], b = [];
    for (const d of dates) {
      const p = days[d].amounts[name];
      if (p == null) continue;
      (firstDates.has(d) ? a : b).push(p);
    }
    if (a.length && b.length) changes.push({ name, before: avg(a), after: avg(b), diff: avg(b) - avg(a) });
  }
  changes.sort((x, y) => y.diff - x.diff);
  return {
    days: dates.length,
    overall: avg(daily.map((x) => x.avg)),
    firstAvg,
    lastAvg,
    daily,
    foods,
    liked: foods.filter((f) => f.avg >= 75).slice(0, 6),
    picky: foods.filter((f) => f.avg <= 40).sort((x, y) => x.avg - y.avg).slice(0, 6),
    groups: GROUPS.map((g) => ({ name: g, avg: avg(group[g] || []), n: (group[g] || []).length })).filter((g) => g.n),
    more: Object.entries(more).map(([name, n]) => ({ name, n })).sort((x, y) => y.n - x.n),
    newFood,
    allergyLog,
    better: changes.filter((c) => c.diff >= 20).slice(0, 5),
    worse: changes.filter((c) => c.diff <= -20).reverse().slice(0, 5),
    firstDate: dates[0] || null,
    lastDate: dates[dates.length - 1] || null,
  };
}

export const fmt = (v) => (v == null ? '-' : `${Math.round(v)}%`);

export function guessGroup(n) {
  const s = String(n || '');
  if (/밥|죽|빵|면|국수|떡|감자|고구마|옥수수|시리얼|누룽지|주먹밥|볶음밥/.test(s)) return '밥·곡류';
  if (/국|찌개|탕|스프|수프/.test(s)) return '국·찌개';
  if (/우유|치즈|요거트|요구르트|두유/.test(s)) return '우유·유제품';
  if (/고기|돈|닭|소|생선|고등어|갈치|삼치|연어|달걀|계란|두부|콩|어묵|햄|새우|오징어|멸치|불고기|제육|까스|가스/.test(s)) return '고기·생선·달걀·콩';
  if (/김치|나물|무침|샐러드|오이|당근|브로콜리|시금치|양배추|호박|버섯|깍두기|숙주|콩나물|채|피클/.test(s)) return '채소';
  if (/사과|배|귤|바나나|딸기|포도|수박|참외|키위|오렌지|과일|복숭아|토마토|파인/.test(s)) return '과일';
  return '간식·기타';
}


export function addDaysIso(d, n) {
  const x = new Date(d + 'T00:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
