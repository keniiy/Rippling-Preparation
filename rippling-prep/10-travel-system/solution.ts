/**
 * Problem 10 — Travel system (OOP + Maps + cents + concurrency)
 *
 * READ: drivers keyed by id; trips keyed by trip id; trip stores driver + epoch window.
 * DRAW: timeline segments; same-driver overlap forbidden; active query uses [start, end).
 * SPOT: Map lookups; Set for distinct drivers at timestamp; integer cents for money.
 *
 * Complexity: addDriver O(1); bookTrip O(T) overlap scan; getTotalCost / getMinDriverNeeded O(T);
 *             getTripCost O(1) map lookups after id normalize.
 */

const MS_PER_HOUR = 3_600_000;

/** Year ~2100 upper bound for epoch-ms style trip bounds. */
const MAX_REASONABLE_EPOCH_MS = 4_102_444_800_000;
/** Reject trips longer than this — adjust if product needs longer legs. */
const MAX_TRIP_DURATION_MS = 366 * 24 * MS_PER_HOUR;
const MAX_ENTITY_ID_LENGTH = 128;

interface DriverRecord {
    /** Whole cents per hour (e.g. $20.00/hr → 2000). */
    hourlyRateCents: number;
}

interface TripRecord {
    driverID: string;
    startTime: number;
    endTime: number;
}

export class TravelSystem {
    private readonly drivers = new Map<string, DriverRecord>();
    private readonly trips = new Map<string, TripRecord>();

    addDriver(driverID: string, hourlyRate: number): void {
        const id = this.normalizeEntityId(driverID, "driverID");
        this.assertValidDriverInput(hourlyRate);
        const hourlyRateCents = TravelSystem.dollarsToCents(hourlyRate);
        this.drivers.set(id, { hourlyRateCents });
    }

    bookTrip(tripID: string, driverID: string, startTime: number, endTime: number): void {
        const tid = this.normalizeEntityId(tripID, "tripID");
        const did = this.normalizeEntityId(driverID, "driverID");
        this.assertValidTripInput(startTime, endTime);
        if (this.trips.has(tid)) {
            throw new Error(`Trip id already exists: ${tid}`);
        }
        if (!this.drivers.has(did)) {
            throw new Error(`Driver not found: ${did}`);
        }
        this.assertNoOverlappingTripForDriver(did, startTime, endTime);
        this.trips.set(tid, { driverID: did, startTime, endTime });
    }

    /** Cost in dollars for this trip at the driver’s **current** hourly rate (cent-rounded). */
    getTripCost(tripID: string): number {
        const tid = this.normalizeEntityId(tripID, "tripID");
        const trip = this.trips.get(tid);
        if (trip === undefined) {
            throw new Error(`Trip not found: ${tid}`);
        }
        return this.tripCostDollarsForTrip(trip);
    }

    /** Sum of trip costs for `driverID` using each trip’s **current** driver rate. */
    getTotalCost(driverID: string): number {
        const did = this.normalizeEntityId(driverID, "driverID");
        if (!this.drivers.has(did)) {
            throw new Error(`Driver not found: ${did}`);
        }
        let totalCents = 0;
        for (const trip of this.trips.values()) {
            if (trip.driverID === did) {
                totalCents += TravelSystem.tripCostCents(this.requireDriverRateCents(trip.driverID), trip);
            }
        }
        return totalCents / 100;
    }

    /**
     * Distinct drivers with at least one trip **in progress** at `timestamp`.
     * Active when `startTime <= timestamp < endTime` (half-open).
     */
    getMinDriverNeeded(timestamp: number): number {
        this.assertEpochMsField(timestamp, "timestamp");
        const activeDrivers = new Set<string>();
        for (const trip of this.trips.values()) {
            if (trip.startTime <= timestamp && timestamp < trip.endTime) {
                activeDrivers.add(trip.driverID);
            }
        }
        return activeDrivers.size;
    }

    private tripCostDollarsForTrip(trip: TripRecord): number {
        const rateCents = this.requireDriverRateCents(trip.driverID);
        return TravelSystem.tripCostCents(rateCents, trip) / 100;
    }

