/**
 * Food delivery billing — drivers keyed by integer id; trips stored by generated `tripId`.
 *
 * **Time format for `recordDelivery`:** `startTime` / `endTime` are **Unix epoch in seconds**
 * (integer or finite float). That matches common “1970-01-01 01:00” examples (`3600` seconds
 * after epoch) and gives **at least one-second precision**. Durations are converted to
 * milliseconds internally for cent-rounded billing (same formula as `rippling-prep/10-travel-system`).
 */

const MS_PER_HOUR = 3_600_000;

/** Legs are completed when recorded; product caps length at 3 hours. */
const MAX_DELIVERY_DURATION_SEC = 3 * 3_600;
const MIN_DELIVERY_DURATION_SEC = 1;

export type DeliveryRecord = {
    readonly tripId: string;
    readonly driverId: number;
    /** Cent-rounded dollars: duration (hours) × driver hourly rate; see {@link FoodDelivery.recordDelivery}. */
    readonly amount: number;
    readonly startTimeEpochSec: number;
    readonly endTimeEpochSec: number;
};

export class FoodDelivery {
    /** driverId → hourly rate in dollars per hour (stored as caller supplied; cost uses cent rounding). */
    private readonly drivers = new Map<number, number>();

    private readonly deliveries = new Map<string, DeliveryRecord>();

    private tripSeq = 0;

    addDriver(driverId: number, hourlyRate: number): void {
        if (!Number.isInteger(driverId)) {
            throw new TypeError("driverId must be an integer");
        }
        if (hourlyRate < 0 || !Number.isFinite(hourlyRate)) {
            throw new RangeError("hourlyRate must be a finite non-negative number");
        }
        this.drivers.set(driverId, hourlyRate);
    }

    getDriverHourlyRate(driverId: number): number | undefined {
        return this.drivers.get(driverId);
    }

    updateDriver(driverId: number, hourlyRate: number): void {
        if (!this.drivers.has(driverId)) {
            throw new Error(`Unknown driver: ${driverId}`);
        }
        if (hourlyRate < 0 || !Number.isFinite(hourlyRate)) {
            throw new RangeError("hourlyRate must be a finite non-negative number");
        }
        this.drivers.set(driverId, hourlyRate);
    }

    removeDriver(driverId: number): boolean {
        return this.drivers.delete(driverId);
    }

    /**
     * Records a completed delivery and returns a new `tripId`.
     * Cost = `(endTime - startTime)` in hours × that driver’s hourly rate, **rounded half-up to the nearest cent**
     * (same shape as `TravelSystem.tripCostCents` in `rippling-prep/10-travel-system`).
     *
     * @param startTime - Unix epoch **seconds**
     * @param endTime - Unix epoch **seconds** (when delivery completed)
     */
    recordDelivery(driverId: number, startTime: number, endTime: number): string {
        if (!Number.isInteger(driverId)) {
            throw new TypeError("driverId must be an integer");
        }
        const hourlyRate = this.drivers.get(driverId);
        if (hourlyRate === undefined) {
            throw new Error(`Unknown driver: ${driverId}`);
        }

        this.assertEpochSec("startTime", startTime);
        this.assertEpochSec("endTime", endTime);

        const durationSec = endTime - startTime;
        if (durationSec <= 0) {
            throw new RangeError("endTime must be greater than startTime");
        }
        if (durationSec < MIN_DELIVERY_DURATION_SEC) {
            throw new RangeError("delivery duration must be at least one second (minimum one-second precision)");
        }
        if (durationSec > MAX_DELIVERY_DURATION_SEC) {
            throw new RangeError("delivery duration must not exceed 3 hours");
        }

        const durationMs = durationSec * 1_000;
        const amount = FoodDelivery.deliveryCostDollars(hourlyRate, durationMs);
        const tripId = this.nextTripId();
        const record: DeliveryRecord = {
            tripId,
            driverId,
            amount,
            startTimeEpochSec: startTime,
            endTimeEpochSec: endTime,
        };
        this.deliveries.set(tripId, record);
        return tripId;
    }

    getDelivery(tripId: string): DeliveryRecord | undefined {
        return this.deliveries.get(tripId);
    }

    /** Sum of cent-rounded `amount` for every stored delivery. */
    getTotalCost(): number {
        let total = 0;
        for (const rec of this.deliveries.values()) {
            total += rec.amount;
        }
        return total;
    }

    /** Mirrors `TravelSystem.tripCostCents` — integer cents for duration × hourly rate, half-up. */
    private static deliveryCostDollars(hourlyRate: number, durationMs: number): number {
        const hourlyRateCents = Math.round(hourlyRate * 100);
        const cents = Math.round((durationMs * hourlyRateCents) / MS_PER_HOUR);
        return cents / 100;
    }

    private assertEpochSec(field: string, value: number): void {
        if (typeof value !== "number" || !Number.isFinite(value)) {
            throw new TypeError(`${field} must be a finite number (epoch seconds)`);
        }
    }

    private nextTripId(): string {
        this.tripSeq += 1;
        return `trip-${this.tripSeq}`;
    }
}
