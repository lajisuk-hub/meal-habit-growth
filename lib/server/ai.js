// AI(Claude)에게 묻는 곳. 사진은 주소로 받아 서버에서 내려받아 함께 보낸다.
export const MODEL_MAIN = 'claude-sonnet-5'; // 먹은 양 판단·보고서 글
export const MODEL_FAST = 'claude-haiku-5-5'; // 반 사진에서 식판 나누기(값이 아주 쌈)

async function imageBlock(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error('사진을 불러오지 못했어요.');
  const type = r.headers.get('content-type') || 'image/jpeg';
  const buf = Buffer.from(await r.arrayBuffer());
  return {
    type: 'image',
    source: { type: 'base64', media_type: type.startsWith('image/') ? type.split(';')[0] : 'image/jpeg', data: buf.toString('base64') },
  };
}

/** AI 답에서 JSON 만 꺼낸다(앞뒤 설명·따옴표 깨짐에 대비) */
export function parseJson(text) {
  const s = String(text || '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b < a) return null;
  const body = s.slice(a, b + 1);
  try {
    return JSON.parse(body);
  } catch {
    try {
      return JSON.parse(body.replace(/[“”]/g, '"').replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return null;
    }
  }
}

/**
 * prompt 와 사진 주소 목록으로 묻고 JSON 을 받는다.
 * 형식이 깨지면 한 번 더 묻는다.
 */
export async function askJson({ model = MODEL_MAIN, prompt, images = [], maxTokens = 3000 }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('AI 열쇠가 설정되지 않았어요.');
  const blocks = [];
  for (const u of images) blocks.push(await imageBlock(u));
  blocks.push({ type: 'text', text: prompt });

  let lastErr = null;
  for (let tryNo = 0; tryNo < 2; tryNo++) {
    const body = {
      model,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: blocks }],
    };
    if (model === MODEL_MAIN) body.thinking = { type: 'disabled' };
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      lastErr = new Error(`AI 오류: ${data?.error?.message || r.status}`);
      if (r.status === 429 || r.status >= 500) continue;
      throw lastErr;
    }
    const text = (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
    const json = parseJson(text);
    if (json) return { json, usage: data.usage };
    lastErr = new Error('AI 답을 읽지 못했어요.');
  }
  throw lastErr;
}
