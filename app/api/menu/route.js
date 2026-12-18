import { getJson, putJson, P } from '@/lib/server/store';
import { need, handle, HttpError } from '@/lib/server/auth';
import { askJson, MODEL_MAIN } from '@/lib/server/ai';
import { GROUPS, guessGroup } from '@/lib/shared';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// 한 달 식단 읽기: ?ym=2027-01
export const GET = handle(async (req) => {
  const s = need(req);
  const ym = new URL(req.url).searchParams.get('ym') || '';
  if (!/^\d{4}-\d{2}$/.test(ym)) throw new HttpError(400, '달을 알려 주세요.');
  return Response.json(await getJson(P.menu(s.org, ym), { days: {} }));
});

function cleanDay(foods) {
  return (Array.isArray(foods) ? foods : [])
    .map((f) => (typeof f === 'string' ? { name: f } : f))
    .map((f) => ({ name: String(f?.name || '').trim().slice(0, 30), group: GROUPS.includes(f?.group) ? f.group : guessGroup(f?.name) }))
    .filter((f) => f.name)
    .slice(0, 12);
}

// 식단 저장: {ym, days:{날짜:[{name,group}]}} — 선생님·원장 모두 가능
export const PUT = handle(async (req) => {
  const s = need(req);
  const { ym, days } = await req.json();
  if (!/^\d{4}-\d{2}$/.test(ym || '')) throw new HttpError(400, '달을 알려 주세요.');
  const clean = {};
  for (const [d, foods] of Object.entries(days || {})) {
    if (!d.startsWith(ym) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const c = cleanDay(foods);
    if (c.length) clean[d] = c;
  }
  await putJson(P.menu(s.org, ym), { days: clean, savedAt: new Date().toISOString() });
  return Response.json({ ok: true, days: clean });
});

// 식단표 사진 읽기(무료로 제공): {ym, url} → {days}  (저장은 화면에서 확인 후)
export const POST = handle(async (req) => {
  need(req);
  const { ym, url } = await req.json();
  if (!/^\d{4}-\d{2}$/.test(ym || '') || !String(url || '').startsWith('https://')) throw new HttpError(400, '사진과 달을 알려 주세요.');
  const prompt = `이 사진은 어린이집 월간 식단표입니다. ${ym.replace('-', '년 ')}월 식단표로 보고 날짜별 **점심** 메뉴를 빠짐없이 읽어 주세요.
점심(중식) 줄만 읽으세요. 음식 이름은 사진에 적힌 그대로 하나씩 나눠 쓰고, 알레르기 번호·원산지·열량 숫자는 빼세요.
음식마다 식품군(group)을 다음 중 하나로 적으세요: ${GROUPS.join(', ')}.
날짜는 YYYY-MM-DD로 쓰세요. 휴원·공휴일은 빼세요. 설명이나 거절 문장 없이 반드시 아래 형식으로만 답하세요.
{"days":[{"date":"${ym}-05","foods":[{"name":"쌀밥","group":"밥·곡류"},{"name":"미역국","group":"국·찌개"}]}]}`;
  const { json } = await askJson({ model: MODEL_MAIN, prompt, images: [url], maxTokens: 8000 });
  const out = {};
  for (const d of json?.days || []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d?.date || '') || !d.date.startsWith(ym)) continue;
    const c = cleanDay(d.foods);
    if (c.length) out[d.date] = c;
  }
  return Response.json({ days: out });
});
