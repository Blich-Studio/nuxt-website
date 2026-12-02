// The display name rule, as the gateway applies it: control, zero-width and
// direction-override characters are removed, the rest is trimmed, and 1 to 100
// characters must remain. Any other character is allowed. The gateway decides;
// this copy only saves the reader a round trip.
const UNPRINTABLE = /[\p{Cc}\p{Cf}\u2028\u2029]/gu

export const READER_NAME_MAX_LENGTH = 100
/** The longest typed value the exchange reads at all. */
export const READER_NAME_MAX_RAW_LENGTH = 400

export function cleanReaderName(value: string): string {
  return value.replace(UNPRINTABLE, '').trim()
}

/** Why a typed name cannot be used, or undefined when it can. Length is counted by character. */
export function readerNameProblem(value: string): 'empty' | 'too-long' | undefined {
  if (value.length > READER_NAME_MAX_RAW_LENGTH) return 'too-long'
  const length = Array.from(cleanReaderName(value)).length
  if (length === 0) return 'empty'
  return length > READER_NAME_MAX_LENGTH ? 'too-long' : undefined
}
