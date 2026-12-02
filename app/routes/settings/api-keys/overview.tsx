import { Plus } from "lucide-react";
import { useMemo, useState } from "react";

import ActionDialog from "~/components/action-dialog";
import Button from "~/components/button";
import Callout from "~/components/callout";
import Chip from "~/components/chip";
import CodeBlock from "~/components/code-block";
import { DialogDescription, DialogTitle } from "~/components/dialog";
import FilterDropdown from "~/components/filter-dropdown";
import Link from "~/components/link";
import NumberInput from "~/components/number-input";
import PageError from "~/components/page-error";
import PageHeader from "~/components/page-header";
import { RowButton } from "~/components/section";
import {
  SortHeader,
  type SortDirection,
  Table,
  TableBody,
  TableCell,
  TableHeader,
} from "~/components/table";
import Tooltip from "~/components/tooltip";
import { authContext, headscaleApiKeyContext, requestApiContext } from "~/server/context";
import { Capabilities } from "~/server/web/roles";
import { formatTimeDelta, formatTimeUntil } from "~/utils/time";
import { toastClientAction } from "~/utils/toast";

import type { Route } from "./+types/overview";
import { type ApiKeyUse, apiKeysAction, apiKeyUse } from "./actions";

export async function loader({ request, context }: Route.LoaderArgs) {
  const auth = context.get(authContext);
  await auth.requireCapability(request, Capabilities.owner);

  const { principal, api } = await context.get(requestApiContext)(request);
  const serverKey = context.get(headscaleApiKeyContext);
  const keys = await api.apiKeys.list();

  // Only the listed prefix leaves the server, never a secret. Expiry is
  // decided on this clock, not the browser's (see the auth keys page).
  const now = Date.now();
  return {
    keys: keys.map((key) => ({
      expired: key.expiration ? new Date(key.expiration).getTime() <= now : false,
      id: key.id,
      prefix: key.prefix,
      createdAt: String(key.createdAt),
      expiration: key.expiration ? String(key.expiration) : null,
      lastSeen: key.lastSeen ? String(key.lastSeen) : null,
      use: apiKeyUse(key, serverKey, principal) ?? null,
    })),
  };
}

export const action = apiKeysAction;
export const clientAction = toastClientAction;

type ApiKeyRow = Route.ComponentProps["loaderData"]["keys"][number];
type SortField = "prefix" | "created" | "expires" | "lastSeen";

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "expired", label: "Expired" },
] as const;

type Status = (typeof STATUS_OPTIONS)[number]["value"];

function sortValue(key: ApiKeyRow, field: SortField): number | string {
  switch (field) {
    case "prefix":
      return key.prefix;
    case "created":
      return Date.parse(key.createdAt);
    case "expires":
      return key.expiration ? Date.parse(key.expiration) : Number.POSITIVE_INFINITY;
    case "lastSeen":
      return key.lastSeen ? Date.parse(key.lastSeen) : 0;
  }
}

export default function Page({ loaderData: { keys } }: Route.ComponentProps) {
  const [status, setStatus] = useState<Status | null>("active");
  const [sortField, setSortField] = useState<SortField>("created");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");

  function onSort(field: SortField) {
    if (field === sortField) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
      return;
    }

    setSortField(field);
    setSortDirection(field === "prefix" || field === "expires" ? "asc" : "desc");
  }

  const visible = useMemo(() => {
    const direction = sortDirection === "asc" ? 1 : -1;
    return keys
      .filter((key) => {
        switch (status) {
          case null:
            return true;
          case "active":
            return !key.expired;
          case "expired":
            return key.expired;
        }
      })
      .sort((a, b) => {
        const left = sortValue(a, sortField);
        const right = sortValue(b, sortField);
        return (left < right ? -1 : left > right ? 1 : 0) * direction;
      });
  }, [keys, status, sortField, sortDirection]);

  const sortProps = { sortField, sortDirection, onSort };

  return (
    <>
      <PageHeader
        isSubpage
        actions={<CreateApiKey />}
        description={
          <>
            Keys with full access to the Headscale API. Headplane&apos;s own key and the key
            you&apos;re signed in with can&apos;t be expired or deleted here.{" "}
            <Link external styled to="https://headscale.net/stable/ref/remote-cli/">
              Headscale Docs
            </Link>
          </>
        }
        title="API keys"
      />
      {keys.length === 0 ? (
        <p className="text-muted text-sm">No API keys.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <FilterDropdown
              label="Status"
              onChange={(value) => setStatus(value as Status | null)}
              options={STATUS_OPTIONS}
              value={status}
            />
            <span className="text-muted ml-auto text-xs tabular-nums">
              {visible.length} {visible.length === 1 ? "key" : "keys"}
            </span>
          </div>
          {visible.length === 0 ? (
            <p className="text-muted border-line border-t py-2.5 text-sm">
              No keys match this filter.
            </p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <SortHeader field="prefix" {...sortProps}>
                    Key
                  </SortHeader>
                  <SortHeader field="created" {...sortProps}>
                    Created
                  </SortHeader>
                  <SortHeader field="expires" {...sortProps}>
                    Expires
                  </SortHeader>
                  <SortHeader field="lastSeen" {...sortProps}>
                    Last used
                  </SortHeader>
                  <TableHeader className="w-40">
                    <span className="sr-only">Actions</span>
                  </TableHeader>
                </tr>
              </thead>
              <TableBody>
                {visible.map((key) => (
                  <ApiKeyTableRow apiKey={key} key={key.id} />
                ))}
              </TableBody>
            </Table>
          )}
        </>
      )}
    </>
  );
}

