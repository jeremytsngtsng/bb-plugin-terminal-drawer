import {
  definePluginApp,
  experimental_Icon as Icon,
  experimental_useCommandShortcut as useCommandShortcut,
  type ExperimentalThreadHeaderRowProps,
} from "@get-bb/plugin-sdk/app";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Drawer } from "./drawer";
import { ACTIONS, isMac } from "./keys";
import { focusedDrawer, openThreads, panes } from "./store";

const TOGGLE_CLASS = [
  "inline-flex items-center justify-center shrink-0 [-webkit-app-region:no-drag]",
  "h-[28px] w-[28px] rounded-md p-0 max-md:pointer-coarse:h-[36px] max-md:pointer-coarse:w-[36px]",
  "text-subtle-foreground/75 hover:text-muted-foreground hover:bg-state-hover",
  "outline-none focus-visible:ring-1 focus-visible:ring-ring",
].join(" ");

interface Mount {
  pane: HTMLElement;
  buttonHost: HTMLElement;
  drawerHost: HTMLElement;
  toggle(): void;
}

function createHost(tag: "div" | "span", style: string): HTMLElement {
  const host = document.createElement(tag);
  host.setAttribute("data-bb-plugin", "terminal-drawer");
  host.setAttribute("data-bb-plugin-root", "");
  host.style.cssText = style;
  return host;
}

function PaneDrawer({ threadId }: { threadId: string }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [mount, setMount] = useState<Mount | null>(null);
  const [open, setOpen] = useState(() => openThreads.has(threadId));
  const focusRequest = useRef(false);
  const returnFocus = useRef<Element | null>(null);
  const shortcut = useCommandShortcut("toggle");
  const chords = useRef("");
  chords.current = shortcut?.ariaKeyshortcuts ?? "";

  useLayoutEffect(() => {
    const pane = anchor.current?.closest<HTMLElement>("[data-split-pane-id]");
    if (!pane) return;
    const paneId = pane.dataset.splitPaneId ?? "";
    const buttonHost = createHost("span", "display:inline-flex;flex:none");
    const drawerHost = createHost(
      "div",
      "display:flex;flex-direction:column;flex:none;max-height:80%;outline:none",
    );
    drawerHost.tabIndex = -1;

    const toggle = () => {
      const next = !openThreads.has(threadId);
      const focused = document.activeElement;
      if (next) {
        openThreads.add(threadId);
        returnFocus.current = focused;
        focusRequest.current = true;
        // The shell takes a moment to load. Holding focus here stops others
        // from handing it back to the composer meanwhile.
        drawerHost.focus();
      } else {
        openThreads.delete(threadId);
        focusRequest.current = false;
        const ours =
          focused === document.body ||
          drawerHost.contains(focused) ||
          buttonHost.contains(focused);
        const previous = returnFocus.current;
        if (ours && previous instanceof HTMLElement && previous.isConnected) {
          previous.focus();
        }
      }
      setOpen(next);
    };

    // Must stay a no-op when everything is in place, or the observer loops.
    const place = () => {
      if (drawerHost.parentElement !== pane) pane.append(drawerHost);
      const header = pane.querySelector("header");
      if (header) observer.observe(header, { childList: true, subtree: true });
      const actions = pane.querySelector("[data-thread-header-pane-actions]");
      if (!actions) return;
      let panelToggle = actions.querySelector(
        'button[aria-label^="Show right panel"], button[aria-label^="Hide right panel"]',
      );
      while (panelToggle && panelToggle.parentElement !== actions) {
        panelToggle = panelToggle.parentElement;
      }
      if (panelToggle) {
        if (buttonHost.nextElementSibling !== panelToggle) {
          actions.insertBefore(buttonHost, panelToggle);
        }
      } else if (buttonHost.parentElement !== actions) {
        actions.append(buttonHost);
      }
    };
    // Not the pane's subtree: the timeline mutates all the time.
    const observer = new MutationObserver(place);
    observer.observe(pane, { childList: true });
    place();

    const entry = { threadId, toggle };
    panes.set(paneId, entry);
    setMount({ pane, buttonHost, drawerHost, toggle });
    return () => {
      observer.disconnect();
      if (panes.get(paneId) === entry) panes.delete(paneId);
      buttonHost.remove();
      drawerHost.remove();
    };
  }, [threadId]);

  const label = `${open ? "Hide" : "Show"} terminal drawer${
    shortcut ? ` (${shortcut.label})` : ""
  }`;

  return (
    <>
      <span ref={anchor} hidden />
      {mount &&
        createPortal(
          <button
            type="button"
            className={TOGGLE_CLASS}
            aria-label={label}
            title={label}
            aria-expanded={open}
            aria-keyshortcuts={shortcut?.ariaKeyshortcuts}
            // Keeps focus where it is, so hiding can return it there.
            onMouseDown={(event) => event.preventDefault()}
            onClick={mount.toggle}
          >
            <Icon
              name="PanelBottom"
              className="size-4 shrink-0 max-md:pointer-coarse:size-5"
              aria-hidden
            />
          </button>,
          mount.buttonHost,
        )}
      {mount &&
        open &&
        createPortal(
          <Drawer
            threadId={threadId}
            pane={mount.pane}
            host={mount.drawerHost}
            // Safe to call twice: a close and its exit both ask.
            onHide={() => {
              if (openThreads.has(threadId)) mount.toggle();
            }}
            focusRequest={focusRequest}
            chords={chords}
          />,
          mount.drawerHost,
        )}
    </>
  );
}

function HeaderRow({ threadId }: ExperimentalThreadHeaderRowProps) {
  return <PaneDrawer key={threadId} threadId={threadId} />;
}

export default definePluginApp((app) => {
  app.slots.experimental_threadHeaderRow({
    id: "drawer",
    component: HeaderRow,
  });
  app.commands.register({
    id: "toggle",
    title: "Toggle terminal drawer",
    // Off macOS, Ctrl+B belongs to the shell.
    ...(isMac && { defaultShortcut: { key: "b", mod: true } }),
    isAvailable: () => panes.size > 0,
    run: ({ threadId }) => {
      const focused = document.activeElement?.closest<HTMLElement>(
        "[data-split-pane-id]",
      )?.dataset.splitPaneId;
      const pane =
        (focused === undefined ? undefined : panes.get(focused)) ??
        [...panes.values()].find((entry) => entry.threadId === threadId);
      pane?.toggle();
    },
  });
  // No defaults here: the drawer handles them, so that the keys keep their
  // meaning in bb everywhere else.
  for (const { id, title } of ACTIONS) {
    app.commands.register({
      id,
      title,
      isAvailable: () => focusedDrawer() !== null,
      run: () => focusedDrawer()?.(id),
    });
  }
});
