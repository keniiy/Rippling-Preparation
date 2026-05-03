/**
 * Credit / expense rule engine — group by trip, aggregate spend, evaluate discriminated rules.
 *
 * **Money:** All limits and amounts are stored as **integer cents** internally. That removes
 * *binary floating-point drift* while adding and multiplying money in code. You still round
 * **once** when converting human-entered dollars → cents (`Math.round(usd * 100)` with at most
 * two decimal places on input). Cents do not magically fix bad business rounding policies—
 * they give you a safe integer ledger for this engine.
 *
 * Complexity: O(E + T·R) for E expenses, T trips, R rules.
 */

export type Cents = number;

/** ----- Expenses ----- */

export interface ExpenseInput {
    readonly id: string;
    readonly tripId: string;
    readonly amount: number;
    readonly category: string;
    readonly vendorType?: string;
}

export interface Expense {
    readonly id: string;
    readonly tripId: string;
    readonly amountCents: Cents;
    readonly category: string;
    readonly vendorType?: string;
}

export interface TripSpendRollup {
    readonly tripId: string;
    readonly expenses: readonly Expense[];
    readonly totalSpendCents: Cents;
    readonly spendByCategoryCents: ReadonlyMap<string, Cents>;
    readonly spendByVendorTypeCents: ReadonlyMap<string, Cents>;
}

/**
 * Discriminated rules (`type` is the tag). `limitUsd` is converted to cents at evaluation time.
 *
 * - **Rule 1** — `max_vendor_type`: no line over `limitUsd` where the “lane” matches `vendorType`.
 *   Matching uses `(expense.vendorType ?? expense.category)` so `vendorType: "restaurant"` covers
 *   typical `category: "restaurant"` rows without a vendor.
 * - **Rules 2–3** — `ban_expense_type`: `expenseType` disallowed entirely.
 * - **Rule 4** — `max_amount`: no single line over `limitUsd`.
 * - **Rule 5** — `max_trip_total`: trip sum cap.
 * - **Rule 6** — `max_expense_type`: **aggregate** spend per trip for that bucket. Reserved
 *   `expenseType: "meal"` sums **restaurant + meal** categories only (problem scope).
 */
export type Rule =
    | { readonly id: string; readonly type: "max_vendor_type"; vendorType: string; limitUsd: number }
    | { readonly id: string; readonly type: "ban_expense_type"; expenseType: string }
    | { readonly id: string; readonly type: "max_amount"; limitUsd: number }
    | { readonly id: string; readonly type: "max_trip_total"; limitUsd: number }
    | { readonly id: string; readonly type: "max_expense_type"; expenseType: string; limitUsd: number };

/**
 * One failed check. Naming:
 *
 * - **`allowedMaximumCents`** — the cap (or `0` for bans).
 * - **`actualAmountCents`** — the amount that was checked (line amount, or aggregate that failed).
 * - **`remainingAllowedCents`** — `max(0, allowedMaximumCents − actualAmountCents)`. So once you
 *   are **over** a max cap, this is **0** (“no room left under that definition”). It answers:
 *   “how much *could still fit* under the limit at this amount?” — never negative.
 * - **`overageCents`** — `max(0, actualAmountCents − allowedMaximumCents)` for max-* rules; for
 *   **bans**, the whole line is disallowed so `overageCents === actualAmountCents` and
 *   `allowedMaximumCents === 0`. Use **overage** when you need “how far past the line?”
 */
export interface Violation {
    readonly ruleType: Rule["type"];
    readonly ruleId: string;
    readonly tripId: string;
    readonly expenseCategory: string;
    readonly expenseId?: string;
    readonly constrainedType: string;
    readonly allowedMaximumCents: Cents;
    readonly actualAmountCents: Cents;
    /** See interface doc: `max(0, cap − actual)` — zero when in breach for max-* rules. */
    readonly remainingAllowedCents: Cents;
    /** How much the check exceeded the cap (0 when under cap). */
    readonly overageCents: Cents;
    readonly readableMessage: string;
}

