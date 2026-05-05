import assert from "node:assert/strict";
import test from "node:test";
import { FoodDelivery } from "./solution.ts";

function money2(n: number): number {
    return Math.round(n * 100) / 100;
}

test("getTotalCost matches scripted deliveries (cent-rounded)", () => {
    const billingSystem = new FoodDelivery();

    billingSystem.addDriver(1, 35.1);
    billingSystem.addDriver(2, 15.15);
    billingSystem.addDriver(3, 8.55);
    billingSystem.addDriver(4, 11.28);
    billingSystem.addDriver(5, 0.1);

    assert.equal(billingSystem.getTotalCost(), 0);

    billingSystem.recordDelivery(1, 0, 3600);
    billingSystem.recordDelivery(5, 0, 3600);
    billingSystem.recordDelivery(2, 0, 5400);
    billingSystem.recordDelivery(2, 4400, 6200);
    billingSystem.recordDelivery(5, 3600, 7200);
    billingSystem.recordDelivery(5, 7200, 10800);
    billingSystem.recordDelivery(5, 10800, 14400);
    billingSystem.recordDelivery(5, 14400, 18000);

    assert.equal(money2(billingSystem.getTotalCost()), 65.91);
});
