/** An optional CMS word, or the built-in one while the admin leaves it empty. */
export function wordOr(value: string | undefined, fallback: string): string {
  const text = value?.trim();
  return text === undefined || text === "" ? fallback : text;
}
