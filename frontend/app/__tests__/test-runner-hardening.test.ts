import { execFileSync } from "node:child_process";

it("rejects deepmerge prototype poisoning in the test runner process", () => {
  const script = `const assert = require('node:assert/strict');
    const merge = require('deepmerge');
    const source = JSON.parse('{"__proto__":{"polluted":true}}');
    assert.throws(() => merge(Object.create(null), source), {code: 'ERR_PROTO_ACCESS'});
    assert.equal({}.polluted, undefined);
    assert.deepEqual(merge({a: {b: 1}}, {a: {c: 2}}), {a: {b: 1, c: 2}});`;
  expect(() => execFileSync(process.execPath, ["--disable-proto=throw", "-e", script], { cwd: process.cwd(), stdio: "pipe" })).not.toThrow();
});
