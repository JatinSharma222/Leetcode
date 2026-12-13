Given two sorted arrays `nums1` and `nums2`, return the median of all their elements combined.

The median is the middle value of the combined sorted list, or the average of the two middle values when the total count is even. The overall run time should be `O(log(m + n))`.

Answers within `10^-6` of the expected value are accepted, so `2.5`, `2.50000` and `2.500001` are all correct.

**Input Format:**
- Line 1: Space-separated integers representing `nums1`, sorted in ascending order.
- Line 2: Space-separated integers representing `nums2`, sorted in ascending order.

**Output Format:** The median as a decimal number.

**Constraints:**
- `1 <= nums1.length, nums2.length <= 5000`
- `-10^6 <= nums1[i], nums2[i] <= 10^6`
