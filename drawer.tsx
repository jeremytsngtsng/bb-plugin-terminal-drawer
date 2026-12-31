import {
  experimental_useThread as useThread,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { usePointerCoarse } from "@/components/ui/hooks/use-pointer-coarse";
import { CloseDialog } from "./close-dialog";
import { matchAction, useShortcuts, type ActionId } from "./keys";
import * as layouts from "./layout";
import {
  changeLayout,
  closeShell,
  createDrawerToken,
  freshShells,
  getShells,
  loadShells,
  openShell,
  readStored,
  removeShell,
  setFocusedDrawer,
  setStatus,
  store,
  subscribe,
  touchDrawer,
} from "./store";
import { statusText, TerminalList } from "./terminal-list";
import { Toolbar } from "./toolbar";

const TerminalView = lazy(() => import("./terminal-view"));

const MIN_HEIGHT = 120;
const DEFAULT_HEIGHT = 280;

export function Drawer({
  threadId,
  pane,
  host,
  onHide,
  focusRequest,
  chords,
}: {
  threadId: string;
  pane: HTMLElement;
  host: HTMLElement;
  onHide(): void;
  focusRequest: RefObject<boolean>;
  chords: RefObject<string>;
}) {
  const sdk = useSdk();
  const { status: threadStatus, thread } = useThread(threadId);
  // Empty when the thread has no environment.
  const key = thread
    ? (thread.environmentId ?? thread.workEnvironmentIds.join())
    : "";
  const environmentIds = key ? key.split(",") : [];
  const watch = useCallback(
    (listener: () => void) => subscribe(key, listener),
    [key],
  );
  const { sessions, layout, error } = useSyncExternalStore(watch, () =>
    getShells(key),
  );
  const shortcuts = useShortcuts();
  const coarse = usePointerCoarse();
  const [keyBarHost, setKeyBarHost] = useState<HTMLElement | null>(null);

  const [token] = useState(createDrawerToken);
  const [height, setHeight] = useState(
    () => Number(readStored("height")) || DEFAULT_HEIGHT,
  );
  const [listHidden, setListHidden] = useState(
    () => readStored("list") === "hidden",
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [chosenEnvironment, setEnvironment] = useState<string | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  // Panes wait for the list, so that a shell that ended meanwhile is gone.
  const [listedKey, setListedKey] = useState<string | null>(null);
  const confirmed = useRef<string | null>(null);
  const creating = useRef(false);
  const drag = useRef<{ y: number; height: number } | null>(null);

  const focusActive = () => {
    focusRequest.current = true;
    setFocusTick((tick) => tick + 1);
  };

  useEffect(() => {
    if (key) void loadShells(sdk, key).then(() => setListedKey(key));
  }, [key]);

  const group = layouts.activeGroup(layout);
  const active = sessions?.find((s) => s.id === layout.activeId);
  const ids = layouts.terminalIds(layout);
  const canSplit = !group || group.terminalIds.length < layouts.MAX_PANES;
  const environmentId =
    chosenEnvironment ?? active?.environmentId ?? environmentIds[0];

  const launch = async (split?: layouts.Direction) => {
    // A split stays in the folder of the pane it splits.
    const target = split
      ? (active?.environmentId ?? environmentId)
      : environmentId;
    if (creating.current || !target || (split && !canSplit)) return;
    creating.current = true;
    await openShell(sdk, key, { environmentId: target, split });
    creating.current = false;
    focusActive();
  };

  const select = (id: string) => {
    changeLayout(key, (current) => layouts.activate(current, id));
    focusActive();
  };

  const remove = async (id: string) => {
    const session = getShells(key).sessions?.find((s) => s.id === id);
    if (!session) return;
    await closeShell(sdk, key, session);
    if (getShells(key).sessions?.length === 0) onHide();
    else focusActive();
  };

  const closingSession = sessions?.find((s) => s.id === closing);

  const requestClose = (id: string) => {
    const session = sessions?.find((s) => s.id === id);
    // A terminal that left while its dialog was open must not block the next.
    if (!session || closingSession) return;
    if (session.status === "exited") void remove(id);
    else setClosing(id);
  };

  const run = (action: ActionId) => {
    if (action === "split-right") void launch("row");
    else if (action === "split-down") void launch("column");
    else if (action === "new") {
      // With several environments and no terminal, the user picks first.
      if (environmentIds.length > 1 && !active && !chosenEnvironment) {
        setMenuOpen(true);
      } else void launch();
    } else if (action === "launch-menu") setMenuOpen(true);
    else if (action === "close") {
      if (active) requestClose(active.id);
    } else if (action === "toggle-list") {
      store("list", listHidden ? "shown" : "hidden");
      setListHidden(!listHidden);
      focusActive();
    } else {
      changeLayout(key, (current) =>
        layouts.cycle(current, action === "next" ? 1 : -1),
      );
      focusActive();
    }
  };

  // Listeners live as long as the host; they read the latest closures here.
  const latest = useRef({ run, shortcuts });
  latest.current = { run, shortcuts };

  useEffect(() => {
    const act = (id: ActionId) => latest.current.run(id);
    // Capture on the drawer root: neither the shell nor bb sees these keys.
    const onKey = (event: globalThis.KeyboardEvent) => {
      const action = matchAction(event, latest.current.shortcuts);
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat || action === "next" || action === "previous") {
        act(action);
      }
    };
    // Focus in a dialog does not count: the command palette is one.
    const onFocus = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest('[role="dialog"]')) {
        return;
      }
      const inside =
        host.contains(target) ||
        target.closest("[data-terminal-drawer-menu]") !== null;
      setFocusedDrawer(act, inside);
      if (inside) touchDrawer(token);
    };
    if (host.contains(document.activeElement)) setFocusedDrawer(act, true);
    host.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocus, true);
    document.addEventListener("pointerdown", onFocus, true);
    return () => {
      host.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocus, true);
      document.removeEventListener("pointerdown", onFocus, true);
      setFocusedDrawer(act, false);
    };
  }, [host, token]);

  useLayoutEffect(() => {
    host.style.height = `${height}px`;
    host.style.minHeight = `${MIN_HEIGHT}px`;
    return () => {
      host.style.height = "";
      host.style.minHeight = "";
    };
  }, [host, height]);

  const maxHeight = () =>
    Math.max(MIN_HEIGHT, Math.round(pane.clientHeight * 0.8));

  const resize = (next: number) => {
    const clamped = Math.min(Math.max(next, MIN_HEIGHT), maxHeight());
    setHeight(clamped);
    store("height", String(clamped));
  };

  const onHandleDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { y: event.clientY, height: host.offsetHeight };
  };
  const onHandleMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    resize(drag.current.height + drag.current.y - event.clientY);
  };
  const onHandleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    resize(host.offsetHeight + (event.key === "ArrowUp" ? 20 : -20));
  };

  let notice: string | null = null;
  if (threadStatus === "error" || threadStatus === "notFound") {
    notice = "bb could not read this thread.";
  } else if (thread && !key) {
    notice =
      "This thread has no environment, so there is no folder for a shell.";
  } else if (!sessions || listedKey !== key) {
    notice = error ? null : "Opening terminal…";
  } else if (!sessions.length) {
    notice =
      environmentIds.length > 1
        ? "Pick an environment in the launch menu to start a terminal."
        : "No terminals. Use + to start one.";
  }

  const showList = ids.length > 1 && !listHidden;
  const toolbar = (
    <Toolbar
      shortcuts={shortcuts}
      canSplit={canSplit}
      hasActive={active !== undefined}
      run={run}
      onHide={onHide}
      menuOpen={menuOpen}
      onMenuOpenChange={setMenuOpen}
      onMenuClosed={focusActive}
      environmentIds={environmentIds}
      environmentId={environmentId}
      onEnvironmentChange={setEnvironment}
      onLaunch={() => void launch()}
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-border bg-background text-foreground">
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize terminal drawer"
        aria-valuenow={Math.round(Math.min(height, maxHeight()))}
        aria-valuemin={MIN_HEIGHT}
        aria-valuemax={maxHeight()}
        tabIndex={0}
        className="h-1.5 shrink-0 cursor-row-resize touch-none outline-none hover:bg-state-hover focus-visible:bg-ring"
        onPointerDown={onHandleDown}
        onPointerMove={onHandleMove}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onKeyDown={onHandleKey}
      />
      {error && (
        <div
          role="alert"
          className="shrink-0 px-2 pb-1 text-xs text-destructive"
        >
          {error}{" "}
          {!sessions && (
            <button
              type="button"
              className="underline"
              onClick={() =>
                void loadShells(sdk, key).then(() => setListedKey(key))
              }
            >
              Retry
            </button>
          )}
        </div>
      )}
      <div className="relative flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          {notice && (
            <p className="px-2 py-2 text-sm text-muted-foreground">{notice}</p>
          )}
          {group && sessions && listedKey === key && (
            <div
              className="grid h-full min-h-0 gap-px bg-border"
              style={
                group.direction === "row"
                  ? {
                      gridTemplateColumns: `repeat(${group.terminalIds.length}, minmax(0, 1fr))`,
                    }
                  : {
                      gridTemplateRows: `repeat(${group.terminalIds.length}, minmax(0, 1fr))`,
                    }
              }
            >
              {group.terminalIds.map((id) => {
                const session = sessions.find((s) => s.id === id);
                if (!session) return null;
                const isActive = id === layout.activeId;
                const activate = () =>
                  changeLayout(key, (current) => layouts.activate(current, id));
                const status = statusText(session);
                return (
                  <div
                    key={id}
                    role="group"
                    aria-label={layouts.terminalLabel(layout, session)}
                    className="relative min-h-0 min-w-0 overflow-hidden bg-background pl-2"
                    onPointerDownCapture={activate}
                    onFocusCapture={activate}
                  >
                    <Suspense fallback={null}>
                      <TerminalView
                        terminalId={id}
                        replaysHistory={!freshShells.has(id)}
                        isActive={isActive}
                        focusTick={focusTick}
                        focusRequest={focusRequest}
                        drawer={token}
                        chords={chords}
                        keyBarHost={keyBarHost}
                        running={session.status === "running"}
                        onStatus={(next, exitCode) => {
                          if (next === "exited" && exitCode === 0) {
                            // A clean exit closes its pane.
                            const held = host.contains(document.activeElement);
                            removeShell(key, id);
                            if (getShells(key).sessions?.length === 0) onHide();
                            else if (held) focusActive();
                          } else setStatus(key, id, next, exitCode);
                        }}
                      />
                    </Suspense>
                    {status && (
                      <span className="absolute bottom-1 left-2 rounded-md bg-background px-1.5 text-xs text-muted-foreground">
                        {status}
                      </span>
                    )}
                    {isActive && group.terminalIds.length > 1 && (
                      <div className="pointer-events-none absolute inset-0 z-10 ring-1 ring-inset ring-ring" />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {showList ? (
          <div className="flex w-40 shrink-0 flex-col border-l border-border">
            <div className="flex justify-end px-1 pb-1">{toolbar}</div>
            <TerminalList
              layout={layout}
              sessions={sessions ?? []}
              onSelect={select}
              onClose={requestClose}
            />
          </div>
        ) : (
          <div className="absolute right-2 top-0 z-20 rounded-md border border-border bg-background p-0.5">
            {toolbar}
          </div>
        )}
      </div>
      {coarse && <div ref={setKeyBarHost} className="shrink-0" />}
      <CloseDialog
        title={
          closingSession ? layouts.terminalLabel(layout, closingSession) : null
        }
        shortcuts={shortcuts}
        onCancel={() => setClosing(null)}
        onConfirm={() => {
          confirmed.current = closing;
          setClosing(null);
        }}
        onClosed={() => {
          const id = confirmed.current;
          confirmed.current = null;
          if (id === null) focusActive();
          else void remove(id);
        }}
      />
    </div>
  );
}
