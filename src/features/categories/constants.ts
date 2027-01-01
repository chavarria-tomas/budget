// Fixed, well-known id for the one category every device seeds on first launch —
// same pattern as accounts/constants.ts. A fixed id (rather than relying on
// getOrCreateCategory's name lookup) means two offline devices each seeding it before
// ever syncing still converge on the same category once they do, instead of ending up
// with two separate "Uncategorized" categories that happen to share a name.
export const UNCATEGORIZED_CATEGORY_ID = 'category-uncategorized';
export const UNCATEGORIZED_CATEGORY_NAME = 'Uncategorized';
