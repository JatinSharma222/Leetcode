import sys

def longest_valid_parentheses():
    s = sys.stdin.read().strip()
    stack = [-1]
    max_len = 0
    
    for i, ch in enumerate(s):
        if ch == '(':
            stack.append(i)
        else:
            stack.pop()
            if not stack:
                stack.append(i)
            else:
                max_len = max(max_len, i - stack[-1])
                
    print(max_len)

if __name__ == "__main__":
    longest_valid_parentheses()
