const fs = require("fs");

function searchInsert(nums, target) {
  let lo = 0;
  let hi = nums.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (nums[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function main() {
  const lines = fs.readFileSync(0, "utf-8").split(/\r?\n/);
  const nums = lines[0].trim().split(/\s+/).filter(Boolean).map(Number);
  const target = Number(lines[1]);
  console.log(searchInsert(nums, target));
}

main();
