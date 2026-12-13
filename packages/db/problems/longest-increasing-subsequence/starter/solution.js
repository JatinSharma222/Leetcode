const fs = require("fs");

/**
 * @param {number[]} nums
 * @returns {number}
 */
function lengthOfLIS(nums) {
  // TODO: implement your solution
  return 0;
}

function main() {
  const nums = fs.readFileSync(0, "utf-8").split(/\s+/).filter(Boolean).map(Number);
  console.log(lengthOfLIS(nums));
}

main();
