const fs = require("fs");

/**
 * @param {string[]} grid rows of '0' and '1'
 * @returns {number}
 */
function numIslands(grid) {
  // TODO: implement your solution
  return 0;
}

function main() {
  const tokens = fs.readFileSync(0, "utf-8").split(/\s+/).filter(Boolean);
  const rows = Number(tokens[0]);
  const grid = tokens.slice(2, 2 + rows);
  console.log(numIslands(grid));
}

main();
