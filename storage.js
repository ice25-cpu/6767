'use strict';

// 브라우저 공개용 키다. 대구 버스 인증키는 Supabase Vault에서만 읽는다.
const endpoint = 'https://oikggtuopgwkgefhcdaa.supabase.co/rest/v1/';
const publishable = 'sb_publishable_b72ncqWLOpCljh8NMMAjKw_E_cAgk1f';
const savedTimeKey = 'bus-cut:09012:time';

async function request(path, post = false) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(endpoint + path, {
      method: post ? 'POST' : 'GET',
      headers: { apikey: publishable, 'Content-Type': 'application/json' },
      body: post ? '{}' : undefined,
      credentials: 'omit', cache: 'no-store', signal: controller.signal
    });
    if (!response.ok) throw new Error('데이터를 불러오지 못했어요.');
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

const validRoute = number => typeof number === 'string' && /^[가-힣0-9-]{1,8}$/.test(number);

async function loadStop() {
  const [stop] = await request('bus_stops?stop_code=eq.09012&select=stop_name,direction,walk_minutes,pack_minutes,buffer_minutes,bus_samples(route_no,after_minutes)');
  if (stop?.stop_name !== '정동고등학교건너' || typeof stop.direction !== 'string') return null;
  const values = [stop.walk_minutes, stop.pack_minutes, stop.buffer_minutes];
  if (values.some(n => !Number.isInteger(n) || n < 0 || n > 60) || !stop.walk_minutes) return null;
  const samples = stop.bus_samples.map(row => ({ number: row.route_no, after: row.after_minutes }));
  if (samples.length !== 5 || samples.some(bus => !validRoute(bus.number) ||
      !Number.isInteger(bus.after) || bus.after < 1 || bus.after > 90)) return null;
  return { values, direction: stop.direction, samples: samples.sort((a,b) => a.after - b.after) };
}

async function loadLive() {
  let data = await request('rpc/bus_arrivals', true);
  if (data.status === 'busy') {
    await new Promise(resolve => setTimeout(resolve, 1300));
    data = await request('rpc/bus_arrivals', true);
  }
  const updated = Date.parse(data.checked_at);
  if (!Number.isFinite(updated) || Math.abs(Date.now() - updated) > 120000) throw new Error('만료된 정보');
  const arrivals = data.arrivals
    .filter(bus => validRoute(bus.number) && Number.isInteger(bus.seconds) && bus.seconds > 0 && bus.seconds <= 10800)
    .map(bus => {
      const at = updated + bus.seconds * 1000;
      return { number: bus.number, at, time: Math.floor(at / 60000) + 540, live: true };
    });
  return { updated, arrivals };
}

// 개인 시각은 네트워크에 전송하지 않는다. 저장을 막은 브라우저에서도 계산은 가능하다.
function saveTime(value) {
  try {
    if (value === null) localStorage.removeItem(savedTimeKey);
    else localStorage.setItem(savedTimeKey, String(value));
  } catch { /* 기기 저장소 비활성화 */ }
}

function readTime(current) {
  try {
    const value = Number(localStorage.getItem(savedTimeKey));
    if (Number.isInteger(value) && value >= current && value < current + 1440) return value;
    if (value) saveTime(null);
  } catch { /* 기기 저장소 비활성화 */ }
  return null;
}
