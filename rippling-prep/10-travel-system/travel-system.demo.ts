import { TravelSystem } from "./solution.ts";

const system = new TravelSystem();

system.addDriver("D1", 20); // $20/hr
system.addDriver("D2", 30); // $30/hr

system.bookTrip("T1", "D1", 0, 3_600_000); // 1 hour
system.bookTrip("T2", "D1", 3_600_000, 10_800_000); // 2 hours, starts when T1 ends (no overlap)
system.bookTrip("T3", "D2", 0, 1_800_000); // 0.5 hours

console.log(system.getTripCost("T1")); // => 20
console.log(system.getTotalCost("D1")); // => 60
console.log(system.getTotalCost("D2")); // => 15
