import type { Query } from "@tanstack/react-query";

/** Poll every `ms` while the RPC answers; once a fetch fails, slow to once a minute so a dead or
 *  unreachable cluster isn't hammered (and the console isn't flooded) until it comes back. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const poll = (ms: number) => (q: Query<any, any, any, any>) => (q.state.status === "error" ? Math.max(ms, 60_000) : ms);
