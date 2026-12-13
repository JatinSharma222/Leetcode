#include <bits/stdc++.h>
using namespace std;

vector<pair<int, int>> merge(vector<pair<int, int>>& intervals) {
    sort(intervals.begin(), intervals.end());
    vector<pair<int, int>> merged;
    for (auto& [start, end] : intervals) {
        if (!merged.empty() && start <= merged.back().second) {
            merged.back().second = max(merged.back().second, end);
        } else {
            merged.push_back({start, end});
        }
    }
    return merged;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n = 0;
    cin >> n;
    vector<pair<int, int>> intervals(n);
    for (auto& [start, end] : intervals) cin >> start >> end;
    for (auto& [start, end] : merge(intervals)) cout << start << ' ' << end << '\n';
    return 0;
}
