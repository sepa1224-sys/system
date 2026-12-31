import { test } from "node:test";
import assert from "node:assert/strict";
import { extOf, openBox, parsePath } from "./photoDrop.ts";

const hex = "0123456789abcdef".repeat(2);

test("受付の期間だけ箱が開く", () => {
  assert.equal(openBox(Date.parse("2026-12-31T11:59:00+09:00")), null);
  assert.equal(openBox(Date.parse("2026-12-31T23:59:00+09:00"))?.id, "2026-12-31");
  assert.equal(openBox(Date.parse("2027-01-01T02:00:00+09:00"))?.id, "2026-12-31");
  assert.equal(openBox(Date.parse("2027-01-04T00:00:00+09:00")), null);
});

test("種類の見分け", () => {
  assert.equal(extOf("IMG_1.HEIC", ""), "heic");
  assert.equal(extOf("video", "video/quicktime"), "mov");
  assert.equal(extOf("a.svg", "image/svg+xml"), null);
  assert.equal(extOf("a.html", "text/html"), null);
});

test("置き場所は決まった形だけ", () => {
  assert.deepEqual(parsePath(`photo/2026-12-31/1798700000000-${hex}.jpg`), { box: "2026-12-31", at: 1798700000000, ext: "jpg" });
  for (const p of [`receipt/file/${hex}.jpg`, `photo/../ig/1798700000000-${hex}.jpg`, `photo/2026-12-31/1798700000000-${hex}.html`, `photo/2026-12-31/x.jpg`])
    assert.equal(parsePath(p), null);
});
