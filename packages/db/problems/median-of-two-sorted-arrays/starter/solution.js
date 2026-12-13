const fs = require("fs");

/**
 * @param {number[]} nums1
 * @param {number[]} nums2
 * @returns {number}
 */
function findMedianSortedArrays(nums1, nums2) {
  // TODO: implement your solution
  return 0;
}

function main() {
  const lines = fs.readFileSync(0, "utf-8").split(/\r?\n/);
  const parse = (line) => (line ?? "").trim().split(/\s+/).filter(Boolean).map(Number);
  console.log(findMedianSortedArrays(parse(lines[0]), parse(lines[1])).toFixed(5));
}

main();
