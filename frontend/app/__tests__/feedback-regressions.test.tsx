import { kstDateInput, activityDateUpdate } from "../lib/activity";
import { readAllPages } from "../lib/api";
import { render, screen, waitFor } from "@testing-library/react";
import CertificationImage from "../components/CertificationImage";

test("KST midnight dates survive editing and resubmission", () => {
  for (const timestamp of ["2026-10-26T15:00:00", "2026-10-26T15:00:00Z", "2026-10-27T00:00:00+09:00"]) {
    const input = kstDateInput(timestamp);
    expect(input).toBe("2026-10-27");
    expect(new Date(`${input}T00:00:00+09:00`).toISOString()).toBe("2026-10-26T15:00:00.000Z");
  }
});

test("title-only edit preserves exact timestamps and date edits use KST", () => {
  expect(activityDateUpdate("2026-10-27", "2026-10-27T03:30:00")).toBe("2026-10-27T03:30:00");
  expect(activityDateUpdate("2026-10-28", "2026-10-27T03:30:00")).toBe("2026-10-27T15:00:00.000Z");
  expect(activityDateUpdate("2026-10-28", "2026-10-27T03:30:00", true)).toBe("2026-10-28T14:59:59.000Z");
});

test("list loading includes later pages without losing records", async () => {
  const read = jest.fn(async (page: number) => page === 1 ? Array.from({length: 100}, (_, id) => id) : [100]);
  expect(await readAllPages(read)).toHaveLength(101);
  expect(read.mock.calls).toEqual([[1], [2]]);
});

test("certification image uses cookie credentials and releases its blob URL", async () => {
  localStorage.setItem("token", "test-token");
  const create = jest.fn(() => "blob:private-image");
  const revoke = jest.fn();
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke });
  const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, blob: async () => new Blob(["image"]) } as Response);
  const view = render(<CertificationImage src="/uploads/missions/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png" />);
  await waitFor(() => expect(screen.getByAltText("인증 사진")).toHaveAttribute("src", "blob:private-image"));
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/uploads/missions/"), expect.objectContaining({
    credentials: "include", headers: { "x-browser-session": "1" }, cache: "no-store",
  }));
  view.unmount();
  expect(revoke).toHaveBeenCalledWith("blob:private-image");
  fetchMock.mockRestore(); localStorage.clear();
});
