import sys

def max_profit():
    raw = sys.stdin.read().strip()
    if not raw:
        print(0)
        return
    prices = list(map(int, raw.split()))
    min_price = float('inf')
    max_p = 0
    for p in prices:
        if p < min_price:
            min_price = p
        elif p - min_price > max_p:
            max_p = p - min_price
    print(max_p)

if __name__ == "__main__":
    max_profit()
