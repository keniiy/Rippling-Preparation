/**
 * Idempotent payroll processor — two in-memory maps.
 *
 * **Map 1:** `idempotencyKey → { event, processedAt }` — same key within **24 hours** of `processedAt` is a duplicate; after that the key is treated as a new payment (entry overwritten, amount added again).
 *
 * **Map 2:** `employeeId → totalCents` — integer cents only; `PayrollEvent.amount` is **USD dollars** (fractional allowed) and converted with `Math.round(amount * 100)` at process time.
 *
 * **Time / space:** each `process` is still **O(1)** average; space **O(keys + employees)**.
 */

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface PayrollEvent {
    runId: string;
    employeeId: string;
    /** USD dollars (fractional); converted to whole cents on apply. */
    amount: number;
    idempotencyKey: string;
    timestamp: number;
}

export type IdempotencyRecord = { event: PayrollEvent; processedAt: number };

export type ProcessPayrollResult = { applied: boolean; reason?: string };

function dollarsToWholeCents(amountUsd: number): number {
    if (!Number.isFinite(amountUsd)) {
        throw new TypeError("PayrollEvent.amount must be a finite number (USD dollars).");
    }
    return Math.round(amountUsd * 100);
}

export class PayrollProcessor {
    private readonly byIdempotencyKey: Map<string, IdempotencyRecord> = new Map();
    private readonly employeeTotalCents: Map<string, number> = new Map();
    private readonly clock: () => number;

    constructor(clock: () => number = () => Date.now()) {
        this.clock = clock;
    }

    process(event: PayrollEvent): ProcessPayrollResult {
        const existing = this.byIdempotencyKey.get(event.idempotencyKey);
        if (existing !== undefined) {
            const ageMs = this.clock() - existing.processedAt;
            if (ageMs < MS_PER_DAY) {
                return { applied: false, reason: "duplicate" };
            }
        }

        const cents = dollarsToWholeCents(event.amount);

        this.byIdempotencyKey.set(event.idempotencyKey, { event, processedAt: this.clock() });

        const previous = this.employeeTotalCents.get(event.employeeId);
        if (previous === undefined) {
            this.employeeTotalCents.set(event.employeeId, 0);
        }

        const total = this.employeeTotalCents.get(event.employeeId) ?? 0;
        this.employeeTotalCents.set(event.employeeId, total + cents);

        return { applied: true };
    }

    /** Test / demo helper — not required for idempotency itself. */
    getTotalCentsForEmployee(employeeId: string): number {
        return this.employeeTotalCents.get(employeeId) ?? 0;
    }

    /** Whether this idempotency key has a record (including expired until overwritten). */
    hasSeenIdempotencyKey(idempotencyKey: string): boolean {
        return this.byIdempotencyKey.has(idempotencyKey);
    }
}
