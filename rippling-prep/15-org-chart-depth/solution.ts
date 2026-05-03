/**
 * Org chart from CEO (node `1`) — adjacency from parallel `managers` / `reportees` arrays, then BFS.
 *
 * **Depth:** shortest-path hop count from CEO (CEO = **0**, direct reports = **1**, …).
 *
 * **Farthest employees:** when level BFS cannot grow another level, the current `frontier` is every id at max depth.
 *
 * **Restructure:** anyone with depth **> `h`** is re-linked so their edge’s manager becomes the CEO; shallower nodes keep the same pairs.
 *
 * **Time / space:** building the map and each BFS pass are **O(n)** time and **O(n)** extra space for `n` edges.
 */

/** Problem statement: the org root is always employee id `1` (CEO). */
export const CEO_ID = 1;

/** Result of {@link maxOrgDepthFromCeo}: max hop count from CEO and every id sitting on that deepest layer. */
export type MaxOrgDepthFromCeoResult = {
    depth: number;
    /** Employee ids at the deepest reachable level from the CEO (ties all included). */
    farthestEmployees: number[];
};

/** Result of {@link restructureOrgTree}: same edges order as input, with some managers rewritten to the CEO. */
export type RestructuredOrgEdges = {
    managers: number[];
    reportees: number[];
};

function buildByManagerMap(managers: readonly number[], reportees: readonly number[]): Map<number, number[]> {
    const byManager = new Map<number, number[]>();
    for (let i = 0; i < managers.length; i++) {
        const managerId = managers[i];
        const reporteeId = reportees[i];
        let bucket = byManager.get(managerId);
        if (bucket === undefined) {
            bucket = [];
            byManager.set(managerId, bucket);
        }
        bucket.push(reporteeId);
    }
    return byManager;
}

/** Shortest-path depth from CEO for every node reachable in the adjacency map (tree-shaped input). */
function depthFromCeoByNode(byManager: Map<number, number[]>): Map<number, number> {
    const depthByNode = new Map<number, number>();
    depthByNode.set(CEO_ID, 0);
    const queue: number[] = [CEO_ID];
    for (let i = 0; i < queue.length; i++) {
        const m = queue[i];
        const d = depthByNode.get(m);
        if (d === undefined) {
            continue;
        }
        for (const r of byManager.get(m) ?? []) {
            if (!depthByNode.has(r)) {
                depthByNode.set(r, d + 1);
                queue.push(r);
            }
        }
    }
    return depthByNode;
}

/**
 * Returns max depth (in management hops) from the CEO and every employee id on that deepest level.
 *
 * @param managers - `managers[i]` is the manager id for edge `i`
 * @param reportees - `reportees[i]` is the reportee id for edge `i`
 */
export function maxOrgDepthFromCeo(managers: readonly number[], reportees: readonly number[]): MaxOrgDepthFromCeoResult {
    if (managers.length !== reportees.length) {
        throw new RangeError("managers and reportees must have the same length.");
    }

    const byManager = buildByManagerMap(managers, reportees);

    let depth = 0;
    let frontier: number[] = [CEO_ID];

    while (frontier.length > 0) {
        const nextFrontier: number[] = [];

        for (let j = 0; j < frontier.length; j++) {
            const managerNode = frontier[j];
            const reports = byManager.get(managerNode);
            if (reports === undefined) {
                continue;
            }
            for (let k = 0; k < reports.length; k++) {
                nextFrontier.push(reports[k]);
            }
        }

        if (nextFrontier.length === 0) {
            break;
        }

        frontier = nextFrontier;
        depth += 1;
    }

    return { depth, farthestEmployees: frontier.slice() };
}

/**
 * Copies the edge lists, rewriting each edge whose **reportee** sits deeper than `h` hops from the CEO
 * so that edge’s manager becomes {@link CEO_ID}. Edges whose reportee is at depth **≤ `h`** stay the same.
 *
 * @param h - non-negative integer; depth **strictly greater than** `h` triggers a rewrite to the CEO.
 */
export function restructureOrgTree(
    managers: readonly number[],
    reportees: readonly number[],
    h: number,
): RestructuredOrgEdges {
    if (managers.length !== reportees.length) {
        throw new RangeError("managers and reportees must have the same length.");
    }
    if (!Number.isInteger(h) || h < 0) {
        throw new RangeError("h must be a non-negative integer.");
    }

    const byManager = buildByManagerMap(managers, reportees);
    const depthByNode = depthFromCeoByNode(byManager);

    const nextManagers = managers.map((mgr, idx) => {
        const r = reportees[idx];
        const d = depthByNode.get(r);
        if (d === undefined) {
            return mgr;
        }
        return d > h ? CEO_ID : mgr;
    });

    return { managers: nextManagers, reportees: [...reportees] };
}
