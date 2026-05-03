/**
 * Problem 4 — Frequency map → all ids that appear more than once
 *
 * SPOT: Map counts in first loop; extract in second loop — still O(n) total.
 *
 * Complexity: O(n) time, O(u) space for u unique ids.
 */

export interface Transaction {
    id: string;
    amount: number;
}

export interface TransactionOutput {
    id: string;
    count: number;
}

export const findDuplicateTransactions = (transactions: readonly Transaction[]): TransactionOutput[] => {
    const transactionMap = new Map<string, number>();

    // Step 1: build frequency map
    for (const transaction of transactions) {
        const next = (transactionMap.get(transaction.id) ?? 0) + 1;
        transactionMap.set(transaction.id, next);
    }

    // Step 2: emit duplicates only
    const duplicateTransactions: TransactionOutput[] = [];
    for (const [id, count] of transactionMap.entries()) {
        if (count > 1) {
            duplicateTransactions.push({ id, count });
        }
    }

    return duplicateTransactions;
};
