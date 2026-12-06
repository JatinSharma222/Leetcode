#include <iostream>
#include <string>
#include <stack>
#include <algorithm>

using namespace std;

int main() {
    string s;
    if (!(cin >> s)) {
        cout << 0 << endl;
        return 0;
    }
    stack<int> st;
    st.push(-1);
    int max_len = 0;
    for (int i = 0; i < (int)s.size(); ++i) {
        if (s[i] == '(') {
            st.push(i);
        } else {
            st.pop();
            if (st.empty()) {
                st.push(i);
            } else {
                max_len = max(max_len, i - st.top());
            }
        }
    }
    cout << max_len << endl;
    return 0;
}
