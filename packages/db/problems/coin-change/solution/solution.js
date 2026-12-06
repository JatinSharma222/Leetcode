const fs = require('fs');

function coinChange() {
  const lines = fs.readFileSync(0, 'utf-8').trim().split('\n');
  if (!lines[0]) return;
  const coins = lines[0].trim().split(/\s+/).map(Number);
  const amount = Number(lines[1]);

  const dp = new Array(amount + 1).fill(Infinity);
  dp[0] = 0;
  for (const c of coins) {
    for (let x = c; x <= amount; x++) {
      dp[x] = Math.min(dp[x], dp[x - c] + 1);
    }
  }
  console.log(dp[amount] === Infinity ? -1 : dp[amount]);
}

coinChange();
