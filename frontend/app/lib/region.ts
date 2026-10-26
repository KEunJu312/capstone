export function shortRegion(name?: string | null) {
  return name?.replace(/^경기도\s*/, "").replace(/^용인시\s*/, "").trim() || "지역 미등록";
}
export type RegionFilter = "all" | { district: string };

