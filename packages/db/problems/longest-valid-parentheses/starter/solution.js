const fs = require("fs");

/**
 * @param {string} s
 * @returns {number}
 */
function longestValidParentheses(s) {
  // TODO: implement your solution
  return 0;
}

function main() {
  const input = fs.readFileSync(0, "utf-8");
  const s = input.trim();
  console.log(longestValidParentheses(s));
}

main();
