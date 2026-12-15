'use strict';

const locate = document.getElementById('locate');
const positionMarker = document.getElementById('position');
const accuracyCircle = document.getElementById('accuracy');
const remainingPath = document.getElementById('remaining');
const locationStatus = document.getElementById('location-status');
// 지도 원본을 그린 것과 동일한 위경도 변환이다. 정류장은 35.87360367, 128.69502995 부근.
const mapPoint = ({ latitude, longitude }) => ({
  x: (503 - (longitude - 128.69) * 100000) * .904,
  y: ((latitude - 35.87) * 100000 - 355) * 1.11
});

let watchId = null;
let lastFix = 0;
let gpsTimer = 0;
let routeDistance = null;
let headingMode = false;
let compassBound = false;
let lastHeading = null;
let lastCompass = 0;
let orientationTimer = 0;

function locationMessage(message) {
  locationStatus.textContent = message;
  locationStatus.hidden = !message;
}

function nearestPoint(point) {
  let nearest;
  let best = Infinity;
  for (let i = 1; i < routePoints.length; i++) {
    const a = routePoints[i - 1];
    const b = routePoints[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)));
    const x = a.x + dx * t;
    const y = a.y + dy * t;
    const offset = Math.hypot(point.x - x, point.y - y);
    if (offset < best) {
      best = offset;
      nearest = { x, y, offset, distance: a.distance + (b.distance - a.distance) * t };
    }
  }
  return nearest;
}

// 8분 총 추정값에서 횡단 대기 몫을 분리해 이미 건넌 경우에는 빼 준다.
function walkingPlan() {
  if (routeDistance === null) return { walk: trip.walk, pack: trip.pack };
  const remaining = routeLength - routeDistance;
  if (remaining <= 5) return { walk: 0, pack: 0 };
  const signalWait = Math.min(2.5, trip.walk / 3);
  const crossingRemaining = Math.min(1, Math.max(0, (remaining - 139) / 22));
  return {
    walk: Math.ceil((trip.walk - signalWait) * remaining / routeLength + signalWait * crossingRemaining),
    pack: routeDistance >= 22 ? 0 : trip.pack
  };
}

function setRouteProgress(distance) {
  routeDistance = distance;
  world.classList.toggle('world-tracking', distance !== null);
  // SVG 요소는 hidden 속성을 직접 설정한다.
  remainingPath.toggleAttribute('hidden', distance === null);
  if (distance !== null) {
    const start = routePath.getPointAtLength(distance);
    const rest = routePoints.filter(pt => pt.distance > distance);
    remainingPath.setAttribute('d', 'M' + start.x + ' ' + start.y + rest.map(pt => 'L' + pt.x + ' ' + pt.y).join(''));
  }
  document.dispatchEvent(new Event('walkingchange'));
}

function clearPosition() {
  positionMarker.hidden = true;
  accuracyCircle.hidden = true;
  setRouteProgress(null);
}

function updateFix({ coords, timestamp }) {
  if (watchId === null || Date.now() - timestamp > 30000) return;
  lastFix = timestamp;
  const pt = mapPoint(coords);
  const withinMap = pt.x > -360 && pt.x < 575 && pt.y > -180 && pt.y < 575;
  if (!withinMap) {
    clearPosition();
    locationMessage('정동고 주변으로 오면 위치가 표시돼요');
    return;
  }
  const near = nearestPoint(pt);
  const accurate = coords.accuracy <= 30;
  const nearRoute = accurate && near.offset <= Math.min(22, Math.max(8, coords.accuracy + 3));
  let marker = pt;
  let distance = null;
  if (nearRoute) {
    // 같은 구간의 작은 흔들림만 줄인다. 멀리 이동한 값과 되돌아간 값은 그대로 반영한다.
    distance = routeDistance !== null && Math.abs(near.distance - routeDistance) < 18
      ? routeDistance * .3 + near.distance * .7 : near.distance;
    marker = routePath.getPointAtLength(distance);
  }
  for (const [element, center] of [[positionMarker, marker], [accuracyCircle, pt]]) {
    element.hidden = false;
    element.style.left = center.x + 'px';
    element.style.top = center.y + 'px';
  }
  const diameter = Math.max(10, Math.min(100, coords.accuracy * 2));
  accuracyCircle.style.width = accuracyCircle.style.height = diameter + 'px';
  setRouteProgress(distance);
  const accuracy = Math.round(coords.accuracy) + 'm';
  locationMessage(!accurate ? '위치 오차 약 ' + accuracy : (nearRoute ? '내 위치 · 오차 약 ' : '경로 밖 · 오차 약 ') + accuracy);
  if (Date.now() - lastCompass > 3000 && Number.isFinite(coords.heading) && coords.speed > .9) {
    acceptBearing(coords.heading);
  }
}

