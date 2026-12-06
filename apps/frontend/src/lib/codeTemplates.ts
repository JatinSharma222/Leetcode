import type { Question } from "./types";

/** Generic stdin/stdout scaffolds for questions without a starter stub. */
export const DEFAULT_TEMPLATES: Record<string, string> = {
  python: `import sys

def solve():
    # Read input from STDIN and print result to STDOUT
    input_data = sys.stdin.read().split()
    # Your logic here...

if __name__ == "__main__":
    solve()
`,
  cpp: `#include <iostream>
using namespace std;

int main() {
    // Read input from STDIN and print result to STDOUT
    
    return 0;
}
`,
  javascript: `const fs = require('fs');

function solve() {
    // Read input from STDIN (fd 0) and print result to STDOUT
    const input = fs.readFileSync(0, 'utf-8').trim().split(/\\s+/);
    // Your logic here...
}

solve();
`,
};

/** Starter code for a question in the given language. */
export function getStarterCode(question: Pick<Question, "starterTemplates"> | null | undefined, language: string): string {
  return (
    question?.starterTemplates?.[language] ??
    DEFAULT_TEMPLATES[language] ??
    `// Write your ${language} solution here...`
  );
}
