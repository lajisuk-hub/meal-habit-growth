import { getJson, P, ready } from '@/lib/server/store';
import { makeToken, handle, HttpError } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

// 기관코드 + 번호로 들어가기
export const POST = handle(async (req) => {
  if (!ready()) throw new HttpError(500, '보관함 설정이 아직 안 됐어요.');
  const { code, pin } = await req.json();
  const c = String(code || '').trim().toLowerCase();
  if (!/^[a-z0-9]{4,12}$/.test(c)) throw new HttpError(400, '기관코드를 확인해 주세요.');
  const org = await getJson(P.org(c));
  if (!org) throw new HttpError(404, '없는 기관코드예요.');
  const p = String(pin || '').trim();
  let role = null;
  if (p && p === org.pins?.director) role = 'director';
  else if (p && p === org.pins?.teacher) role = 'teacher';
  if (!role) throw new HttpError(401, '번호가 맞지 않아요.');
  return Response.json({ token: makeToken(c, role), role, org: { code: c, name: org.name } });
});