function stopGPS(message = '') {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  clearInterval(gpsTimer);
  locate.setAttribute('aria-pressed', 'false');
  locate.setAttribute('aria-label', '내 위치 켜기');
  locate.title = '내 위치 켜기';
  clearPosition();
  locationMessage(message);
}

locate.onclick = () => {
  if (watchId !== null) return stopGPS();
  if (!window.isSecureContext || !navigator.geolocation) return locationMessage('이 환경에서 위치를 사용할 수 없어요');
  locate.setAttribute('aria-pressed', 'true');
  locate.setAttribute('aria-label', '내 위치 끄기');
  locate.title = '내 위치 끄기';
  lastFix = 0;
  locationMessage('내 위치 찾는 중…');
  watchId = navigator.geolocation.watchPosition(updateFix, error => {
    if (error.code === 1) stopGPS('브라우저 설정에서 위치를 허용해 주세요');
    else if (!lastFix || Date.now() - lastFix > 35000) {
      clearPosition();
      locationMessage('위치 신호를 기다리는 중이에요');
    }
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
  gpsTimer = setInterval(() => {
    if (lastFix && Date.now() - lastFix > 35000) {
      lastFix = 0;
      clearPosition();
      locationMessage('위치 신호를 기다리는 중이에요');
    }
  }, 5000);
};

function acceptBearing(bearing) {
  if (!headingMode) return;
  const target = (360 - bearing + 360) % 360;
  if (lastHeading === null) lastHeading = target;
  const change = (target - lastHeading + 540) % 360 - 180;
  if (Math.abs(change) < 2 && followingHeading) return;
  lastHeading = (lastHeading + change * .28 + 360) % 360;
  clearTimeout(orientationTimer);
  setOrientation(lastHeading, true);
  rotate.title = '방향 따라가는 중 · 눌러서 끄기';
  rotate.setAttribute('aria-label', rotate.title);
}

function receiveOrientation(event) {
  if (!headingMode || (Number.isFinite(event.webkitCompassAccuracy) && event.webkitCompassAccuracy < 0)) return;
  const compass = event.webkitCompassHeading ?? (event.absolute && Number.isFinite(event.alpha) ? 360 - event.alpha : null);
  if (!Number.isFinite(compass)) return;
  lastCompass = Date.now();
  acceptBearing(compass + (screen.orientation?.angle || 0));
}

function stopFollowingHeading() {
  headingMode = false;
  followingHeading = false;
  lastHeading = null;
  clearTimeout(orientationTimer);
}

canvas.addEventListener('manualrotation', () => {
  stopFollowingHeading();
  rotate.title = '지도 방향 맞추기';
  rotate.setAttribute('aria-label', rotate.title);
});

function useFixedOrientation(angle) {
  stopFollowingHeading();
  setOrientation(angle);
  rotate.title = angle === 0 ? '정류장을 위로 보기' : '북쪽을 위로 보기';
  rotate.setAttribute('aria-label', rotate.title);
}

rotate.onclick = async () => {
  if (headingMode || rotation === 0) return useFixedOrientation(followingHeading ? 0 : routeBearing);
  const orientation = window.DeviceOrientationEvent;
  if (!orientation) return useFixedOrientation(0);
  if (typeof orientation.requestPermission === 'function') {
    try {
      if (await orientation.requestPermission() !== 'granted') return useFixedOrientation(0);
    } catch {
      return useFixedOrientation(0);
    }
  }
  headingMode = true;
  rotate.title = '휴대폰 방향 확인 중';
  rotate.setAttribute('aria-label', rotate.title);
  if (!compassBound) {
    window.addEventListener('deviceorientationabsolute', receiveOrientation);
    window.addEventListener('deviceorientation', receiveOrientation);
    compassBound = true;
  }
  orientationTimer = setTimeout(() => useFixedOrientation(0), 2500);
};
