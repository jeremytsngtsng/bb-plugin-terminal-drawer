import { useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isChord, type Shortcuts } from "./keys";

const BUTTON =
  "rounded-md px-3 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function CloseDialog({
  title,
  shortcuts,
  onCancel,
  onConfirm,
  onClosed,
}: {
  /** The terminal to close; null keeps the dialog shut. */
  title: string | null;
  shortcuts: Shortcuts;
  onCancel(): void;
  onConfirm(): void;
  /** After the dialog is gone and no longer traps focus. */
  onClosed(): void;
}) {
  const confirm = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={title !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent
        className="sm:max-w-sm"
        hideCloseButton
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          confirm.current?.focus();
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onAfterCloseAutoFocus={onClosed}
        onKeyDown={(event) => {
          // A held close key must not fall through to bb and close a tab.
          const close = shortcuts.close;
          if (close && isChord(event.nativeEvent, close.chord)) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Close "{title}"?</DialogTitle>
          <DialogDescription>
            This stops the running process and clears its history.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <button
            type="button"
            className={`${BUTTON} border border-border hover:bg-state-hover`}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            ref={confirm}
            type="button"
            className={`${BUTTON} bg-destructive text-destructive-foreground`}
            onClick={onConfirm}
          >
            Close terminal
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
