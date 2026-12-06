const fs = require('fs');

function twoSum() {
  const input = fs.readFileSync(0, 'utf-8').trim().split('\n');
  if (!input[0]) return;
  const nums = input[0].trim().split(/\s+/).map(Number);
  const target = Number(input[1]);
  
  const map = new Map();
  for (let i = 0; i < nums.length; i++) {
    const diff = target - nums[i];
    if (map.has(diff)) {
      console.log(`${map.get(diff)} ${i}`);
      return;
    }
    map.set(nums[i], i);
  }
}

twoSum();
