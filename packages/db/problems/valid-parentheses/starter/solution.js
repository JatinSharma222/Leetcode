const fs = require("fs");

/**
 * @param {string} s
 * @returns {boolean}
 */
function isValid(s) {
  // TODO: implement your solution
  return false;
}

function main() {
  const input = fs.readFileSync(0, "utf-8");
  const s = input.trim();
  console.log(isValid(s) ? "true" : "false");
}

main();
