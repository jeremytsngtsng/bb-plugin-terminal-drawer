import { useBbNavigate, useSdk } from "@get-bb/plugin-sdk/app";
import { FitAddon } from "@xterm/addon-fit";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal, type ITheme } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef, type RefObject } from "react";
import { isChord, isMac } from "./keys";
import { addViewer, ownsSize, type DrawerToken, type Session } from "./store";

const ANSI = [
  "black",
  "red",
  "green",
  "yellow",
  "blue",
  "magenta",
  "cyan",
  "white",
  "brightBlack",
  "brightRed",
  "brightGreen",
  "brightYellow",
  "brightBlue",
  "brightMagenta",
  "brightCyan",
  "brightWhite",
] as const;

// bb's own terminal stack, so that Nerd Font symbols draw.
const FONT_STACK =
  '"JetBrainsMono Nerd Font Mono", "MesloLGS NF", "Symbols Nerd Font Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';

const MIN_DELAY = 50;
const MAX_DELAY = 1000;
const MAX_INPUT_BYTES = 64 * 1024;

function readTheme(element: Element): ITheme {
  const style = getComputedStyle(element);
  const read = (name: string) =>
    style.getPropertyValue(name).trim() || undefined;
  const theme: ITheme = {
    background: read("--background"),
    foreground: read("--foreground"),
    cursor: read("--foreground"),
    cursorAccent: read("--background"),
  };
  ANSI.forEach((name, index) => {
    theme[name] = read(`--ansi-${index}`);
  });
  return theme;
}

