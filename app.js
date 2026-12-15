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
const buses = sampleBuses.map(bus => ({ ...bus, time: opened + bus.after }));
// 첫 시연은 와이어프레임의 '5분 더' 상태. 새 시각을 고르면 '지금 정리'부터 시작한다.
let selectedBus = buses[2];
let scheduled = selectedBus.time;
let extra = 5;

function showResult() {
  const current = now();
  const empty = scheduled === null;
  byId('now').textContent = clock(current);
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
  byId('estimate').textContent = '예상 도착 ' + clock(result.arrival) + '  ·  버스 ' + clock(scheduled);
  byId('finish').textContent = clock(result.finish);
  byId('leave').textContent = clock(result.leave);
  byId('overdue').hidden = current <= result.finish;
}

function displaySamples() {
  byId('samples').replaceChildren();
  for (const bus of buses) {
    const row = document.createElement('button');
    const selected = selectedBus === bus;
    row.setAttribute('aria-pressed', String(selected));
    row.innerHTML = '<svg><use href="#bus"/></svg><b>' + bus.number + '번</b>' +
      '<time>' + clock(bus.time) + '</time><svg><use href="#' + (selected ? 'check' : 'next') + '"/></svg>';
    row.onclick = () => choose(bus.time, bus);
    byId('samples').append(row);
  }
}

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
  if (name === 'list') displaySamples();
  showResult();
}

function choose(time, bus = null) {
  selectedBus = bus;
  scheduled = time;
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
let lastMinute = opened;
setInterval(() => {
  if (now() !== lastMinute) {
    lastMinute = now();
    showResult();
  }
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) showResult();
});
