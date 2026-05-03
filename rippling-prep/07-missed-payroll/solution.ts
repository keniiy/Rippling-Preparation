/**
 * Problem 7 — Missed payroll runs (gaps between consecutive pay dates per company)
 *
 * READ:  logs { company, date as ISO string }
 * SPOT:  Group → sort each group → scan consecutive pairs. Inner loop per company only touches that slice;
 *        total work across companies is still O(n) for the inner scans after grouping.
 *        Sorting each company's list dominates locally; global complexity follows sort cost.
 *
 * Complexity: O(n log n) typical (sorting each company's dates; total chars compared),
 *              O(n) space for grouped arrays.
 */

export interface PayrollLog {
    company: string;
    date: string; // ISO parseable
}

export interface MissedPayrollGap {
    company: string;
    missedBetween: [string, string];
    gapDays: number;
}

const MS_PER_DAY = 86_400_000;

export const findMissedPayrollLogs = (logs: readonly PayrollLog[]): MissedPayrollGap[] => {
    // Step 1: group dates by company
    const companyLogsMap = new Map<string, string[]>();
    for (const log of logs) {
        const bucket = companyLogsMap.get(log.company);
        if (bucket === undefined) {
            companyLogsMap.set(log.company, [log.date]);
        } else {
            bucket.push(log.date);
        }
    }

    const result: MissedPayrollGap[] = [];

    // Step 2: per company, sort then scan consecutive dates
    for (const [company, dates] of companyLogsMap.entries()) {
        dates.sort((a, b) => new Date(a).getTime() - new Date(b).getTime());

        for (let i = 1; i < dates.length; i += 1) {
            const prevMs = new Date(dates[i - 1]).getTime();
            const currMs = new Date(dates[i]).getTime();
            const gapDays = (currMs - prevMs) / MS_PER_DAY;

            // Step 3: business rule — flag if gap exceeds threshold (example: 35 days)
            if (gapDays > 35) {
                result.push({
                    company,
                    missedBetween: [dates[i - 1], dates[i]],
                    gapDays,
                });
            }
        }
    }

    return result;
};
