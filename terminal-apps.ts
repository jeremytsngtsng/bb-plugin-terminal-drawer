/**
 * The terminal apps bb detects on this machine, from the same daemon route as
 * bb's "Open in" menu. The route is unpublished, so only this file touches it.
 */
import { experimental_showErrorToast as showErrorToast } from "@get-bb/plugin-sdk/app";
import type { Sdk } from "./store";

export interface TerminalApp {
  id: string;
  label: string;
  /** A data URL, when bb has the app's own icon. */
  icon: string | null;
}

export interface TerminalApps {
  port: number | null;
  apps: TerminalApp[];
}

const daemon = (port: number, route: string) =>
  `http://127.0.0.1:${port}/${route}`;

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function toTerminalApp(value: unknown): TerminalApp[] {
  const { id, label, kind, icon, capabilities } = record(value);
  if (kind !== "terminal" || !record(capabilities).openDirectory) return [];
  if (typeof id !== "string" || typeof label !== "string") return [];
  const { kind: iconKind, dataUrl } = record(icon);
  return [
    {
      id,
      label,
      icon:
        iconKind === "data-url" && typeof dataUrl === "string" ? dataUrl : null,
    },
  ];
}

async function getJson(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  const body: unknown = await response.json();
  return record(body);
}

/** No apps when there is no daemon or the thread runs on another machine. */
export async function listTerminalApps(
  sdk: Sdk,
  hostId: string,
  signal: AbortSignal,
): Promise<TerminalApps> {
  const { hostDaemonPort: port } = await sdk.system.config({ signal });
  const none = { port, apps: [] };
  if (port === null) return none;
  const status = await getJson(daemon(port, "status"), signal);
  if (status.hostId !== hostId) return none;
  const { targets } = await getJson(
    daemon(port, "workspace-open-targets"),
    signal,
  );
  return {
    port,
    apps: Array.isArray(targets) ? targets.flatMap(toTerminalApp) : [],
  };
}

/** Opens the app in its own window at the folder. */
export async function openTerminalApp(
  port: number,
  targetId: string,
  path: string,
): Promise<void> {
  try {
    const response = await fetch(daemon(port, "open-in-target"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        context: { kind: "local" },
        lineNumber: null,
        columnNumber: null,
        path,
        targetId,
      }),
    });
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      const { message } = record(body);
      throw new Error(
        typeof message === "string" ? message : `Error ${response.status}`,
      );
    }
  } catch (error) {
    showErrorToast({ error, fallbackMessage: "Could not open the terminal." });
  }
}
