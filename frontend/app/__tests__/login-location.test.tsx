import { currentPosition } from '../lib/location';
import { prepareLoginHistory } from '../lib/loginHistory';

beforeEach(() => {
  window.history.replaceState({}, '', '/login');
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
});
afterEach(() => jest.restoreAllMocks());

test('login seeds Home and Back handler is removed when leaving', () => {
  const replace = jest.spyOn(window.history, 'replaceState');
  const push = jest.spyOn(window.history, 'pushState');
  const back = jest.fn();
  const cleanup = prepareLoginHistory(back);
  expect(replace).toHaveBeenCalledWith({}, '', '/');
  expect(push).toHaveBeenCalledWith({ loginReturnHome: true }, '', '/login');
  window.dispatchEvent(new PopStateEvent('popstate'));
  expect(back).toHaveBeenCalledTimes(1);
  cleanup();
  window.dispatchEvent(new PopStateEvent('popstate'));
  expect(back).toHaveBeenCalledTimes(1);
  prepareLoginHistory(back)();
  expect(push).toHaveBeenCalledTimes(1);
});

test('HTTP does not ask the browser for a location', async () => {
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });
  const read = jest.fn();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: read } });
  await expect(currentPosition()).rejects.toThrow('HTTPS');
  expect(read).not.toHaveBeenCalled();
});

test('inaccurate desktop fix is measured again without accepting an inaccurate result', async () => {
  const read = jest.fn().mockImplementationOnce(success => success({ coords: { accuracy: 2000 } }))
    .mockImplementationOnce(success => success({ coords: { accuracy: 100 } }));
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: read } });
  expect((await currentPosition()).coords.accuracy).toBe(100);
  expect(read).toHaveBeenCalledTimes(2);
  expect(read.mock.calls[0][2]).toEqual({ enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
  expect(read.mock.calls[1][2]).toEqual({ enableHighAccuracy: false, maximumAge: 0, timeout: 15000 });
  read.mockImplementation(success => success({ coords: { accuracy: 2000 } }));
  await expect(currentPosition()).rejects.toThrow('500m');
});

test('denied permission gives a specific message without retry', async () => {
  const read = jest.fn((_success, fail) => fail({ code: 1 }));
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: read } });
  await expect(currentPosition()).rejects.toThrow('위치 접근을 허용');
  expect(read).toHaveBeenCalledTimes(1);
});

test.each([2, 3])('unavailable or timed out high accuracy (%s) retries and accepts only an accurate fix', async code => {
  const read = jest.fn().mockImplementationOnce((_success, fail) => fail({ code }))
    .mockImplementationOnce(success => success({ coords: { accuracy: 120 } }));
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: read } });
  expect((await currentPosition()).coords.accuracy).toBe(120);
  expect(read).toHaveBeenCalledTimes(2);
  expect(read.mock.calls[1][2].enableHighAccuracy).toBe(false);
});

test('failed desktop fallback explains device settings without accepting a location', async () => {
  const read = jest.fn((_success, fail) => fail({ code: 2 }));
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: read } });
  await expect(currentPosition()).rejects.toThrow('휴대폰');
  expect(read).toHaveBeenCalledTimes(2);
});

test('failed mobile location gives browser guidance without Windows-only instructions', async () => {
  const read = jest.fn((_success, fail) => fail({ code: 3 }));
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: read } });
  await expect(currentPosition()).rejects.toThrow('Safari 또는 Chrome');
  await expect(currentPosition()).rejects.not.toThrow('Windows');
});
