import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSendBody } from "./send-body";

test("placeAgs 13071107 is kept", () => {
  assert.deepEqual(parseSendBody({ text: "Hallo", placeAgs: "13071107" }), { text: "Hallo", placeAgs: "13071107" });
});

test("placeAgs null or absent is omitted", () => {
  assert.deepEqual(parseSendBody({ text: "Hallo", placeAgs: null }), { text: "Hallo" });
  assert.deepEqual(parseSendBody({ text: "Hallo" }), { text: "Hallo" });
});

test("malformed placeAgs returns Ungültiger Ort.", () => {
  for (const v of ["13071107x", "1307110", 13071107, ["13071107"], ""]) {
    assert.equal(parseSendBody({ text: "Hallo", placeAgs: v }), "Ungültiger Ort.");
  }
});

test("existing fields still parse", () => {
  const id = "3f2b8c1e-9a4d-4c3b-8e2f-1a2b3c4d5e6f";
  assert.deepEqual(parseSendBody({ text: "x", partTypes: ["schedule", "BAD TYPE"], activeAccountId: id }), {
    text: "x", partTypes: ["schedule"], activeAccountId: id,
  });
  assert.equal(parseSendBody({ text: "x", activeAccountId: "nope" }), "Ungültiges Konto.");
});
