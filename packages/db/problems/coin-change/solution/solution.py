import sys

def coin_change():
    lines = sys.stdin.read().splitlines()
    if not lines:
        print(-1)
        return
    coins = list(map(int, lines[0].split()))
    amount = int(lines[1])
    
    dp = [float('inf')] * (amount + 1)
    dp[0] = 0
    
    for c in coins:
        for x in range(c, amount + 1):
            dp[x] = min(dp[x], dp[x - c] + 1)
            
    print(dp[amount] if dp[amount] != float('inf') else -1)

if __name__ == "__main__":
    coin_change()
