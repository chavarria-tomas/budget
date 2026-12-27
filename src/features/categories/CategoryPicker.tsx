import { CATEGORY_DATALIST_ID } from './CategoryDatalist';

interface CategoryPickerProps {
  value: string;
  onChange: (name: string) => void;
  id?: string;
}

export default function CategoryPicker({ value, onChange, id }: CategoryPickerProps) {
  return (
    <input
      id={id}
      list={CATEGORY_DATALIST_ID}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Pick existing or type a new category"
      autoComplete="off"
    />
  );
}