const USE_LABELS: Record<ApiKeyUse, { chip: string; reason: string }> = {
  server: {
    chip: "Used by Headplane",
    reason: "Headplane runs on this key. Replace it in Headplane's config first.",
  },
  session: {
    chip: "Your session",
    reason: "You're signed in with this key. Sign in with another key first.",
  },
};

function ApiKeyTableRow({ apiKey }: { apiKey: ApiKeyRow }) {
  const createdAt = new Date(apiKey.createdAt);
  const expiration = apiKey.expiration ? new Date(apiKey.expiration) : null;
  const lastSeen = apiKey.lastSeen ? new Date(apiKey.lastSeen) : null;
  const expired = apiKey.expired;
  const use = apiKey.use ? USE_LABELS[apiKey.use] : undefined;

  return (
    <tr>
      <TableCell>
        <div className="font-mono text-xs break-all">{apiKey.prefix}</div>
        {use && (
          <div className="mt-1">
            <Chip text={use.chip} variant="warn" />
          </div>
        )}
      </TableCell>
      <TableCell
        className="text-muted whitespace-nowrap"
        suppressHydrationWarning
        title={createdAt.toLocaleString()}
      >
        {formatTimeDelta(createdAt)}
      </TableCell>
      <TableCell
        className={expired ? "text-muted whitespace-nowrap" : "whitespace-nowrap"}
        suppressHydrationWarning
        title={expiration?.toLocaleString()}
      >
        {expiration === null
          ? "Never"
          : expired
            ? `Expired ${formatTimeDelta(expiration)}`
            : formatTimeUntil(expiration)}
      </TableCell>
      <TableCell
        className="text-muted whitespace-nowrap"
        suppressHydrationWarning
        title={lastSeen?.toLocaleString()}
      >
        {lastSeen && lastSeen.getTime() > 0 ? formatTimeDelta(lastSeen) : "Never"}
      </TableCell>
      <TableCell className="py-1.5 text-right align-middle whitespace-nowrap">
        {use ? (
          <Tooltip content={use.reason}>
            <span className="text-muted text-xs">Protected</span>
          </Tooltip>
        ) : (
          <div className="inline-flex gap-1">
            {!expired && (
              <ActionDialog
                description="Anything using this key loses access to Headscale right away."
                fields={{ key_id: apiKey.id }}
                intent="expire"
                isDestructive
                submitLabel="Expire key"
                title={`Expire ${apiKey.prefix}?`}
                trigger={<RowButton>Expire</RowButton>}
              />
            )}
            <ActionDialog
              description="The key is removed from Headscale for good. Anything still using it loses access."
              fields={{ key_id: apiKey.id }}
              intent="delete"
              isDestructive
              submitLabel="Delete key"
              title={`Delete ${apiKey.prefix}?`}
              trigger={<RowButton tone="danger">Delete</RowButton>}
            />
          </div>
        )}
      </TableCell>
    </tr>
  );
}

function CreateApiKey() {
  return (
    <ActionDialog
      description="The key gets full access to the Headscale API, like one made with headscale apikeys create."
      intent="create"
      submitLabel="Create key"
      success={({ key }) => (
        <>
          <DialogTitle>API key created</DialogTitle>
          <DialogDescription>Copy the key now. It won&apos;t be shown again.</DialogDescription>
          <CodeBlock>{key}</CodeBlock>
        </>
      )}
      title="Create API key"
      trigger={
        <Button variant="primary">
          <Plus className="size-3.5" />
          Create key
        </Button>
      }
    >
      <Callout variant="warning">
        Anyone with this key can change every user, machine and policy in Headscale.
      </Callout>
      <NumberInput
        defaultValue={90}
        label="Expires after (days)"
        max={3650}
        min={1}
        name="expiry"
        required
      />
    </ActionDialog>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <PageError error={error} page="API keys" />;
}
