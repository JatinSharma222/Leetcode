const fs = require('fs');
const s = fs.readFileSync(0, 'utf-8').trim();
const rev = s.split('').reverse().join('');
console.log(s === rev ? 'true' : 'false');
