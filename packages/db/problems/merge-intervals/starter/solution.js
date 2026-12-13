const fs = require("fs");

/**
 * @param {number[][]} intervals
 * @returns {number[][]}
 */
function merge(intervals) {
  // TODO: implement your solution
  return [];
}

function main() {
  const tokens = fs.readFileSync(0, "utf-8").split(/\s+/).filter(Boolean).map(Number);
  const n = tokens[0];
  const intervals = [];
  for (let i = 0; i < n; i++) intervals.push([tokens[1 + 2 * i], tokens[2 + 2 * i]]);
  console.log(merge(intervals).map(([start, end]) => `${start} ${end}`).join("\n"));
}

main();
