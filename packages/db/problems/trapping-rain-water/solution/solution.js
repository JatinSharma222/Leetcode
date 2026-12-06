const fs = require('fs');

function trap() {
  const raw = fs.readFileSync(0, 'utf-8').trim();
  if (!raw) { console.log(0); return; }
  const h = raw.split(/\s+/).map(Number);
  let left = 0, right = h.length - 1;
  let leftMax = 0, rightMax = 0, ans = 0;

  while (left < right) {
    if (h[left] < h[right]) {
      if (h[left] >= leftMax) leftMax = h[left];
      else ans += leftMax - h[left];
      left++;
    } else {
      if (h[right] >= rightMax) rightMax = h[right];
      else ans += rightMax - h[right];
      right--;
    }
  }
  console.log(ans);
}

trap();
