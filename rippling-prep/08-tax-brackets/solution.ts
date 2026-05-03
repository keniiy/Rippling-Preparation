/**
 * Problem 8 — Progressive tax with brackets + optional pre-tax deduction
 *
 * SPOT: Sort brackets by threshold; walk brackets consuming `incomeLeft` with Math.min on slice size.
 *
 * Complexity: O(b log b) for b brackets due to sort; O(1) extra space aside from input copy if sorted in place.
 */

export interface Bracket {
    threshold: number;
    rate: number;
}

export function calculateTax(
    grossIncome: number,
    brackets: readonly Bracket[],
    pretaxDeduction: number = 0,
): number {
    let incomeLeft = grossIncome - pretaxDeduction;
    let tax = 0;

    if (incomeLeft <= 0) {
        return tax;
    }

    const sorted = [...brackets].sort((a, b) => a.threshold - b.threshold);

    for (let i = 0; i < sorted.length; i += 1) {
        const { threshold, rate } = sorted[i];
        if (incomeLeft <= 0) {
            break;
        }

        // Step 1: only tax income above this bracket's threshold
        if (incomeLeft > threshold) {
            // Step 2: next bracket caps the taxable slice (Infinity for open-ended top)
            const nextThreshold = i + 1 < sorted.length ? sorted[i + 1].threshold : Number.POSITIVE_INFINITY;

            // Step 3: taxable slice within this bracket width
            const taxableIncome = Math.min(incomeLeft, nextThreshold - threshold);
            tax += taxableIncome * rate;
            incomeLeft -= taxableIncome;
        }
    }

    return tax;
}
