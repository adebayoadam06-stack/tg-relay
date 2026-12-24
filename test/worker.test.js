import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import worker from "../src/index.js";
import { authorize } from "../src/auth.js";

let comparisons = 0;
crypto.subtle.timingSafeEqual = (a, b) => {
  comparisons++;
  return timingSafeEqual(a, b);
};
const secret = () => randomBytes(32).toString("hex");
const token = secret();
const env = {
  BOT_TOKEN: secret(), CHAT_ID: String(randomInt(1, 1000000)),
  RELAY_KEYS: JSON.stringify({ a: token, b: secret().slice(2), c: null })
};
const auth = "Bearer " + token;

test("checks every string including different lengths", () => {
  assert.ok(authorize(auth, env.RELAY_KEYS));
  assert.equal(comparisons, 2);
  assert.ok(!authorize(auth + "x", env.RELAY_KEYS));
  assert.equal(comparisons, 4);
  assert.ok(!authorize(auth, "{"));
});

test("rejects bad requests and forwards only the file and configured chat", async () => {
  const body = new FormData();
  const send = (bindings = env, header = auth) => worker.fetch(
    new Request("https://example.invalid", { method: "POST", headers: { Authorization: header }, body }),
    bindings
  );
  assert.equal((await worker.fetch({ method: "GET" }, env)).status, 405);
  assert.equal((await send({})).status, 500);
  assert.equal((await send(env, secret())).status, 401);
  assert.equal((await send()).status, 400);
  body.set("document", secret());
  assert.equal((await send()).status, 400);
  body.set("document", new File([secret()], "report.enc"));
  body.set("chat_id", secret());
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      assert.ok(url === "https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendDocument");
      assert.ok(init.body.get("chat_id") === env.CHAT_ID);
      assert.ok(init.body.get("document") instanceof File);
      assert.equal(init.method, "POST");
      assert.equal(init.redirect, "error");
      return Response.json({ ok: true });
    };
    assert.equal((await send()).status, 200);
    globalThis.fetch = async () => { throw Error(secret()); };
    const failed = await send();
    assert.equal(failed.status, 502);
    assert.equal(await failed.text(), "Upstream error");
  } finally {
    globalThis.fetch = original;
  }
});
