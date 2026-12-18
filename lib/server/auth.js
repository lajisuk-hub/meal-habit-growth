// 들어가기 확인증(토큰). 기관코드·역할·만료시각에 서버만 아는 도장(서명)을 찍어 준다.
import crypto from 'crypto';

const SECRET = process.env.SESSION_SECRET || 'dev-only-secret';
const DAYS = 30;

function sign(body) {
  return crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
}

export function makeToken(org, role) {
  const body = Buffer.from(JSON.stringify({ org, role, exp: Date.now() + DAYS * 864e5 })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function readToken(req) {
  const t = req.headers.get('x-mh-token') || '';
  const [body, sig] = t.split('.');
  if (!body || !sig) return null;
  const good = sign(body);
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  try {
    const d = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (d.exp < Date.now()) return null;
    return d;
  } catch {
    return null;
  }
}

export class HttpError extends Error {
  constructor(status, msg) {
    super(msg);
    this.status = status;
  }
}

/** role: 'teacher' 면 선생님·원장 모두, 'director' 면 원장만 */
export function need(req, role = 'teacher') {
  const s = readToken(req);
  if (!s) throw new HttpError(401, '다시 들어와 주세요.');
  if (role === 'director' && s.role !== 'director') throw new HttpError(403, '원장 번호로 들어와야 할 수 있어요.');
  return s;
}

export function needAdmin(req) {
  const pw = req.headers.get('x-admin-pw') || '';
  const real = process.env.ADMIN_PASSWORD || '';
  if (!real || pw !== real) throw new HttpError(401, '운영자 비밀번호가 맞지 않아요.');
}

export function handle(fn) {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      return Response.json({ error: e.message || '오류가 났어요.' }, { status });
    }
  };
}

export function newId(n = 8) {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  const b = crypto.randomBytes(n);
  for (let i = 0; i < n; i++) s += a[b[i] % a.length];
  return s;
}
