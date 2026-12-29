import {
  experimental_Icon as Icon,
  experimental_useEnvironment as useEnvironment,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import { useEffect, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ActionId, Shortcuts } from "./keys";
import { MAX_PANES } from "./layout";
import {
  listTerminalApps,
  openTerminalApp,
  type TerminalApps,
} from "./terminal-apps";

export const ICON_BUTTON =
  "inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-state-hover hover:text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring aria-disabled:opacity-50";

function EnvironmentItem({ id }: { id: string }) {
  const { environment } = useEnvironment(id);
  return (
    <DropdownMenuRadioItem value={id}>
      {environment?.workspaceTag ?? id}
    </DropdownMenuRadioItem>
  );
}

/** Mounted with the open menu, so nothing is requested before that. */
function AppItems({ environmentId }: { environmentId: string }) {
  const sdk = useSdk();
  const { environment } = useEnvironment(environmentId);
  const [found, setFound] = useState<TerminalApps | null>(null);
  const hostId = environment?.hostId;
  const path = environment?.path;

  useEffect(() => {
    if (!hostId) return;
    const unmounted = new AbortController();
    const signal = AbortSignal.any([
      unmounted.signal,
      AbortSignal.timeout(3000),
    ]);
    listTerminalApps(sdk, hostId, signal).then(setFound, () => {
      // No daemon: the menu keeps only the default shell.
    });
    return () => unmounted.abort();
  }, [hostId]);

  const port = found?.port;
  if (!found?.apps.length || port === undefined || port === null || !path) {
    return null;
  }
  return (
    <>
      <DropdownMenuSeparator />
      {found.apps.map((app) => (
        <DropdownMenuItem
          key={app.id}
          className="gap-2"
          onSelect={() => void openTerminalApp(port, app.id, path)}
        >
          {app.icon ? (
            <img src={app.icon} alt="" className="size-4" />
          ) : (
            <Icon name="Terminal" className="size-4" aria-hidden />
          )}
          {app.label}
        </DropdownMenuItem>
      ))}
    </>
  );
}

export function Toolbar({
  shortcuts,
  canSplit,
  hasActive,
  run,
  onHide,
  menuOpen,
  onMenuOpenChange,
  onMenuClosed,
  environmentIds,
  environmentId,
  onEnvironmentChange,
  onLaunch,
}: {
  shortcuts: Shortcuts;
  canSplit: boolean;
  hasActive: boolean;
  run(id: ActionId): void;
  onHide(): void;
  menuOpen: boolean;
  onMenuOpenChange(open: boolean): void;
  onMenuClosed(): void;
  environmentIds: string[];
  environmentId: string | undefined;
  onEnvironmentChange(id: string): void;
  onLaunch(): void;
}) {
  const hint = (text: string, id: ActionId) => {
    const shortcut = shortcuts[id];
    return shortcut ? `${text} (${shortcut.label})` : text;
  };
  const button = (
    id: ActionId,
    text: string,
    icon: string,
    reason?: string,
  ) => {
    const label = reason ? `${text}: ${reason}` : hint(text, id);
    return (
      <button
        type="button"
        className={ICON_BUTTON}
        aria-label={label}
        title={label}
        aria-disabled={reason !== undefined}
        onClick={() => {
          if (reason === undefined) run(id);
        }}
      >
        <Icon name={icon} className="size-3.5" aria-hidden />
      </button>
    );
  };
  const full = canSplit ? undefined : `${MAX_PANES} panes is the limit`;

  return (
    <div role="toolbar" aria-label="Terminal actions" className="flex gap-0.5">
      {button("split-right", "Split right", "Columns2", full)}
      {button("split-down", "Split down", "Rows2", full)}
      <div className="flex">
        {button("new", "New terminal", "Plus")}
        <DropdownMenu open={menuOpen} onOpenChange={onMenuOpenChange}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={`${ICON_BUTTON} min-w-4`}
              aria-label={hint("Launch menu", "launch-menu")}
              title={hint("Launch menu", "launch-menu")}
            >
              <Icon name="ChevronDown" className="size-3" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            data-terminal-drawer-menu=""
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              onMenuClosed();
            }}
          >
            <DropdownMenuItem className="gap-2" onSelect={onLaunch}>
              <Icon name="Terminal" className="size-4" aria-hidden />
              Default shell
            </DropdownMenuItem>
            {environmentId && <AppItems environmentId={environmentId} />}
            {environmentIds.length > 1 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuRadioGroup
                  value={environmentId}
                  onValueChange={onEnvironmentChange}
                >
                  {environmentIds.map((id) => (
                    <EnvironmentItem key={id} id={id} />
                  ))}
                </DropdownMenuRadioGroup>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {button(
        "close",
        "Close terminal",
        "Trash2",
        hasActive ? undefined : "no terminal",
      )}
      <button
        type="button"
        className={ICON_BUTTON}
        aria-label="Hide terminal drawer"
        title="Hide terminal drawer"
        onClick={onHide}
      >
        <Icon name="ChevronDown" className="size-4" aria-hidden />
      </button>
    </div>
  );
}
