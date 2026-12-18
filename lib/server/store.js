// 기록 보관함(Supabase Storage)에 작은 JSON 파일로 담고 꺼내는 곳.
// 열쇠(SUPABASE_SECRET_KEY)는 서버에서만 쓰고 브라우저로 절대 내려보내지 않는다.
// 기관마다 orgs/<기관코드>/ 아래에만 담아서 다른 원 자료가 섞이지 않게 한다.

const URL_BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SECRET_KEY;
export const BUCKET = 'meal-habit';

function headers(extra = {}) {
  return { apikey: KEY, Authorization: `Bearer ${KEY}`, ...extra };
}

export function ready() {
  return Boolean(URL_BASE && KEY);
}

let bucketChecked = false;
async function ensureBucket() {
  if (bucketChecked) return;
  const r = await fetch(`${URL_BASE}/storage/v1/bucket/${BUCKET}`, { headers: headers(), cache: 'no-store' });
  if (!r.ok) {
    await fetch(`${URL_BASE}/storage/v1/bucket`, {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
    });
  }
  bucketChecked = true;
}

/** 파일 읽기. 없으면 fallback 을 돌려준다 */
export async function getJson(path, fallback = null) {
  await ensureBucket();
  const r = await fetch(
    `${URL_BASE}/storage/v1/object/authenticated/${BUCKET}/${path}?t=${Date.now()}`,
    { headers: headers({ 'Cache-Control': 'no-cache' }), cache: 'no-store' }
  );
  if (r.status === 404 || r.status === 400) return fallback;
  if (!r.ok) throw new Error(`읽기 실패(${path}): ${r.status}`);
  try {
    return await r.json();
  } catch {
    return fallback;
  }
}

/** 파일 쓰기(덮어쓰기) */
export async function putJson(path, data) {
  await ensureBucket();
  const r = await fetch(`${URL_BASE}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'POST',
    headers: headers({
      'Content-Type': 'application/json',
      'x-upsert': 'true',
      'cache-control': 'max-age=0, no-store',
    }),
    body: JSON.stringify(data),
  });
  if (!r.ok) throw new Error(`저장 실패(${path}): ${await r.text()}`);
  return true;
}

/** 읽고 → 고치고 → 다시 쓰기. fn 이 새 값을 돌려준다 */
export async function updateJson(path, fallback, fn) {
  const cur = await getJson(path, fallback);
  const next = await fn(cur ?? fallback);
  await putJson(path, next);
  return next;
}

/** 파일 지우기 */
export async function removeFiles(paths) {
  if (!paths.length) return;
  await fetch(`${URL_BASE}/storage/v1/object/${BUCKET}`, {
    method: 'DELETE',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prefixes: paths }),
  });
}

/** 기관 파일 경로 */
export const P = {
  index: () => 'orgs/index.json',
  org: (o) => `orgs/${o}/org.json`,
  children: (o) => `orgs/${o}/children.json`,
  credits: (o) => `orgs/${o}/credits.json`,
  menu: (o, ym) => `orgs/${o}/menus/${ym}.json`,
  meals: (o, ym, childId) => `orgs/${o}/meals/${ym}/${childId}.json`,
  reports: (o) => `orgs/${o}/reports/index.json`,
  report: (o, id) => `orgs/${o}/reports/${id}.json`,
};
