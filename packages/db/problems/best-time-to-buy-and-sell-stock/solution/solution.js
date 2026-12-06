const fs = require('fs');

function maxProfit() {
  const raw = fs.readFileSync(0, 'utf-8').trim();
  if (!raw) { console.log(0); return; }
  const prices = raw.split(/\s+/).map(Number);
  let minPrice = Infinity;
  let maxP = 0;
  for (const p of prices) {
    if (p < minPrice) minPrice = p;
    else if (p - minPrice > maxP) maxP = p - minPrice;
  }
  console.log(maxP);
}

maxProfit();
