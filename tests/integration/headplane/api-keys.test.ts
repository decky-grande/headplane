import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { action, loader } from "~/routes/settings/api-keys/overview";
import { apiKeyMatches } from "~/server/headscale/api/resources/api-keys";

import { createTailnet, type Tailnet } from "../../harness/tailnet";
import { statusOf, type TestApp } from "../../support/app";

let tailnet: Tailnet;
let app: TestApp;
let owner: string;

beforeAll(async () => {
  tailnet = await createTailnet();
});

afterAll(async () => {
  await tailnet?.dispose();
});

beforeEach(async () => {
  app = await tailnet.headplane();
  owner = (await app.signIn("owner")).cookie;
});

function submit(as: string, form: Record<string, string>) {
  return app.call(action, "/settings/api-keys", { as, form });
}

async function listed(secret: string) {
  return (await app.api.apiKeys.list()).find((key) => apiKeyMatches(secret, key));
}

function isActive(key: { expiration: string } | undefined) {
  return key !== undefined && new Date(key.expiration).getTime() > Date.now();
}

// An API key opens all of Headscale, which is more than an admin can do.
test("only the owner can see or change API keys", async () => {
  const { cookie: admin } = await app.signIn("admin");

  expect(statusOf(await app.call(loader, "/settings/api-keys", { as: admin }))).toBe(403);
  expect(statusOf(await submit(admin, { intent: "create", expiry: "1" }))).toBe(403);
  expect(statusOf(await app.call(loader, "/settings/api-keys", { as: owner }))).toBe(200);
});

// Expiring the key Headplane runs on signs every user out, and each new
// sign-in is signed out again until the config is fixed.
test("Headplane's own key can't be expired or deleted", async () => {
  const own = await listed(tailnet.server.apiKey);

  for (const intent of ["expire", "delete"]) {
    expect(statusOf(await submit(owner, { intent, key_id: own!.id }))).toBe(409);
  }
  expect(isActive(await listed(tailnet.server.apiKey))).toBe(true);
});

test("the key a session signed in with can't be expired or deleted", async () => {
  const secret = await app.api.apiKeys.create(new Date(Date.now() + 86_400_000));
  const { cookie } = await app.signInWithApiKey(secret);
  const key = await listed(secret);

  expect(statusOf(await submit(cookie, { intent: "expire", key_id: key!.id }))).toBe(409);
  expect(isActive(await listed(secret))).toBe(true);

  // Someone else may: the session then ends on its next request.
  expect(statusOf(await submit(owner, { intent: "delete", key_id: key!.id }))).toBe(200);
  expect(await listed(secret)).toBeUndefined();
});

test("the owner can create, expire and delete other keys", async () => {
  const created = await submit(owner, { intent: "create", expiry: "7" });
  expect(statusOf(created)).toBe(200);
  const secret = (created as { data: { key: string } }).data.key;
  const key = await listed(secret);
  expect(isActive(key)).toBe(true);

  expect(statusOf(await submit(owner, { intent: "expire", key_id: key!.id }))).toBe(200);
  expect(isActive(await listed(secret))).toBe(false);

  expect(statusOf(await submit(owner, { intent: "delete", key_id: key!.id }))).toBe(200);
  expect(await listed(secret)).toBeUndefined();
});