/** Remaining room under major caps **before** considering whether violations exist (can be negative if already over). */
export interface HeadroomSummary {
    /** From `max_trip_total`: `limitCents − tripTotal` per trip (negative if over). */
    readonly tripTotalRemainingByTripId: ReadonlyMap<string, Cents>;
    /** From `max_expense_type` with `expenseType === "meal"`: `limitCents − (restaurant+meal sum)` per trip. */
    readonly mealBucketRemainingByTripId: ReadonlyMap<string, Cents>;
    /** From `max_amount`: per trip, `min` over lines of `(limitCents − lineAmount)` (tightest line slack). */
    readonly singleExpenseHeadroomByTripId: ReadonlyMap<string, Cents>;
    /** From each `max_vendor_type`: nested map tripId → vendorKey → min line slack for that lane. */
    readonly vendorLineHeadroomByTripId: ReadonlyMap<string, ReadonlyMap<string, Cents>>;
}

export interface EvaluationResult {
    readonly allowed: boolean;
    /** Flat list (same entries as grouped). */
    readonly violations: Violation[];
    /** One array per `rule.type` so similar rules do not spam unrelated buckets. */
    readonly violationsByRuleType: ReadonlyMap<string, readonly Violation[]>;
    readonly totalSpendCents: Cents;
    /** `min` slack across trips vs `max_trip_total` (same info as `headroom.tripTotalRemainingByTripId`); `null` if no trip cap rule. */
    readonly tripTotalCapRemainingCents: Cents | null;
    readonly headroom: HeadroomSummary;
}

export const DEFAULT_CREDIT_RULES: readonly Rule[] = [
    { id: "r1_restaurant_line", type: "max_vendor_type", vendorType: "restaurant", limitUsd: 75 },
    { id: "r2_ban_airfare", type: "ban_expense_type", expenseType: "airfare" },
    { id: "r3_ban_entertainment", type: "ban_expense_type", expenseType: "entertainment" },
    { id: "r4_single_cap", type: "max_amount", limitUsd: 250 },
    { id: "r5_trip_cap", type: "max_trip_total", limitUsd: 2000 },
    { id: "r6_meal_total", type: "max_expense_type", expenseType: "meal", limitUsd: 200 },
] as const;

/** ----- Grouping & rollups ----- */

export function groupExpensesByTrip(expenses: readonly Expense[]): Map<string, Expense[]> {
    const map = new Map<string, Expense[]>();
    for (const e of expenses) {
        const list = map.get(e.tripId);
        if (list === undefined) {
            map.set(e.tripId, [e]);
        } else {
            list.push(e);
        }
    }
    return map;
}

export function buildTripRollups(expenses: readonly Expense[]): TripSpendRollup[] {
    const byTrip = groupExpensesByTrip(expenses);
    const rollups: TripSpendRollup[] = [];

    for (const [tripId, tripExpenses] of byTrip.entries()) {
        const spendByCategoryCents = new Map<string, Cents>();
        const spendByVendorTypeCents = new Map<string, Cents>();
        let totalSpendCents = 0;

        for (const e of tripExpenses) {
            totalSpendCents += e.amountCents;
            spendByCategoryCents.set(e.category, (spendByCategoryCents.get(e.category) ?? 0) + e.amountCents);
            if (e.vendorType !== undefined) {
                spendByVendorTypeCents.set(
                    e.vendorType,
                    (spendByVendorTypeCents.get(e.vendorType) ?? 0) + e.amountCents,
                );
            }
        }

        rollups.push({
            tripId,
            expenses: tripExpenses,
            totalSpendCents,
            spendByCategoryCents,
            spendByVendorTypeCents,
        });
    }

    return rollups;
}

/** ----- Normalization ----- */

function normalizeToken(s: string): string {
    return s.trim().toLowerCase();
}

