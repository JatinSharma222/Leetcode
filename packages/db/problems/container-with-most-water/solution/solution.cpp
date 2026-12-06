#include <iostream>
#include <vector>
#include <algorithm>

using namespace std;

int main() {
    vector<int> h;
    int val;
    while (cin >> val) h.push_back(val);
    int left = 0, right = (int)h.size() - 1, best = 0;
    while (left < right) {
        int area = min(h[left], h[right]) * (right - left);
        best = max(best, area);
        if (h[left] < h[right]) left++;
        else right--;
    }
    cout << best << endl;
    return 0;
}
