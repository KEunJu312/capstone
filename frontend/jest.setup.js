import '@testing-library/jest-dom'

if (!global.fetch) {
  global.fetch = jest.fn()
}
// jsdom does not implement the native dialog lifecycle.
Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function () { this.setAttribute("open", ""); } });
Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function () { this.removeAttribute("open"); } });