function usdToCents(limitUsd: number): Cents {
    if (typeof limitUsd !== "number" || !Number.isFinite(limitUsd) || limitUsd < 0) {
        throw new Error("limitUsd must be a non-negative finite number");
    }
    const cents = Math.round(limitUsd * 100);
    if (!Number.isSafeInteger(cents)) {
        throw new Error("limitUsd is too large to represent in cents");
    }
    if (Math.abs(limitUsd - cents / 100) > 1e-9) {
        throw new Error("limitUsd must use at most two decimal places (cent precision)");
    }
    return cents;
}

export function normalizeExpenseInput(input: ExpenseInput): Expense {
    const category = normalizeToken(input.category);
    const tripId = normalizeToken(input.tripId);
    const id = input.id.trim();
    if (id === "") {
        throw new Error("expense id is required");
    }
    if (tripId === "") {
        throw new Error("tripId is required");
    }
    if (category === "") {
        throw new Error("category is required");
    }
    if (typeof input.amount !== "number" || !Number.isFinite(input.amount) || input.amount < 0) {
        throw new Error("amount must be a non-negative finite number");
    }
    const amountCents = Math.round(input.amount * 100);
    if (Math.abs(input.amount - amountCents / 100) > 1e-9) {
        throw new Error("amount must have at most two decimal places (cent precision)");
    }

    const vendorType =
        input.vendorType !== undefined && input.vendorType.trim() !== ""
            ? normalizeToken(input.vendorType)
            : undefined;

    return { id, tripId, amountCents, category, vendorType };
}

export function normalizeExpenses(inputs: readonly ExpenseInput[]): Expense[] {
    return inputs.map(normalizeExpenseInput);
}

function normalizeRule(rule: Rule): Rule {
    switch (rule.type) {
        case "max_vendor_type":
            return { ...rule, vendorType: normalizeToken(rule.vendorType) };
        case "ban_expense_type":
            return { ...rule, expenseType: normalizeToken(rule.expenseType) };
        case "max_amount":
        case "max_trip_total":
            return { ...rule };
        case "max_expense_type":
            return { ...rule, expenseType: normalizeToken(rule.expenseType) };
        default: {
            const x: never = rule;
            throw new Error(`unsupported rule: ${JSON.stringify(x)}`);
        }
    }
}

/** Stable bucket key for a rule (lowercase tokens). Same key ⇒ same policy slot — last write wins. */
export function getRuleDedupeKey(rule: Rule): string {
    const id = normalizeToken(rule.id);
    if (id === "") {
        throw new Error("rule id is required");
    }
    const r = normalizeRule({ ...rule, id });
    switch (r.type) {
        case "max_vendor_type":
            return `max_vendor_type:${r.vendorType}`;
        case "ban_expense_type":
            return `ban_expense_type:${r.expenseType}`;
        case "max_amount":
            return "max_amount";
        case "max_trip_total":
            return "max_trip_total";
        case "max_expense_type":
            return `max_expense_type:${r.expenseType}`;
        default: {
            const x: never = r;
            throw new Error(`unsupported rule: ${JSON.stringify(x)}`);
        }
    }
}

/** Dedupe: same logical rule bucket → **last wins** (updates prior rule). */
export function dedupeRules(rules: readonly Rule[]): Rule[] {
    const map = new Map<string, Rule>();

    for (const rule of rules) {
        const id = normalizeToken(rule.id);
        if (id === "") {
            throw new Error("rule id is required");
        }
        const normalized = normalizeRule({ ...rule, id });
        map.set(getRuleDedupeKey(normalized), normalized);
    }

    return [...map.values()];
}

/** Lane key for `max_vendor_type`: explicit vendor, else category. */
function expenseLaneKey(e: Expense): string {
    return e.vendorType ?? e.category;
}

function mealBucketSumCents(rollup: TripSpendRollup): Cents {
    let sum = 0;
    for (const e of rollup.expenses) {
        if (e.category === "restaurant" || e.category === "meal") {
            sum += e.amountCents;
        }
    }
    return sum;
}

