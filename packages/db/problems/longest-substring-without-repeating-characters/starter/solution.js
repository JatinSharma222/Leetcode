const fs = require("fs");

/**
 * @param {string} s
 * @returns {number}
 */
function lengthOfLongestSubstring(s) {
  // TODO: implement your solution
  return 0;
}

function main() {
  const input = fs.readFileSync(0, "utf-8");
  const s = input.replace(/[\r\n]+$/, "");
  console.log(lengthOfLongestSubstring(s));
}

main();
