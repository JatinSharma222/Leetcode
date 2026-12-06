import sys

def check():
    s = sys.stdin.read().strip()
    print("true" if s == s[::-1] else "false")

if __name__ == "__main__":
    check()
