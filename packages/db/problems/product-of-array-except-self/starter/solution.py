import sys


def product_except_self(nums: list[int]) -> list[int]:
    # TODO: implement your solution
    return []


def main():
    nums = list(map(int, sys.stdin.read().split()))
    print(" ".join(map(str, product_except_self(nums))))


if __name__ == "__main__":
    main()
