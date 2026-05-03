import assert from "node:assert/strict";
import test from "node:test";
import { CEO_ID, maxOrgDepthFromCeo, restructureOrgTree } from "./solution.ts";

test("classic chain 1→2→3→4 has depth 3 and farthest [4]", () => {
    const managers = [1, 2, 3];
    const reportees = [2, 3, 4];
    assert.deepEqual(maxOrgDepthFromCeo(managers, reportees), { depth: 3, farthestEmployees: [4] });
});

test("no edges: CEO only → depth 0 and farthest [CEO]", () => {
    assert.deepEqual(maxOrgDepthFromCeo([], []), { depth: 0, farthestEmployees: [CEO_ID] });
});

test("single hop 1→2 → depth 1 and farthest [2]", () => {
    assert.deepEqual(maxOrgDepthFromCeo([1], [2]), { depth: 1, farthestEmployees: [2] });
});

test("wide then deep: all ids at deepest level returned", () => {
    const managers = [1, 1, 2, 3];
    const reportees = [2, 3, 4, 5];
    const r = maxOrgDepthFromCeo(managers, reportees);
    assert.equal(r.depth, 2);
    assert.deepEqual(new Set(r.farthestEmployees), new Set([4, 5]));
    assert.equal(r.farthestEmployees.length, 2);
});

test("mismatched array lengths throw", () => {
    assert.throws(() => maxOrgDepthFromCeo([1], [2, 3]), RangeError);
});

test("restructureOrgTree: chain h=2 reparents only depth-3 node to CEO", () => {
    const managers = [1, 2, 3];
    const reportees = [2, 3, 4];
    assert.deepEqual(restructureOrgTree(managers, reportees, 2), {
        managers: [1, 2, CEO_ID],
        reportees: [2, 3, 4],
    });
});

test("restructureOrgTree: h at or above max depth leaves edges unchanged", () => {
    const managers = [1, 2, 3];
    const reportees = [2, 3, 4];
    assert.deepEqual(restructureOrgTree(managers, reportees, 3), { managers: [...managers], reportees: [...reportees] });
});

test("restructureOrgTree: h=0 reparents every non-CEO reportee to CEO", () => {
    const managers = [1, 2, 3];
    const reportees = [2, 3, 4];
    assert.deepEqual(restructureOrgTree(managers, reportees, 0), {
        managers: [CEO_ID, CEO_ID, CEO_ID],
        reportees: [2, 3, 4],
    });
});

test("restructureOrgTree: wide org h=1 flattens depth-2 leaves to CEO", () => {
    const managers = [1, 1, 2, 3];
    const reportees = [2, 3, 4, 5];
    const out = restructureOrgTree(managers, reportees, 1);
    assert.deepEqual(out.reportees, [...reportees]);
    assert.deepEqual(new Set(out.managers), new Set([1, 1, CEO_ID, CEO_ID]));
    assert.equal(out.managers[2], CEO_ID);
    assert.equal(out.managers[3], CEO_ID);
});

test("restructureOrgTree: empty edges round-trip", () => {
    assert.deepEqual(restructureOrgTree([], [], 0), { managers: [], reportees: [] });
});

test("restructureOrgTree: invalid h throws", () => {
    assert.throws(() => restructureOrgTree([1], [2], -1), RangeError);
    assert.throws(() => restructureOrgTree([1], [2], 1.5), RangeError);
});

test("restructureOrgTree: mismatched lengths throw", () => {
    assert.throws(() => restructureOrgTree([1], [2, 3], 0), RangeError);
});
