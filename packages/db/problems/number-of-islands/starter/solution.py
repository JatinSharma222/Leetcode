import sys


def num_islands(grid: list[str]) -> int:
    # TODO: implement your solution
    return 0


def main():
    tokens = sys.stdin.read().split()
    rows, cols = int(tokens[0]), int(tokens[1])
    grid = tokens[2 : 2 + rows]
    print(num_islands(grid))


if __name__ == "__main__":
    main()
