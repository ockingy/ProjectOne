/** "£1,084.5" -> 1084.5. Null unless it is a non-negative amount with at most 2 decimals. */
export function parsePounds(input: string): number | null {
  const cleaned = input.replace(/[£,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Number(cleaned);
}
