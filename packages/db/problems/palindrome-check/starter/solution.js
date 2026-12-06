const fs = require("fs");

/**
 * @param {string} s
 * @returns {boolean}
 */
function isPalindrome(s) {
  // TODO: implement your solution
  return false;
}

function main() {
  const input = fs.readFileSync(0, "utf-8");
  const s = input.trim();
  console.log(isPalindrome(s) ? "true" : "false");
}

main();
