// Every value is in minutes since midnight or a duration in minutes.
// These are the only source of the booking rules' numbers; do not hardcode them elsewhere.

export const WORKDAY_START_MINUTES = 9 * 60 // 09:00
export const WORKDAY_END_MINUTES = 18 * 60 // 18:00

export const MIN_DURATION_MINUTES = 30
export const MAX_DURATION_MINUTES = 120

/** Step of the time grid offered in the UI. The server accepts any HH:mm. */
export const SLOT_STEP_MINUTES = 15

export const TITLE_MAX_LENGTH = 100
