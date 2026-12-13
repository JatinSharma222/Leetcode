#include <bits/stdc++.h>
using namespace std;

double findMedianSortedArrays(vector<int>& nums1, vector<int>& nums2) {
    vector<int>& a = nums1.size() <= nums2.size() ? nums1 : nums2;
    vector<int>& b = nums1.size() <= nums2.size() ? nums2 : nums1;
    int m = a.size(), n = b.size();
    int half = (m + n + 1) / 2;
    int lo = 0, hi = m;
    while (true) {
        int i = (lo + hi) / 2;
        int j = half - i;
        long long aLeft = i > 0 ? a[i - 1] : LLONG_MIN;
        long long aRight = i < m ? a[i] : LLONG_MAX;
        long long bLeft = j > 0 ? b[j - 1] : LLONG_MIN;
        long long bRight = j < n ? b[j] : LLONG_MAX;
        if (aLeft <= bRight && bLeft <= aRight) {
            long long left = max(aLeft, bLeft);
            if ((m + n) % 2) return (double)left;
            return (left + min(aRight, bRight)) / 2.0;
        }
        if (aLeft > bRight) hi = i - 1;
        else lo = i + 1;
    }
}

vector<int> readLine() {
    string line;
    getline(cin, line);
    stringstream ss(line);
    vector<int> values;
    int x;
    while (ss >> x) values.push_back(x);
    return values;
}

int main() {
    vector<int> nums1 = readLine();
    vector<int> nums2 = readLine();
    cout << fixed << setprecision(5) << findMedianSortedArrays(nums1, nums2) << '\n';
    return 0;
}
