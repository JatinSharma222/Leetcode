Given a list of intervals where `intervals[i] = [start, end]`, merge all overlapping intervals and return the intervals that cover exactly the same ranges, sorted by start.

Intervals that only touch, such as `[1, 4]` and `[4, 5]`, also overlap.

**Input Format:**
- Line 1: Integer `n`, the number of intervals.
- Next `n` lines: two integers `start end` (in any order of intervals).

**Output Format:** The merged intervals sorted by start, one per line as `start end`.

**Constraints:**
- `1 <= n <= 10^4`
- `0 <= start <= end <= 10^6`
