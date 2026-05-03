/**
 * Problem 1 — Employee overlap detection
 *
 * READ:  Array of { name, in, out } windows (treat as half-open [in, out) if you align with payroll).
 * DRAW:  Two segments on a timeline; overlap is a band, not just touching depending on rule.
 * SPOT:  Pairwise comparison → nested loop pattern.
 *
 * Overlap (inclusive endpoints, common interview form):
 *   A.in < B.out && A.out > B.in
 *
 * Complexity: O(n²) time (every unordered pair), O(k) space for k result pairs.
 */

export interface EmployeeWindow {
    name: string;
    in: number;
    out: number;
}

/** Returns name pairs that overlap (i < j only, no duplicate pairs). */
export const findOverlappingEmployees = (input: readonly EmployeeWindow[]): string[][] => {
    const overlappingEmployees: string[][] = [];

    // Step 1: outer employee index
    for (let i = 0; i < input.length; i += 1) {
        // Step 2: inner only looks at employees after i (avoids double work & self-pairs)
        for (let j = i + 1; j < input.length; j += 1) {
            const a = input[i];
            const b = input[j];

            // Step 3: interval overlap test
            if (a.in < b.out && a.out > b.in) {
                overlappingEmployees.push([a.name, b.name]);
            }
        }
    }

    return overlappingEmployees;
};
