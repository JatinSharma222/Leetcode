import sys

def product_except_self():
    raw = sys.stdin.read().strip()
    if not raw:
        return
    nums = list(map(int, raw.split()))
    n = len(nums)
    res = [1] * n
    
    prefix = 1
    for i in range(n):
        res[i] = prefix
        prefix *= nums[i]
        
    suffix = 1
    for i in range(n - 1, -1, -1):
        res[i] *= suffix
        suffix *= nums[i]
        
    print(" ".join(map(str, res)))

if __name__ == "__main__":
    product_except_self()
