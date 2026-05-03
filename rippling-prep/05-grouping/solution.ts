/**
 * Problem 5 — Group payroll by company, then sort totals descending
 *
 * SPOT: Map aggregation O(n), then sort dominates → O(n log n) overall.
 *
 * Complexity: O(n log n) time (sort), O(c) space for c companies.
 */

export interface PayrollRun {
    company: string;
    amount: number;
}

export interface PayrollTotal {
    company: string;
    totalAmount: number;
}

export const calculateTotalPayrollByCompany = (
    payrollRuns: readonly PayrollRun[],
): PayrollTotal[] => {
    const payrollMap = new Map<string, number>();

    // Step 1: aggregate by company
    for (const run of payrollRuns) {
        payrollMap.set(run.company, (payrollMap.get(run.company) ?? 0) + run.amount);
    }

    // Step 2: materialize rows
    const totalPayrolls: PayrollTotal[] = [];
    for (const [company, totalAmount] of payrollMap.entries()) {
        totalPayrolls.push({ company, totalAmount });
    }

    // Step 3: sort — this step sets overall complexity
    return totalPayrolls.sort((a, b) => b.totalAmount - a.totalAmount);
};
