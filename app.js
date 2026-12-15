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

let arrivals = [];
let snapshot = 0;
let refreshing = false;
let refreshed = false;
let hasError = false;
let refreshTimer;
let options = new Map();
let pinned = null;
const restored = readTime(koreanMinutes());
let customAt = restored === null ? null : (restored - koreaOffset) * minute;
if (customAt !== null) pinned = { at: customAt, mode: 'manual' };
let selected = pinned;

function optionKey(bus) {
  return bus.mode + ':' + (bus.number || '') + ':' + bus.at;
}

function liveBuses(now = Date.now()) {
  return now - snapshot > 120000 ? [] : arrivals.filter(bus => bus.at > now);
}

function chooseBus(now, plan, live) {
  if (pinned?.mode === 'manual' || live.includes(pinned)) return pinned;
  if (live.includes(selected)) return selected;
  return earliestBusWithMargin(live, now, plan, 0) || live[0] || null;
}

function earliestBusWithMargin(live, now, { walk, pack }, extra) {
  const threshold = now + (extra + walk + pack + trip.buffer) * minute;
  return live.find(bus => bus.at >= threshold);
}

function put(id, value) {
  const node = byId(id);
  if (node.textContent !== value) node.textContent = value;
}

let lastOptionList = '';
function drawOptions(live, note) {
  const selectedKey = selected ? optionKey(selected) : '';
  const key = live.map(optionKey).join(',') + '|' + customAt + '|' + (selected ? '' : note);
  if (lastOptionList === key) {
    if (picker.value !== selectedKey) picker.value = selectedKey;
    return;
  }
  lastOptionList = key;
  options = new Map();
  const groups = [];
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
  if (customAt !== null) {
    appendGroup('직접 등록', [{ mode: 'manual', at: customAt }], bus => clock(bus.at) + ' · 직접 입력');
  }
  picker.disabled = groups.length === 0;
  if (!groups.length) groups.push(new Option(note, ''));
  picker.replaceChildren(...groups);
  picker.value = selectedKey;
}

function timeLabel(milliseconds, countdown = false) {
  if (milliseconds < 0) return '예정 시각 지남';
  const seconds = Math.floor(milliseconds / 1000);
  if (seconds < 60) return countdown ? seconds + '초 후' : '1분 미만';
  return Math.floor(seconds / 60) + '분' + (countdown ? ' 후' : '');
}

function drawArrivalRows(bus, live, now) {
  const key = bus ? optionKey(bus) : '';
  const others = live.filter(candidate => optionKey(candidate) !== key);
  const shown = bus ? [bus, ...others.slice(0, 2)].sort((a, b) => a.at - b.at) : [];
  byId('arrivals').hidden = !shown.length;
  busRows.forEach(({ row, name, eta, track }, index) => {
    const entry = shown[index];
    row.hidden = !entry;
    if (!entry) return;
    const active = optionKey(entry) === key;
    const delta = entry.at - now;
    const number = entry.mode === 'manual' ? '직접 입력' : entry.number + '번';
    const status = delta < 0 ? '시간 지남' : timeLabel(delta, true);
    if (name.textContent !== number) name.textContent = number;
    if (eta.textContent !== status) eta.textContent = status;
    row.setAttribute('aria-pressed', String(active));
    row.setAttribute('aria-label', number + ' ' + clock(entry.at) + ', ' + status);
    row.dataset.inactive = String(delta < 0);
    row.dataset.arriving = String(delta >= 0 && delta < minute);
    const progress = Math.max(0, Math.min(1, 1 - delta / (20 * minute)));
    track.style.setProperty('--arrival-progress', progress * 100 + '%');
    row.onclick = () => selectBus(entry);
  });
}

function render() {
  const now = Date.now();
  const { walk, pack } = walkingPlan();
  const extra = Number(slider.value);
  const live = liveBuses(now);
  selected = chooseBus(now, { walk, pack }, live);
  const activeLive = live.length > 0;
  const emptyNote = !refreshed ? '실시간 확인 중' : hasError ? '연결 지연' : '도착 예정 정보 없음';
  const note = activeLive ? '실시간 · ' + clock(snapshot) : emptyNote;

  byId('arrival-source').dataset.live = String(activeLive);
  const sourceText = byId('arrival-source').lastElementChild;
  if (sourceText.textContent !== note) sourceText.textContent = note;
  put('now', clock(now));
  put('extra', extra + '분');
  slider.style.setProperty('--fill', (extra / Number(slider.max) * 100) + '%');
  slider.setAttribute('aria-valuetext', !extra ? '지금 출발 준비' : extra + '분 더 머물기');
  put('walking', routeDistance === null ? '도보 약 ' + walk + '분' : walk ? '남은 도보 약 ' + walk + '분' : '정류장 근처');
  drawOptions(live, emptyNote);
  drawArrivalRows(selected, live, now);
  slider.disabled = !selected;
  put('finish-label', pack ? '작업 마감' : '남은 도보');
  put('leave-label', pack ? '교실 출발 마감' : '도보 출발 마감');
  if (!selected) {
    document.body.dataset.status = 'unknown';
    put('balance', emptyNote);
    put('estimate', '버스 시각을 직접 입력해 계산할 수 있어요.');
    put('finish', '—');
    put('leave', '—');
    return;
  }

  const arrival = now + (extra + walk + pack) * minute;
  const margin = selected.at - arrival;
  const leave = selected.at - (trip.buffer + walk) * minute;
  const finish = leave - pack * minute;
  document.body.dataset.status = margin >= trip.buffer * minute ? 'ready' : margin >= 0 ? 'tight' : 'late';
  const duration = timeLabel(Math.abs(margin));
  put('balance', margin === 0 ? '여유 0분' : margin < 0 ? duration + ' 늦음' : duration + ' 여유');
  put('estimate', '내 도착 ' + clock(arrival) + ' · 버스 ' + clock(selected.at));
  put('finish', pack ? clock(finish) : '약 ' + walk + '분');
  put('leave', clock(leave));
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
  if (bus.mode === 'live') {
    const key = optionKey(bus);
    bus = liveBuses().find(entry => optionKey(entry) === key);
    if (!bus) return;
  }
  pinned = bus;
  put('recommend-status', '');
  if (bus.mode !== 'manual') {
    customAt = null;
    saveTime(null);
  }
  render();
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
  put('recommend-status', '');
  pinned = at === null ? null : { mode: 'manual', at };
  saveTime(at === null ? null : koreanMinutes(at));
  setManual(false);
  render();
  (picker.disabled ? byId('edit-time') : picker).focus({ preventScroll: true });
};
slider.oninput = () => { put('recommend-status', ''); render(); };
byId('recommend').onclick = () => {
  const now = Date.now();
  const live = liveBuses(now);
  const bus = earliestBusWithMargin(live, now, walkingPlan(), Number(slider.value));
  if (!bus) {
    put('recommend-status', live.length ? '여유 있게 탈 버스가 없어요. 더 머물 시간을 줄여 보세요.'
      : '추천할 실시간 버스 정보가 없어요.');
    return;
  }
  selectBus(bus);
  put('recommend-status', bus.number + '번 · ' + clock(bus.at) + ' 버스를 선택했어요.');
};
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
refresh();
loadStop().then(stop => {
  if (!stop) return;
  [trip.walk, trip.pack, trip.buffer] = stop.values;
  put('direction', stop.direction);
  render();
}).catch(() => { /* data.js의 기본값으로 계산한다. */ });
setInterval(() => {
  if (!document.hidden) render();
}, 1000);
