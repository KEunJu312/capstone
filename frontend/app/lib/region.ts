export function shortRegion(name?: string | null) {
  return name?.replace(/^경기도\s*/, "").replace(/^용인시\s*/, "").trim() || "지역 미등록";
}
export type RegionFilter = "all" | { district: string };

const browseKey = "moyeoyong-browse-region";
const districts = ["기흥구", "수지구", "처인구"];
function isDistrict(value: unknown): value is { district: string } {
  return !!value && typeof value === "object" && "district" in value && typeof value.district === "string" && districts.includes(value.district);
}

export function readBrowseRegion(home: RegionFilter = "all") {
  const fallback = { selected: home, previous: home === "all" ? { district: "기흥구" } : home };
  try {
    const saved = JSON.parse(localStorage.getItem(browseKey) || "null");
    if (saved && (saved.selected === "all" || isDistrict(saved.selected)) && isDistrict(saved.previous)) {
      return { selected: saved.selected as RegionFilter, previous: saved.previous as { district: string } };
    }
  } catch { /* Storage may be unavailable; the current page still works. */ }
  return fallback;
}

export function saveBrowseRegion(selected: RegionFilter, previous: { district: string }) {
  if ((selected !== "all" && !isDistrict(selected)) || !isDistrict(previous)) return;
  try { localStorage.setItem(browseKey, JSON.stringify({ selected, previous: selected === "all" ? previous : selected })); } catch { /* Keep the in-page selection when storage is blocked. */ }
}

// Reset only after successful login, including social signup/exchange.
export function resetBrowseRegion() {
  try { localStorage.removeItem(browseKey); } catch { /* Browser storage can be disabled. */ }
}

