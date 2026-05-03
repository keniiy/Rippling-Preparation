# Rippling interview prep

Repo layout: **`Readme.md`** (this file) + **`rippling-prep/`** (all code).  
Run commands from **`rippling-prep`**: `cd rippling-prep && npm install && npm test`

---

## Complexity at a glance

| # | Folder | Topic | **Time** | **Space** |
|---|--------|--------|----------|-----------|
| 01 | `01-overlap` | Pairwise interval overlap | **O(n²)** | **O(k)** pairs output |
| 02 | `02-average` | Average salary, then filter | **O(n)** | **O(k)** above-average rows |
| 03 | `03-first-duplicate` | First repeated transaction id (Set) | **O(n)** | **O(n)** Set |
| 04 | `04-frequency` | Count all ids with count > 1 | **O(n)** | **O(u)** unique ids in Map |
| 05 | `05-grouping` | Sum by company, sort totals | **O(n log n)** (sort dominates) | **O(c)** companies |
| 06 | `06-currency` | Wrong / unknown currency vs country | **O(n)** | **O(k)** mismatches |
| 07 | `07-missed-payroll` | Per-company date gaps | **O(n log n)** (sort per company) | **O(n)** grouped dates |
| 08 | `08-tax-brackets` | Progressive tax slices | **O(b log b)** (sort brackets) | **O(1)** extra |
| 09 | `09-effective-payroll` | Effective-dated rates × shifts | **O(n log n)** (sort + scan) | **O(n)** rate groups |
| 10 | `10-travel-system` | Maps, cents, overlap rules, min drivers | See below | **O(D + T)** maps |
| 11 | `11-bubble-sort` | Bubble sort (interview drill) | **O(n²)** | **O(1)** extra (in-place) |
| 12 | `12-credit-rule-system` | Expense rules, trip rollups, discriminated rules | **O(E + T·R)** | **O(E + T)** maps |
| 13 | `13-employee-access-manager` | Forward + reverse `Map→Map→Set` (shared `Set` refs) | **O(1)** / op avg | **O(E·R)** cells ×2 indexes |
| 14 | `14-idempotent-payroll-processor` | Idempotency record + 24h TTL; USD → whole cents; per-employee totals | **O(1)** / op avg | **O(keys + employees)** |
| 15 | `15-org-chart-depth` | Depth / farthest BFS; `restructureOrgTree` reparents depth **> h** to CEO | **O(n)** | **O(n)** |

**Travel system (folder 10), per operation**

| Method | Time | Space (extra) |
|--------|------|-----------------|
| `addDriver` | **O(1)** | — |
| `bookTrip` | **O(T)** same-driver overlap scan | — |
| `getTripCost` | **O(1)** | — |
| `getTotalCost` | **O(T)** | — |
| `getMinDriverNeeded` | **O(T)** | **O(active)** Set |

`n` = input size, `k` = output size, `u` = unique keys, `c` = companies, `b` = brackets, `D` = drivers, `T` = trips.

---

## Cheat sheet (rules of thumb)

| Pattern | Typical time |
|---------|----------------|
| Hash map get/set | **O(1)** average |
| One full pass | **O(n)** |
| Two **separate** full passes | **O(n)** (not O(n²)) |
| Nested loop, inner hits **all** `n` | **O(n²)** |
| Nested loop, inner hits a **slice** that sums to `n` total | **O(n)** |
| Sort | **O(n log n)** (often dominates whole solution) |
| Set / Map for membership or counts | **O(1)** average per op |

---

## Commands

```bash
cd rippling-prep
npm install
npm test              # travel-system tests
npm run demo:travel   # sample console output
```

---

## Edgar one-liner

> This runs in **O(___)** time because **___**, and **O(___)** extra space because **___**.
