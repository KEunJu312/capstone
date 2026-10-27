import '@testing-library/jest-dom'

Object.defineProperty(window, 'matchMedia', { writable: true, value: jest.fn(query => ({
  matches: false, media: query, onchange: null, addListener: jest.fn(), removeListener: jest.fn(),
  addEventListener: jest.fn(), removeEventListener: jest.fn(), dispatchEvent: jest.fn(),
})) });

if (!global.fetch) {
  global.fetch = jest.fn()
}
// jsdom does not implement the native dialog lifecycle.
Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function () { this.setAttribute("open", ""); } });
Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function () { this.removeAttribute("open"); } });
