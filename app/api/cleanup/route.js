import { list, del } from '@vercel/blob';
import { getJson, P } from '@/lib/server/store';
import { addDaysIso } from '@/lib/shared';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// 매일 한 번(vercel.json crons): 찍은 지 3개월(90일) 지난 식판 사진을 지운다.
// 보고서에 쓴 대표 사진(처음·지금)은 남긴다.
export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('no', { status: 401 });
  const cut = addDaysIso(new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), -90);

  const keep = new Set();
  const index = (await getJson(P.index(), [])) || [];
  for (const o of index) {
    const reps = (await getJson(P.reports(o.code), [])) || [];
    for (const r of reps) {
      const full = await getJson(P.report(o.code, r.id));
      for (const p of [full?.firstPhoto, full?.lastPhoto]) {
        if (p?.url) keep.add(p.url);
        if (p?.before) keep.add(p.before);
      }
    }
  }

  let cursor, removed = 0, kept = 0;
  do {
    const r = await list({ prefix: 'photos/', cursor, limit: 1000 });
    const old = r.blobs.filter((b) => {
      const d = b.pathname.split('/')[2] || '';
      return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < cut;
    });
    const go = old.filter((b) => !keep.has(b.url));
    kept += old.length - go.length;
    if (go.length) await del(go.map((b) => b.url));
    removed += go.length;
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return Response.json({ ok: true, cut, removed, kept });
}
