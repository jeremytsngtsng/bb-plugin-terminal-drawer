import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

function Key({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label?: string;
  /** Only toggles set it. */
  pressed?: boolean;
  disabled: boolean;
  onClick(): void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      // Keeps focus and the soft keyboard in the terminal.
      // iOS Safari still moves focus on mousedown after a prevented pointerdown.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex h-11 min-w-0 flex-1 touch-manipulation select-none items-center justify-center rounded-md font-mono text-xs font-medium text-muted-foreground transition-colors hover:bg-state-hover hover:text-foreground active:bg-state-active active:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40",
        pressed && "bg-state-active text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function KeyBar({
  ctrl,
  disabled,
  onCtrl,
  onKey,
  onArrow,
  onPaste,
  onKeyboard,
}: {
  ctrl: boolean;
  disabled: boolean;
  onCtrl(on: boolean): void;
  onKey(data: string): void;
  onArrow(letter: "A" | "B" | "C" | "D"): void;
  onPaste(): void;
  onKeyboard(): void;
}) {
  const [more, setMore] = useState(false);
  return (
    <div
      role="group"
      aria-label="Terminal keyboard controls"
      className="shrink-0 border-t border-border/50 bg-background px-2 py-1"
    >
      {more && (
        <div className="mb-1 flex gap-1">
          <Key
            label="Interrupt (Control C)"
            disabled={disabled}
            onClick={() => onKey("\x03")}
          >
            ^C
          </Key>
          <Key
            label="End of input (Control D)"
            disabled={disabled}
            onClick={() => onKey("\x04")}
          >
            ^D
          </Key>
          <Key disabled={disabled} onClick={() => onKey("\x1b[H")}>
            Home
          </Key>
          <Key disabled={disabled} onClick={() => onKey("\x1b[F")}>
            End
          </Key>
          <Key disabled={disabled} onClick={onPaste}>
            Paste
          </Key>
          <Key
            label="Show or hide keyboard"
            disabled={disabled}
            onClick={onKeyboard}
          >
            <Icon name="Keyboard" className="size-4" aria-hidden />
          </Key>
        </div>
      )}
      <div className="flex gap-1">
        <Key label="Escape" disabled={disabled} onClick={() => onKey("\x1b")}>
          Esc
        </Key>
        <Key disabled={disabled} onClick={() => onKey("\t")}>
          Tab
        </Key>
        <Key
          label="Control for next key"
          pressed={ctrl}
          disabled={disabled}
          onClick={() => onCtrl(!ctrl)}
        >
          Ctrl
        </Key>
        <div className="flex min-w-0 flex-[4] gap-1">
          <Key
            label="Arrow left"
            disabled={disabled}
            onClick={() => onArrow("D")}
          >
            <Icon name="ArrowLeft" className="size-4" aria-hidden />
          </Key>
          <Key
            label="Arrow down"
            disabled={disabled}
            onClick={() => onArrow("B")}
          >
            <Icon name="ArrowDown" className="size-4" aria-hidden />
          </Key>
          <Key
            label="Arrow up"
            disabled={disabled}
            onClick={() => onArrow("A")}
          >
            <Icon name="ArrowUp" className="size-4" aria-hidden />
          </Key>
          <Key
            label="Arrow right"
            disabled={disabled}
            onClick={() => onArrow("C")}
          >
            <Icon name="ArrowRight" className="size-4" aria-hidden />
          </Key>
        </div>
        <Key label="Enter" disabled={disabled} onClick={() => onKey("\r")}>
          <Icon name="CornerDownLeft" className="size-4" aria-hidden />
        </Key>
        <Key
          label="More terminal keys"
          pressed={more}
          disabled={disabled}
          onClick={() => setMore(!more)}
        >
          <Icon name="MoreHorizontal" className="size-4" aria-hidden />
        </Key>
      </div>
    </div>
  );
}
