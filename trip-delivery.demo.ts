import { FoodDelivery } from "./trip-delivery.ts";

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

billingSystem.recordDelivery(1, 0, 3600); // Jan 1 1970 00:00:00 - Jan 1 1970 01:00:00 (UTC, epoch seconds)
billingSystem.recordDelivery(5, 0, 3600);
billingSystem.recordDelivery(2, 0, 5400); // 00:00 - 01:30
billingSystem.recordDelivery(2, 4400, 6200); // 01:13:20 - 01:43:20
billingSystem.recordDelivery(5, 3600, 7200);
billingSystem.recordDelivery(5, 7200, 10800);
billingSystem.recordDelivery(5, 10800, 14400);
billingSystem.recordDelivery(5, 14400, 18000);

const totalAfter = billingSystem.getTotalCost();
console.log(money2(totalAfter));

/** Cent-rounded line items: 35.10 + 0.10 + 22.73 + 7.58 + 4×0.10 = 65.91 */
const expectedTotal = 65.91;
console.assert(
    money2(totalAfter) === expectedTotal,
    `expected ${expectedTotal} after deliveries, got ${money2(totalAfter)} (raw ${totalAfter})`,
);
