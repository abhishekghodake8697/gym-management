/**
 * Checks whether an optional text field (such as Address or Emergency contact)
 * contains a real value rather than empty/placeholder markers.
 */
export function hasMeaningfulFieldValue(
  value: string | null | undefined
): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  if (trimmed === '-' || trimmed === '—') {
    return false;
  }
  if (trimmed.toLowerCase() === 'none') {
    return false;
  }
  return true;
}
