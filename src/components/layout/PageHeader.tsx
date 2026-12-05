"use client";
import { createContext, useContext } from "react";
import { createPortal } from "react-dom";

// The shell header owns the page title; each page hands it a subtitle and its actions.
export const HeaderSlotContext = createContext<{
  subtitle: HTMLElement | null;
  actions: HTMLElement | null;
}>({ subtitle: null, actions: null });

export function PageHeader({
  subtitle,
  actions,
}: {
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const slots = useContext(HeaderSlotContext);
  return (
    <>
      {subtitle && slots.subtitle && createPortal(subtitle, slots.subtitle)}
      {actions && slots.actions && createPortal(actions, slots.actions)}
    </>
  );
}
