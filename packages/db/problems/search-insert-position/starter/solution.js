const fs = require("fs");

/**
 * @param {number[]} nums
 * @param {number} target
 * @returns {number}
 */
function searchInsert(nums, target) {
  // TODO: implement your solution
  return 0;
}

function main() {
  const lines = fs.readFileSync(0, "utf-8").split(/\r?\n/);
  const nums = lines[0].trim().split(/\s+/).filter(Boolean).map(Number);
  const target = Number(lines[1]);
  console.log(searchInsert(nums, target));
}

main();
