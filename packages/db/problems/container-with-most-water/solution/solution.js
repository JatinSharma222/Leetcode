const fs = require('fs');

function maxArea() {
  const raw = fs.readFileSync(0, 'utf-8').trim();
  if (!raw) { console.log(0); return; }
  const h = raw.split(/\s+/).map(Number);
  let left = 0, right = h.length - 1, best = 0;
  while (left < right) {
    const area = Math.min(h[left], h[right]) * (right - left);
    if (area > best) best = area;
    if (h[left] < h[right]) left++;
    else right--;
  }
  console.log(best);
}

maxArea();
