#include <iostream>
#include <vector>
#include <algorithm>

using namespace std;

int main() {
    int p;
    vector<int> prices;
    while (cin >> p) prices.push_back(p);
    int min_price = 1e9, max_p = 0;
    for (int price : prices) {
        min_price = min(min_price, price);
        max_p = max(max_p, price - min_price);
    }
    cout << max_p << endl;
    return 0;
}
