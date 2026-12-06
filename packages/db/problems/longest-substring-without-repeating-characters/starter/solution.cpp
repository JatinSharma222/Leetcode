#include <bits/stdc++.h>
using namespace std;

int lengthOfLongestSubstring(const string& s) {
    // TODO: implement your solution
    return 0;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    string s;
    getline(cin, s);
    if (!s.empty() && s.back() == '\r') s.pop_back();
    cout << lengthOfLongestSubstring(s) << '\n';
    return 0;
}
