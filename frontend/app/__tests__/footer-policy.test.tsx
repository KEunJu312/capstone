import { fireEvent, render, screen } from '@testing-library/react';
import SiteFooter from '../components/SiteFooter';
import PoliciesPage from '../support/policies/page';
import { configureNavigation } from '../testUtils';

jest.mock('next/navigation', () => ({ useRouter: jest.fn(), usePathname: jest.fn(), useSearchParams: jest.fn() }));

it.each(['terms', 'privacy', 'operation', 'location'])('footer policy %s opens its content directly', policy => {
  configureNavigation('/support/policies', `policy=${policy}`);
  render(<><SiteFooter /><PoliciesPage /></>);
  expect(screen.getByRole('link', { name: policy === 'terms' ? '이용약관' : policy === 'privacy' ? '개인정보처리방침' : policy === 'operation' ? '운영 정책' : '위치기반서비스 이용약관' })).toHaveAttribute('href', `/support/policies?policy=${policy}`);
  expect(screen.getAllByRole('article')[0]).toBeVisible();
  expect(screen.getByRole('button', { pressed: true })).toBeVisible();
  expect(screen.getByText(/운영 검토용 초안입니다/)).toBeVisible();
});

it('unknown policy stays unselected and tabs navigate to a valid document', () => {
  const router = configureNavigation('/support/policies', 'policy=unknown');
  render(<PoliciesPage />);
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '운영 정책' }));
  expect(router.replace).toHaveBeenCalledWith('/support/policies?policy=operation');
});
