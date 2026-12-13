#include <bits/stdc++.h>
using namespace std;

double findMedianSortedArrays(vector<int>& nums1, vector<int>& nums2) {
    // TODO: implement your solution
    return 0.0;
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
