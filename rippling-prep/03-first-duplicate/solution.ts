/**
 * Problem 3 — First duplicate transaction id
 *
 * SPOT: Set membership = O(1) average; walk left→right and **return early** on first repeat.
 *
 * Complexity: O(n) time, O(n) space for the Set in worst case (all unique until last).
 */

export interface Transaction {
    id: string;
    amount: number;
}

export const findDuplicateTransaction = (transactions: readonly Transaction[]): string | null => {
    const seen = new Set<string>();

    for (const transaction of transactions) {
        // Step 1: if we have seen this id before, this occurrence is the first **duplicate**
        if (seen.has(transaction.id)) {
            return transaction.id;
        }
        // Step 2: record first sighting
        seen.add(transaction.id);
    }

    return null;
};
