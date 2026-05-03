import assert from "node:assert/strict";
import test from "node:test";
import { TravelSystem } from "./solution.ts";

test("getMinDriverNeeded returns distinct drivers with overlapping trips", () => {
    const s = new TravelSystem();
    s.addDriver("D1", 20);
    s.addDriver("D2", 30);
    s.bookTrip("T1", "D1", 0, 3_600_000);
    s.bookTrip("T2", "D2", 0, 1_800_000);
    assert.equal(s.getMinDriverNeeded(0), 2);
    assert.equal(s.getMinDriverNeeded(900_000), 2);
});

test("getMinDriverNeeded: same driver double-book overlapping trips is rejected", () => {
    const s = new TravelSystem();
    s.addDriver("D1", 20);
    s.bookTrip("T1", "D1", 0, 3_600_000);
    assert.throws(
        () => s.bookTrip("T2", "D1", 0, 1_800_000),
        /already has a trip that overlaps/,
    );
});

test("getMinDriverNeeded: distinct count stays 1 when same driver has sequential trips", () => {
    const s = new TravelSystem();
    s.addDriver("D1", 20);
    s.bookTrip("T1", "D1", 0, 3_600_000);
    s.bookTrip("T2", "D1", 3_600_000, 7_200_000);
    assert.equal(s.getMinDriverNeeded(0), 1);
    assert.equal(s.getMinDriverNeeded(3_599_999), 1);
    assert.equal(s.getMinDriverNeeded(3_600_000), 1);
    assert.equal(s.getMinDriverNeeded(7_200_000), 0);
});

test("half-open interval: active at start, inactive at exact endTime", () => {
    const s = new TravelSystem();
    s.addDriver("D1", 20);
    s.bookTrip("T1", "D1", 1_000_000, 2_000_000);
    assert.equal(s.getMinDriverNeeded(1_000_000), 1);
    assert.equal(s.getMinDriverNeeded(1_999_999), 1);
    assert.equal(s.getMinDriverNeeded(2_000_000), 0);
});

test("getMinDriverNeeded rejects invalid timestamps", () => {
    const s = new TravelSystem();
    assert.throws(() => s.getMinDriverNeeded(Number.NaN), /finite number/);
    assert.throws(() => s.getMinDriverNeeded(1.5), /integer epoch/);
    assert.throws(() => s.getMinDriverNeeded(-1), /non-negative/);
});

test("entity ids trim for map keys and lookups", () => {
    const s = new TravelSystem();
    s.addDriver("  D1  ", 20);
    s.bookTrip("T1", " D1 ", 0, 3_600_000);
    assert.equal(s.getTotalCost("D1"), 20);
    assert.equal(s.getTripCost(" T1 "), 20);
});

test("entity id rejects ASCII control characters", () => {
    const s = new TravelSystem();
    assert.throws(() => s.addDriver("D\x01", 10), /control characters/);
});

test("entity id rejects empty and oversize", () => {
    const s = new TravelSystem();
    assert.throws(() => s.addDriver("   ", 10), /non-empty/);
    assert.throws(() => s.addDriver("x".repeat(129), 10), /maximum length/);
});

test("same driver may book back-to-back trips (touching endpoints, no overlap)", () => {
    const s = new TravelSystem();
    s.addDriver("D1", 20);
    s.bookTrip("A", "D1", 0, 100);
    s.bookTrip("B", "D1", 100, 200);
    assert.equal(s.getMinDriverNeeded(50), 1);
    assert.equal(s.getMinDriverNeeded(100), 1);
});

test("different drivers may overlap in time", () => {
    const s = new TravelSystem();
    s.addDriver("D1", 20);
    s.addDriver("D2", 30);
    s.bookTrip("T1", "D1", 0, 3_600_000);
    s.bookTrip("T2", "D2", 0, 3_600_000);
    assert.equal(s.getMinDriverNeeded(0), 2);
});
