import { browserFetch, browserAxios } from '../lib/browser-request';
import axios from 'axios';
import { providerReportPolicy } from '../../security-policy';
jest.mock('axios');

beforeEach(() => { process.env.NEXT_PUBLIC_API_URL = 'https://api.example.test'; jest.clearAllMocks(); });

test('API requests carry cookies and never expose a stored bearer', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true });
  await browserFetch('https://api.example.test/users/me', {headers:{Authorization:'Bearer old-secret'}});
  expect(fetch).toHaveBeenCalledWith('https://api.example.test/users/me', expect.objectContaining({
    credentials:'include', headers:{'x-browser-session':'1'},
  }));
});

test('external requests are never upgraded to credentialed API calls', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true });
  await browserFetch('https://api.example.test.evil.test/data');
  expect(fetch).toHaveBeenCalledWith('https://api.example.test.evil.test/data', {});
});

test('axios uses the same HttpOnly session contract', async () => {
  await browserAxios.post('https://api.example.test/missions/1/verify', {}, {headers:{Authorization:'Bearer old-secret'}});
  expect(axios.post).toHaveBeenCalledWith('https://api.example.test/missions/1/verify', {}, expect.objectContaining({
    withCredentials:true, headers:{'x-browser-session':'1'},
  }));
});

test('provider report policy does not accept arbitrary CSP directives from configuration', () => {
  process.env.CSP_FRAME_ORIGINS = "https://identity.example.test ; script-src *";
  const policy = providerReportPolicy('test-nonce');
  expect(policy).toContain('https://identity.example.test');
  expect(policy).not.toContain('script-src *');
  expect(policy).not.toContain('frame-src https:;');
  delete process.env.CSP_FRAME_ORIGINS;
});
