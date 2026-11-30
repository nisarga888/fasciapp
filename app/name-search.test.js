const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

test("a name matches the first or last word, without accents", () => {
  const src = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const fold = src.match(/function fold\(s\)\{.*\}/)[0];
  const hit = src.match(/function faNameHit\(name,q\)\{.*\}/)[0];
  const faNameHit = vm.runInNewContext(fold + "\n" + hit + "\nfaNameHit");
  assert.equal(faNameHit("María López", "mar"), true);
  assert.equal(faNameHit("María López", "lop"), true);
  assert.equal(faNameHit("María López", "xyz"), false);
  assert.equal(faNameHit("Nisarga Eryk Dobosz", "nis"), true);
  assert.equal(faNameHit("Nisarga Eryk Dobosz", "dob"), true);
  assert.equal(faNameHit("Nisarga Eryk Dobosz", "ery"), false);
  const index = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(index, /Search by name or modality/);
  assert.match(src, /data-pickid/);
  assert.match(src, /function inScope/);
  assert.match(src, /if\(BR\)/);
  assert.match(src, /if\(BC\)/);
  assert.match(src, /pp\.ci/);
});
