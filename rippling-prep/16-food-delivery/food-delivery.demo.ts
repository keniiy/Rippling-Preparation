/**
 * Manual smoke run — requires {@link FoodDelivery} instance before any `billingSystem.*` calls.
 *
 * ```bash
 * cd rippling-prep && npx tsx 16-food-delivery/food-delivery.demo.ts
 * ```
 */
import { FoodDelivery } from "./solution.ts";

function money2(n: number): number {
    return Math.round(n * 100) / 100;
}

const billingSystem = new FoodDelivery();

billingSystem.addDriver(1, 35.1);
billingSystem.addDriver(2, 15.15);
billingSystem.addDriver(3, 8.55);
billingSystem.addDriver(4, 11.28);
billingSystem.addDriver(5, 0.1);

const totalBefore = billingSystem.getTotalCost();
console.log(totalBefore);
console.assert(totalBefore === 0, `expected 0 before deliveries, got ${totalBefore}`);

billingSystem.recordDelivery(1, 0, 3600);
billingSystem.recordDelivery(5, 0, 3600);
billingSystem.recordDelivery(2, 0, 5400);
billingSystem.recordDelivery(2, 4400, 6200);
billingSystem.recordDelivery(5, 3600, 7200);
billingSystem.recordDelivery(5, 7200, 10800);
billingSystem.recordDelivery(5, 10800, 14400);
billingSystem.recordDelivery(5, 14400, 18000);

const totalAfter = billingSystem.getTotalCost();
console.log(money2(totalAfter));

console.assert(money2(totalAfter) === 65.91, `expected 65.91, got ${money2(totalAfter)}`);