function aggregateForExpenseType(rollup: TripSpendRollup, expenseType: string): Cents {
    if (expenseType === "meal") {
        return mealBucketSumCents(rollup);
    }
    return rollup.spendByCategoryCents.get(expenseType) ?? 0;
}

function makeViolation(
    rule: Rule,
    tripId: string,
    expenseCategory: string,
    constrainedType: string,
    allowedMaximumCents: Cents,
    actualAmountCents: Cents,
    expenseId: string | undefined,
    message: string,
): Violation {
    const remainingAllowedCents = Math.max(0, allowedMaximumCents - actualAmountCents);
    const overageCents =
        rule.type === "ban_expense_type"
            ? actualAmountCents
            : Math.max(0, actualAmountCents - allowedMaximumCents);

    return {
        ruleType: rule.type,
        ruleId: rule.id,
        tripId,
        expenseCategory,
        constrainedType,
        allowedMaximumCents,
        actualAmountCents,
        remainingAllowedCents,
        overageCents,
        expenseId,
        readableMessage: message,
    };
}

function evaluateMaxVendorType(
    rule: Rule & { type: "max_vendor_type" },
    rollup: TripSpendRollup,
): Violation[] {
    const lane = normalizeToken(rule.vendorType);
    const limitCents = usdToCents(rule.limitUsd);
    const out: Violation[] = [];

    for (const e of rollup.expenses) {
        if (expenseLaneKey(e) !== lane) {
            continue;
        }
        if (e.amountCents <= limitCents) {
            continue;
        }
        out.push(
            makeViolation(
                rule,
                rollup.tripId,
                e.category,
                lane,
                limitCents,
                e.amountCents,
                e.id,
                `trip "${rollup.tripId}": expense "${e.id}" exceeds ${lane} line cap ($${(limitCents / 100).toFixed(2)}).`,
            ),
        );
    }
    return out;
}

function evaluateBanExpenseType(rule: Rule & { type: "ban_expense_type" }, rollup: TripSpendRollup): Violation[] {
    const t = normalizeToken(rule.expenseType);
    const out: Violation[] = [];
    for (const e of rollup.expenses) {
        if (e.category !== t) {
            continue;
        }
        out.push(
            makeViolation(
                rule,
                rollup.tripId,
                t,
                t,
                0,
                e.amountCents,
                e.id,
                `trip "${rollup.tripId}": expense type "${t}" is not allowed (expense "${e.id}").`,
            ),
        );
    }
    return out;
}

function evaluateMaxAmount(rule: Rule & { type: "max_amount" }, rollup: TripSpendRollup): Violation[] {
    const limitCents = usdToCents(rule.limitUsd);
    const out: Violation[] = [];
    for (const e of rollup.expenses) {
        if (e.amountCents <= limitCents) {
            continue;
        }
        out.push(
            makeViolation(
                rule,
                rollup.tripId,
                e.category,
                "any_line",
                limitCents,
                e.amountCents,
                e.id,
                `trip "${rollup.tripId}": expense "${e.id}" exceeds per-line cap ($${(limitCents / 100).toFixed(2)}).`,
            ),
        );
    }
    return out;
}

function evaluateMaxTripTotal(rule: Rule & { type: "max_trip_total" }, rollup: TripSpendRollup): Violation[] {
    const limitCents = usdToCents(rule.limitUsd);
    if (rollup.totalSpendCents <= limitCents) {
        return [];
    }
    return [
        makeViolation(
            rule,
            rollup.tripId,
            "*",
            "trip_total",
            limitCents,
            rollup.totalSpendCents,
            undefined,
            `trip "${rollup.tripId}": total $${(rollup.totalSpendCents / 100).toFixed(2)} exceeds cap $${(limitCents / 100).toFixed(2)}.`,
        ),
    ];
}

