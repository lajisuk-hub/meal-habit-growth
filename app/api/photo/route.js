import { put } from '@vercel/blob';
import { need, handle, HttpError, newId } from '@/lib/server/auth';
import { today } from '@/lib/shared';

export const dynamic = 'force-dynamic';

// 식판 사진 올리기(휴대폰에서 줄인 JPG). 사진 주소를 돌려준다.
export const POST = handle(async (req) => {
  const s = need(req);
  const { dataUrl, date } = await req.json();
  const m = /^data:image\/jpeg;base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m) throw new HttpError(400, '사진 형식이 맞지 않아요.');
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > 3.5e6) throw new HttpError(400, '사진이 너무 커요.');
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : today();
  const blob = await put(`photos/${s.org}/${d}/${newId(10)}.jpg`, buf, {
    access: 'public',
    contentType: 'image/jpeg',
    addRandomSuffix: true,
  });
  return Response.json({ url: blob.url });
});
