'use strict';

const byId = id => document.getElementById(id);
const picker = byId('bus-picker');
const slider = byId('delay');
const arrivalRow = byId('arrival-row');
const busRows = Array.from({ length: 3 }, () => {
  const row = arrivalRow.content.firstElementChild.cloneNode(true);
  byId('arrivals').append(row);
  return { row, name: row.querySelector('.bus-name'), eta: row.querySelector('.bus-eta'),
    track: row.querySelector('.bus-track') };
});
const form = byId('register');
const field = byId('scheduled');
const minute = 60000;
const koreaOffset = 9 * 60;
const day = 24 * 60;

const koreanMinutes = (at = Date.now()) => Math.floor(at / minute) + koreaOffset;
function clock(at) {
  const value = koreanMinutes(at) % day;
  return String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0');
}

function parseTime(value) {
  const match = value.match(/^(\d{1,2}):?(\d\d)$/);
  if (!match || +match[1] > 23 || +match[2] > 59) return null;
  const current = koreanMinutes();
  const hour = Number(match[1]);
  let target = current - current % day + hour * 60 + Number(match[2]);
  if (current % day >= 23 * 60 && hour === 0) target += day;
  return (target - koreaOffset) * minute;
}

const opened = Date.now();
const asSamples = rows => rows.map(bus => ({
  ...bus, at: Math.floor(opened / minute) * minute + bus.after * minute, mode: 'sample'
}));
let samples = asSamples(sampleBuses);
let arrivals = [];
let snapshot = 0;
let refreshing = false;
let refreshed = false;
let hasError = false;
let refreshTimer;
let options = new Map();
let pinned = null;
const restored = readTime(koreanMinutes(opened));
let customAt = restored === null ? null : (restored - koreaOffset) * minute;
if (customAt !== null) pinned = { at: customAt, mode: 'manual' };
let selected = pinned;

function optionKey(bus) {
  return bus.mode + ':' + (bus.number || '') + ':' + bus.at;
}

function liveBuses(now = Date.now()) {
  return now - snapshot > 120000 ? [] : arrivals.filter(bus => bus.at > now);
}

function chooseBus(now, plan) {
  if (pinned) return pinned;
  const live = liveBuses(now);
  if (live.includes(selected)) return selected;
  const threshold = now + (plan.walk + plan.pack + trip.buffer) * minute;
  if (live.length) return live.find(bus => bus.at >= threshold) || live[0];
  // 실시간 확인 전까지는 계산 결과를 시연으로 구분해 표시한다.
  return samples.find(bus => bus.at >= threshold) || samples.find(bus => bus.at > now) || samples[2];
}

function put(id, value) {
  const node = byId(id);
  if (node.textContent !== value) node.textContent = value;
}

function drawOptions() {
  options = new Map();
  const groups = [];
  const selectedKey = selected ? optionKey(selected) : '';
  const live = liveBuses();
  const upcoming = bus => bus.number + '번 · ' + clock(bus.at);
  const appendGroup = (label, buses, labelFor) => {
    if (!buses.length) return;
    const group = document.createElement('optgroup');
    group.label = label;
    for (const bus of buses) {
      const key = optionKey(bus);
      options.set(key, bus);
      group.append(new Option(labelFor(bus), key));
    }
    groups.push(group);
  };
  appendGroup('실시간 도착 예정', live, upcoming);
  appendGroup('시연용 버스', samples, bus => upcoming(bus) + ' (샘플)');
  if (customAt !== null) {
    appendGroup('직접 등록', [{ mode: 'manual', at: customAt }], bus => clock(bus.at) + ' · 직접 입력');
  }
  if (selected && !options.has(selectedKey)) {
    appendGroup('이전 선택', [selected], bus => upcoming(bus) + ' (갱신 필요)');
  }
  picker.replaceChildren(...groups);
  picker.value = selectedKey;
}

