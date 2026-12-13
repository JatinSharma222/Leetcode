#include <bits/stdc++.h>
using namespace std;

int searchInsert(vector<int>& nums, int target) {
    // TODO: implement your solution
    return 0;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    string line;
    getline(cin, line);
    stringstream ss(line);
    vector<int> nums;
    int x;
    while (ss >> x) nums.push_back(x);
    int target = 0;
    cin >> target;
    cout << searchInsert(nums, target) << '\n';
    return 0;
}
