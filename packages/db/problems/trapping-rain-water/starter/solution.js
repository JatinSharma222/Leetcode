const fs = require("fs");

/**
 * @param {number[]} height
 * @returns {number}
 */
function trap(height) {
  // TODO: implement your solution
  return 0;
}

function main() {
  const input = fs.readFileSync(0, "utf-8");
  const height = input.trim().split(/\s+/).filter(Boolean).map(Number);
  console.log(trap(height));
}

main();
