/**
 * Problem 2 — Employees above average salary
 *
 * READ:  { name, salary }[]
 * SPOT:  Two **separate** passes → O(n), not O(n²). Never re-sum salaries inside the filter loop.
 *
 * Complexity: O(n) time, O(k) space for k rows above average.
 */

export interface Employee {
    name: string;
    salary: number;
}

export interface EmployeeAverageSalary extends Employee {
    dif: number;
}

export const getEmployeesAboveAverageSalary = (
    employees: readonly Employee[],
): EmployeeAverageSalary[] => {
    if (employees.length === 0) {
        return [];
    }

    // Step 1: total salary in one pass (O(n))
    let sum = 0;
    for (const e of employees) {
        sum += e.salary;
    }

    // Step 2: average once — reused by everyone (O(1) per employee conceptually)
    const average = sum / employees.length;

    // Step 3: second pass — collect above average (O(n))
    const result: EmployeeAverageSalary[] = [];
    for (const e of employees) {
        if (e.salary > average) {
            result.push({ ...e, dif: e.salary - average });
        }
    }

    return result;
};
