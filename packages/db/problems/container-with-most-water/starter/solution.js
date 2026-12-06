const fs = require("fs");

/**
 * @param {number[]} height
 * @returns {number}
 */
function maxArea(height) {
  // TODO: implement your solution
  return 0;
}

function main() {
  const input = fs.readFileSync(0, "utf-8");
  const height = input.trim().split(/\s+/).filter(Boolean).map(Number);
  console.log(maxArea(height));
}

main();
