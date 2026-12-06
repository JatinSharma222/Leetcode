const fs = require("fs");

/**
 * @param {number[]} nums
 * @param {number} target
 * @returns {number[]}
 */
function twoSum(nums, target) {
  // TODO: implement your solution
  return [];
}

function main() {
  const input = fs.readFileSync(0, "utf-8");
  const lines = input.split(/\r?\n/);
  const nums = lines[0].trim().split(/\s+/).filter(Boolean).map(Number);
  const target = Number(lines[1]);
  console.log(twoSum(nums, target).join(" "));
}

main();
