import { fireEvent, screen, waitFor } from '@testing-library/react';
import LoginPage from '../login/page';
import SignupPage from '../signup/page';
import ShopPage from '../shop/page';
import { configureNavigation, jsonResponse, renderWithToast, setUserToken } from '../testUtils';

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn(),
}));
jest.mock('../components/IdentityVerification', () => ({ __esModule: true, default: ({ disabled, onComplete }: { disabled: boolean; onComplete: (data: { verified: boolean; message: string; signup_identity_ticket: string }) => void }) => <button disabled={disabled} onClick={() => onComplete({ verified: true, message: '본인확인 완료', signup_identity_ticket: 'mock-identity-ticket' })}>휴대폰 본인확인</button> }));

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear(); sessionStorage.clear(); configureNavigation();
  window.history.replaceState({}, '', '/');
});
afterEach(() => jest.restoreAllMocks());

it('exchanges a fragment code with cookies and removes it from the URL', async () => {
  window.history.replaceState({}, '', '/login#code=single-use-login-code');
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
    jsonResponse({ message: '소셜 인증이 만료되었습니다.' }, 401),
  );
  renderWithToast(<LoginPage />);
  expect(await screen.findByText('소셜 인증이 만료되었습니다.')).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/social\/exchange$/),
    expect.objectContaining({ method: 'POST', credentials: 'include',
      body: JSON.stringify({ code: 'single-use-login-code' }) }));
  expect(window.location.hash).toBe('');
  expect(localStorage.getItem('token')).toBeNull();
});

it('does not accept an access token supplied in the login query string', () => {
  window.history.replaceState({}, '', '/login?token=untrusted-query-token');
  const fetchMock = jest.spyOn(globalThis, 'fetch');
  renderWithToast(<LoginPage />);
  expect(localStorage.getItem('token')).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('submits social signup with the HttpOnly proof cookies', async () => {
  window.history.replaceState({}, '', '/signup?ticket=single-use-signup-ticket');
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(
    String(input).endsWith('/account/verification-options') ? jsonResponse({ signup_enabled: true }) :
    String(input).endsWith('/regions') ? jsonResponse([{ id: 3, name: '경기도 용인시 기흥구' }]) :
      String(input).endsWith('/auth/social/info') ? jsonResponse({ provider: 'NAVER', nickname: '사회주민' }) : jsonResponse({ access_token: 'verified-social-token' }),
  ));
  renderWithToast(<SignupPage />);
  expect(await screen.findByText('네이버 계정으로 모여용을 시작하세요.')).toBeInTheDocument();
  await screen.findByRole('option', { name: '경기도 용인시 기흥구' });
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '3' } });
  fireEvent.click(screen.getByLabelText('서비스 이용약관 동의'));
  fireEvent.click(screen.getByLabelText('개인정보 수집·이용 동의'));
  expect(screen.getByRole('button', { name: '가입 완료' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '휴대폰 본인확인' }));
  fireEvent.click(screen.getByRole('button', { name: '가입 완료' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/social\/signup$/),
    expect.objectContaining({ credentials: 'include', method: 'POST' })));
  expect(await screen.findByText('가입을 완료했습니다')).toBeInTheDocument();
});

it.each(['NAVER', 'KAKAO'])('shows the existing %s account and exchanges only after confirmation', async provider => {
  const router=configureNavigation();
  window.history.replaceState({}, '', '/signup#existing=browser-bound-existing-code');
  const fetchMock=jest.spyOn(globalThis,'fetch').mockImplementation(input => Promise.resolve(
    String(input).endsWith('/regions') ? jsonResponse([]) :
    String(input).endsWith('/auth/social/existing') ? jsonResponse({provider,nickname:'기존이웃',region:'경기도 용인시 기흥구'}) :
    jsonResponse({access_token:'confirmed-existing-session'}),
  ));
  renderWithToast(<SignupPage />);
  expect(await screen.findByRole('heading',{name:'이미 가입된 계정'})).toBeInTheDocument();
  expect(screen.getByText(/기존이웃/)).toBeInTheDocument();
  expect(window.location.hash).toBe('');
  expect(localStorage.getItem('token')).toBeNull();
  expect(fetchMock.mock.calls.some(([url])=>String(url).endsWith('/auth/social/exchange'))).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'이 계정으로 로그인'}));
  await waitFor(()=>expect(localStorage.getItem('token')).toBe('confirmed-existing-session'));
  expect(router.replace).toHaveBeenCalledWith('/');
});

it('cancels an existing account login without creating a session', async () => {
  window.history.replaceState({}, '', '/signup#existing=browser-bound-existing-code');
  const fetchMock=jest.spyOn(globalThis,'fetch').mockImplementation(input=>Promise.resolve(
    String(input).endsWith('/regions') ? jsonResponse([]) : jsonResponse({provider:'NAVER',nickname:'기존이웃',region:null}),
  ));
  renderWithToast(<SignupPage />);
  fireEvent.click(await screen.findByRole('button',{name:'취소'}));
  expect(await screen.findByText(/로그인을 취소했습니다/)).toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url])=>String(url).endsWith('/auth/social/exchange'))).toBe(false);
  expect(localStorage.getItem('token')).toBeNull();
  expect(screen.getByRole('link',{name:'네이버로 시작하기'})).toHaveAttribute('href',expect.stringContaining('intent=signup'));
});

it('distinguishes provider configuration failure from a cancelled login', async () => {
  window.history.replaceState({}, '', '/login?error=oauth_configuration');
  renderWithToast(<LoginPage />);
  expect(await screen.findByText('소셜 로그인 설정을 확인 중입니다. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
});

it('reuses the purchase key after a lost response and blocks an in-flight double click', async () => {
  setUserToken();
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  let rejectPurchase: (error: Error) => void = () => {};
  let attempts = 0;
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = String(input);
    if (url.endsWith('/shop/products')) return Promise.resolve(jsonResponse([
      { id: 6, name: '카페 쿠폰', description: '음료', price: 40, category: 'COUPON' },
    ]));
    if (url.endsWith('/users/me')) return Promise.resolve(jsonResponse({ total_point: 120, is_admin: false }));
    if (url.endsWith('/buy') && attempts++ === 0) return new Promise<Response>((_, reject) => { rejectPurchase = reject; });
    return Promise.resolve(jsonResponse({}));
  });
  renderWithToast(<ShopPage />);
  const button = await screen.findByRole('button', { name: '교환' });
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole("button", { name: "확인" }));
  await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/buy"))).toHaveLength(1));
  fireEvent.click(button);
  expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/buy'))).toHaveLength(1);
  rejectPurchase(new Error('response lost'));
  expect(await screen.findByText('결과를 확인할 수 없습니다. 다시 시도하면 같은 요청으로 확인합니다.')).toBeInTheDocument();
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole('button', { name: '확인' }));
  expect(await screen.findByText('교환되었습니다! 마이페이지 쿠폰함에서 확인하세요.')).toBeInTheDocument();
  const calls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/buy'));
  expect(calls).toHaveLength(2);
  const keys = calls.map(([, options]) => (options?.headers as Record<string, string>)['Idempotency-Key']);
  expect(keys[0]).toMatch(/^[a-f0-9]{32}$/);
  expect(keys[1]).toBe(keys[0]);
  expect(sessionStorage.getItem('pending-purchase:6')).toBeNull();
});