function evaluateMaxExpenseTypeAggregate(
    rule: Rule & { type: "max_expense_type" },
    rollup: TripSpendRollup,
): Violation[] {
    const limitCents = usdToCents(rule.limitUsd);
    const sum = aggregateForExpenseType(rollup, rule.expenseType);
    if (sum <= limitCents) {
        return [];
    }
    return [
        makeViolation(
            rule,
            rollup.tripId,
            "*",
            `aggregate:${rule.expenseType}`,
            limitCents,
            sum,
            undefined,
            `trip "${rollup.tripId}": total for "${rule.expenseType}" bucket $${(sum / 100).toFixed(2)} exceeds cap $${(limitCents / 100).toFixed(2)}.`,
        ),
    ];
}

function applyRule(rule: Rule, rollup: TripSpendRollup): Violation[] {
    switch (rule.type) {
        case "max_vendor_type":
            return evaluateMaxVendorType(rule, rollup);
        case "ban_expense_type":
            return evaluateBanExpenseType(rule, rollup);
        case "max_amount":
            return evaluateMaxAmount(rule, rollup);
        case "max_trip_total":
            return evaluateMaxTripTotal(rule, rollup);
        case "max_expense_type":
            return evaluateMaxExpenseTypeAggregate(rule, rollup);
        default: {
            const x: never = rule;
            throw new Error(`unsupported rule: ${JSON.stringify(x)}`);
        }
    }
}

function buildHeadroom(rollups: readonly TripSpendRollup[], rules: readonly Rule[]): HeadroomSummary {
    const tripTotalRemainingByTripId = new Map<string, Cents>();
    const mealBucketRemainingByTripId = new Map<string, Cents>();
    const singleExpenseHeadroomByTripId = new Map<string, Cents>();
    const vendorLineHeadroomByTripId = new Map<string, Map<string, Cents>>();

    const tripRule = rules.find((r): r is Rule & { type: "max_trip_total" } => r.type === "max_trip_total");
    const amountRule = rules.find((r): r is Rule & { type: "max_amount" } => r.type === "max_amount");
    const mealRule = rules.find(
        (r): r is Rule & { type: "max_expense_type" } =>
            r.type === "max_expense_type" && r.expenseType === "meal",
    );
    const vendorRules = rules.filter((r): r is Rule & { type: "max_vendor_type" } => r.type === "max_vendor_type");

    for (const rollup of rollups) {
        const tid = rollup.tripId;

        if (tripRule !== undefined) {
            const cap = usdToCents(tripRule.limitUsd);
            tripTotalRemainingByTripId.set(tid, cap - rollup.totalSpendCents);
        }

        if (mealRule !== undefined) {
            const cap = usdToCents(mealRule.limitUsd);
            mealBucketRemainingByTripId.set(tid, cap - mealBucketSumCents(rollup));
        }

        if (amountRule !== undefined) {
            const cap = usdToCents(amountRule.limitUsd);
            if (rollup.expenses.length === 0) {
                singleExpenseHeadroomByTripId.set(tid, cap);
            } else {
                let minSlack = Number.POSITIVE_INFINITY;
                for (const e of rollup.expenses) {
                    minSlack = Math.min(minSlack, cap - e.amountCents);
                }
                singleExpenseHeadroomByTripId.set(tid, minSlack);
            }
        }

        for (const vr of vendorRules) {
            const cap = usdToCents(vr.limitUsd);
            const lane = normalizeToken(vr.vendorType);
            let minSlack = Number.POSITIVE_INFINITY;
            for (const e of rollup.expenses) {
                if (expenseLaneKey(e) !== lane) {
                    continue;
                }
                minSlack = Math.min(minSlack, cap - e.amountCents);
            }
            if (minSlack !== Number.POSITIVE_INFINITY) {
                let inner = vendorLineHeadroomByTripId.get(tid);
                if (inner === undefined) {
                    inner = new Map();
                    vendorLineHeadroomByTripId.set(tid, inner);
                }
                inner.set(lane, minSlack);
            }
        }
    }

    const frozenVendor = new Map<string, ReadonlyMap<string, Cents>>();
    for (const [tid, m] of vendorLineHeadroomByTripId) {
        frozenVendor.set(tid, m);
    }

    return {
        tripTotalRemainingByTripId,
        mealBucketRemainingByTripId,
        singleExpenseHeadroomByTripId,
        vendorLineHeadroomByTripId: frozenVendor,
    };
}

