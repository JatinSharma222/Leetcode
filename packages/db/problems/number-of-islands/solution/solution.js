const fs = require("fs");

function numIslands(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  const seen = new Uint8Array(rows * cols);
  const queue = new Int32Array(rows * cols);
  let count = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== "1" || seen[r * cols + c]) continue;
      count++;
      let head = 0;
      let tail = 0;
      seen[r * cols + c] = 1;
      queue[tail++] = r * cols + c;
      while (head < tail) {
        const cell = queue[head++];
        const y = Math.floor(cell / cols);
        const x = cell % cols;
        for (const [ny, nx] of [[y + 1, x], [y - 1, x], [y, x + 1], [y, x - 1]]) {
          if (ny < 0 || ny >= rows || nx < 0 || nx >= cols) continue;
          const next = ny * cols + nx;
          if (grid[ny][nx] === "1" && !seen[next]) {
            seen[next] = 1;
            queue[tail++] = next;
          }
        }
      }
    }
  }
  return count;
}

function main() {
  const tokens = fs.readFileSync(0, "utf-8").split(/\s+/).filter(Boolean);
  const rows = Number(tokens[0]);
  const grid = tokens.slice(2, 2 + rows);
  console.log(numIslands(grid));
}

main();
