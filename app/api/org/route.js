import { getJson, putJson, P } from '@/lib/server/store';
import { need, handle, HttpError, newId } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

// 기관 정보 + 아이 명단 + 남은 이용권
export const GET = handle(async (req) => {
  const s = need(req);
  const [org, children, credits] = await Promise.all([
    getJson(P.org(s.org)),
    getJson(P.children(s.org), []),
    getJson(P.credits(s.org), { balance: 0, log: [] }),
  ]);
  if (!org) throw new HttpError(404, '기관을 찾지 못했어요.');
  return Response.json({
    role: s.role,
    org: { code: s.org, name: org.name, classes: org.classes || [], consent: org.consent || null },
    children: (children || []).filter((c) => !c.removed),
    credits: { balance: credits.balance || 0, log: s.role === 'director' ? (credits.log || []).slice(-30).reverse() : [] },
  });
});

// 원장만: 반 목록·아이 명단·보호자 동의 확인 저장
export const PUT = handle(async (req) => {
  const s = need(req, 'director');
  const body = await req.json();
  const org = await getJson(P.org(s.org));
  if (!org) throw new HttpError(404, '기관을 찾지 못했어요.');
  if (body.consent) {
    org.consent = { at: new Date().toISOString(), text: String(body.consent).slice(0, 200) };
    await putJson(P.org(s.org), org);
  }
  if (Array.isArray(body.children)) {
    const old = (await getJson(P.children(s.org), [])) || [];
    const byId = new Map(old.map((c) => [c.id, c]));
    const next = [];
    const seen = new Set();
    for (const c of body.children.slice(0, 500)) {
      const name = String(c.name || '').trim().slice(0, 20);
      const cls = String(c.cls || '').trim().slice(0, 20);
      if (!name || !cls) continue;
      const id = c.id && byId.has(c.id) ? c.id : newId(8);
      seen.add(id);
      next.push({
        id,
        name,
        cls,
        allergies: (Array.isArray(c.allergies) ? c.allergies : String(c.allergies || '').split(/[,·\s/]+/))
          .map((a) => String(a).trim())
          .filter(Boolean)
          .slice(0, 10),
      });
    }
    // 명단에서 빠진 아이는 지우지 않고 숨겨 둔다(지난 기록 보존)
    for (const c of old) if (!seen.has(c.id)) next.push({ ...c, removed: true });
    await putJson(P.children(s.org), next);
    org.classes = [...new Set(next.filter((c) => !c.removed).map((c) => c.cls))];
    await putJson(P.org(s.org), org);
  }
  return Response.json({ ok: true });
});
