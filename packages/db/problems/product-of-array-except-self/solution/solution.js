const fs = require('fs');

function productExceptSelf() {
  const raw = fs.readFileSync(0, 'utf-8').trim();
  if (!raw) return;
  const nums = raw.split(/\s+/).map(Number);
  const n = nums.length;
  const res = new Array(n).fill(1);

  let prefix = 1;
  for (let i = 0; i < n; i++) {
    res[i] = prefix;
    prefix *= nums[i];
  }
  let suffix = 1;
  for (let i = n - 1; i >= 0; i--) {
    res[i] *= suffix;
    suffix *= nums[i];
  }
  console.log(res.join(' '));
}

productExceptSelf();
