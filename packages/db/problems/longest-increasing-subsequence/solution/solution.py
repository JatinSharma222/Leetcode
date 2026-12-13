import sys
from bisect import bisect_left


def length_of_lis(nums: list[int]) -> int:
    tails = []
    for x in nums:
        i = bisect_left(tails, x)
        if i == len(tails):
            tails.append(x)
        else:
            tails[i] = x
    return len(tails)


def main():
    nums = list(map(int, sys.stdin.read().split()))
    print(length_of_lis(nums))


if __name__ == "__main__":
    main()
