import sys

def max_area():
    raw = sys.stdin.read().strip()
    if not raw:
        print(0)
        return
    h = list(map(int, raw.split()))
    left, right = 0, len(h) - 1
    best = 0
    while left < right:
        area = min(h[left], h[right]) * (right - left)
        if area > best:
            best = area
        if h[left] < h[right]:
            left += 1
        else:
            right -= 1
    print(best)

if __name__ == "__main__":
    max_area()
