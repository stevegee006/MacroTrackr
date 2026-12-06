// Readable names for USDA FoodData Central branded foods. Their
// descriptions are often all capitals and generic ("BEEF"), so a search
// lists several identical rows told apart only by the brand line.

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);

/** "GROUND BEEF WITH ONIONS" → "Ground Beef with Onions". Text that already has lower case is kept. */
export function usdaTitleCase(text: string): string {
  const s = text.trim().replace(/\s+/g, ' ');
  if (/\p{Ll}/u.test(s)) return s;
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

/**
 * The name to show for a USDA food: the description in title case, led by
 * the brand name when the description is only a word or two and doesn't
 * already include it ("BEEF" from IMPOSSIBLE → "Impossible Beef").
 */
export function usdaFoodName(food: { description: string; brandName?: string | null; subbrandName?: string | null }): string {
  const desc = usdaTitleCase(food.description);
  const brand = [food.brandName, food.subbrandName]
    .filter((b): b is string => !!b && !!b.trim())
    .map(usdaTitleCase)
    .join(' ');
  if (!brand || desc.split(' ').length > 2 || desc.toLowerCase().includes(brand.toLowerCase())) return desc;
  return `${brand} ${desc}`;
}
