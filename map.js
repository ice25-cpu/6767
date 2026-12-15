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
let rotation = 180;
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

function drawMap() {
  const rect = viewport.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;
  if (!width || !height) return;
  const compact = height < 255;
  const mobile = window.matchMedia('(max-width: 780px)').matches;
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
  const x = rect.left + width / 2 - (left + right) / 2 * scale + moveX - (mobile ? 7 : 0);
  const y = rect.top + (height - 8) / 2 - (top + bottom) / 2 * scale + moveY;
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

let drag = null;
canvas.onpointerdown = event => {
  if (!event.isPrimary || event.button !== 0) return;
  drag = { x: event.clientX - moveX, y: event.clientY - moveY };
  canvas.setPointerCapture(event.pointerId);
};
canvas.onpointermove = event => {
  if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
  const limit = Math.min(viewport.clientHeight, viewport.clientWidth) * 0.45 * zoom;
  moveX = Math.max(-limit, Math.min(limit, event.clientX - drag.x));
  moveY = Math.max(-limit, Math.min(limit, event.clientY - drag.y));
  drawMap();
};
canvas.onlostpointercapture = () => { drag = null; };
new ResizeObserver(fitRoute).observe(viewport);
