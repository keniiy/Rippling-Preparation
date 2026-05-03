import assert from "node:assert/strict";
import test from "node:test";
import {
    DEFAULT_CREDIT_RULES,
    RuleChangeAuditLog,
    RuleRegistry,
    buildTripRollups,
    dedupeRules,
    evaluateCreditRules,
    evaluateExpenseInputs,
    getRuleDedupeKey,
    groupExpensesByTrip,
    normalizeExpenses,
    snapshotRules,
} from "./solution.ts";

test("groups expenses by trip id (normalized)", () => {
    const raw = [
        { id: "a", tripId: " T1 ", amount: 10, category: "other" },
        { id: "b", tripId: "t1", amount: 5, category: "other" },
    ];
    const map = groupExpensesByTrip(normalizeExpenses(raw));
    assert.equal(map.size, 1);
    assert.equal(map.get("t1")?.length, 2);
});

test("rollup totals by category and vendor", () => {
    const raw = [
        { id: "1", tripId: "t1", amount: 50, category: "restaurant", vendorType: "Acme" },
        { id: "2", tripId: "t1", amount: 50, category: "restaurant", vendorType: "acme" },
        { id: "3", tripId: "t1", amount: 100, category: "meal", vendorType: "OtherCo" },
    ];
    const [r] = buildTripRollups(normalizeExpenses(raw));
    assert.equal(r.totalSpendCents, 20_000);
    assert.equal(r.spendByCategoryCents.get("restaurant"), 10_000);
    assert.equal(r.spendByCategoryCents.get("meal"), 10_000);
    assert.equal(r.spendByVendorTypeCents.get("acme"), 10_000);
    assert.equal(r.spendByVendorTypeCents.get("otherco"), 10_000);
});

test("rule 1: restaurant line over $75 fails (max_vendor_type lane)", () => {
    const res = evaluateExpenseInputs([{ id: "x", tripId: "t1", amount: 76, category: "restaurant" }]);
    assert.equal(res.allowed, false);
    assert.ok(res.violations.some((v) => v.ruleType === "max_vendor_type"));
    const v = res.violations.find((x) => x.ruleType === "max_vendor_type");
    assert.ok(v !== undefined && v.overageCents > 0);
});

test("rule 2 & 3: airfare and entertainment banned", () => {
    const res = evaluateExpenseInputs([
        { id: "a", tripId: "t1", amount: 1, category: "airfare" },
        { id: "b", tripId: "t1", amount: 2, category: "entertainment" },
    ]);
    assert.equal(res.allowed, false);
    assert.ok(res.violations.some((v) => v.constrainedType === "airfare"));
    assert.ok(res.violations.some((v) => v.constrainedType === "entertainment"));
    const bans = res.violationsByRuleType.get("ban_expense_type") ?? [];
    assert.equal(bans.length, 2);
});

test("rule 4: any expense over $250 fails", () => {
    const res = evaluateExpenseInputs([{ id: "x", tripId: "t1", amount: 251, category: "other" }]);
    assert.equal(res.allowed, false);
    assert.ok(res.violations.some((v) => v.ruleType === "max_amount"));
});

test("rule 5: trip total over $2000 fails", () => {
    const res = evaluateExpenseInputs([
        { id: "a", tripId: "t1", amount: 1000, category: "other" },
        { id: "b", tripId: "t1", amount: 1001, category: "other" },
    ]);
    assert.equal(res.allowed, false);
    assert.ok(res.violations.some((v) => v.ruleType === "max_trip_total"));
});

test("rule 6: combined restaurant + meal over $200 per trip fails", () => {
    const res = evaluateExpenseInputs([
        { id: "a", tripId: "t1", amount: 120, category: "restaurant" },
        { id: "b", tripId: "t1", amount: 81, category: "meal" },
    ]);
    assert.equal(res.allowed, false);
    assert.ok(res.violations.some((v) => v.ruleType === "max_expense_type"));
});

