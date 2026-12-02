import { TableCell } from "~/components/table";
import type { PreAuthKey, User } from "~/types";
import { formatTimeDelta, formatTimeUntil } from "~/utils/time";
import { getUserDisplayName } from "~/utils/user";

import DeleteAuthKey from "./dialogs/delete-auth-key";
import ExpireAuthKey from "./dialogs/expire-auth-key";

interface Props {
  authKey: PreAuthKey & { expired: boolean };
  user: User | null;
  canDelete: boolean;
}

function YesNo({ value }: { value: boolean }) {
  return value ? <span>Yes</span> : <span className="text-muted">No</span>;
}

export default function AuthKeyRow({ authKey, user, canDelete }: Props) {
  const createdAt = new Date(authKey.createdAt);
  const expiration = new Date(authKey.expiration);
  const isPastExpiry = authKey.expired;
  const isSpent = authKey.used && !authKey.reusable;
  // Before 0.28 a key can only be expired through its user.
  const canExpire = !isPastExpiry && !isSpent && (user !== null || canDelete);

  return (
    <tr>
      <TableCell>
        <div className="font-mono text-xs break-all">{authKey.key}</div>
      </TableCell>
      <TableCell className="whitespace-nowrap">
        {user ? getUserDisplayName(user) : <span className="text-muted">Tags only</span>}
      </TableCell>
      <TableCell>
        {authKey.aclTags.length > 0 ? (
          <div className="flex flex-col gap-0.5 font-mono text-xs">
            {authKey.aclTags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        ) : (
          <span className="text-muted">None</span>
        )}
      </TableCell>
      <TableCell>
        <YesNo value={authKey.reusable} />
      </TableCell>
      <TableCell>
        <YesNo value={authKey.ephemeral} />
      </TableCell>
      <TableCell>
        <YesNo value={authKey.used} />
      </TableCell>
      <TableCell
        className={isPastExpiry ? "text-muted whitespace-nowrap" : "whitespace-nowrap"}
        suppressHydrationWarning
        title={expiration.toLocaleString()}
      >
        {isPastExpiry ? `Expired ${formatTimeDelta(expiration)}` : formatTimeUntil(expiration)}
      </TableCell>
      <TableCell
        className="text-muted whitespace-nowrap"
        suppressHydrationWarning
        title={createdAt.toLocaleString()}
      >
        {formatTimeDelta(createdAt)}
      </TableCell>
      <TableCell className="py-1.5 text-right align-middle whitespace-nowrap">
        <div className="inline-flex gap-1">
          {canExpire && <ExpireAuthKey authKey={authKey} user={user} />}
          {canDelete && <DeleteAuthKey authKey={authKey} user={user} />}
        </div>
      </TableCell>
    </tr>
  );
}
