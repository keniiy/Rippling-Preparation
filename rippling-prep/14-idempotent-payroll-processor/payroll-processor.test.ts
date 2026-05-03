import assert from "node:assert/strict";
import test from "node:test";
import { MS_PER_DAY, PayrollProcessor, type PayrollEvent } from "./solution.ts";

function evt(partial: Partial<PayrollEvent> & Pick<PayrollEvent, "employeeId" | "amount" | "idempotencyKey">): PayrollEvent {
    return {
        runId: partial.runId ?? "run-1",
        employeeId: partial.employeeId,
        amount: partial.amount,
        idempotencyKey: partial.idempotencyKey,
        timestamp: partial.timestamp ?? 1,
    };
}

test("first process applies and converts dollars to cents", () => {
    const p = new PayrollProcessor();
    const r = p.process(evt({ employeeId: "e1", amount: 100, idempotencyKey: "k1" }));
    assert.deepEqual(r, { applied: true });
    assert.equal(p.getTotalCentsForEmployee("e1"), 10_000);
});

test("same idempotencyKey within 24h returns duplicate and does not double-count", () => {
    let t = 0;
    const p = new PayrollProcessor(() => t);
    assert.deepEqual(p.process(evt({ employeeId: "e1", amount: 50, idempotencyKey: "idem-a" })), { applied: true });
    t += 1;
    assert.deepEqual(p.process(evt({ employeeId: "e1", amount: 99, idempotencyKey: "idem-a" })), {
        applied: false,
        reason: "duplicate",
    });
    assert.equal(p.getTotalCentsForEmployee("e1"), 5000);
});

test("same idempotencyKey after 24h applies again and adds new cents", () => {
    let t = 0;
    const p = new PayrollProcessor(() => t);
    p.process(evt({ employeeId: "e1", amount: 1, idempotencyKey: "idem-expire" }));
    t = MS_PER_DAY + 1;
    assert.deepEqual(p.process(evt({ employeeId: "e1", amount: 2, idempotencyKey: "idem-expire" })), { applied: true });
    assert.equal(p.getTotalCentsForEmployee("e1"), 300);
});

test("duplicate boundary: exactly MS_PER_DAY elapsed is not duplicate", () => {
    let t = 0;
    const p = new PayrollProcessor(() => t);
    p.process(evt({ employeeId: "e1", amount: 0.01, idempotencyKey: "edge" }));
    t = MS_PER_DAY;
    assert.deepEqual(p.process(evt({ employeeId: "e1", amount: 0.02, idempotencyKey: "edge" })), { applied: true });
    assert.equal(p.getTotalCentsForEmployee("e1"), 3);
});

test("different keys same employee accumulate (cents from dollars)", () => {
    const p = new PayrollProcessor();
    p.process(evt({ employeeId: "e1", amount: 0.1, idempotencyKey: "a" }));
    p.process(evt({ employeeId: "e1", amount: 0.2, idempotencyKey: "b" }));
    assert.equal(p.getTotalCentsForEmployee("e1"), 30);
});

test("different employees stay isolated", () => {
    const p = new PayrollProcessor();
    p.process(evt({ employeeId: "e1", amount: 0.01, idempotencyKey: "k1" }));
    p.process(evt({ employeeId: "e2", amount: 0.02, idempotencyKey: "k2" }));
    assert.equal(p.getTotalCentsForEmployee("e1"), 1);
    assert.equal(p.getTotalCentsForEmployee("e2"), 2);
});

test("new employee row starts at zero then adds amount", () => {
    const p = new PayrollProcessor();
    p.process(evt({ employeeId: "new-hire", amount: 0.07, idempotencyKey: "pay-1" }));
    assert.equal(p.getTotalCentsForEmployee("new-hire"), 7);
});

test("hasSeenIdempotencyKey reflects stored keys", () => {
    const p = new PayrollProcessor();
    assert.equal(p.hasSeenIdempotencyKey("x"), false);
    p.process(evt({ employeeId: "e", amount: 0, idempotencyKey: "x" }));
    assert.equal(p.hasSeenIdempotencyKey("x"), true);
});

test("non-finite amount throws before mutating maps", () => {
    const p = new PayrollProcessor();
    assert.throws(() => p.process(evt({ employeeId: "e", amount: Number.NaN, idempotencyKey: "n" })), TypeError);
});
