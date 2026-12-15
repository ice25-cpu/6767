'use strict';

// 시연 지도는 이미지와 경로에 같은 좌표계를 쓴다. 남쪽이 위이며 location.js와 같은 좌표계를 쓴다.
const canvas = document.getElementById('map');
const world = document.getElementById('world');
const viewport = document.querySelector('.map-ui');
const rotate = document.getElementById('rotate');
const zoomIn = document.getElementById('zoom-in');
const zoomOut = document.getElementById('zoom-out');
const fit = document.getElementById('fit-route');

function anchor(parent, x, y, className, text) {
  const node = document.createElement('span');
  node.className = 'anchor ' + className;
  node.style.left = x + 'px';
  node.style.top = y + 'px';
  node.textContent = text;
  document.getElementById(parent).append(node);
  return node;
}

// 지명과 주요 시설은 회전하거나 확대해도 읽을 수 있게 지도와 분리한다.
const landmarks = [
  [178, 441, '운동장', 'field-name'], [359, 96, '율하시티프라디움', 'place'],
  [349, 42, '반야월로', 'road'], [-124, -5, '반야월로', 'road'],
  [320, 282, '용계로1길', 'street'], [-89, 90, '용계로', 'street'],
  [-122, 223, '용계동', 'district'], [72, 225, '용계동', 'small-district'],
  [38, 385, '은혜성결교회', 'place'], [445, -58, '율하역 엘크루', 'place'],
  [144, -143, '새반야월유치원', 'place'], [-5, -258, '안일초등학교', 'place'],
  [459, 128, 'LG물류센터', 'place'], [368, -118, '안심로', 'street'],
  [-170, 14, '범안로', 'street'], [68, 119, '산책로', 'park-name'],
  [25, 75, '대영상사', 'fine'], [287, 224, '삼보빌라', 'fine'],
  [285, 263, '정동빌라', 'fine'], [157, -27, '성은교회', 'fine'],
  [272, -54, '용계삼진타운', 'fine'],
  [27, 170, '빅팜', 'fine'], [212, 387, '체육관', 'fine'],
  [35, 45, '정동고등학교앞', 'opposite'], [362, 442, '동부식물원', 'park-name'],
  [255, 139, '104', 'number'], [278, 67, '103', 'number'],
  [362, 70, '102', 'number'], [338, 155, '105', 'number']
];
for (const [x, y, text, type] of landmarks) anchor('labels', x, y, type, text);

const signal = anchor('details', 138, 26, 'signal', '');
signal.innerHTML = '<i></i><i></i><i></i>';
for (const [x, y, angle] of [[209, 277, 10], [224, 198, -28], [185, 134, -71], [165, 80, 7], [75, 8, -84]]) {
  const arrow = anchor('details', x, y, 'direction', '');
  arrow.style.setProperty('--direction', angle + 'deg');
}

let zoom = 1;
// 최초에는 학교와 정류장 중심점을 이은 방향이 화면에서 위를 향한다.
const routeBearing = 180 + Math.atan2(203, 314 - 5.55) * 180 / Math.PI;
let rotation = routeBearing;
let followingHeading = false;
const routePath = document.getElementById('line');
const routeLength = routePath.getTotalLength();
const routePoints = Array.from({ length: Math.ceil(routeLength / 4) + 1 }, (_, i) => {
  const distance = Math.min(routeLength, i * 4);
  const pt = routePath.getPointAtLength(distance);
  return { x: pt.x, y: pt.y, distance };
});
let moveX = 0;
let moveY = 0;
let mapOrigin = { x: 0, y: 0 };
let previousScale = 1;
const mobileMap = window.matchMedia('(max-width: 780px)');
const sheetToggle = document.getElementById('sheet-toggle');
const sheetContent = document.getElementById('sheet-content');
const mainPanel = canvas.parentElement;

function setPanelCollapsed(collapsed) {
  mainPanel.classList.toggle('panel-collapsed', collapsed);
  sheetToggle.setAttribute('aria-expanded', String(!collapsed));
  sheetToggle.setAttribute('aria-label', collapsed ? '버스 패널 열기' : '버스 패널 접기');
  if (collapsed && sheetContent.contains(document.activeElement)) sheetToggle.focus({ preventScroll: true });
  sheetContent.inert = collapsed;
}

let sheetGesture = null;
let swipedSheet = false;
sheetToggle.onpointerdown = event => {
  if (!mobileMap.matches || !event.isPrimary || event.button !== 0) return;
  swipedSheet = false;
  sheetGesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  sheetToggle.setPointerCapture(event.pointerId);
};
sheetToggle.onpointerup = event => {
  if (sheetGesture?.id !== event.pointerId) return;
  const dx = event.clientX - sheetGesture.x;
  const dy = event.clientY - sheetGesture.y;
  sheetGesture = null;
  if (Math.abs(dy) < 20 || Math.abs(dy) < Math.abs(dx)) return;
  swipedSheet = true;
  setPanelCollapsed(dy > 0);
};
sheetToggle.onlostpointercapture = () => { sheetGesture = null; };
sheetToggle.onclick = event => {
  if (swipedSheet && event.detail) {
    swipedSheet = false;
    return;
  }
  setPanelCollapsed(!mainPanel.classList.contains('panel-collapsed'));
};
mobileMap.addEventListener('change', event => {
  if (!event.matches) setPanelCollapsed(false);
});

