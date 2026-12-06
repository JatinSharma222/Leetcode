#include <iostream>
#include <vector>
#include <algorithm>

using namespace std;

int main() {
    vector<int> h;
    int val;
    while (cin >> val) h.push_back(val);
    int left = 0, right = (int)h.size() - 1;
    int left_max = 0, right_max = 0;
    long long ans = 0;
    
    while (left < right) {
        if (h[left] < h[right]) {
            if (h[left] >= left_max) left_max = h[left];
            else ans += left_max - h[left];
            left++;
        } else {
            if (h[right] >= right_max) right_max = h[right];
            else ans += right_max - h[right];
            right--;
        }
    }
    cout << ans << endl;
    return 0;
}
