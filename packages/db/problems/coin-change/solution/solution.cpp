#include <iostream>
#include <vector>
#include <sstream>
#include <algorithm>

using namespace std;

int main() {
    string line;
    if (!getline(cin, line)) return 0;
    stringstream ss(line);
    vector<int> coins;
    int c;
    while (ss >> c) coins.push_back(c);
    
    int amount;
    cin >> amount;
    
    vector<int> dp(amount + 1, 1e9);
    dp[0] = 0;
    for (int coin : coins) {
        for (int x = coin; x <= amount; ++x) {
            dp[x] = min(dp[x], dp[x - coin] + 1);
        }
    }
    cout << (dp[amount] >= 1e9 ? -1 : dp[amount]) << endl;
    return 0;
}
