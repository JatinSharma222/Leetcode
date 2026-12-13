Given a sorted array of distinct integers `nums` and an integer `target`, return the index of `target` if it is in the array. If it is not, return the index where it would be inserted to keep the array sorted.

Aim for an `O(log n)` solution.

**Input Format:**
- Line 1: Space-separated integers representing `nums`, sorted in ascending order with no duplicates.
- Line 2: Single integer representing `target`.

**Output Format:** Single integer: the index of `target`, or the index where it would be inserted.

**Constraints:**
- `1 <= nums.length <= 10^4`
- `-10^6 <= nums[i], target <= 10^6`
