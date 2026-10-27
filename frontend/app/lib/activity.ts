export const serviceCategories = [
  { value: "ENVIRONMENT", label: "환경 정화", icon: "trash", color: "#27866b", background: "#ddf4e9" },
  { value: "ANIMAL", label: "동물 보호", icon: "paw", color: "#b87a42", background: "#fae8d8" },
  { value: "CARE", label: "생활 지원·돌봄", icon: "heart", color: "#ce627b", background: "#ffe2e9" },
  { value: "EDUCATION", label: "교육·멘토링", icon: "note", color: "#477dc0", background: "#ddecff" },
  { value: "CULTURE", label: "문화·행사", icon: "star", color: "#db7937", background: "#ffe7d4" },
  { value: "SAFETY", label: "안전·재난 지원", icon: "certification", color: "#8865b8", background: "#eee3fa" },
  { value: "RURAL", label: "농촌 일손 돕기", icon: "leaf", color: "#699740", background: "#eaf3d9" },
  { value: "OTHER", label: "기타 활동", icon: "user_group", color: "#60778e", background: "#e5edf4" },
] as const;

export type ServiceCategory = typeof serviceCategories[number]["value"];
export type ActivityPlace = { location_address: string; latitude: number | null; longitude: number | null };
export const emptyPlace: ActivityPlace = { location_address: "", latitude: null, longitude: null };
export const activityCategory = (value?: string) => serviceCategories.find(category => category.value === value) || serviceCategories[7];
