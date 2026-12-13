import sys


def merge(intervals: list[list[int]]) -> list[list[int]]:
    merged = []
    for start, end in sorted(intervals):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return merged


def main():
    tokens = sys.stdin.read().split()
    n = int(tokens[0])
    intervals = [[int(tokens[1 + 2 * i]), int(tokens[2 + 2 * i])] for i in range(n)]
    print("\n".join(f"{start} {end}" for start, end in merge(intervals)))


if __name__ == "__main__":
    main()
