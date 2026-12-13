import sys


def find_median_sorted_arrays(nums1: list[int], nums2: list[int]) -> float:
    # TODO: implement your solution
    return 0.0


def main():
    lines = sys.stdin.read().splitlines()
    nums1 = list(map(int, lines[0].split()))
    nums2 = list(map(int, lines[1].split()))
    print(f"{find_median_sorted_arrays(nums1, nums2):.5f}")


if __name__ == "__main__":
    main()
