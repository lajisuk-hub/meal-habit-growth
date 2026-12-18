import { need, handle, HttpError } from '@/lib/server/auth';
import { askJson, MODEL_FAST } from '@/lib/server/ai';

export const dynamic = 'force-dynamic';
export const maxDuration = 90;

const box = (b) => {
  if (!Array.isArray(b) || b.length !== 4) return null;
  const v = b.map(Number);
  if (v.some((x) => !Number.isFinite(x))) return null;
  let [x, y, w, h] = v.map((n) => Math.max(0, Math.min(1, n)));
  if (w < 0.03 || h < 0.03) return null;
  return [x, y, Math.min(w, 1 - x), Math.min(h, 1 - y)];
};

// 반 전체 식판 사진(먹기 전·먹은 뒤)에서 식판 자리를 찾아 아이와 짝짓는다. 값이 아주 싼 AI를 쓴다.
export const POST = handle(async (req) => {
  need(req);
  const { beforeUrl, afterUrl, kids } = await req.json();
  if (!String(afterUrl || '').startsWith('https://')) throw new HttpError(400, '먹은 뒤 사진이 필요해요.');
  const names = (kids || []).map((k) => String(k).slice(0, 20)).slice(0, 40);
  const two = String(beforeUrl || '').startsWith('https://');
  const prompt = `사진은 어린이집 식사 시간에 책상 위 식판들을 위에서 찍은 것입니다. ${two ? '첫 번째는 먹기 전, 두 번째는 먹은 뒤 사진입니다.' : '먹은 뒤 사진입니다.'}
이 반 아이 이름: ${names.join(', ') || '(없음)'}
할 일:
1) ${two ? '두 사진에서' : '사진에서'} 식판을 모두 찾아, 먹은 뒤 사진 기준으로 위 줄 왼쪽부터 오른쪽, 그다음 아래 줄 순서로 trays에 넣으세요.
2) 식판마다 영역을 사진 전체 대비 비율 [x, y, 너비, 높이](0~1, 왼쪽 위 기준)로 적으세요. ${two ? 'before_box는 먹기 전 사진에서, after_box는 먹은 뒤 사진에서 같은 식판의 영역입니다. 이름표·위치로 같은 식판을 짝지으세요.' : 'after_box에 적으세요.'}
3) 식판에 붙은 이름표·스티커 글자가 보이면 label에 그대로 적고, 위 이름 목록에 있는 이름이면 kid에 그 이름을 적으세요. 안 보이면 둘 다 null.
4) 사람이 찍혀 있어도 얼굴로 누구인지 판단하지 마세요. 식판이 아닌 것은 무시하세요.
설명 없이 반드시 이 형식으로만 답하세요:
{"trays":[{"pos":"위 줄 왼쪽",${two ? '"before_box":[0.02,0.05,0.3,0.4],' : ''}"after_box":[0.02,0.05,0.3,0.4],"label":"하늘","kid":"하늘"}]}`;
  const { json } = await askJson({ model: MODEL_FAST, prompt, images: two ? [beforeUrl, afterUrl] : [afterUrl], maxTokens: 4000 });
  const trays = (json?.trays || [])
    .slice(0, 40)
    .map((t) => ({
      pos: String(t?.pos || '').slice(0, 20),
      label: t?.label ? String(t.label).slice(0, 20) : null,
      kid: names.includes(String(t?.kid || '')) ? String(t.kid) : null,
      before: two ? box(t?.before_box) : null,
      after: box(t?.after_box),
    }))
    .filter((t) => t.after);
  return Response.json({ trays });
});
