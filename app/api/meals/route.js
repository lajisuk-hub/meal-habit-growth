import { getJson, updateJson, P } from '@/lib/server/store';
import { need, handle, HttpError } from '@/lib/server/auth';
import { ymOf, snapPct } from '@/lib/shared';

export const dynamic = 'force-dynamic';

// 한 달 기록 읽기: ?ym=2027-01&ids=아이1,아이2
export const GET = handle(async (req) => {
  const s = need(req);
  const u = new URL(req.url);
  const yms = String(u.searchParams.get('ym') || '').split(',').filter((x) => /^\d{4}-\d{2}$/.test(x)).slice(0, 12);
  const ids = String(u.searchParams.get('ids') || '').split(',').filter(Boolean).slice(0, 60);
  if (!yms.length || !ids.length) throw new HttpError(400, '무엇을 읽을지 알려 주세요.');
  const out = {};
  await Promise.all(
    ids.flatMap((id) =>
      yms.map(async (ym) => {
        const f = await getJson(P.meals(s.org, ym, id), { days: {} });
        out[id] = { ...(out[id] || {}), ...(f?.days || {}) };
      })
    )
  );
  return Response.json({ meals: out });
});

function cleanList(a) {
  return (Array.isArray(a) ? a : []).map((x) => String(x).slice(0, 30)).filter(Boolean).slice(0, 20);
}

// 기록 저장: {date, entries:[{childId, patch:{before, after, absent, more, newFood, amounts}}]}
// 같은 날 기록에 덧붙여 합친다(빈 값이 있던 값을 지우지 않음)
export const POST = handle(async (req) => {
  const s = need(req);
  const { date, entries } = await req.json();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new HttpError(400, '날짜가 이상해요.');
  if (!Array.isArray(entries) || !entries.length) throw new HttpError(400, '저장할 것이 없어요.');
  const ym = ymOf(date);
  await Promise.all(
    entries.slice(0, 60).map(({ childId, patch = {} }) =>
      updateJson(P.meals(s.org, ym, String(childId)), { days: {} }, (f) => {
        f.days ||= {};
        const cur = f.days[date] || {};
        const next = { ...cur };
        for (const k of ['before', 'after']) {
          if (typeof patch[k] === 'string' && patch[k].startsWith('https://')) {
            if (cur[k] !== patch[k]) { next.amounts = undefined; next.analyzedAt = undefined; }
            next[k] = patch[k];
          }
          if (patch[k] === null) next[k] = null;
        }
        if (typeof patch.absent === 'boolean') next.absent = patch.absent;
        if (patch.more) next.more = cleanList(patch.more);
        if (patch.newFood) next.newFood = cleanList(patch.newFood);
        if (patch.amounts && typeof patch.amounts === 'object') {
          next.amounts = { ...(next.amounts || {}) };
          for (const [k, v] of Object.entries(patch.amounts)) next.amounts[String(k).slice(0, 30)] = v == null ? null : snapPct(v);
          next.amountsBy = 'teacher';
        }
        next.by = s.role;
        next.savedAt = new Date().toISOString();
        f.days[date] = next;
        return f;
      })
    )
  );
  return Response.json({ ok: true });
});
