/**
 * Bubble sort — know the loop bounds cold
 *
 * Outer runs n-1 passes; inner shrinks by i because the tail is sorted.
 * Descending totals: swap when left < right.
 *
 * Complexity: O(n²) time, O(1) extra space (in-place).
 */

export interface AmountRow {
    totalAmount: number;
}

export function bubbleSortDescending(arr: AmountRow[]): AmountRow[] {
    const n = arr.length;

    // Step 1: n-1 outer passes guarantee last elements settle
    for (let i = 0; i < n - 1; i += 1) {
        // Step 2: last i elements are already in final positions
        for (let j = 0; j < n - i - 1; j += 1) {
            if (arr[j].totalAmount < arr[j + 1].totalAmount) {
                const tmp = arr[j];
                arr[j] = arr[j + 1];
                arr[j + 1] = tmp;
            }
        }
    }

    return arr;
}
