const fs = require("fs");

function findMedianSortedArrays(nums1, nums2) {
  const [a, b] = nums1.length <= nums2.length ? [nums1, nums2] : [nums2, nums1];
  const m = a.length;
  const n = b.length;
  const half = (m + n + 1) >> 1;
  let lo = 0;
  let hi = m;
  for (;;) {
    const i = (lo + hi) >> 1;
    const j = half - i;
    const aLeft = i > 0 ? a[i - 1] : -Infinity;
    const aRight = i < m ? a[i] : Infinity;
    const bLeft = j > 0 ? b[j - 1] : -Infinity;
    const bRight = j < n ? b[j] : Infinity;
    if (aLeft <= bRight && bLeft <= aRight) {
      const left = Math.max(aLeft, bLeft);
      return (m + n) % 2 ? left : (left + Math.min(aRight, bRight)) / 2;
    }
    if (aLeft > bRight) hi = i - 1;
    else lo = i + 1;
  }
}

function main() {
  const lines = fs.readFileSync(0, "utf-8").split(/\r?\n/);
  const parse = (line) => (line ?? "").trim().split(/\s+/).filter(Boolean).map(Number);
  console.log(findMedianSortedArrays(parse(lines[0]), parse(lines[1])).toFixed(5));
}

main();
