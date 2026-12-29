import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app";
import { terminalLabel, type Layout, type Group } from "./layout";
import type { Session } from "./store";
import { ICON_BUTTON } from "./toolbar";

export function statusText(session: Session): string {
  if (session.status === "exited") {
    return session.exitCode === null ? "exited" : `exited ${session.exitCode}`;
  }
  return session.status === "disconnected" ? "disconnected" : "";
}

const groupLabel = (group: Group) =>
  group.terminalIds.length === 1
    ? "Single"
    : group.direction === "row"
      ? "Side by side"
      : "Stacked";

export function TerminalList({
  layout,
  sessions,
  onSelect,
  onClose,
}: {
  layout: Layout;
  sessions: Session[];
  onSelect(id: string): void;
  onClose(id: string): void;
}) {
  const { groups, activeId } = layout;
  const showHeaders = groups.some((group) => group.terminalIds.length > 1);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-1">
      {groups.map((group) => (
        <div key={group.id} role="group" aria-label={groupLabel(group)}>
          {showHeaders && (
            <div className="flex justify-between px-1.5 pt-1 text-xs text-muted-foreground">
              <span>{groupLabel(group)}</span>
              <span>{group.terminalIds.length}</span>
            </div>
          )}
          {group.terminalIds.map((id) => {
            const session = sessions.find((s) => s.id === id);
            if (!session) return null;
            const status = statusText(session);
            return (
              <div
                key={id}
                className={`flex items-center rounded-md ${id === activeId ? "bg-state-hover" : ""}`}
              >
                <button
                  type="button"
                  aria-current={id === activeId}
                  className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  onClick={() => onSelect(id)}
                >
                  <Icon
                    name="Terminal"
                    className="size-3 shrink-0"
                    aria-hidden
                  />
                  <span className="truncate">
                    {terminalLabel(layout, session)}
                    {status && ` (${status})`}
                  </span>
                </button>
                <button
                  type="button"
                  className={ICON_BUTTON}
                  aria-label={`Close ${terminalLabel(layout, session)}`}
                  onClick={() => onClose(id)}
                >
                  <Icon name="X" className="size-3" aria-hidden />
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