function drawMap(pinch) {
  const rect = viewport.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;
  if (!width || !height) return;
  const compact = height < 255;
  const mobile = mobileMap.matches;
  const radians = rotation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  // 지도 원본은 남쪽이 위이므로 180도를 빼서 회전한다.
  const points = [routePoints[0], routePoints.at(-1), ...routePoints.filter((_, i) => i % 5 === 0)];
  const xs = points.map(pt => -cos * pt.x + sin * pt.y);
  const ys = points.map(pt => -sin * pt.x - cos * pt.y);
  const left = Math.min(...xs), right = Math.max(...xs);
  const top = Math.min(...ys), bottom = Math.max(...ys);
  const marginX = mobile ? 159 : 194;
  const marginY = height < 190 ? 100 : compact ? 121 : 146;
  const scale = Math.min(2.05, Math.max(90, width - marginX) / Math.max(90, right-left),
    Math.max(65, height - marginY) / Math.max(65, bottom-top)) * zoom;
  const bounds = canvas.getBoundingClientRect();
  const baseX = rect.left - bounds.left + width / 2 - (left + right) / 2 * scale - (mobile ? 7 : 0);
  const baseY = rect.top - bounds.top + (height - 8) / 2 - (top + bottom) / 2 * scale;
  if (pinch) {
    const anchorX = pinch.previous.x - bounds.left;
    const anchorY = pinch.previous.y - bounds.top;
    const ratio = scale / previousScale;
    const dx = mapOrigin.x - anchorX;
    const dy = mapOrigin.y - anchorY;
    const turnCos = Math.cos(pinch.turn);
    const turnSin = Math.sin(pinch.turn);
    // 두 손가락의 중심에 있던 지도 지점을 같은 위치에 유지한다.
    moveX = pinch.current.x - bounds.left + (dx * turnCos - dy * turnSin) * ratio - baseX;
    moveY = pinch.current.y - bounds.top + (dx * turnSin + dy * turnCos) * ratio - baseY;
  }
  const limit = Math.max(width, height) * zoom;
  moveX = Math.max(-limit, Math.min(limit, moveX));
  moveY = Math.max(-limit, Math.min(limit, moveY));
  const x = baseX + moveX;
  const y = baseY + moveY;
  mapOrigin = { x, y };
  previousScale = scale;
  const angle = rotation - 180;
  world.style.transform = 'translate(' + x + 'px,' + y + 'px) rotate(' + angle + 'deg) scale(' + scale + ')';
  world.style.setProperty('--upright', -angle + 'deg');
  world.style.setProperty('--inverse', 1 / scale);
  world.classList.toggle('close', scale > 1.45);
  world.classList.toggle('far', scale < 1);
  world.classList.toggle('tiny', scale < 0.67);
  world.classList.toggle('compact', compact);
  viewport.classList.toggle('compact', compact);
  world.classList.toggle('north', ys[0] < ys[1]);
  rotate.style.setProperty('--bearing', rotation + 'deg');
  rotate.setAttribute('aria-pressed', String(followingHeading));
  zoomIn.disabled = zoom >= 2.5;
  zoomOut.disabled = zoom <= 0.75;
}

function fitRoute() {
  zoom = 1;
  moveX = moveY = 0;
  drawMap();
}
fit.onclick = fitRoute;
function setOrientation(bearing, following = false) {
  const delta = ((bearing - rotation + 540) % 360) - 180;
  rotation = (rotation + delta + 360) % 360;
  followingHeading = following;
  drawMap();
}
zoomIn.onclick = () => { zoom = Math.min(2.5, zoom + 0.25); drawMap(); };
zoomOut.onclick = () => { zoom = Math.max(0.75, zoom - 0.25); drawMap(); };

const pointers = new Map();
let tapStart = null;
let twistStart = 0;
let twisting = false;

function fingerPair() {
  const [a, b] = pointers.values();
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    spread: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    angle: Math.atan2(b.y - a.y, b.x - a.x)
  };
}

canvas.onpointerdown = event => {
  if (event.button !== 0 || pointers.size >= 2) return;
  const point = { x: event.clientX, y: event.clientY };
  tapStart = pointers.size ? null : point;
  pointers.set(event.pointerId, point);
  canvas.setPointerCapture(event.pointerId);
  if (pointers.size === 2) {
    twistStart = fingerPair().angle;
    twisting = false;
  }
};
canvas.onpointermove = event => {
  const previous = pointers.get(event.pointerId);
  if (!previous) return;
  const point = { x: event.clientX, y: event.clientY };
  if (tapStart && Math.hypot(point.x - tapStart.x, point.y - tapStart.y) > 7) tapStart = null;
  const before = pointers.size === 2 ? fingerPair() : null;
  pointers.set(event.pointerId, point);
  if (before) {
    const after = fingerPair();
    zoom = Math.min(2.5, Math.max(.75, zoom * after.spread / before.spread));
    const change = after.angle - (twisting ? before.angle : twistStart);
    const angle = Math.atan2(Math.sin(change), Math.cos(change));
    let turn = 0;
    if (twisting || Math.abs(angle) >= Math.PI / 24) {
      if (!twisting) canvas.dispatchEvent(new Event('manualrotation'));
      twisting = true;
      turn = angle;
      rotation = (rotation + turn * 180 / Math.PI + 360) % 360;
    }
    drawMap({ previous: before, current: after, turn });
  } else if (!tapStart) {
    moveX += point.x - previous.x;
    moveY += point.y - previous.y;
    drawMap();
  }
};
canvas.onpointerup = event => {
  if (!pointers.delete(event.pointerId)) return;
  if (tapStart && mobileMap.matches) setPanelCollapsed(true);
  tapStart = null;
};
function cancelPointer(event) {
  if (pointers.delete(event.pointerId)) tapStart = null;
}
canvas.onpointercancel = cancelPointer;
canvas.onlostpointercapture = cancelPointer;
new ResizeObserver(() => drawMap()).observe(viewport);