export default function TerminalView({
  terminalId,
  replaysHistory,
  isActive,
  focusTick,
  focusRequest,
  drawer,
  chords,
  onStatus,
}: {
  terminalId: string;
  replaysHistory: boolean;
  isActive: boolean;
  /** Changes when the active view is asked to take focus. */
  focusTick: number;
  focusRequest: RefObject<boolean>;
  drawer: DrawerToken;
  chords: RefObject<string>;
  onStatus(status: Session["status"], exitCode: number | null): void;
}) {
  const sdk = useSdk();
  const navigate = useBbNavigate();
  const container = useRef<HTMLDivElement>(null);
  const terminal = useRef<Terminal | null>(null);
  const report = useRef(onStatus);
  report.current = onStatus;

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const abort = new AbortController();
    const term = new Terminal({
      cursorBlink: true,
      fontSize: 12,
      fontFamily:
        getComputedStyle(element).getPropertyValue("--font-terminal").trim() ||
        FONT_STACK,
      scrollback: 10_000,
      // The unicode11 addon needs it.
      allowProposedApi: true,
      theme: readTheme(element),
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new Unicode11Addon());
    term.unicode.activeVersion = "11";
    term.loadAddon(new WebLinksAddon((_event, url) => navigate.openUrl(url)));
    term.open(element);
    terminal.current = term;

    term.attachCustomKeyEventHandler((event) => {
      // False leaves the event to bb's window handler and types nothing.
      if (chords.current && isChord(event, chords.current)) return false;
      return !(
        isMac &&
        event.metaKey &&
        !["c", "v", "a"].includes(event.key.toLowerCase())
      );
    });

    let delay = MIN_DELAY;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wake: (() => void) | undefined;
    const sleep = () =>
      new Promise<void>((resolve) => {
        wake = resolve;
        timer = setTimeout(resolve, delay);
      });
    const poke = () => {
      delay = MIN_DELAY;
      clearTimeout(timer);
      wake?.();
    };

    // One request at a time keeps input in order; the rest piles up meanwhile.
    let pending: number[] = [];
    let sending = false;
    const send = async (bytes: Uint8Array) => {
      for (const byte of bytes) pending.push(byte);
      if (sending) return;
      sending = true;
      while (pending.length > 0) {
        const part = pending.slice(0, MAX_INPUT_BYTES);
        pending = pending.slice(MAX_INPUT_BYTES);
        let binary = "";
        for (const byte of part) binary += String.fromCharCode(byte);
        try {
          await sdk.terminals.input({ terminalId, dataBase64: btoa(binary) });
          poke();
        } catch {
          // The shell is gone or offline; polling shows which.
          pending = [];
        }
      }
      sending = false;
    };
    // Old output can ask the terminal questions; do not answer them again.
    let replaying = replaysHistory;
    const encoder = new TextEncoder();
    term.onData((data) => {
      if (!replaying) void send(encoder.encode(data));
    });
    term.onBinary((data) => {
      if (!replaying) {
        void send(Uint8Array.from(data, (c) => c.charCodeAt(0)));
      }
    });

    let sentSize = "";
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    const sendSize = () => {
      const { cols, rows } = term;
      if (!ownsSize(viewer)) {
        // Another pane sizes this shell; send again when this one takes over.
        sentSize = "";
        return;
      }
      if (cols > 500 || rows > 200 || sentSize === `${cols}x${rows}`) return;
      sentSize = `${cols}x${rows}`;
      sdk.terminals.resize({ terminalId, cols, rows }).then(poke, () => {
        sentSize = "";
      });
    };
    const viewer = {
      drawer,
      terminalId,
      resize: () => sendSize(),
    };
    const leave = addViewer(viewer);
    const refit = () => {
      if (!element.clientWidth || !element.clientHeight) return false;
      const size = fit.proposeDimensions();
      if (!size || !(size.cols > 0) || !(size.rows > 0)) return false;
      fit.fit();
      return true;
    };
    if (refit()) sendSize();
    const sizes = new ResizeObserver(() => {
      if (!refit()) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(sendSize, 100);
    });
    sizes.observe(element);

    const themes = new MutationObserver(() => {
      term.options.theme = readTheme(element);
    });
    themes.observe(document.documentElement, { attributes: true });

    // Polling, because plugins get no push stream for a terminal's output.
    void (async () => {
      let sinceSeq: number | undefined;
      while (!abort.signal.aborted) {
        try {
          const output = await sdk.terminals.output({
            terminalId,
            signal: abort.signal,
            ...(sinceSeq === undefined
              ? { tailBytes: 512 * 1024 }
              : { sinceSeq }),
          });
          if (abort.signal.aborted) return;
          if (output.truncated && sinceSeq !== undefined) term.reset();
          for (const chunk of output.chunks) {
            term.write(
              Uint8Array.from(atob(chunk.dataBase64), (c) => c.charCodeAt(0)),
            );
          }
          await new Promise<void>((done) => term.write("", done));
          if (abort.signal.aborted) return;
          replaying = false;
          sinceSeq = output.nextSeq;
          report.current(output.status, output.exitCode);
          if (output.status === "exited" && output.chunks.length === 0) return;
          delay =
            output.chunks.length > 0
              ? MIN_DELAY
              : Math.min(delay * 1.5, MAX_DELAY);
        } catch {
          if (abort.signal.aborted) return;
          delay = MAX_DELAY;
          try {
            const session = await sdk.terminals.get({
              terminalId,
              signal: abort.signal,
            });
            report.current(session.status, session.exitCode);
            if (session.status === "exited") return;
          } catch {
            // bb is unreachable; try again.
          }
        }
        if (abort.signal.aborted) return;
        await sleep();
      }
    })();

    return () => {
      abort.abort();
      clearTimeout(timer);
      clearTimeout(resizeTimer);
      wake?.();
      sizes.disconnect();
      themes.disconnect();
      leave();
      terminal.current = null;
      term.dispose();
    };
  }, [terminalId]);

  // After the effect above, which creates the terminal.
  useEffect(() => {
    if (!isActive || !focusRequest.current || !terminal.current) return;
    focusRequest.current = false;
    terminal.current.focus();
  }, [terminalId, isActive, focusTick]);

  return <div ref={container} className="h-full w-full" />;
}
