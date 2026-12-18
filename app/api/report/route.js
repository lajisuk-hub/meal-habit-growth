import { getJson, putJson, updateJson, P } from '@/lib/server/store';
import { need, handle, HttpError, newId } from '@/lib/server/auth';
import { askJson, MODEL_MAIN } from '@/lib/server/ai';
import { GROUPS, ymOf, monthsBetween, snapPct, buildStats, guessGroup, fmt } from '@/lib/shared';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const FREE_REDO_DAYS = 7;
const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');

async function loadChild(org, id) {
  const list = (await getJson(P.children(org), [])) || [];
  const c = list.find((x) => x.id === id);
  if (!c) throw new HttpError(404, '아이를 찾지 못했어요.');
  return c;
}

async function loadDays(org, childId, from, to) {
  const days = {};
  for (const ym of monthsBetween(from, to)) {
    const f = await getJson(P.meals(org, ym, childId), { days: {} });
    for (const [d, r] of Object.entries(f?.days || {})) if (d >= from && d <= to) days[d] = r;
  }
  return days;
}

// 보고서 목록 또는 한 장: ?id=
export const GET = handle(async (req) => {
  const s = need(req);
  const id = new URL(req.url).searchParams.get('id');
  if (id) {
    const r = await getJson(P.report(s.org, id));
    if (!r) throw new HttpError(404, '보고서를 찾지 못했어요.');
    return Response.json(r);
  }
  return Response.json({ reports: ((await getJson(P.reports(s.org), [])) || []).slice(-200).reverse() });
});

// 보고서 글 고치기(원장·선생님): {id, text:{칸:글}}
export const PUT = handle(async (req) => {
  const s = need(req);
  const { id, text } = await req.json();
  const r = await updateJson(P.report(s.org, String(id)), null, (cur) => {
    if (!cur) throw new HttpError(404, '보고서를 찾지 못했어요.');
    cur.text = { ...(cur.text || {}) };
    for (const [k, v] of Object.entries(text || {})) cur.text[String(k).slice(0, 30)] = String(v ?? '').slice(0, 3000);
    cur.editedAt = new Date().toISOString();
    return cur;
  });
  return Response.json({ ok: true, text: r.text });
});

export const POST = handle(async (req) => {
  const s = need(req, 'director');
  const body = await req.json();
  if (body.action === 'start') return start(s, body);
  if (body.action === 'analyze') return analyze(s, body);
  if (body.action === 'write') return write(s, body);
  throw new HttpError(400, '알 수 없는 요청이에요.');
});

// ① 이용권 1장 쓰고 보고서 시작. 같은 아이·같은 기간을 7일 안에 다시 만들면 차감하지 않는다.
async function start(s, { childId, from, to }) {
  if (!okDate(from) || !okDate(to) || from > to) throw new HttpError(400, '기간을 확인해 주세요.');
  if (monthsBetween(from, to).length > 7) throw new HttpError(400, '기간은 6개월까지 고를 수 있어요.');
  const child = await loadChild(s.org, String(childId));
  const days = await loadDays(s.org, child.id, from, to);
  const photoDays = Object.keys(days).filter((d) => days[d]?.after && !days[d]?.absent).sort();
  if (photoDays.length < 2) throw new HttpError(400, `이 기간에 사진이 있는 날이 ${photoDays.length}일뿐이에요. 2일 이상 있어야 보고서를 만들 수 있어요.`);

  const index = (await getJson(P.reports(s.org), [])) || [];
  const since = Date.now() - FREE_REDO_DAYS * 864e5;
  const same = [...index].reverse().find((r) => r.childId === child.id && r.from === from && r.to === to && Date.parse(r.createdAt) > since);
  let charged = false;
  let id;
  if (same) {
    id = same.id;
  } else {
    await updateJson(P.credits(s.org), { balance: 0, log: [] }, (c) => {
      if ((c.balance || 0) < 1) throw new HttpError(402, '이용권이 없어요. 운영자에게 충전을 문의해 주세요.');
      c.balance -= 1;
      c.log = [...(c.log || []), { at: new Date().toISOString(), delta: -1, note: `${child.name} 보고서 ${from}~${to}` }].slice(-500);
      return c;
    });
    charged = true;
    id = newId(10);
    const rep = { id, childId: child.id, childName: child.name, cls: child.cls, from, to, createdAt: new Date().toISOString(), status: 'analyzing', text: {} };
    await putJson(P.report(s.org, id), rep);
    await putJson(P.reports(s.org), [...index, { id, childId: child.id, childName: child.name, cls: child.cls, from, to, createdAt: rep.createdAt }].slice(-1000));
  }
  const todo = photoDays.filter((d) => !days[d].amounts || !Object.keys(days[d].amounts).length);
  return Response.json({ id, charged, reused: !!same, photoDays, todo });
}