function groupViolationsByType(violations: readonly Violation[]): Map<string, Violation[]> {
    const m = new Map<string, Violation[]>();
    for (const v of violations) {
        const key = v.ruleType;
        const list = m.get(key);
        if (list === undefined) {
            m.set(key, [v]);
        } else {
            list.push(v);
        }
    }
    return m;
}

/**
 * Stateless evaluation: pass **any** rule array (e.g. `registry.getRules()`).
 * Still runs `dedupeRules` so ad-hoc arrays remain safe; registry output is already unique by dedupe key.
 */
export function evaluateCreditRules(
    expenses: readonly Expense[],
    rulesInput: readonly Rule[] = DEFAULT_CREDIT_RULES,
): EvaluationResult {
    const rules = dedupeRules(rulesInput);
    const rollups = buildTripRollups(expenses);
    const violations: Violation[] = [];

    for (const rollup of rollups) {
        for (const rule of rules) {
            violations.push(...applyRule(rule, rollup));
        }
    }

    let totalSpendCents = 0;
    for (const r of rollups) {
        totalSpendCents += r.totalSpendCents;
    }

    const headroom = buildHeadroom(rollups, rules);

    const tripRule = rules.find((r): r is Rule & { type: "max_trip_total" } => r.type === "max_trip_total");
    let tripTotalCapRemainingCents: Cents | null = null;
    if (tripRule !== undefined) {
        if (headroom.tripTotalRemainingByTripId.size === 0) {
            tripTotalCapRemainingCents = usdToCents(tripRule.limitUsd);
        } else {
            tripTotalCapRemainingCents = Math.min(...headroom.tripTotalRemainingByTripId.values());
        }
    }

    const violationsByRuleType = groupViolationsByType(violations);

    return {
        allowed: violations.length === 0,
        violations,
        violationsByRuleType,
        totalSpendCents,
        tripTotalCapRemainingCents,
        headroom,
    };
}

export function evaluateExpenseInputs(
    inputs: readonly ExpenseInput[],
    rulesInput?: readonly Rule[],
): EvaluationResult {
    return evaluateCreditRules(normalizeExpenses(inputs), rulesInput);
}

/** ----- Rule registry + audit (CRUD on policy slots) ----- */

export type RegistryAuditAction = "add" | "update" | "remove";

export interface RegistryAuditEntry {
    readonly timestampMs: number;
    readonly action: RegistryAuditAction;
    readonly ruleId: string;
    readonly dedupeKey: string;
    /** Rule displaced or prior version; `null` on fresh add to empty slot. */
    readonly previousRule: Rule | null;
    /** New active rule, or `null` on remove. */
    readonly currentRule: Rule | null;
}

/** Append-only audit trail for registry mutations. */
export class RuleChangeAuditLog {
    private readonly entries: RegistryAuditEntry[] = [];

    record(entry: Omit<RegistryAuditEntry, "timestampMs"> & { readonly timestampMs?: number }): void {
        this.entries.push({
            timestampMs: entry.timestampMs ?? Date.now(),
            action: entry.action,
            ruleId: entry.ruleId,
            dedupeKey: entry.dedupeKey,
            previousRule: entry.previousRule,
            currentRule: entry.currentRule,
        });
    }

    getEntries(): readonly RegistryAuditEntry[] {
        return this.entries;
    }
}

/**
 * In-memory rule store: `dedupeKey → Rule`, plus `ruleId → dedupeKey` for deletes/updates.
 *
 * - **addRule** — new `rule.id` only; same dedupe slot as another id **evicts** that id (last wins).
 * - **updateRule** — existing `rule.id` only; may move across dedupe buckets.
 * - **getRules** — feed into `evaluateCreditRules(expenses, registry.getRules())`.
 */
