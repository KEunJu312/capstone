import { render, screen, within, waitFor } from "@testing-library/react";
import SearchPage from "../search/page";
import { jsonResponse } from "../testUtils";

describe("통합 검색", () => {
  afterEach(() => jest.restoreAllMocks());

  it("빈 검색어는 API를 호출하지 않는다", async () => {
    const fetchMock = jest.spyOn(globalThis, "fetch");
    render(await SearchPage({ searchParams: Promise.resolve({ q: "  " }) }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText("검색어를 입력해 주세요.")).toBeInTheDocument();
  });

  it("세 영역을 검색하고 상품은 이름·설명으로 필터링한다", async () => {
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation(async input => {
      const url = String(input);
      if (url.endsWith("/regions")) return jsonResponse([]);
      if (url.includes("/shop/products")) return jsonResponse([
        { id: 3, name: "커피", description: "동네 카페", price: 100 },
        { id: 4, name: "빵", description: "베이커리", price: 50 },
      ]);
      return jsonResponse({ items: [{ id: 1, title: "동네 산책", content: "같이 걸어요" }], total_count: 1, total_pages: 1 });
    });
    render(await SearchPage({ searchParams: Promise.resolve({ q: "동네" }) }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    await screen.findByRole("link", { name: /커피/ });
    expect(screen.getByRole("link", { name: /커피/ })).toHaveAttribute("href", "/shop?search=%EB%8F%99%EB%84%A4");
    expect(screen.queryByRole("link", { name: /빵/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /커피/ })).toHaveTextContent("100P");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("search=%EB%8F%99%EB%84%A4"))).toBe(true);
  });

  it("한 영역의 API 오류가 다른 검색 결과를 숨기지 않는다", async () => {
    jest.spyOn(globalThis, "fetch").mockImplementation(async input => {
      const url = String(input);
      if (url.endsWith("/regions")) return jsonResponse([]);
      if (url.includes("/posts?")) return jsonResponse({}, 500);
      if (url.includes("/shop/products")) return jsonResponse([]);
      return jsonResponse({ items: [{ id: 7, title: "봉사 활동" }], total_count: 12, total_pages: 2 });
    });
    render(await SearchPage({ searchParams: Promise.resolve({ q: "봉사" }) }));
    expect(await screen.findByText("검색 결과를 불러오지 못했습니다. 잠시 후 다시 검색해 주세요.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /봉사 활동/ })).toHaveAttribute("href", "/volunteers/7");
    expect(within(screen.getByRole("navigation", { name: "검색 결과 페이지" })).getByRole("link", { name: /다음/ })).toHaveAttribute("href", "/search?q=%EB%B4%89%EC%82%AC&page=2");
  });
});
