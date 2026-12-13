import sys


def search_insert(nums: list[int], target: int) -> int:
    # TODO: implement your solution
    return 0


def main():
    lines = sys.stdin.read().splitlines()
    nums = list(map(int, lines[0].split()))
    target = int(lines[1])
    print(search_insert(nums, target))


if __name__ == "__main__":
    main()
