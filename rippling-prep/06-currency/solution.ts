/**
 * Problem 6 — Currency mismatch vs expected country → currency map
 *
 * SPOT: O(1) lookup per record using Map (or object). Flag unknown country + wrong currency.
 *
 * Complexity: O(n) time, O(k) mismatches output space.
 */

export interface PayrollRecord {
    name: string;
    country: string;
    currency: string;
}

export interface MismatchedRecord extends PayrollRecord {
    correctCurrency: string;
}

const CORRECT_CURRENCIES: ReadonlyMap<string, string> = new Map([
    ["UK", "GBP"],
    ["US", "USD"],
    ["FR", "EUR"],
]);

export const findMismatchedCurrencyRecords = (
    records: readonly PayrollRecord[],
): MismatchedRecord[] => {
    const mismatchedRecords: MismatchedRecord[] = [];

    for (const record of records) {
        // Step 1: expected value for country (undefined if unknown)
        const expectedCurrency = CORRECT_CURRENCIES.get(record.country);

        // Step 2: mismatch if unknown country OR currency does not match expected
        const isUnknownCountry = expectedCurrency === undefined;
        const isWrongCurrency = !isUnknownCountry && record.currency !== expectedCurrency;

        if (isUnknownCountry || isWrongCurrency) {
            mismatchedRecords.push({
                ...record,
                correctCurrency: expectedCurrency ?? "Unknown",
            });
        }
    }

    return mismatchedRecords;
};