function timeLabel(milliseconds, countdown = false) {
  if (milliseconds < 0) return '예정 시각 지남';
  const seconds = Math.floor(milliseconds / 1000);
  if (seconds < 60) return countdown ? seconds + '초 후' : '1분 미만';
  return Math.floor(seconds / 60) + '분' + (countdown ? ' 후' : '');
}

function drawArrivalRows(bus, live, now, expired) {
  const pool = live.length ? live : samples.filter(sample => sample.at > now);
  const key = optionKey(bus);
  const others = pool.filter(candidate => optionKey(candidate) !== key);
  const shown = [bus, ...others.slice(0, 2)].sort((a, b) => a.at - b.at);
  busRows.forEach(({ row, name, eta, track }, index) => {
    const entry = shown[index];
    row.hidden = !entry;
    if (!entry) return;
    const active = optionKey(entry) === key;
    const outdated = active && expired;
    const delta = entry.at - now;
    const number = entry.mode === 'manual' ? '직접 입력' : entry.number + '번';
    const status = outdated ? '갱신 필요' : delta < 0 ? '시간 지남' : timeLabel(delta, true);
    if (name.textContent !== number) name.textContent = number;
    if (eta.textContent !== status) eta.textContent = status;
    row.setAttribute('aria-pressed', String(active));
    const source = entry.mode === 'sample' ? '샘플, ' : '';
    row.setAttribute('aria-label', source + number + ' ' + clock(entry.at) + ', ' + status);
    row.dataset.mode = entry.mode;
    row.dataset.inactive = String(outdated || delta < 0);
    row.dataset.arriving = String(!outdated && delta >= 0 && delta < minute);
    const progress = Math.max(0, Math.min(1, 1 - delta / (20 * minute)));
    track.style.setProperty('--arrival-progress', progress * 100 + '%');
    row.onclick = () => selectBus(entry);
  });
}

function render() {
  const now = Date.now();
  const plan = walkingPlan();
  const extra = Number(slider.value);
  const bus = chooseBus(now, plan);
  const changedBus = bus !== selected;
  if (changedBus) {
    selected = bus;
    if (options.has(optionKey(bus))) picker.value = optionKey(bus);
    else drawOptions();
  }
  const live = liveBuses(now);
  const activeLive = live.length > 0;
  const mode = bus.mode;
  const expired = mode === 'live' && !live.includes(bus) && bus.at >= now;
  const walk = plan.walk;
  const pack = plan.pack;
  const arrival = now + (extra + walk + pack) * minute;
  const margin = bus.at - arrival;
  const finish = bus.at - (trip.buffer + walk + pack) * minute;
  const leave = bus.at - (trip.buffer + walk) * minute;
  const ready = margin >= trip.buffer * minute;
  const note = activeLive ? '실시간 · ' + clock(snapshot) : !refreshed ? '실시간 확인 중'
    : hasError ? '연결 지연 · 샘플 제공' : '운행 정보 없음 · 샘플 제공';

  byId('arrival-source').dataset.live = String(activeLive);
  const sourceText = byId('arrival-source').lastElementChild;
  if (sourceText.textContent !== note) sourceText.textContent = note;
  put('now', clock(now));
  put('extra', extra + '분');
  slider.style.setProperty('--fill', (extra / Number(slider.max) * 100) + '%');
  slider.setAttribute('aria-valuetext', !extra ? '지금 출발 준비' : extra + '분 더 머물기');
  put('walking', routeDistance === null ? '도보 약 ' + walk + '분' : walk ? '남은 도보 약 ' + walk + '분' : '정류장 근처');
  drawArrivalRows(bus, live, now, expired);

  document.body.dataset.status = expired ? 'unknown' : ready ? 'ready' : margin >= 0 ? 'tight' : 'late';
  const duration = timeLabel(Math.abs(margin));
  const title = margin === 0 ? '여유 0분' : margin < 0 ? duration + ' 늦음' : duration + ' 여유';
  put('balance', expired ? '새 도착 정보를 확인해 주세요' : title);
  put('estimate', expired ? '목록에서 다른 버스를 선택할 수 있어요' :
    '내 도착 ' + clock(arrival) + ' · 버스 ' + clock(bus.at) + (mode === 'sample' ? ' (샘플)' : ''));
  put('finish-label', pack ? '작업 마감' : '남은 도보');
  put('leave-label', pack ? '교실 출발 마감' : '도보 출발 마감');
  put('finish', pack ? (expired ? '—' : clock(finish)) : '약 ' + walk + '분');
  put('leave', expired ? '—' : clock(leave));
}

