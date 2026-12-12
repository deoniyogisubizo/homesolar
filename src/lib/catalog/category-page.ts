/**
 * Products a category page renders before "Load more".
 *
 * Kept in its own plain module (not inside the client component) because the
 * server-rendered category page imports it too — a constant exported from a
 * "use client" file reaches the server as a client reference, which cannot be
 * used in queries.
 */
export const CATEGORY_PAGE_SIZE = 48;