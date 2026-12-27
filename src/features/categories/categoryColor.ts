// Zenburn-rooted categorical palette, same hues used in the reports charts (see
// features/reports/palette.ts) for visual consistency across the app.
const CATEGORY_COLORS = ['#9fc28f', '#8cd0d3', '#dfaf8f', '#d99a9a', '#dc9fcf', '#e0cf9f'];

/** Deterministic category -> color, so the same category always gets the same dot. */
export function colorForCategory(categoryId: string): string {
  let hash = 0;
  for (let i = 0; i < categoryId.length; i++) {
    hash = (hash * 31 + categoryId.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % CATEGORY_COLORS.length;
  return CATEGORY_COLORS[index];
}
