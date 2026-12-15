'use strict';

const byId = id => document.getElementById(id);
const screens = document.querySelectorAll('[data-screen]');
const delays = document.querySelectorAll('[data-delay]');
const field = byId('scheduled');

// 날짜가 바뀌어도 이미 선택한 버스의 시각은 그대로 둔다.
const day = 24 * 60;
const now = () => Math.floor(Date.now() / 60000) + 9 * 60; // 한국 표준시
const twoDigits = number => String(number).padStart(2, '0');
function clock(minutes) {
  const time = (minutes % day + day) % day;
  return twoDigits(Math.floor(time / 60)) + ':' + twoDigits(time % 60);
}

function parseTime(value, current) {
  const match = value.match(/^(\d{1,2}):?(\d\d)$/);
  if (!match || +match[1] > 23 || +match[2] > 59) return null;
  let target = current - current % day + Number(match[1]) * 60 + Number(match[2]);
  // 밤 11시대에 등록하는 00시 버스는 다음 날로 계산한다.
  if (current % day >= 23 * 60 && Number(match[1]) === 0) target += day;
  return target;
}

function calculate(current, scheduled, extra) {
  const leave = scheduled - trip.walk - trip.buffer;
  const finish = leave - trip.pack;
  const arrival = current + extra + trip.pack + trip.walk;
  const margin = scheduled - arrival;
  const status = margin >= trip.buffer ? 'ready' : margin >= 0 ? 'tight' : 'late';
  return { leave, finish, arrival, margin, status };
}

const opened = now();
const timedSamples = list => list.map(bus => ({ ...bus, time: opened + bus.after }));
let buses = timedSamples(sampleBuses);
// 첫 시연은 와이어프레임의 '5분 더' 상태. 새 시각을 고르면 '지금 정리'부터 시작한다.
const restored = readTime(opened);
let selectedBus = restored === null ? buses[2] : null;
let scheduled = restored ?? selectedBus.time;
let extra = restored === null ? 5 : 0;
let liveData;
let liveRequest = 0;

function showResult() {
  const current = now();
  const empty = scheduled === null;
  byId('now').textContent = clock(current);
  const sampleMode = byId('list-view').hidden ? selectedBus && !selectedBus.live : byId('live').hidden;
  byId('source').textContent = sampleMode ? '시연용 데이터' : '도보 추정치';
  byId('chosen-label').textContent = (selectedBus ? selectedBus.number + '번' : '버스') + ' 도착 예정';
  byId('chosen-time').textContent = empty ? '--:--' : clock(scheduled);
  for (const button of delays) {
    button.setAttribute('aria-pressed', String(!empty && Number(button.dataset.delay) === extra));
  }
  if (empty) {
    document.body.dataset.status = 'empty';
    byId('scenario').textContent = '버스 시각을 입력해 주세요.';
    byId('estimate').textContent = '시각 등록 또는 버스 목록에서 선택';
    byId('balance').textContent = '';
    byId('finish').textContent = byId('leave').textContent = '--:--';
    byId('overdue').hidden = true;
    return;
  }
  const result = calculate(current, scheduled, extra);
  document.body.dataset.status = result.status;
  byId('scenario').textContent = extra ? extra + '분 더 하면' : '지금 정리하면';
  byId('balance').textContent = result.margin < 0 ? -result.margin + '분 늦음'
    : result.margin === 0 ? '여유 0분' : result.margin + '분 여유';
  byId('estimate').textContent = '예상 도착 ' + clock(result.arrival) + '  ·  버스 ' + clock(scheduled)
    + (selectedBus?.live ? ' 예정' : '');
  byId('finish').textContent = clock(result.finish);
  byId('leave').textContent = clock(result.leave);
  byId('overdue').hidden = current <= result.finish;
}

function displayBuses(target, list) {
  target.replaceChildren();
  for (const bus of list) {
    const row = document.createElement('button');
    const selected = selectedBus?.number === bus.number && scheduled === bus.time && selectedBus.live === bus.live;
    row.setAttribute('aria-pressed', String(selected));
    row.innerHTML = '<svg><use href="#bus"/></svg><b></b><small></small><time></time>' +
      '<svg><use href="#' + (selected ? 'check' : 'next') + '"/></svg>';
    row.querySelector('b').textContent = bus.number + '번';
    row.querySelector('time').textContent = clock(bus.time);
    if (bus.live) {
      const minutes = Math.floor((bus.at - Date.now()) / 60000);
      row.querySelector('small').textContent = minutes ? minutes + '분 후' : '잠시 후';
    }
    row.onclick = () => {
      if (bus.live && (bus.at <= Date.now() || Date.now() - liveData.updated > 120000)) return showLive();
      choose(bus.time, bus);
    };
    target.append(row);
  }
}

