export const DEFAULT_PAGE_SIZE = 20

// Fetch-all page sizes (used in dropdowns and form selects)
export const FETCH_ALL_PAGE_SIZE = 500
export const FETCH_ALL_LARGE_PAGE_SIZE = 1000

// Query stale times (ms)
const MS_PER_SECOND = 1_000
const SECONDS_PER_MINUTE = 60

export const STALE_TIME_SHORT = 30 * MS_PER_SECOND
export const STALE_TIME_MEDIUM = 5 * SECONDS_PER_MINUTE * MS_PER_SECOND
export const STALE_TIME_LONG = 30 * SECONDS_PER_MINUTE * MS_PER_SECOND