function applySnapshot(data) {
  snapshot = data.updated;
  arrivals = data.arrivals.map(bus => ({ number: bus.number, at: bus.at, mode: 'live' }));
  const previous = pinned || selected;
  if (previous?.mode === 'live' && previous.at >= Date.now()) {
    const matches = liveBuses().filter(bus => bus.number === previous.number);
    // 같은 노선의 다음 차량으로 임의 변경하지 않는다.
    const nearest = matches.sort((a,b) => Math.abs(a.at - previous.at) - Math.abs(b.at - previous.at))[0];
    if (nearest && Math.abs(nearest.at - previous.at) <= 2 * minute) {
      if (pinned) pinned = nearest;
      else selected = nearest;
    }
  }
}

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  const wait = !snapshot || hasError ? 30000 : Math.max(12000, snapshot + 97000 - Date.now());
  if (!document.hidden) refreshTimer = setTimeout(refresh, wait);
}

async function refresh() {
  if (refreshing || document.hidden) return;
  clearTimeout(refreshTimer);
  refreshing = true;
  try {
    applySnapshot(await loadLive());
    hasError = false;
  } catch {
    hasError = true;
  } finally {
    refreshed = true;
    refreshing = false;
    render();
    drawOptions();
    scheduleRefresh();
  }
}

function setManual(open) {
  form.hidden = !open;
  byId('edit-time').setAttribute('aria-expanded', String(open));
  put('hint', '');
  field.removeAttribute('aria-invalid');
  if (open) {
    field.value = customAt === null ? '' : clock(customAt);
    field.focus();
  }
}

function selectBus(bus) {
  if (!bus) return;
  pinned = bus;
  if (bus.mode !== 'manual') {
    customAt = null;
    saveTime(null);
  }
  render();
  drawOptions();
}
picker.onchange = () => selectBus(options.get(picker.value));
byId('edit-time').onclick = () => setManual(form.hidden);
byId('cancel-time').onclick = () => { setManual(false); byId('edit-time').focus(); };
field.oninput = () => { put('hint', ''); field.removeAttribute('aria-invalid'); };
form.onsubmit = event => {
  event.preventDefault();
  const text = field.value.trim();
  const at = text ? parseTime(text) : null;
  if (text && at === null) {
    put('hint', '00:00~23:59 사이의 시각을 입력해 주세요');
    field.setAttribute('aria-invalid', 'true');
    field.focus();
    return;
  }
  customAt = at;
  pinned = at === null ? null : { mode: 'manual', at };
  saveTime(at === null ? null : koreanMinutes(at));
  setManual(false);
  render();
  drawOptions();
  picker.focus({ preventScroll: true });
};
slider.oninput = render;
document.addEventListener('walkingchange', render);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearTimeout(refreshTimer);
    return;
  }
  render();
  if (Date.now() - snapshot > 95000) refresh();
  else scheduleRefresh();
});
window.addEventListener('online', refresh);

render();
drawOptions();
refresh();
loadStop().then(stop => {
  if (!stop) return;
  [trip.walk, trip.pack, trip.buffer] = stop.values;
  put('direction', stop.direction);
  samples = asSamples(stop.samples);
  render();
  drawOptions();
}).catch(() => { /* data.js의 기본값으로 계산한다. */ });
setInterval(() => {
  if (!document.hidden) render();
}, 1000);
