"use client";
import { createContext, useContext } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

// The shell header owns the page title; each page hands it a subtitle, its actions,
// and, for a detail page, the way back. Back always sits on the left of the title.
export const HeaderSlotContext = createContext<{
  back: HTMLElement | null;
  subtitle: HTMLElement | null;
  actions: HTMLElement | null;
}>({ back: null, subtitle: null, actions: null });

export function PageHeader({
  subtitle,
  actions,
  back,
}: {
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
}) {
  const slots = useContext(HeaderSlotContext);
  return (
    <>
      {back &&
        slots.back &&
        createPortal(
          <Link className="back-action" href={back.href} aria-label={back.label} title={back.label}>
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>,
          slots.back,
        )}
      {subtitle && slots.subtitle && createPortal(subtitle, slots.subtitle)}
      {actions && slots.actions && createPortal(actions, slots.actions)}
    </>
  );
}
