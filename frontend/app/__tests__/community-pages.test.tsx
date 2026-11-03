import { fireEvent, screen, waitFor } from "@testing-library/react";
import PostsPage from "../posts/page";
import PostDetailPage from "../posts/[id]/ClientPage";
import {
  configureNavigation,
  jsonResponse,
  renderWithToast,
  setUserToken,
} from "../testUtils";

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  usePathname: jest.fn(),
  useSearchParams: jest.fn(),
}));

describe("동네 소식 및 게시글", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, "", "/");
    jest.clearAllMocks();
    configureNavigation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([true, false])("익명 작성자 ID 없이 본인에게만 수정 버튼을 표시한다: %s", async (owner) => {
    setUserToken();
    configureNavigation("/posts/12", "id=12");
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/users/me")) return Promise.resolve(jsonResponse({ id: 7, is_admin: false }));
      if (url.endsWith("/posts/12")) return Promise.resolve(jsonResponse({
        id: 12, title: "익명 글", content: "본문", user_id: null, is_owner: owner,
        region_id: 1, post_type: "GENERAL", created_at: "2026-11-02T00:00:00", author_nickname: "익명 주민"
      }));
      return Promise.resolve(jsonResponse([]));
    });
    renderWithToast(<PostDetailPage />);
    await screen.findByRole("heading", { name: "익명 글" });
    expect(Boolean(screen.queryByRole("button", { name: "수정" }))).toBe(owner);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/posts\/12$/),
      expect.objectContaining({ credentials: "include", headers: { "x-browser-session": "1" } }));
  });

  it("게시글 목록에서 유형 탭과 검색 조건으로 목록을 다시 요청한다", async () => {
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      if (String(input).endsWith("/regions")) {
        return Promise.resolve(jsonResponse([{ id: 1, name: "기흥구" }]));
      }
      return Promise.resolve(
        jsonResponse({
          items: [{
            id: 5,
            title: "우리 동네 산책 소식",
            content: "공원에서 만나요",
            user_id: 2,
            region_id: 1,
            post_type: "GENERAL",
            issue_status: null,
            created_at: "2026-10-13T00:00:00",
            is_notice: false,
            author_nickname: "이웃",
          }],
          total_pages: 1,
          current_page: 1,
        }),
      );
    });
    renderWithToast(<PostsPage />);

    expect(await screen.findByText("우리 동네 산책 소식")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /생활 의견/ }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("post_type=ISSUE"),
        expect.objectContaining({ signal: expect.anything() }),
      ),
    );

    fireEvent.change(screen.getByPlaceholderText("궁금한 소식이나 내용을 검색해 보세요!"), {
      target: { value: "공원" },
    });
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("search=%EA%B3%B5%EC%9B%90"),
        expect.objectContaining({ signal: expect.anything() }),
      ),
    );
  });

  it("로그인 사용자가 게시글을 작성하면 게시글 API에 분류와 본문을 전송한다", async () => {
    setUserToken();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/regions")) {
        return Promise.resolve(jsonResponse([{ id: 1, name: "기흥구" }]));
      }
      if (url.endsWith("/users/me")) {
        return Promise.resolve(jsonResponse({ is_admin: false }));
      }
      if (url.endsWith("/posts") && init?.method === "POST") {
        return Promise.resolve(jsonResponse({ id: 11 }));
      }
      return Promise.resolve(
        jsonResponse({ items: [], total_pages: 1, current_page: 1 }),
      );
    });
    renderWithToast(<PostsPage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "게시물 작성" }),
    );
    fireEvent.change(screen.getByPlaceholderText("게시물의 제목을 입력해 주세요."), {
      target: { value: "주말 플리마켓" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("내용을 입력해 주세요."),
      { target: { value: "이번 주말에 만나요." } },
    );
    fireEvent.click(screen.getByRole("button", { name: "게시물 등록하기" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/posts$/),
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const [, options] = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith("/posts") && init?.method === "POST",
    )!;
    expect(JSON.parse(String(options?.body))).toMatchObject({
      title: "주말 플리마켓",
      content: "이번 주말에 만나요.",
      post_type: "GENERAL",
      is_notice: false,
    });
  });

  it("비로그인 사용자는 게시글 상세 진입 시 로그인 화면으로 이동한다", () => {
    const router = configureNavigation("/", "id=12");
    renderWithToast(<PostDetailPage />);

    expect(router.replace).toHaveBeenCalledWith("/login");
    expect(screen.getByText("상세 내용을 보려면 로그인이 필요합니다.")).toBeInTheDocument();
  });

  it("로그인 사용자는 게시글 상세와 댓글을 불러오고 공감을 토글한다", async () => {
    setUserToken();
    configureNavigation("/", "id=12");
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/users/me")) {
        return Promise.resolve(jsonResponse({ is_admin: false }));
      }
      if (url.endsWith("/posts/12")) {
        return Promise.resolve(jsonResponse({
          id: 12, title: "생활 소음 개선 제안", content: "저녁 시간 소음을 줄여주세요.",
          user_id: 8, region_id: 1, post_type: "ISSUE", issue_status: "REVIEW",
          admin_memo: null, created_at: "2026-10-13T00:00:00", updated_at: null,
          is_notice: false, author_nickname: "주민",
          author_profile_image_url: "/uploads/profile_" + "a".repeat(32) + ".png",
          email: "must-not-show@example.test",
        }));
      }
      if (url.includes("/workspace?page=")) {
        return Promise.resolve(jsonResponse({ brief: null, can_edit: false, can_contribute: false,
          counts: { EXPERIENCE: 0, EVIDENCE: 0, ALTERNATIVE: 0, CONCERN: 0 }, participant_count: 0, total: 0, items: [], mine: [] }));
      }
      if (url.includes("/comment-page?")) {
        return Promise.resolve(jsonResponse({items:[
          { id: 4, content: "함께 의견을 모아요.", user_id: 3, author_nickname:"이웃", created_at: "2026-10-13T00:00:00", parent_id:null },
        ],total:1,total_pages:1,current_page:1,page_size:6}));
      }
      if (url.endsWith("/like/status")) {
        return Promise.resolve(jsonResponse({ like_count: 2, liked: false }));
      }
      if (url.endsWith("/follow/status")) {
        return Promise.resolve(jsonResponse({ following: false }));
      }
      if (url.endsWith("/like") && init?.method === "POST") {
        return Promise.resolve(jsonResponse({ like_count: 3, liked: true }));
      }
      if (url.endsWith("/posts/12/comments") && init?.method === "POST") {
        return Promise.resolve(jsonResponse({
          id: 15,
          content: "저도 함께 참여할게요.",
          user_id: 7,
          created_at: "2026-10-13T00:00:00",
        }));
      }
      return Promise.resolve(jsonResponse([]));
    });
    renderWithToast(<PostDetailPage />);

    expect(await screen.findByRole("heading", { name: "생활 소음 개선 제안" })).toBeInTheDocument();
    expect(screen.getByRole('group',{name:'작성자'})).toHaveTextContent('주민');
    expect(screen.getByRole('img',{name:'프로필 사진'})).toHaveAttribute('src',expect.stringContaining('/uploads/profile_'));
    expect(screen.queryByText('must-not-show@example.test')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url])=>/\/users\/\d+(?:\/|$)/.test(String(url)))).toBe(false);
    expect(await screen.findByText("함께 의견을 모아요.")).toBeInTheDocument();
    const likeButton = screen.getByRole("button", { name: /좋아요/ });
    fireEvent.click(likeButton);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/posts\/12\/like$/),
        expect.objectContaining({ method: "POST" }),
      ),
    );
    fireEvent.change(screen.getByPlaceholderText("따뜻한 댓글을 남겨주세요."), {
      target: { value: "저도 함께 참여할게요." },
    });
    fireEvent.click(screen.getByRole("button", { name: "댓글 등록" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/posts\/12\/comments$/),
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });
});
