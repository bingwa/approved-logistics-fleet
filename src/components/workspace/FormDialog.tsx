"use client";
import { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// A dialog that holds a form. Escape, an outside click or the close button never
// throws away what someone has typed: they are asked first.
export function FormDialog({
  open,
  onClose,
  busy = false,
  title,
  description,
  noun = "record",
  className = "sm:max-w-2xl",
  children,
}: {
  open: boolean;
  onClose: () => void;
  busy?: boolean;
  title: React.ReactNode;
  description?: React.ReactNode;
  noun?: string;
  className?: string;
  children: (markDirty: (dirty: boolean) => void) => React.ReactNode;
}) {
  const [dirty, setDirty] = useState(false),
    [confirming, setConfirming] = useState(false);
  // While the dialog fades out it keeps showing what it held, so it never shrinks to an empty box.
  const shown = useRef({ title, description, content: null as React.ReactNode });
  if (open) shown.current = { title, description, content: children(setDirty) };
  useEffect(() => {
    if (!open) {
      setDirty(false);
      setConfirming(false);
    }
  }, [open]);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (value || busy) return;
        if (dirty) setConfirming(true);
        else onClose();
      }}
    >
      <DialogContent className={className}>
        <DialogHeader>
          <DialogTitle>{shown.current.title}</DialogTitle>
          {shown.current.description && <DialogDescription>{shown.current.description}</DialogDescription>}
        </DialogHeader>
        {confirming && (
          <div className="discard-confirm" role="alertdialog" aria-labelledby="discard-title" aria-describedby="discard-text">
            <TriangleAlert size={18} aria-hidden="true" />
            <div>
              <strong id="discard-title">Discard this {noun}?</strong>
              <span id="discard-text">What you have entered will be lost.</span>
            </div>
            <div className="discard-actions">
              <button type="button" className="secondary-action" autoFocus onClick={() => setConfirming(false)}>
                Keep editing
              </button>
              <button type="button" className="danger-action" onClick={onClose}>
                Discard
              </button>
            </div>
          </div>
        )}
        {shown.current.content}
      </DialogContent>
    </Dialog>
  );
}
