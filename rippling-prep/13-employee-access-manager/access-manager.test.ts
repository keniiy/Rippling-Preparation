import assert from "node:assert/strict";
import test from "node:test";
import {
    AccessManager,
    AccessManagerAccessNotGrantedError,
    AccessManagerInvalidInputError,
    AccessManagerUnknownAccessTypeError,
} from "./solution.ts";

test("grantAccess: ids trim-only (case preserved); access type lowercased", () => {
    const m = new AccessManager();
    m.grantAccess("  E1 ", "R1", "READ");
    m.grantAccess("E1", "R1", "read");
    assert.deepEqual(m.getAccess("E1", "R1"), ["read"]);
    assert.deepEqual(m.getResources("E1"), ["R1"]);
});

test("E1 and e1 are distinct employees", () => {
    const m = new AccessManager();
    m.grantAccess("E1", "r", "read");
    m.grantAccess("e1", "r", "write");
    assert.deepEqual(m.getAccess("E1", "r"), ["read"]);
    assert.deepEqual(m.getAccess("e1", "r"), ["read", "write"]);
});

test("grantAccess validates access type", () => {
    const m = new AccessManager();
    assert.throws(
        () => m.grantAccess("e", "r", "DELETE"),
        (err: unknown) => err instanceof AccessManagerUnknownAccessTypeError,
    );
});

test("grantAccess throws on empty ids or type", () => {
    const m = new AccessManager();
    assert.throws(() => m.grantAccess("", "r", "read"), AccessManagerInvalidInputError);
    assert.throws(() => m.grantAccess("e", "  ", "read"), AccessManagerInvalidInputError);
    assert.throws(() => m.grantAccess("e", "r", "  "), AccessManagerInvalidInputError);
});

test("revokeAccess removes one type", () => {
    const m = new AccessManager();
    m.grantAccess("e", "r", "read");
    m.grantAccess("e", "r", "write");
    m.revokeAccess("e", "r", "read");
    assert.deepEqual(m.getAccess("e", "r"), ["read", "write"]);
});

test("revokeAccess without type clears resource (silent when missing)", () => {
    const m = new AccessManager();
    m.grantAccess("e", "r", "admin");
    m.revokeAccess("e", "r");
    assert.deepEqual(m.getAccess("e", "r"), []);
    assert.deepEqual(m.getResources("e"), []);
});

test("revokeAccess silent no-op when clearing unknown employee (no accessType)", () => {
    const m = new AccessManager();
    m.revokeAccess("ghost", "r");
});

test("revokeAccess with accessType throws when employee/resource pair has no grants", () => {
    const m = new AccessManager();
    assert.throws(() => m.revokeAccess("ghost", "r", "read"), AccessManagerAccessNotGrantedError);
});

test("revokeAccess throws unknown access type (typo)", () => {
    const m = new AccessManager();
    m.grantAccess("e", "r", "read");
    assert.throws(() => m.revokeAccess("e", "r", "reed"), AccessManagerUnknownAccessTypeError);
});

test("revokeAccess throws when valid type not granted", () => {
    const m = new AccessManager();
    m.grantAccess("e", "r", "read");
    assert.throws(() => m.revokeAccess("e", "r", "write"), AccessManagerAccessNotGrantedError);
});

test("getAccess returns empty when employee or resource missing", () => {
    const m = new AccessManager();
    assert.deepEqual(m.getAccess("e", "r"), []);
    m.grantAccess("e", "r", "read");
    assert.deepEqual(m.getAccess("e", "other"), []);
});

test("getResources lists resources with any access", () => {
    const m = new AccessManager();
    m.grantAccess("e", "b", "read");
    m.grantAccess("e", "a", "write");
    assert.deepEqual(m.getResources("e"), ["a", "b"]);
});

test("getResources empty for unknown employee", () => {
    assert.deepEqual(new AccessManager().getResources("x"), []);
});

test("getEmployees: reverse index O(1) bucket then list", () => {
    const m = new AccessManager();
    m.grantAccess("alice", "doc-1", "read");
    m.grantAccess("bob", "doc-1", "write");
    m.grantAccess("bob", "other", "read");
    assert.deepEqual(m.getEmployees("doc-1"), ["alice", "bob"]);
});

test("getEmployees empty for unknown resource", () => {
    assert.deepEqual(new AccessManager().getEmployees("missing"), []);
});

test("revoke single access keeps reverse index for pair", () => {
    const m = new AccessManager();
    m.grantAccess("a", "r", "read");
    m.grantAccess("a", "r", "write");
    m.revokeAccess("a", "r", "read");
    assert.deepEqual(m.getEmployees("r"), ["a"]);
    assert.deepEqual(m.getAccess("a", "r"), ["read", "write"]);
});

test("revokeAccess throws on empty accessType when provided", () => {
    const m = new AccessManager();
    assert.throws(() => m.revokeAccess("e", "r", "   "), AccessManagerInvalidInputError);
});

test("getAccess throws on empty employeeId (documented contract)", () => {
    assert.throws(() => new AccessManager().getAccess("  ", "r"), AccessManagerInvalidInputError);
});

test("getResources throws on empty employeeId", () => {
    assert.throws(() => new AccessManager().getResources(""), AccessManagerInvalidInputError);
});

test("getEmployees throws on empty resourceId", () => {
    assert.throws(() => new AccessManager().getEmployees("  "), AccessManagerInvalidInputError);
});

test("getAccess expands admin → read + write (stored Set unchanged)", () => {
    const m = new AccessManager();
    m.grantAccess("alice", "payroll", "admin");
    assert.deepEqual(m.getAccess("alice", "payroll"), ["admin", "read", "write"]);
});

test("getAccess expands write → read", () => {
    const m = new AccessManager();
    m.grantAccess("alice", "expenses", "write");
    assert.deepEqual(m.getAccess("alice", "expenses"), ["read", "write"]);
});

test("hierarchy is per resource only", () => {
    const m = new AccessManager();
    m.grantAccess("alice", "payroll", "admin");
    assert.deepEqual(m.getAccess("alice", "expenses"), []);
});
