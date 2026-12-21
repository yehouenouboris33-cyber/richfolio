import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import {
  createKrakenSignature,
  getAvailableUsdBalance,
  getTakerFeePct,
} from "../src/kraken/privateClient.js";

describe("Kraken private read-only balance client", () => {
  it("builds API-Sign using the raw SHA256 digest bytes", () => {
    const path = "/0/private/BalanceEx";
    const nonce = "123456789";
    const postData = "nonce=123456789";
    const secret = Buffer.from("known-test-secret").toString("base64");
    const digest = createHash("sha256").update(nonce + postData).digest();
    const expected = createHmac("sha512", Buffer.from(secret, "base64"))
      .update(path)
      .update(digest)
      .digest("base64");
    assert.equal(
      createKrakenSignature(path, nonce, postData, secret),
      expected,
    );
  });

  it("calculates available USD after credits and held spot orders", async () => {
    const oldKey = process.env.KRAKEN_API_KEY;
    const oldSecret = process.env.KRAKEN_API_SECRET;
    const oldFetch = globalThis.fetch;
    process.env.KRAKEN_API_KEY = "test-api-key";
    process.env.KRAKEN_API_SECRET = Buffer.from("test-secret").toString("base64");

    let requestedUrl = "";
    let requestedHeaders: Headers | undefined;
    globalThis.fetch = async (input, init) => {
      requestedUrl = String(input);
      requestedHeaders = new Headers(init?.headers);
      return new Response(
        JSON.stringify({
          error: [],
          result: {
            ZUSD: {
              balance: "100",
              credit: "5",
              credit_used: "1",
              hold_trade: "20",
            },
            XXBT: {
              balance: "0.25",
              hold_trade: "0",
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    try {
      const result = await getAvailableUsdBalance();
      assert.equal(result.asset, "ZUSD");
      assert.equal(result.availableUsd, 80);
      assert.equal(result.assetBalances.XXBT, 0.25);
      assert.equal(requestedUrl, "https://api.kraken.com/0/private/BalanceEx");
      assert.equal(requestedHeaders?.get("API-Key"), "test-api-key");
      assert.ok(requestedHeaders?.get("API-Sign"));
    } finally {
      globalThis.fetch = oldFetch;
      if (oldKey === undefined) delete process.env.KRAKEN_API_KEY;
      else process.env.KRAKEN_API_KEY = oldKey;
      if (oldSecret === undefined) delete process.env.KRAKEN_API_SECRET;
      else process.env.KRAKEN_API_SECRET = oldSecret;
    }
  });

  it("retrieves the account-specific taker fee for a pair", async () => {
    const oldKey = process.env.KRAKEN_API_KEY;
    const oldSecret = process.env.KRAKEN_API_SECRET;
    const oldFetch = globalThis.fetch;
    process.env.KRAKEN_API_KEY = "test-api-key";
    process.env.KRAKEN_API_SECRET = Buffer.from("test-secret").toString("base64");
    let requestedBody = "";
    globalThis.fetch = async (_input, init) => {
      requestedBody = String(init?.body ?? "");
      return new Response(
        JSON.stringify({
          error: [],
          result: { fees: { XXBTZUSD: { fee: "0.2600" } } },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    try {
      assert.equal(await getTakerFeePct("XXBTZUSD"), 0.26);
      assert.equal(
        (JSON.parse(requestedBody) as { pair: string }).pair,
        "XXBTZUSD",
      );
    } finally {
      globalThis.fetch = oldFetch;
      if (oldKey === undefined) delete process.env.KRAKEN_API_KEY;
      else process.env.KRAKEN_API_KEY = oldKey;
      if (oldSecret === undefined) delete process.env.KRAKEN_API_SECRET;
      else process.env.KRAKEN_API_SECRET = oldSecret;
    }
  });

  it("does not call Kraken when private credentials are absent", async () => {
    const oldKey = process.env.KRAKEN_API_KEY;
    const oldSecret = process.env.KRAKEN_API_SECRET;
    delete process.env.KRAKEN_API_KEY;
    delete process.env.KRAKEN_API_SECRET;
    try {
      await assert.rejects(
        getAvailableUsdBalance(),
        /credentials are not configured/,
      );
    } finally {
      if (oldKey !== undefined) process.env.KRAKEN_API_KEY = oldKey;
      if (oldSecret !== undefined) process.env.KRAKEN_API_SECRET = oldSecret;
    }
  });
});
