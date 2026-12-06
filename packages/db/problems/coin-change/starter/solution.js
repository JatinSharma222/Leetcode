const fs = require("fs");

/**
 * @param {number[]} coins
 * @param {number} amount
 * @returns {number}
 */
function coinChange(coins, amount) {
  // TODO: implement your solution
  return 0;
}

function main() {
  const input = fs.readFileSync(0, "utf-8");
  const lines = input.split(/\r?\n/);
  const coins = lines[0].trim().split(/\s+/).filter(Boolean).map(Number);
  const amount = Number(lines[1]);
  console.log(coinChange(coins, amount));
}

main();
