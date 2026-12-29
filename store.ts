import type { useSdk } from "@get-bb/plugin-sdk/app";
import type { ActionId } from "./keys";
import * as layouts from "./layout";

export type Sdk = ReturnType<typeof useSdk>;
export type Session = Awaited<ReturnType<Sdk["terminals"]["create"]>>;

export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(`bb-terminal-drawer:${key}`);
  } catch {
    return null;
  }
}

export function store(key: string, value: string): void {
  try {
    localStorage.setItem(`bb-terminal-drawer:${key}`, value);
  } catch {
    // Storage is blocked; the value lasts until the page reloads.
  }
}

// --- Panes and commands ---

export interface Pane {
  threadId: string;
  toggle(): void;
}

/** Mounted thread panes, by pane id. The toggle command looks here. */
export const panes = new Map<string, Pane>();
/** Threads whose drawer is open, so that a thread switch keeps it. */
export const openThreads = new Set<string>();

type RunAction = (id: ActionId) => void;
let focused: RunAction | null = null;
/** The drawer that holds focus, or null when focus is elsewhere. */
export const focusedDrawer = () => focused;
export function setFocusedDrawer(run: RunAction, has: boolean): void {
  if (has) focused = run;
  else if (focused === run) focused = null;
}

// --- Terminals and layout, one per environment, shared by all panes ---

export interface Shells {
  /** Null until the first list. */
  sessions: Session[] | null;
  layout: layouts.Layout;
  error: string | null;
}

interface Entry {
  value: Shells;
  listeners: Set<() => void>;
  loading: Promise<void> | null;
}

const entries = new Map<string, Entry>();
/** Shells created here: they get answers to the queries in their first output. */
export const freshShells = new Set<string>();

function entry(key: string): Entry {
  let found = entries.get(key);
  if (!found) {
    found = {
      value: {
        sessions: null,
        layout: layouts.parseLayout(readStored(`layout:${key}`)),
        error: null,
      },
      listeners: new Set(),
      loading: null,
    };
    entries.set(key, found);
  }
  return found;
}

export const getShells = (key: string): Shells => entry(key).value;

export function subscribe(key: string, listener: () => void): () => void {
  entry(key).listeners.add(listener);
  return () => entry(key).listeners.delete(listener);
}

function update(key: string, change: (value: Shells) => Partial<Shells>) {
  const target = entry(key);
  target.value = { ...target.value, ...change(target.value) };
  // Before the first list the layout is only what was stored.
  if (target.value.sessions) {
    store(`layout:${key}`, JSON.stringify(target.value.layout));
  }
  for (const listener of target.listeners) listener();
}

export const changeLayout = (
  key: string,
  change: (layout: layouts.Layout) => layouts.Layout,
) => update(key, ({ layout }) => ({ layout: change(layout) }));

export function setError(key: string, cause: unknown): void {
  update(key, () => ({
    error: cause instanceof Error ? cause.message : String(cause),
  }));
}

export interface OpenOptions {
  environmentId: string;
  split?: layouts.Direction;
}

// Environment scope only: the right panel mirrors thread-scoped shells.
export async function openShell(
  sdk: Sdk,
  key: string,
  { environmentId, split }: OpenOptions,
): Promise<void> {
  try {
    const session = await sdk.terminals.create({
      cols: 100,
      rows: 30,
      scope: { kind: "environment", environmentId },
    });
    freshShells.add(session.id);
    update(key, ({ sessions, layout }) => ({
      sessions: [...(sessions ?? []), session],
      layout: split
        ? layouts.split(layout, session.id, split)
        : layouts.addGroup(layout, session.id),
      error: null,
    }));
  } catch (cause) {
    setError(key, cause);
  }
}

/** Attaches to the live shells; creates one only when there are none. */
export function loadShells(sdk: Sdk, key: string): Promise<void> {
  // One load at a time, so that two mounts never create two shells.
  const target = entry(key);
  target.loading ??= load(sdk, key).finally(() => {
    target.loading = null;
  });
  return target.loading;
}

async function load(sdk: Sdk, key: string): Promise<void> {
  const target = entry(key);
  try {
    const before = new Set(target.value.sessions?.map((s) => s.id));
    const environmentIds = key.split(",");
    const lists = await Promise.all(
      environmentIds.map((environmentId) =>
        sdk.terminals.list({ scope: { kind: "environment", environmentId } }),
      ),
    );
    const live = lists
      .flatMap((list) => list.sessions)
      // A shell with a thread belongs to the right panel.
      .filter((s) => s.threadId === null && s.status !== "exited")
      .sort((a, b) => a.createdAt - b.createdAt);
    const listed = new Set(live.map((s) => s.id));
    update(key, ({ sessions, layout }) => {
      // Keep shells made during the list, and exited ones still on screen.
      const kept = (sessions ?? []).filter(
        (s) =>
          !listed.has(s.id) && (!before.has(s.id) || s.status === "exited"),
      );
      const next = [...live, ...kept];
      return {
        sessions: next,
        layout: layouts.reconcile(
          layout,
          next.map((s) => s.id),
        ),
        error: null,
      };
    });
    const [only, ...others] = environmentIds;
    // With several environments the user picks; do not guess one.
    if (!entry(key).value.sessions?.length && only && !others.length) {
      await openShell(sdk, key, { environmentId: only });
    }
  } catch (cause) {
    setError(key, cause);
  }
}

export function removeShell(key: string, terminalId: string): void {
  update(key, ({ sessions, layout }) => ({
    sessions: sessions?.filter((s) => s.id !== terminalId) ?? null,
    layout: layouts.remove(layout, terminalId),
  }));
}

export async function closeShell(
  sdk: Sdk,
  key: string,
  session: Session,
): Promise<void> {
  try {
    await sdk.terminals.close({ terminalId: session.id, mode: "force" });
  } catch (cause) {
    if (session.status !== "exited") return setError(key, cause);
  }
  removeShell(key, session.id);
}

export function setStatus(
  key: string,
  terminalId: string,
  status: Session["status"],
  exitCode: number | null,
): void {
  freshShells.delete(terminalId);
  const session = getShells(key).sessions?.find((s) => s.id === terminalId);
  if (!session) return;
  if (session.status === status && session.exitCode === exitCode) return;
  update(key, ({ sessions }) => ({
    sessions:
      sessions?.map((s) =>
        s.id === terminalId ? { ...s, status, exitCode } : s,
      ) ?? null,
  }));
}

// --- Who sizes a shell that two panes show ---

export interface DrawerToken {
  focusedAt: number;
}
interface Viewer {
  drawer: DrawerToken;
  terminalId: string;
  resize(): void;
}

const viewers = new Set<Viewer>();
let clock = 0;

export const createDrawerToken = (): DrawerToken => ({ focusedAt: ++clock });

export const ownsSize = (viewer: Viewer): boolean =>
  [...viewers].every(
    (other) =>
      other.terminalId !== viewer.terminalId ||
      other.drawer.focusedAt <= viewer.drawer.focusedAt,
  );

export function touchDrawer(drawer: DrawerToken): void {
  drawer.focusedAt = ++clock;
  for (const viewer of viewers) viewer.resize();
}

export function addViewer(viewer: Viewer): () => void {
  viewers.add(viewer);
  return () => {
    viewers.delete(viewer);
    for (const other of viewers) other.resize();
  };
}
