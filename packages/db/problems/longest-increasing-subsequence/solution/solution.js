const fs = require("fs");

function lengthOfLIS(nums) {
  const tails = [];
  for (const x of nums) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tails[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    tails[lo] = x;
  }
  return tails.length;
}

function main() {
  const nums = fs.readFileSync(0, "utf-8").split(/\s+/).filter(Boolean).map(Number);
  console.log(lengthOfLIS(nums));
}

main();
