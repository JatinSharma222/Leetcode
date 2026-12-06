import sys


def coin_change(coins: list[int], amount: int) -> int:
    # TODO: implement your solution
    return 0


def main():
    lines = sys.stdin.read().splitlines()
    coins = list(map(int, lines[0].split()))
    amount = int(lines[1])
    print(coin_change(coins, amount))


if __name__ == "__main__":
    main()
