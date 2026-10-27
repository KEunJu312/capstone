import SeedIcon from "./SeedIcon";
import { activityCategory, serviceCategories, type ServiceCategory } from "../lib/activity";

export function ActivityTypeIcon({ value }: { value?: string }) {
  const category = activityCategory(value);
  return <span className="activity-type-icon" role="img" aria-label={category.label}
    style={{ color: category.color, background: category.background }}>
    {category.icon === "paw" ? (
      // SEED has no animal icon; use a vector paw instead of platform emoji.
      <svg width="32" height="32" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
        <ellipse cx="7" cy="12" rx="3.5" ry="4.5" transform="rotate(-25 7 12)" />
        <ellipse cx="13" cy="7" rx="3" ry="4" /><ellipse cx="21" cy="8" rx="3" ry="4" />
        <ellipse cx="26" cy="14" rx="3.5" ry="4.5" transform="rotate(25 26 14)" />
        <path d="M8 23c0-4 5-10 8-10s8 6 8 10c0 6-5 3-8 3s-8 3-8-3Z" />
      </svg>
    ) : <SeedIcon name={category.icon} />}
  </span>;
}

export function ActivityCategorySelect({ value, onChange }: { value: ServiceCategory; onChange: (value: ServiceCategory) => void }) {
  return <label className="activity-category-select">봉사·활동 유형
    <select value={value} onChange={event => onChange(event.target.value as ServiceCategory)}>
      {serviceCategories.map(category => <option key={category.value} value={category.value}>{category.label}</option>)}
    </select>
  </label>;
}
