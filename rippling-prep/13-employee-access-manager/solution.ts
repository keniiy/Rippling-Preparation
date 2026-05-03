/**
 * Employee access manager — nested Map + Set per prompt, plus **reverse index**.
 *
 * **Forward:** `Map<employeeId, Map<resourceId, Set<accessType>>>`
 * **Reverse:** `Map<resourceId, Map<employeeId, Set<accessType>>>` — same shape, keys swapped.
 *
 * Both maps reference the **same** `Set` for a given `(employeeId, resourceId)` pair so
 * `grantAccess` / `revokeAccess` stay in sync in one synchronous call (atomic for interview scope).
 *
 * **Space:** `O(E × R)` map cells in the worst case (each pair at most once), two index structures;
 * access-type literals are not duplicated (single Set per pair).
 *
 * **IDs:** `employeeId` and `resourceId` — trim only (case preserved).
 * **Access types:** trim + lowercase; `read` | `write` | `admin`.
 *
 * **Getters:** `getAccess`, `getResources`, `getEmployees` throw on empty/whitespace-only ids after trim.
 * **`getAccess` only:** expands **effective** access (`admin`→`read`+`write`, `write`→`read`) from the stored `Set` without mutating it.
 *
 * Complexity: grant/revoke/get **O(1)** average per hop; listing helpers **O(K)** over `K` keys in that slice.
 */

const VALID_ACCESS_TYPES = new Set<string>(["read", "write", "admin"]);

/** Invalid string input (empty after trim, wrong type, etc.). */
export class AccessManagerInvalidInputError extends Error {
    override readonly name = "AccessManagerInvalidInputError";
    readonly code = "INVALID_INPUT" as const;

    constructor(message: string) {
        super(message);
        Object.setPrototypeOf(this, new.target.prototype);
    }
}

/** `accessType` string is not one of the known access literals (e.g. typo `reed`). */
export class AccessManagerUnknownAccessTypeError extends Error {
    override readonly name = "AccessManagerUnknownAccessTypeError";
    readonly code = "UNKNOWN_ACCESS_TYPE" as const;

    constructor(message: string) {
        super(message);
        Object.setPrototypeOf(this, new.target.prototype);
    }
}

/** Revoke requested a valid access type that is not currently granted for that employee+resource. */
export class AccessManagerAccessNotGrantedError extends Error {
    override readonly name = "AccessManagerAccessNotGrantedError";
    readonly code = "ACCESS_NOT_GRANTED" as const;

    constructor(message: string) {
        super(message);
        Object.setPrototypeOf(this, new.target.prototype);
    }
}

/** `Map<employeeId, Map<resourceId, Set<accessType>>>` */
export type AccessStore = Map<string, Map<string, Set<string>>>;

/** `Map<resourceId, Map<employeeId, Set<accessType>>>` — identical nesting type, swapped outer/inner key meaning. */
export type ReverseAccessStore = Map<string, Map<string, Set<string>>>;

export class AccessManager {
    private readonly data: AccessStore = new Map();
    private readonly reverse: ReverseAccessStore = new Map();

    /** Ensure reverse index points at the same `Set` as forward for `(e, r)`. */
    private linkReverse(employeeId: string, resourceId: string, types: Set<string>): void {
        let byEmployee = this.reverse.get(resourceId);
        if (byEmployee === undefined) {
            byEmployee = new Map<string, Set<string>>();
            this.reverse.set(resourceId, byEmployee);
        }
        const existing = byEmployee.get(employeeId);
        if (existing !== undefined && existing !== types) {
            throw new AccessManagerInvalidInputError(
                "Internal invariant: reverse index Set reference diverged from forward index",
            );
        }
        byEmployee.set(employeeId, types);
    }

    /** Remove `(e, r)` from both maps when the shared Set is gone or emptied. */
    private unlinkPair(employeeId: string, resourceId: string): void {
        const byResource = this.data.get(employeeId);
        byResource?.delete(resourceId);
        if (byResource !== undefined && byResource.size === 0) {
            this.data.delete(employeeId);
        }

        const byEmployee = this.reverse.get(resourceId);
        byEmployee?.delete(employeeId);
        if (byEmployee !== undefined && byEmployee.size === 0) {
            this.reverse.delete(resourceId);
        }
    }

    /** Trim only — **does not** change letter case. */
    private assertTrimmedNonEmptyId(value: string, field: "employeeId" | "resourceId"): string {
        if (typeof value !== "string") {
            throw new AccessManagerInvalidInputError(`${field} must be a string`);
        }
        const trimmed = value.trim();
        if (trimmed === "") {
            throw new AccessManagerInvalidInputError(
                `${field} must be a non-empty string after trim (got empty or whitespace-only input)`,
            );
        }
        return trimmed;
    }

    /** Trim + lowercase; must be a known access literal. */
    private parseAccessTypeLiteral(raw: string, context: "grantAccess" | "revokeAccess"): string {
        if (typeof raw !== "string") {
            throw new AccessManagerInvalidInputError(`accessType must be a string (${context})`);
        }
        const normalized = raw.trim().toLowerCase();
        if (normalized === "") {
            throw new AccessManagerInvalidInputError(
                `accessType must be a non-empty string after trim (${context})`,
            );
        }
        if (!VALID_ACCESS_TYPES.has(normalized)) {
            throw new AccessManagerUnknownAccessTypeError(
                `Unknown accessType "${raw.trim()}": expected one of read, write, admin (${context})`,
            );
        }
        return normalized;
    }

