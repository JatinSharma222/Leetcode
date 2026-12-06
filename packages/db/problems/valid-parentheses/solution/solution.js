const fs = require('fs');

function isValid() {
  const s = fs.readFileSync(0, 'utf-8').trim();
  const stack = [];
  const map = { ')': '(', '}': '{', ']': '[' };

  for (const ch of s) {
    if (map[ch]) {
      if (stack.length === 0 || stack.pop() !== map[ch]) {
        console.log("false");
        return;
      }
    } else {
      stack.push(ch);
    }
  }
  console.log(stack.length === 0 ? "true" : "false");
}

isValid();
