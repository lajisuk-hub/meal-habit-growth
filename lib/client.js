'use client';
// 화면 쪽 도우미: 서버에 묻기, 사진 줄이기·자르기

const TOKEN = 'mh-token-v1';

export function getSession() {
  if (typeof window === 'undefined') return null;
  try {
    return JSON.parse(localStorage.getItem(TOKEN) || 'null');
  } catch {
    return null;
  }
}
export function setSession(s) {
  if (s) localStorage.setItem(TOKEN, JSON.stringify(s));
  else localStorage.removeItem(TOKEN);
}

export async function api(path, { method = 'GET', body } = {}) {
  const s = getSession();
  const r = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-mh-token': s?.token || '' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && s) {
    setSession(null);
    if (typeof window !== 'undefined') window.location.reload();
  }
  if (!r.ok) {
    const e = new Error(data.error || `오류가 났어요(${r.status})`);
    e.status = r.status;
    throw e;
  }
  return data;
}

const loadImg = (src) =>
  new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });

// 갤럭시 「고효율」·아이폰 사진(HEIC)은 크롬이 못 열어서, 그때만 JPG로 바꿔 다시 연다
async function heicToJpg(file) {
  const { heicTo } = await import('heic-to');
  return heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 });
}

/** 고른 사진을 긴 쪽 maxSide 로 줄인 JPG(dataURL)로 */
export async function fileToJpeg(file, maxSide = 1600) {
  let url = URL.createObjectURL(file);
  try {
    let im;
    try {
      im = await loadImg(url);
    } catch {
      const jpg = await heicToJpg(file);
      URL.revokeObjectURL(url);
      url = URL.createObjectURL(jpg);
      im = await loadImg(url);
    }
    const s = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * s);
    c.height = Math.round(im.naturalHeight * s);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 사진에서 box([x,y,w,h], 0~1) 부분만 잘라 JPG로. 가장자리가 잘리지 않게 조금 넉넉히 */
export async function cropJpeg(dataUrl, box, maxSide = 900) {
  const im = await loadImg(dataUrl);
  const W = im.naturalWidth, H = im.naturalHeight;
  const pad = 0.03;
  const x = Math.max(0, box[0] - pad), y = Math.max(0, box[1] - pad);
  const w = Math.min(1 - x, box[2] + pad * 2), h = Math.min(1 - y, box[3] + pad * 2);
  const sw = w * W, sh = h * H;
  const s = Math.min(1, maxSide / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * s);
  c.height = Math.round(sh * s);
  c.getContext('2d').drawImage(im, x * W, y * H, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

export async function uploadPhoto(dataUrl, date) {
  const r = await api('/api/photo', { method: 'POST', body: { dataUrl, date } });
  return r.url;
}

export const shortDate = (d) => {
  if (!d) return '';
  const [, m, dd] = d.split('-');
  const wd = '일월화수목금토'[new Date(d + 'T00:00:00').getDay()];
  return `${+m}/${+dd}(${wd})`;
};

export function addDays(d, n) {
  const x = new Date(d + 'T00:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
