import type { Key } from "~/types";

import type { Capabilities } from "../capabilities";
import type { Transport } from "../transport";

export interface ApiKeyApi {
  list(): Promise<Key[]>;

  /** Create a key and return the full secret. Headscale never shows it again. */
  create(expiration: Date): Promise<string>;

  expire(key: Key): Promise<void>;

  delete(key: Key): Promise<void>;
}

/**
 * The prefix Headscale lists for a key, without the `-***` mask that 0.28+
 * appends. Headscale accepts this form back wherever it takes a prefix.
 */
export function apiKeyPrefix(key: Pick<Key, "prefix">): string {
  return key.prefix.replace(/-?\*+$/, "");
}

/** True if the full API key `secret` is the key Headscale lists as `key`. */
export function apiKeyMatches(secret: string, key: Pick<Key, "prefix">): boolean {
  const prefix = apiKeyPrefix(key);
  return prefix.length > 0 && secret.startsWith(prefix);
}

export function makeApiKeyApi(
  transport: Transport,
  _capabilities: Capabilities,
  apiKey: string,
): ApiKeyApi {
  return {
    list: async () => {
      const { apiKeys } = await transport.request<{ apiKeys: Key[] }>({
        method: "GET",
        path: "v1/apikey",
        apiKey,
      });
      return apiKeys;
    },

    create: async (expiration) => {
      const { apiKey: created } = await transport.request<{ apiKey: string }>({
        method: "POST",
        path: "v1/apikey",
        apiKey,
        body: { expiration: expiration.toISOString() },
      });
      return created;
    },

    // Every supported version accepts the prefix; only 0.28+ accepts an id.
    expire: async (key) => {
      await transport.request({
        method: "POST",
        path: "v1/apikey/expire",
        apiKey,
        body: { prefix: apiKeyPrefix(key) },
      });
    },

    delete: async (key) => {
      await transport.request({
        method: "DELETE",
        path: `v1/apikey/${encodeURIComponent(apiKeyPrefix(key))}`,
        apiKey,
      });
    },
  };
}