async function mustReport(s, id) {
  const rep = await getJson(P.report(s.org, String(id)));
  if (!rep) throw new HttpError(404, '보고서를 찾지 못했어요.');
  return rep;
}

// ② 하루치 사진을 보고 음식별 먹은 양 어림(보고서 1장에 딸린 일이라 추가 차감 없음)
async function analyze(s, { id, date }) {
  const rep = await mustReport(s, id);
  if (!okDate(date) || date < rep.from || date > rep.to) throw new HttpError(400, '보고서 기간 밖의 날이에요.');
  const ym = ymOf(date);
  const path = P.meals(s.org, ym, rep.childId);
  const f = await getJson(path, { days: {} });
  const day = f?.days?.[date];
  if (!day?.after) throw new HttpError(400, '그날 먹은 뒤 사진이 없어요.');
  if (day.amounts && Object.keys(day.amounts).length) return Response.json({ ok: true, skipped: true });

  const menu = await getJson(P.menu(s.org, ym), { days: {} });
  const foods = menu?.days?.[date] || [];
  const two = !!day.before;
  const list = foods.map((x, i) => `${i + 1}. ${x.name}`).join('\n');
  const prompt = `${two ? '두 장의 사진은 어린이집에서 한 아이의 같은 식판을 찍은 것입니다. 첫 번째는 먹기 전, 두 번째는 먹은 뒤입니다.' : '사진은 어린이집에서 한 아이가 먹은 뒤의 식판입니다. 처음엔 칸마다 알맞게 담겨 있었다고 보세요.'}
${foods.length ? `오늘 점심 메뉴:\n${list}\n메뉴 이름을 그대로 쓰고, 사진에 더 있는 음식은 추가하세요.` : '사진에 보이는 음식을 칸별로 나눠 이름을 붙이세요.'}
판단 기준:
1) 식판의 칸을 하나씩 찾고 칸마다 담긴 음식을 메뉴와 짝지으세요. 한 칸에 두 메뉴가 있을 수도 있어요.
2) 음식마다 처음 담긴 양 대비 아이가 먹은 비율(pct)을 0, 25, 50, 75, 100 중 가장 가까운 값으로 적으세요. 그릇 바닥이 보이는 넓이, 음식 높이, 덩어리 개수를 함께 보세요.
3) 국은 건더기와 국물 높이를 함께 보세요. 국물만 조금 남았으면 많이 먹은 것입니다.
4) 사진이 흐리거나 칸이 가려 판단하기 어려우면 sure를 false로 하세요.
6) 메뉴에 있어도 식판에 담기지 않아 사진에 안 보이는 음식(따로 먹은 우유·간식 등)은 items에 넣지 마세요. 짐작으로 채우지 마세요.
5) 사람이 찍혀 있어도 얼굴로 누구인지 판단하지 마세요.
음식마다 식품군(group)은 다음 중 하나: ${GROUPS.join(', ')}.
설명이나 거절 문장 없이 반드시 이 형식으로만 답하세요(큰따옴표는 형식에만):
{"items":[{"name":"쌀밥","group":"밥·곡류","pct":75,"sure":true,"seen":"밥 칸 바닥이 조금 보임"}]}`;
  const { json } = await askJson({ model: MODEL_MAIN, prompt, images: two ? [day.before, day.after] : [day.after], maxTokens: 2000 });
  const amounts = {}, groups = {}, sure = {}, seen = {};
  for (const it of json?.items || []) {
    const name = String(it?.name || '').trim().slice(0, 30);
    const pct = snapPct(it?.pct);
    if (!name || pct == null) continue;
    amounts[name] = pct;
    const m = foods.find((x) => x.name === name);
    groups[name] = m?.group || (GROUPS.includes(it.group) ? it.group : guessGroup(name));
    sure[name] = it.sure !== false;
    seen[name] = String(it.seen || '').slice(0, 60);
  }
  if (!Object.keys(amounts).length) throw new HttpError(502, `${date} 사진에서 음식을 찾지 못했어요.`);
  await updateJson(path, { days: {} }, (cur) => {
    cur.days ||= {};
    const d = cur.days[date] || {};
    if (d.amounts && Object.keys(d.amounts).length) return cur; // 그사이 선생님이 넣었으면 그대로
    cur.days[date] = { ...d, amounts, groups, sure, seen, amountsBy: 'ai', analyzedAt: new Date().toISOString() };
    return cur;
  });
  return Response.json({ ok: true, amounts });
}