    private requireDriverRateCents(driverID: string): number {
        const driver = this.drivers.get(driverID);
        if (driver === undefined) {
            throw new Error(`Driver not found: ${driverID}`);
        }
        return driver.hourlyRateCents;
    }

    /** Integer cents for duration × hourly rate (rounded half-up to nearest cent). */
    private static tripCostCents(hourlyRateCents: number, trip: TripRecord): number {
        const durationMs = trip.endTime - trip.startTime;
        return Math.round((durationMs * hourlyRateCents) / MS_PER_HOUR);
    }

    /** Reject non-cent-aligned dollar amounts (more than two decimal places). */
    private static dollarsToCents(dollars: number): number {
        const cents = Math.round(dollars * 100);
        if (!Number.isSafeInteger(cents)) {
            throw new Error("hourlyRate is too large to represent in cents");
        }
        if (Math.abs(dollars - cents / 100) > 1e-9) {
            throw new Error("hourlyRate must use at most two decimal places (cent precision)");
        }
        return cents;
    }

    private assertValidEntityId(id: string, field: "tripID" | "driverID"): void {
        if (typeof id !== "string") {
            throw new Error(`${field} is required and must be a string`);
        }
        const trimmed = id.trim();
        if (trimmed === "") {
            throw new Error(`${field} must be a non-empty string`);
        }
        if (trimmed.length > MAX_ENTITY_ID_LENGTH) {
            throw new Error(`${field} exceeds maximum length (${MAX_ENTITY_ID_LENGTH})`);
        }
        if (TravelSystem.hasAsciiControlCharacter(trimmed)) {
            throw new Error(`${field} must not contain ASCII control characters`);
        }
    }

    private static hasAsciiControlCharacter(s: string): boolean {
        for (let i = 0; i < s.length; i += 1) {
            const code = s.charCodeAt(i);
            if (code < 0x20 || code === 0x7f) {
                return true;
            }
        }
        return false;
    }

    private assertValidDriverInput(hourlyRate: number): void {
        if (typeof hourlyRate !== "number" || !Number.isFinite(hourlyRate)) {
            throw new Error("hourlyRate is required and must be a finite number");
        }
        if (hourlyRate < 0) {
            throw new Error("hourlyRate must be non-negative");
        }
    }

    private assertValidTripInput(startTime: number, endTime: number): void {
        this.assertEpochMsField(startTime, "startTime");
        this.assertEpochMsField(endTime, "endTime");
        if (endTime <= startTime) {
            throw new Error("endTime must be greater than startTime");
        }
        if (endTime - startTime > MAX_TRIP_DURATION_MS) {
            throw new Error("trip duration exceeds maximum allowed length");
        }
    }

    private normalizeEntityId(id: string, field: "tripID" | "driverID"): string {
        this.assertValidEntityId(id, field);
        return id.trim();
    }

    private assertEpochMsField(value: number, field: "startTime" | "endTime" | "timestamp"): void {
        if (typeof value !== "number" || !Number.isFinite(value)) {
            throw new Error(`${field} is required and must be a finite number`);
        }
        if (Object.is(value, -0)) {
            throw new Error(`${field} must not be negative zero`);
        }
        if (!Number.isInteger(value)) {
            throw new Error(`${field} must be integer epoch milliseconds`);
        }
        if (!Number.isSafeInteger(value)) {
            throw new Error(`${field} must be a safe integer`);
        }
        if (value < 0) {
            throw new Error(`${field} must be non-negative`);
        }
        if (value > MAX_REASONABLE_EPOCH_MS) {
            throw new Error(`${field} must not exceed plausible epoch-ms range`);
        }
    }

    /**
     * Same driver cannot have two trips whose half-open intervals intersect
     * (overlap on the timeline).
     */
    private assertNoOverlappingTripForDriver(
        driverID: string,
        startTime: number,
        endTime: number,
    ): void {
        for (const trip of this.trips.values()) {
            if (trip.driverID !== driverID) {
                continue;
            }
            if (trip.startTime < endTime && startTime < trip.endTime) {
                throw new Error(
                    `Driver ${driverID} already has a trip that overlaps [${startTime}, ${endTime})`,
                );
            }
        }
    }
}
