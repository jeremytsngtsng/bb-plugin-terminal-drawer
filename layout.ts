export type Direction = "row" | "column";

/** One screen of the drawer: 1 to 4 panes split in one direction. */
export interface Group {
  id: string;
  terminalIds: string[];
  direction: Direction;
}

export interface Layout {
  groups: Group[];
  activeId: string | null;
}

export const MAX_PANES = 4;
export const EMPTY_LAYOUT: Layout = { groups: [], activeId: null };

const single = (terminalId: string): Group => ({
  id: terminalId,
  terminalIds: [terminalId],
  direction: "row",
});

export const terminalIds = (layout: Layout): string[] =>
  layout.groups.flatMap((group) => group.terminalIds);

/** Its number in the list, then its title, which is often just the shell. */
export const terminalLabel = (
  layout: Layout,
  { id, title }: { id: string; title: string },
): string => `${terminalIds(layout).indexOf(id) + 1} ${title}`;

export const activeGroup = (layout: Layout): Group | undefined =>
  layout.groups.find(
    (group) =>
      layout.activeId !== null && group.terminalIds.includes(layout.activeId),
  );

export const activate = (layout: Layout, terminalId: string): Layout =>
  layout.activeId === terminalId ? layout : { ...layout, activeId: terminalId };

export const addGroup = (layout: Layout, terminalId: string): Layout => ({
  groups: [...layout.groups, single(terminalId)],
  activeId: terminalId,
});

/** Adds a pane after the active one; the direction applies to the group. */
export function split(
  layout: Layout,
  terminalId: string,
  direction: Direction,
): Layout {
  const group = activeGroup(layout);
  if (!group) return addGroup(layout, terminalId);
  if (group.terminalIds.length >= MAX_PANES) return layout;
  const at = group.terminalIds.indexOf(layout.activeId ?? "") + 1;
  const next = {
    ...group,
    direction,
    terminalIds: [
      ...group.terminalIds.slice(0, at),
      terminalId,
      ...group.terminalIds.slice(at),
    ],
  };
  return {
    groups: layout.groups.map((g) => (g === group ? next : g)),
    activeId: terminalId,
  };
}

export function remove(layout: Layout, terminalId: string): Layout {
  const groupIndex = layout.groups.findIndex((group) =>
    group.terminalIds.includes(terminalId),
  );
  const group = layout.groups[groupIndex];
  if (!group) return layout;
  const at = group.terminalIds.indexOf(terminalId);
  const rest = group.terminalIds.filter((id) => id !== terminalId);
  const groups = layout.groups.flatMap((g) =>
    g !== group ? [g] : rest.length ? [{ ...g, terminalIds: rest }] : [],
  );
  if (layout.activeId !== terminalId) return { ...layout, groups };
  // Next in the group, else previous, else the nearest group.
  const activeId =
    rest[at] ??
    rest[at - 1] ??
    groups[groupIndex]?.terminalIds[0] ??
    groups[groupIndex - 1]?.terminalIds.at(-1) ??
    null;
  return { groups, activeId };
}

export function cycle(layout: Layout, step: 1 | -1): Layout {
  const ids = terminalIds(layout);
  const at = ids.indexOf(layout.activeId ?? "");
  const next = ids[(at + step + ids.length) % ids.length];
  return next === undefined ? layout : activate(layout, next);
}

/** Drops dead terminals and appends unknown live ones as single groups. */
export function reconcile(layout: Layout, liveIds: string[]): Layout {
  const unplaced = new Set(liveIds);
  const groups = layout.groups.flatMap((group) => {
    const kept = group.terminalIds
      .filter((id) => unplaced.delete(id))
      .slice(0, MAX_PANES);
    return kept.length ? [{ ...group, terminalIds: kept }] : [];
  });
  for (const id of unplaced) groups.push(single(id));
  const ids = groups.flatMap((group) => group.terminalIds);
  const activeId =
    layout.activeId !== null && ids.includes(layout.activeId)
      ? layout.activeId
      : (ids[0] ?? null);
  return { groups, activeId };
}

function isGroup(value: unknown): value is Group {
  if (typeof value !== "object" || value === null) return false;
  const group = value as Record<string, unknown>;
  return (
    typeof group.id === "string" &&
    (group.direction === "row" || group.direction === "column") &&
    Array.isArray(group.terminalIds) &&
    group.terminalIds.every((id) => typeof id === "string")
  );
}

export function parseLayout(json: string | null): Layout {
  try {
    const value: unknown = JSON.parse(json ?? "null");
    if (typeof value !== "object" || value === null) return EMPTY_LAYOUT;
    const { groups, activeId } = value as Record<string, unknown>;
    if (!Array.isArray(groups) || !groups.every(isGroup)) return EMPTY_LAYOUT;
    return {
      groups,
      activeId: typeof activeId === "string" ? activeId : null,
    };
  } catch {
    return EMPTY_LAYOUT;
  }
}
