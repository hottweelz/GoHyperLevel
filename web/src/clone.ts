/** All editor drafts and settings are trees of plain objects, arrays and scalar values. */
export function cloneCompat<T>(value: T): T {
  if (typeof globalThis.structuredClone === 'function') return globalThis.structuredClone(value);
  // Preserve optional fields with undefined values, including an absent top-level setting.
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(cloneCompat) as T;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, cloneCompat(child)])) as T;
}