test("clean submission passes", () => {
    const res = evaluateExpenseInputs([
        { id: "a", tripId: "t1", amount: 50, category: "restaurant" },
        { id: "b", tripId: "t1", amount: 80, category: "meal" },
        { id: "c", tripId: "t1", amount: 100, category: "lodging" },
    ]);
    assert.equal(res.allowed, true);
    assert.equal(res.violations.length, 0);
    assert.equal(res.totalSpendCents, 230_00);
    assert.ok((res.headroom.mealBucketRemainingByTripId.get("t1") ?? 0) >= 0);
});

test("headroom exposes trip and meal slack", () => {
    const res = evaluateExpenseInputs([{ id: "a", tripId: "t1", amount: 100, category: "lodging" }]);
    assert.equal(res.headroom.tripTotalRemainingByTripId.get("t1"), 200_000 - 10_000);
    assert.equal(res.headroom.mealBucketRemainingByTripId.get("t1"), 20_000);
});

test("dedupeRules: duplicate ban on airfare keeps last id", () => {
    const rules = dedupeRules([
        ...DEFAULT_CREDIT_RULES,
        { id: "duplicate_airfare", type: "ban_expense_type", expenseType: "AIRFARE" },
    ]);
    const bans = rules.filter((r) => r.type === "ban_expense_type" && r.expenseType === "airfare");
    assert.equal(bans.length, 1);
    assert.equal(bans[0]?.id, "duplicate_airfare");
});

test("overage vs remainingAllowed on max cap", () => {
    const res = evaluateExpenseInputs([{ id: "x", tripId: "t1", amount: 76, category: "restaurant" }]);
    const v = res.violations.find((x) => x.ruleType === "max_vendor_type");
    assert.ok(v !== undefined);
    assert.equal(v.remainingAllowedCents, 0);
    assert.equal(v.overageCents, 76_00 - 75_00);
});

test("RuleRegistry add / update / remove + audit", () => {
    const audit = new RuleChangeAuditLog();
    const reg = new RuleRegistry(audit);
    reg.addRule({ id: "a1", type: "max_amount", limitUsd: 100 });
    reg.addRule({ id: "a2", type: "ban_expense_type", expenseType: "misc" });
    assert.equal(reg.getRules().length, 2);

    reg.updateRule({ id: "a1", type: "max_amount", limitUsd: 150 });
    const r1 = reg.getRules().find((r) => r.id === "a1");
    assert.ok(r1 !== undefined && r1.type === "max_amount" && r1.limitUsd === 150);

    reg.removeRule("a2");
    assert.equal(reg.getRules().length, 1);

    const entries = audit.getEntries();
    assert.ok(entries.length >= 3);
    assert.equal(entries[entries.length - 1]?.action, "remove");
});

test("RuleRegistry addRule throws if id exists", () => {
    const reg = new RuleRegistry();
    reg.addRule({ id: "x", type: "max_trip_total", limitUsd: 1000 });
    assert.throws(() => reg.addRule({ id: "x", type: "max_trip_total", limitUsd: 2000 }), /already exists/);
});

test("evaluateCreditRules with registry.getRules()", () => {
    const reg = new RuleRegistry();
    for (const r of DEFAULT_CREDIT_RULES) {
        reg.addRule(r);
    }
    const res = evaluateCreditRules(
        normalizeExpenses([{ id: "e", tripId: "t1", amount: 76, category: "restaurant" }]),
        reg.getRules(),
    );
    assert.equal(res.allowed, false);
});

test("getRuleDedupeKey stable", () => {
    assert.equal(
        getRuleDedupeKey({ id: "i", type: "ban_expense_type", expenseType: "AIRLINE" }),
        "ban_expense_type:airline",
    );
});

test("snapshotRules returns frozen array", () => {
    const snap = snapshotRules(DEFAULT_CREDIT_RULES);
    assert.ok(Object.isFrozen(snap));
});
