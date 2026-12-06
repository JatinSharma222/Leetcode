import sys


def two_sum(nums: list[int], target: int) -> list[int]:
    # TODO: implement your solution
    return []


def main():
    lines = sys.stdin.read().splitlines()
    nums = list(map(int, lines[0].split()))
    target = int(lines[1])
    print(" ".join(map(str, two_sum(nums, target))))


if __name__ == "__main__":
    main()
