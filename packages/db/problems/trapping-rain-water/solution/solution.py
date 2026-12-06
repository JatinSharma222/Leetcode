import sys

def trap():
    raw = sys.stdin.read().strip()
    if not raw:
        print(0)
        return
    h = list(map(int, raw.split()))
    left, right = 0, len(h) - 1
    left_max = right_max = 0
    ans = 0
    
    while left < right:
        if h[left] < h[right]:
            if h[left] >= left_max:
                left_max = h[left]
            else:
                ans += left_max - h[left]
            left += 1
        else:
            if h[right] >= right_max:
                right_max = h[right]
            else:
                ans += right_max - h[right]
            right -= 1
            
    print(ans)

if __name__ == "__main__":
    trap()
