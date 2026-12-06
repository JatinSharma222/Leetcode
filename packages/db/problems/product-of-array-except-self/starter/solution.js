const fs = require("fs");

/**
 * @param {number[]} nums
 * @returns {number[]}
 */
function productExceptSelf(nums) {
  // TODO: implement your solution
  return [];
}

function main() {
  const input = fs.readFileSync(0, "utf-8");
  const nums = input.trim().split(/\s+/).filter(Boolean).map(Number);
  console.log(productExceptSelf(nums).join(" "));
}

main();
