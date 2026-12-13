#include <bits/stdc++.h>
using namespace std;

int numIslands(vector<string>& grid) {
    // TODO: implement your solution
    return 0;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int rows = 0, cols = 0;
    cin >> rows >> cols;
    vector<string> grid(rows);
    for (auto& row : grid) cin >> row;
    cout << numIslands(grid) << '\n';
    return 0;
}
