import sys


def merge(intervals: list[list[int]]) -> list[list[int]]:
    # TODO: implement your solution
    return []


def main():
    tokens = sys.stdin.read().split()
    n = int(tokens[0])
    intervals = [[int(tokens[1 + 2 * i]), int(tokens[2 + 2 * i])] for i in range(n)]
    for start, end in merge(intervals):
        print(start, end)


if __name__ == "__main__":
    main()
