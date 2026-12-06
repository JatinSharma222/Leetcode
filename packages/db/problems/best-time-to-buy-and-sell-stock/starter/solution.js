const fs = require("fs");

/**
 * @param {number[]} prices
 * @returns {number}
 */
function maxProfit(prices) {
  // TODO: implement your solution
  return 0;
}

function main() {
  const input = fs.readFileSync(0, "utf-8");
  const prices = input.trim().split(/\s+/).filter(Boolean).map(Number);
  console.log(maxProfit(prices));
}

main();