function listMode(live) {
  byId('list-title').textContent = live ? '실시간 도착 예정' : '샘플 5개';
  byId('toggle-live').textContent = live ? '샘플 보기' : '실시간 조회';
  byId('samples').hidden = live;
  byId('live').hidden = !live;
  byId('source').textContent = live ? '도보 추정치' : '시연용 데이터';
}

function showSamples() {
  liveRequest++;
  liveData = null;
  listMode(false);
  displayBuses(byId('samples'), buses);
}

function renderLive() {
  const upcoming = liveData.arrivals.filter(bus => bus.at > Date.now());
  const stamp = clock(Math.floor(liveData.updated / 60000) + 540);
  byId('live-status').textContent = upcoming.length
    ? '대구 버스정보 · ' + stamp + ' 기준'
    : '현재 도착 정보가 없어요. 시각을 직접 입력해 주세요.';
  displayBuses(byId('arrivals'), upcoming);
}

async function showLive() {
  const requestId = ++liveRequest;
  listMode(true);
  liveData = null;
  byId('arrivals').replaceChildren();
  byId('live-status').textContent = '도착 예정 시각을 확인하고 있어요.';
  try {
    const data = await loadLive();
    if (requestId !== liveRequest) return;
    liveData = data;
    renderLive();
  } catch {
    if (requestId === liveRequest) byId('live-status').textContent =
      '지금은 조회할 수 없어요. 샘플을 고르거나 시각을 등록해 주세요.';
  }
}

byId('toggle-live').onclick = () => byId('live').hidden ? showLive() : showSamples();

const tip = '24시간제로 입력하세요. 예) 2250 또는 22:50';
function showScreen(name) {
  for (const tab of document.querySelectorAll('nav button')) {
    if (tab.dataset.screen === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  for (const sheet of document.querySelectorAll('.sheet')) sheet.hidden = sheet.id !== name + '-view';
  document.body.dataset.screen = name;
  if (name === 'register') {
    field.value = scheduled === null ? '' : clock(scheduled);
    field.removeAttribute('aria-invalid');
    byId('hint').textContent = tip;
    field.focus();
    field.select();
  }
  if (name === 'list') showSamples();
  else {
    liveRequest++;
    liveData = null;
    byId('live').hidden = true;
  }
  showResult();
}

function choose(time, bus = null) {
  selectedBus = bus;
  scheduled = time;
  saveTime(bus ? null : time);
  extra = 0;
  showScreen('home');
}

for (const button of screens) button.onclick = () => showScreen(button.dataset.screen);
for (const button of delays) {
  button.onclick = () => {
    if (scheduled === null) return showScreen('register');
    extra = Number(button.dataset.delay);
    showResult();
  };
}

field.oninput = () => {
  field.removeAttribute('aria-invalid');
  byId('hint').textContent = tip;
};
byId('clear').onclick = () => {
  field.value = '';
  field.focus();
  field.oninput();
};
byId('register').onsubmit = event => {
  event.preventDefault();
  const value = field.value.trim();
  if (!value) return choose(null);
  const time = parseTime(value, now());
  if (time === null) {
    byId('hint').textContent = '00:00부터 23:59 사이의 시각을 입력해 주세요.';
    field.setAttribute('aria-invalid', 'true');
    field.focus();
    return;
  }
  choose(time);
};

showScreen('home');
// 화면은 로컬 데이터로 즉시 시작한다. 수업 중 통신이 끊어져도 입력과 계산을 유지한다.
loadStop().then(stop => {
  if (!stop) return;
  [trip.walk, trip.pack, trip.buffer] = stop.values;
  byId('walking').textContent = '도보 약 ' + trip.walk + '분';
  byId('direction').textContent = stop.direction;
  buses = timedSamples(stop.samples);
  if (selectedBus && !selectedBus.live) {
    selectedBus = buses.find(bus => bus.number === selectedBus.number) || buses[2];
    scheduled = selectedBus.time;
  }
  if (!byId('list-view').hidden && byId('live').hidden) displayBuses(byId('samples'), buses);
  showResult();
}).catch(() => { /* data.js 기본값 유지 */ });

let lastMinute = opened;
setInterval(() => {
  if (now() !== lastMinute) {
    lastMinute = now();
    showResult();
    if (liveData && !document.hidden) {
      if (Date.now() - liveData.updated > 95000) showLive();
      else renderLive();
    }
  }
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  showResult();
  if (liveData && Date.now() - liveData.updated > 95000) showLive();
});
