import sys


def is_palindrome(s: str) -> bool:
    # TODO: implement your solution
    return False


def main():
    s = sys.stdin.read().strip()
    print("true" if is_palindrome(s) else "false")


if __name__ == "__main__":
    main()