export class RuleRegistry {
    private readonly rulesByDedupeKey = new Map<string, Rule>();
    private readonly dedupeKeyByRuleId = new Map<string, string>();
    private readonly audit: RuleChangeAuditLog;

    constructor(audit?: RuleChangeAuditLog) {
        this.audit = audit ?? new RuleChangeAuditLog();
    }

    getAuditLog(): RuleChangeAuditLog {
        return this.audit;
    }

    private normalizeRuleInput(rule: Rule): Rule {
        const id = normalizeToken(rule.id);
        if (id === "") {
            throw new Error("rule id is required");
        }
        return normalizeRule({ ...rule, id });
    }

    private insertNormalized(normalized: Rule, auditAction: RegistryAuditAction): void {
        const newKey = getRuleDedupeKey(normalized);
        const oldKey = this.dedupeKeyByRuleId.get(normalized.id);

        let previous: Rule | null = null;

        if (oldKey !== undefined) {
            const atOld = this.rulesByDedupeKey.get(oldKey);
            if (atOld !== undefined) {
                previous = atOld;
            }
            if (oldKey !== newKey) {
                this.rulesByDedupeKey.delete(oldKey);
            }
        }

        const occupant = this.rulesByDedupeKey.get(newKey);
        if (occupant !== undefined && occupant.id !== normalized.id) {
            previous = occupant;
            this.dedupeKeyByRuleId.delete(occupant.id);
        } else if (occupant !== undefined && occupant.id === normalized.id) {
            previous = occupant;
        }

        this.rulesByDedupeKey.set(newKey, normalized);
        this.dedupeKeyByRuleId.set(normalized.id, newKey);

        this.audit.record({
            action: auditAction,
            ruleId: normalized.id,
            dedupeKey: newKey,
            previousRule: previous,
            currentRule: normalized,
        });
    }

    /** Create: `rule.id` must not already exist. Same dedupe bucket as another id evicts that rule (last wins). */
    addRule(rule: Rule): void {
        const normalized = this.normalizeRuleInput(rule);
        if (this.dedupeKeyByRuleId.has(normalized.id)) {
            throw new Error(`rule id "${normalized.id}" already exists; use updateRule()`);
        }
        this.insertNormalized(normalized, "add");
    }

    /** Update: `rule.id` must exist. */
    updateRule(rule: Rule): void {
        const normalized = this.normalizeRuleInput(rule);
        if (!this.dedupeKeyByRuleId.has(normalized.id)) {
            throw new Error(`rule id "${normalized.id}" not found`);
        }
        this.insertNormalized(normalized, "update");
    }

    /** Delete by rule id (normalized). */
    removeRule(ruleId: string): void {
        const id = normalizeToken(ruleId);
        if (id === "") {
            throw new Error("ruleId is required");
        }
        const key = this.dedupeKeyByRuleId.get(id);
        if (key === undefined) {
            throw new Error(`rule id "${id}" not found`);
        }
        const removed = this.rulesByDedupeKey.get(key) ?? null;
        this.rulesByDedupeKey.delete(key);
        this.dedupeKeyByRuleId.delete(id);

        this.audit.record({
            action: "remove",
            ruleId: id,
            dedupeKey: key,
            previousRule: removed,
            currentRule: null,
        });
    }

    /** Read: ordered Map iteration — stable insertion order for keys first seen. */
    getRules(): Rule[] {
        return [...this.rulesByDedupeKey.values()];
    }
}

export interface RuleSnapshotOptions {
    /**
     * Future: stamp when rules were frozen (e.g. trip booking time) for “evaluate as-of” semantics.
     * Currently unused; reserved for snapshot / versioning.
     */
    readonly capturedAtMs?: number;
}

/**
 * Immutable shallow snapshot for passing into long-lived flows or future “lock at trip start”.
 * Does not deep-clone; treat frozen rules as read-only after this call.
 */
export function snapshotRules(
    rules: readonly Rule[],
    _options?: RuleSnapshotOptions,
): readonly Rule[] {
    return Object.freeze([...rules]);
}
