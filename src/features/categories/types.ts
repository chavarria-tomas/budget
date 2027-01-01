export interface Category {
  id: string;
  name: string;
  // Manual display order — unset until the user first reorders, falling back to
  // alphabetical until then.
  sortOrder?: number;
}
