#include <bits/stdc++.h>
using namespace std;

int coinChange(vector<int>& coins, int amount) {
    // TODO: implement your solution
    return 0;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    string line;
    getline(cin, line);
    stringstream ss(line);
    vector<int> coins;
    int x;
    while (ss >> x) coins.push_back(x);
    int amount = 0;
    cin >> amount;
    cout << coinChange(coins, amount) << '\n';
    return 0;
}
