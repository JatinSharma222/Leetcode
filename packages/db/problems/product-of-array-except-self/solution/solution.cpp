#include <iostream>
#include <vector>

using namespace std;

int main() {
    vector<int> nums;
    int val;
    while (cin >> val) nums.push_back(val);
    int n = nums.size();
    vector<int> res(n, 1);
    
    int prefix = 1;
    for (int i = 0; i < n; ++i) {
        res[i] = prefix;
        prefix *= nums[i];
    }
    int suffix = 1;
    for (int i = n - 1; i >= 0; --i) {
        res[i] *= suffix;
        suffix *= nums[i];
    }
    for (int i = 0; i < n; ++i) {
        cout << res[i] << (i + 1 == n ? "" : " ");
    }
    cout << endl;
    return 0;
}