    private normalizeOptionalAccessTypeForRevoke(accessType: string | undefined): string | undefined {
        if (accessType === undefined) {
            return undefined;
        }
        return this.parseAccessTypeLiteral(accessType, "revokeAccess");
    }

    /** Idempotent: same grant twice is a no-op. Updates **forward + reverse** together. */
    grantAccess(employeeId: string, resourceId: string, accessType: string): void {
        const e = this.assertTrimmedNonEmptyId(employeeId, "employeeId");
        const r = this.assertTrimmedNonEmptyId(resourceId, "resourceId");
        const a = this.parseAccessTypeLiteral(accessType, "grantAccess");

        let byResource = this.data.get(e);
        if (byResource === undefined) {
            byResource = new Map<string, Set<string>>();
            this.data.set(e, byResource);
        }

        let types = byResource.get(r);
        if (types === undefined) {
            types = new Set<string>();
            byResource.set(r, types);
        }

        types.add(a);
        this.linkReverse(e, r, types);
    }

    /**
     * With `accessType` — remove that type only. **Throws** if unknown type or not granted.
     * Updates **forward + reverse** (shared `Set`).
     *
     * **Explicit grants only:** implied access from the hierarchy (e.g. `read` implied by `write`)
     * exists only in **`getAccess`** output — it is **not** stored. You can only revoke what was
     * actually added with `grantAccess` (e.g. revoking `read` while `write` remains does not remove
     * the implied read shown by `getAccess`).
     *
     * Without `accessType` — remove **all** access for that employee on that resource (**silent**
     * no-op if missing). Clears both indexes for that pair.
     */
    revokeAccess(employeeId: string, resourceId: string, accessType?: string): void {
        const e = this.assertTrimmedNonEmptyId(employeeId, "employeeId");
        const r = this.assertTrimmedNonEmptyId(resourceId, "resourceId");
        const a = this.normalizeOptionalAccessTypeForRevoke(accessType);

        const byResource = this.data.get(e);
        const types = byResource?.get(r);

        if (a === undefined) {
            if (byResource === undefined || types === undefined) {
                return;
            }
            this.unlinkPair(e, r);
            return;
        }

        if (byResource === undefined || types === undefined) {
            throw new AccessManagerAccessNotGrantedError(
                `Cannot revoke "${a}" for employee "${e}" on resource "${r}": no access is granted for this pair`,
            );
        }
        if (!types.has(a)) {
            throw new AccessManagerAccessNotGrantedError(
                `Cannot revoke "${a}" for employee "${e}" on resource "${r}": that access type is not currently granted`,
            );
        }

        types.delete(a);
        if (types.size === 0) {
            this.unlinkPair(e, r);
        }
    }

    /**
     * Effective access for this **resource only** (stored `Set` is unchanged).
     *
     * **Implication rules (read-time expansion):**
     * - `admin` → also `read`, `write`
     * - `write` → also `read`
     * - `read` → no extras
     *
     * @throws {AccessManagerInvalidInputError} If `employeeId` or `resourceId` is not a string or is empty after trim.
     */
    getAccess(employeeId: string, resourceId: string): string[] {
        const e = this.assertTrimmedNonEmptyId(employeeId, "employeeId");
        const r = this.assertTrimmedNonEmptyId(resourceId, "resourceId");
        const types = this.data.get(e)?.get(r);
        if (types === undefined || types.size === 0) {
            return [];
        }
        const effective = new Set<string>();
        for (const t of types) {
            effective.add(t);
            if (t === "admin") {
                effective.add("read");
                effective.add("write");
            } else if (t === "write") {
                effective.add("read");
            }
        }
        return [...effective].sort();
    }

    /**
     * @throws {AccessManagerInvalidInputError} If `employeeId` is not a string or is empty after trim.
     */
    getResources(employeeId: string): string[] {
        const e = this.assertTrimmedNonEmptyId(employeeId, "employeeId");
        const byResource = this.data.get(e);
        if (byResource === undefined) {
            return [];
        }
        const out: string[] = [];
        for (const [resourceId, types] of byResource.entries()) {
            if (types.size > 0) {
                out.push(resourceId);
            }
        }
        return out.sort();
    }

    /**
     * **O(1)** lookup of the resource bucket, then list employees with any access on that resource.
     *
     * @throws {AccessManagerInvalidInputError} If `resourceId` is not a string or is empty after trim.
     */
    getEmployees(resourceId: string): string[] {
        const r = this.assertTrimmedNonEmptyId(resourceId, "resourceId");
        const byEmployee = this.reverse.get(r);
        if (byEmployee === undefined) {
            return [];
        }
        const out: string[] = [];
        for (const [employeeId, types] of byEmployee.entries()) {
            if (types.size > 0) {
                out.push(employeeId);
            }
        }
        return out.sort();
    }
}
