const fs = require('fs');

function lengthOfLongestSubstring() {
  const s = fs.readFileSync(0, 'utf-8').replace(/[\r\n]+$/, '');
  const map = new Map();
  let left = 0, maxLen = 0;
  
  for (let right = 0; right < s.length; right++) {
    const ch = s[right];
    if (map.has(ch) && map.get(ch) >= left) {
      left = map.get(ch) + 1;
    }
    map.set(ch, right);
    maxLen = Math.max(maxLen, right - left + 1);
  }
  console.log(maxLen);
}

lengthOfLongestSubstring();
