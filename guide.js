'use strict';

const guide = document.getElementById('guide');
const guideButton = document.getElementById('guide-open');
const guideSeen = 'jeongdong-bus:guide:v1';

guideButton.onclick = () => guide.showModal();
function saveGuideSeen() {
  try {
    localStorage.setItem(guideSeen, '1');
  } catch { /* 저장이 제한된 브라우저에서도 안내를 닫을 수 있다. */ }
}
guide.addEventListener('submit', saveGuideSeen);
guide.addEventListener('cancel', saveGuideSeen);

let seen = false;
try {
  seen = localStorage.getItem(guideSeen) === '1';
} catch { /* 저장이 제한된 브라우저에서는 처음 안내를 표시한다. */ }
if (!seen) guide.showModal();