// ③ 모은 숫자로 보고서 글 쓰기
async function write(s, { id }) {
  const rep = await mustReport(s, id);
  const child = await loadChild(s.org, rep.childId);
  const days = await loadDays(s.org, rep.childId, rep.from, rep.to);
  const st = buildStats(days, child.allergies);
  if (st.days < 1) throw new HttpError(400, '먹은 양이 기록된 날이 없어요.');
  const photoDays = Object.keys(days).filter((d) => days[d]?.after).sort();
  const brief = {
    기간: `${rep.from}~${rep.to}`,
    기록한날: st.days,
    전체평균: fmt(st.overall),
    앞쪽평균: fmt(st.firstAvg),
    뒤쪽평균: fmt(st.lastAvg),
    잘먹는음식: st.liked.map((f) => `${f.name} ${fmt(f.avg)}`),
    자주남기는음식: st.picky.map((f) => `${f.name} ${fmt(f.avg)}`),
    좋아진음식: st.better.map((c) => `${c.name} ${fmt(c.before)}→${fmt(c.after)}`),
    줄어든음식: st.worse.map((c) => `${c.name} ${fmt(c.before)}→${fmt(c.after)}`),
    식품군: st.groups.map((g) => `${g.name} ${fmt(g.avg)}`),
    한번더: st.more.map((m) => `${m.name} ${m.n}번`),
    새음식도전: st.newFood.map((n) => `${n.date.slice(5)} ${n.food}${n.pct != null ? ' ' + fmt(n.pct) : ''}`),
    알레르기: child.allergies,
    알레르기음식나온날: st.allergyLog.map((a) => `${a.date.slice(5)} ${a.food}(${a.allergy})`),
  };
  const prompt = `어린이집 교사가 보호자 상담과 관찰일지에 쓸 「식습관 변화 보고서」 글을 써 주세요.
아이: ${child.name} (${child.cls})
아래는 식판 사진으로 기록한 숫자입니다(먹은 양 %).
${JSON.stringify(brief, null, 1)}
쓰는 법:
- 따뜻하고 구체적인 교사 말투(~했어요). 숫자는 꼭 필요한 것만. 좋아진 점을 먼저.
- 진단·의학적 판단·단정 금지. 기록이 적으면 "기록한 날 기준으로"처럼 조심스럽게.
- 글 안에 큰따옴표를 쓰지 마세요. 거절이나 설명 없이 반드시 아래 형식으로만 답하세요.
{"summary":"한눈에 보기 2~3문장","good":"잘 먹는 음식과 한 번 더·새 음식 도전 등 좋아진 점 2~4문장","picky":"자주 남기는 음식(편식) 이야기와 원에서 돕는 방법 2~3문장","change":"앞쪽과 뒤쪽 기간을 비교해 바뀐 점 2~3문장","balance":"식품군 균형 2문장","allergy":"알레르기 관리 1~2문장(알레르기가 없으면 빈 문자열)","home":"가정에서 함께해 주실 것 2~3가지를 한 문장씩 줄바꿈","observation":"관찰일지에 붙일 객관적 관찰 문장 2~3문장"}`;
  const { json } = await askJson({ model: MODEL_MAIN, prompt, maxTokens: 3000 });
  const keys = ['summary', 'good', 'picky', 'change', 'balance', 'allergy', 'home', 'observation'];
  const text = {};
  for (const k of keys) text[k] = String(json?.[k] ?? '').slice(0, 2000);
  const out = await updateJson(P.report(s.org, rep.id), rep, (cur) => ({
    ...cur,
    status: 'done',
    text,
    firstPhoto: photoDays[0] ? { date: photoDays[0], url: days[photoDays[0]].after, before: days[photoDays[0]].before || null } : null,
    lastPhoto: photoDays.length > 1 ? { date: photoDays.at(-1), url: days[photoDays.at(-1)].after, before: days[photoDays.at(-1)].before || null } : null,
    writtenAt: new Date().toISOString(),
  }));
  return Response.json(out);
}
