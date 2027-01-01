// Fixed, well-known id for the one category every device seeds on first launch —
// same pattern as accounts/constants.ts. A fixed id means two offline devices each
// seeding it before ever syncing still converge on the same category once they do,
// instead of ending up with two separate "Uncategorized" categories that happen to
// share a name.
export const UNCATEGORIZED_CATEGORY_ID = 'category-uncategorized';
export const UNCATEGORIZED_CATEGORY_NAME = 'Uncategorized';

// The one envelope every device seeds alongside the category above — transactions and
// recurring rules always reference a specific envelope (never a bare category), so
// this is what "leave it uncategorized" falls back to. Same fixed-id reasoning as the
// category id: deterministic convergence across devices that seed it independently.
export const UNCATEGORIZED_ENVELOPE_SERIES_ID = 'envelope-uncategorized';
