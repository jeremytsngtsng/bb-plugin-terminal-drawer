import {
  experimental_matchesShortcutKey as matchesShortcutKey,
  experimental_useCommandShortcut as useCommandShortcut,
} from "@get-bb/plugin-sdk/app";

export const isMac = navigator.platform.startsWith("Mac");

/** Terminal-scoped commands; their default chords apply on macOS only. */
export const ACTIONS = [
  {
    id: "split-right",
    title: "Split terminal right",
    chord: "Meta+D",
    label: "⌘D",
  },
  {
    id: "split-down",
    title: "Split terminal down",
    chord: "Meta+Shift+D",
    label: "⇧⌘D",
  },
  { id: "new", title: "New terminal", chord: "Meta+N", label: "⌘N" },
  {
    id: "launch-menu",
    title: "Open terminal launch menu",
    chord: "Meta+Shift+N",
    label: "⇧⌘N",
  },
  { id: "close", title: "Close terminal", chord: "Meta+W", label: "⌘W" },
  { id: "next", title: "Next terminal", chord: "Meta+Shift+]", label: "⇧⌘]" },
  {
    id: "previous",
    title: "Previous terminal",
    chord: "Meta+Shift+[",
    label: "⇧⌘[",
  },
  {
    id: "toggle-list",
    title: "Toggle terminal list",
    chord: "Meta+Shift+L",
    label: "⇧⌘L",
  },
] as const;

export type ActionId = (typeof ACTIONS)[number]["id"];
export type Shortcuts = Partial<
  Record<ActionId, { chord: string; label: string; bound: boolean }>
>;

/** The user's binding where there is one, else the macOS default. */
export function useShortcuts(): Shortcuts {
  const shortcuts: Shortcuts = {};
  // ACTIONS is constant, so the hooks keep their order.
  for (const action of ACTIONS) {
    const bound = useCommandShortcut(action.id);
    if (bound) {
      shortcuts[action.id] = {
        chord: bound.ariaKeyshortcuts,
        label: bound.label,
        bound: true,
      };
    } else if (isMac) {
      shortcuts[action.id] = { ...action, bound: false };
    }
  }
  return shortcuts;
}

/** Whether the event is the chord, written as `aria-keyshortcuts` does. */
export function isChord(event: KeyboardEvent, chord: string): boolean {
  const modifiers = chord.split("+");
  // An empty last part means the key is "+" itself.
  const key = modifiers.pop() || "+";
  return (
    event.metaKey === modifiers.includes("Meta") &&
    event.ctrlKey === modifiers.includes("Control") &&
    event.altKey === modifiers.includes("Alt") &&
    event.shiftKey === modifiers.includes("Shift") &&
    matchesShortcutKey(event, key.length === 1 ? key.toLowerCase() : key)
  );
}

/** The action a keydown asks for. A user's binding beats another's default. */
export function matchAction(
  event: KeyboardEvent,
  shortcuts: Shortcuts,
): ActionId | undefined {
  const matches = ACTIONS.filter((action) => {
    const shortcut = shortcuts[action.id];
    return shortcut !== undefined && isChord(event, shortcut.chord);
  });
  return (matches.find((a) => shortcuts[a.id]?.bound) ?? matches[0])?.id;
}
