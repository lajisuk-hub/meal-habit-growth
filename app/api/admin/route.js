import { getJson, putJson, updateJson, P } from '@/lib/server/store';
import { needAdmin, handle, HttpError, newId } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

// 운영자(원장님): 기관 목록·이용권 현황
export const GET = handle(async (req) => {
  needAdmin(req);
  const index = (await getJson(P.index(), [])) || [];
  const rows = await Promise.all(
    index.map(async (o) => {
      const [org, credits, reports, children] = await Promise.all([
        getJson(P.org(o.code)),
        getJson(P.credits(o.code), { balance: 0, log: [] }),
        getJson(P.reports(o.code), []),
        getJson(P.children(o.code), []),
      ]);
      return {
        code: o.code,
        name: org?.name || o.name,
        pins: org?.pins || {},
        createdAt: org?.createdAt,
        consent: !!org?.consent,
        kids: (children || []).filter((c) => !c.removed).length,
        balance: credits?.balance || 0,
        used: (credits?.log || []).filter((l) => l.delta < 0).length,
        reports: (reports || []).length,
        lastCharge: [...(credits?.log || [])].reverse().find((l) => l.delta > 0) || null,
      };
    })
  );
  return Response.json({ orgs: rows });
});

const pin = () => String(Math.floor(1000 + Math.random() * 9000));

// {action:'create', name, free} / {action:'credit', code, n, note} / {action:'pins', code, teacher, director}
export const POST = handle(async (req) => {
  needAdmin(req);
  const b = await req.json();
  if (b.action === 'create') {
    const name = String(b.name || '').trim().slice(0, 40);
    if (!name) throw new HttpError(400, '기관 이름을 적어 주세요.');
    let code = newId(6);
    const index = (await getJson(P.index(), [])) || [];
    while (index.some((o) => o.code === code)) code = newId(6);
    const org = { code, name, pins: { teacher: pin(), director: pin() }, classes: [], createdAt: new Date().toISOString() };
    await putJson(P.org(code), org);
    const free = Math.max(0, Math.min(100, Number(b.free ?? 5)));
    await putJson(P.credits(code), { balance: free, log: free ? [{ at: org.createdAt, delta: free, note: '가입 시험용' }] : [] });
    await putJson(P.index(), [...index, { code, name }]);
    return Response.json({ ok: true, org });
  }
  if (b.action === 'credit') {
    const code = String(b.code || '');
    const n = Math.round(Number(b.n));
    if (!n || Math.abs(n) > 10000) throw new HttpError(400, '장수를 확인해 주세요.');
    if (!(await getJson(P.org(code)))) throw new HttpError(404, '기관을 찾지 못했어요.');
    const c = await updateJson(P.credits(code), { balance: 0, log: [] }, (c) => {
      c.balance = Math.max(0, (c.balance || 0) + n);
      c.log = [...(c.log || []), { at: new Date().toISOString(), delta: n, note: String(b.note || (n > 0 ? '충전' : '차감')).slice(0, 60) }].slice(-500);
      return c;
    });
    return Response.json({ ok: true, balance: c.balance });
  }
  if (b.action === 'pins') {
    const code = String(b.code || '');
    const t = String(b.teacher || '').trim(), d = String(b.director || '').trim();
    if (!/^\d{4,8}$/.test(t) || !/^\d{4,8}$/.test(d) || t === d) throw new HttpError(400, '번호는 4~8자리 숫자, 선생님·원장 번호는 서로 달라야 해요.');
    await updateJson(P.org(code), null, (o) => {
      if (!o) throw new HttpError(404, '기관을 찾지 못했어요.');
      o.pins = { teacher: t, director: d };
      return o;
    });
    return Response.json({ ok: true });
  }
  throw new HttpError(400, '알 수 없는 요청이에요.');
});
