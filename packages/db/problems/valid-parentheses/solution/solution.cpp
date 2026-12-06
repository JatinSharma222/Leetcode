#include <iostream>
#include <string>
#include <stack>
#include <unordered_map>

using namespace std;

int main() {
    string s;
    if (!(cin >> s)) {
        cout << "true" << endl;
        return 0;
    }
    stack<char> st;
    unordered_map<char, char> matching = {{')', '('}, {'}', '{'}, {']', '['}};
    
    for (char c : s) {
        if (matching.count(c)) {
            if (st.empty() || st.top() != matching[c]) {
                cout << "false" << endl;
                return 0;
            }
            st.pop();
        } else {
            st.push(c);
        }
    }
    cout << (st.empty() ? "true" : "false") << endl;
    return 0;
}
