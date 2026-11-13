import ServiceIcon from "./ServiceIcon";
import { activityCategory, serviceCategories, type ServiceCategory } from "../lib/activity";

export function ActivityTypeIcon({ value }: { value?: string }) {
  const category = activityCategory(value);
  return <span className="activity-type-icon" role="img" aria-label={category.label}
    style={{ color: category.color, background: category.background }}>
    <ServiceIcon name={category.icon} />
  </span>;
}

export function ActivityCategorySelect({ value, onChange }: { value: ServiceCategory; onChange: (value: ServiceCategory) => void }) {
  return <label className="activity-category-select">봉사·활동 유형
    <select value={value} onChange={event => onChange(event.target.value as ServiceCategory)}>
      {serviceCategories.map(category => <option key={category.value} value={category.value}>{category.label}</option>)}
    </select>
  </label>;
}
