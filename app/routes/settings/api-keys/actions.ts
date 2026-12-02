import * as v from "valibot";

import { headscaleApiKeyContext, requestApiContext } from "~/server/context";
import { apiKeyMatches } from "~/server/headscale/api/resources/api-keys";
import { ActionError, createAction } from "~/server/web/actions";
import type { Principal } from "~/server/web/auth";
import { Capabilities } from "~/server/web/roles";
import type { Key } from "~/types";
import { ok } from "~/utils/form";

const id = v.pipe(v.string(), v.minLength(1));

// Same rules as the auth key form: a plain whole number of days.
const expiryDays = v.pipe(
  v.string(),
  v.trim(),
  v.regex(/^\d+$/, "Enter a whole number of days."),
  v.transform(Number),
  v.minValue(1, "Enter at least 1 day."),
  v.maxValue(3650, "Enter at most 3,650 days."),
);

export type ApiKeyUse = "server" | "session";

/**
 * Why a key can't be expired or deleted from Headplane, if it can't: the key
 * in Headplane's own config (`server`), or the key the caller signed in with
 * (`session`). Expiring either signs everyone, or the caller, out of Headplane,
 * and the next sign-in loops until the config is fixed.
 */
export function apiKeyUse(
  key: Key,
  serverKey: string | undefined,
  principal: Principal,
): ApiKeyUse | undefined {
  if (serverKey && apiKeyMatches(serverKey, key)) {
    return "server";
  }

  if (principal.kind === "api_key" && apiKeyMatches(principal.apiKey, key)) {
    return "session";
  }

  return undefined;
}

export const apiKeysAction = createAction({
  capability: Capabilities.owner,
  async setup({ request, context }) {
    const { principal, api } = await context.get(requestApiContext)(request);
    const serverKey = context.get(headscaleApiKeyContext);

    // Look the key up again rather than trusting the submitted prefix, so the
    // in-use check always runs against what Headscale has.
    async function findChangeableKey(keyId: string) {
      const keys = await api.apiKeys.list();
      const key = keys.find((key) => key.id === keyId);
      if (!key) {
        throw new ActionError("This API key no longer exists.", 404);
      }

      const use = apiKeyUse(key, serverKey, principal);
      if (use === "server") {
        throw new ActionError(
          "Headplane itself uses this API key. Put a new key in Headplane's config first.",
          409,
        );
      }

      if (use === "session") {
        throw new ActionError(
          "You're signed in with this API key. Sign in with another key first.",
          409,
        );
      }

      return key;
    }

    return { principal, api, findChangeableKey };
  },
  intents: {
    create: {
      fields: { expiry: expiryDays },
      async handler(input, { api }) {
        const expiration = new Date();
        expiration.setDate(expiration.getDate() + input.expiry);
        const key = await api.apiKeys.create(expiration);
        return ok(undefined, { key });
      },
    },
    expire: {
      fields: { key_id: id },
      async handler(input, { api, findChangeableKey }) {
        const key = await findChangeableKey(input.key_id);
        await api.apiKeys.expire(key);
        return ok("API key expired");
      },
    },
    delete: {
      fields: { key_id: id },
      async handler(input, { api, findChangeableKey }) {
        const key = await findChangeableKey(input.key_id);
        await api.apiKeys.delete(key);
        return ok("API key deleted");
      },
    },
  },
});
