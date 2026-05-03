/**
 * Problem 9 — Effective-dated payroll (highest probability card)
 *
 * READ:  Shifts [clockIn, clockOut) in epoch ms; rate rows effective-dated per employee.
 * SPOT:  For each rate window [effective_i, effective_{i+1}), overlap with shift:
 *          overlapStart = max(clockIn, windowStart)
 *          overlapEnd   = min(clockOut, windowEnd)
 *        Pay += overlapHours * rate_i
 *
 *
 * Complexity: O(n log n) from sorting inputs; O(n) extra for grouping rates by employee.
 */

export interface Shift {
    employeeId: number;
    clockIn: number;
    clockOut: number;
}

export interface RateChange {
    employeeId: number;
    effectiveDate: number;
    hourlyRate: number;
}

export type PayrollResult = Record<number, number>;

const MS_PER_HOUR = 3_600_000;

export function payForShiftAtRates(
    clockIn: number,
    clockOut: number,
    employeeRates: readonly RateChange[],
): number {
    if (clockOut <= clockIn || employeeRates.length === 0) {
        return 0;
    }

    let pay = 0;

    for (let i = 0; i < employeeRates.length; i += 1) {
        const windowStart = employeeRates[i].effectiveDate;
        const windowEnd =
            i + 1 < employeeRates.length ? employeeRates[i + 1].effectiveDate : Number.POSITIVE_INFINITY;

        const overlapStart = Math.max(clockIn, windowStart);
        const overlapEnd = Math.min(clockOut, windowEnd);
        const overlapMs = Math.max(0, overlapEnd - overlapStart);
        const hours = overlapMs / MS_PER_HOUR;
        pay += hours * employeeRates[i].hourlyRate;
    }

    return pay;
}

export function calculatePayroll(shiftsInput: Shift[], rateChangesInput: RateChange[]): PayrollResult {
    const payroll: PayrollResult = {};

    // Step 1: deterministic ordering (helps debugging; not strictly required for correctness)
    const sortedShifts = [...shiftsInput].sort(
        (a, b) => a.employeeId - b.employeeId || a.clockIn - b.clockIn,
    );
    const sortedRateChanges = [...rateChangesInput].sort(
        (a, b) => a.employeeId - b.employeeId || a.effectiveDate - b.effectiveDate,
    );

    // Step 2: group rate rows by employee
    const ratesByEmployee: Record<number, RateChange[]> = {};
    for (const rc of sortedRateChanges) {
        const id = rc.employeeId;
        if (!ratesByEmployee[id]) {
            ratesByEmployee[id] = [];
        }
        ratesByEmployee[id].push(rc);
    }

    // Step 3: accumulate pay per shift
    for (const shift of sortedShifts) {
        const rates = ratesByEmployee[shift.employeeId];
        if (!rates?.length) {
            continue;
        }

        const shiftPay = payForShiftAtRates(shift.clockIn, shift.clockOut, rates);
        payroll[shift.employeeId] = (payroll[shift.employeeId] ?? 0) + shiftPay;
    }

    return payroll;
}
