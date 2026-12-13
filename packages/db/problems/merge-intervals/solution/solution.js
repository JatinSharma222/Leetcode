const fs = require("fs");

function merge(intervals) {
  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const [start, end] of intervals) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

function main() {
  const tokens = fs.readFileSync(0, "utf-8").split(/\s+/).filter(Boolean).map(Number);
  const n = tokens[0];
  const intervals = [];
  for (let i = 0; i < n; i++) intervals.push([tokens[1 + 2 * i], tokens[2 + 2 * i]]);
  console.log(merge(intervals).map(([start, end]) => `${start} ${end}`).join("\n"));
}

main();
