"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Renders the primary action in destructive (red) styling. */
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

interface ActiveDialog extends ConfirmOptions {
  resolve(value: boolean): void;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveDialog | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise((resolve) => {
      setActive({ ...options, resolve });
    });
  }, []);

  const close = useCallback((value: boolean) => {
    setActive((current) => {
      current?.resolve(value);
      return null;
    });
  }, []);

  // Focus management: Trap focus inside the dialog and return it on close.
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (active) {
      triggerRef.current = document.activeElement as HTMLElement;
      confirmBtnRef.current?.focus();
    } else {
      triggerRef.current?.focus();
    }
  }, [active]);

  // ESC closes as cancel; backdrop click also cancels.
  useEffect(() => {
    if (!active) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close(false);
      if (e.key === "Tab") {
        // Simple 2-button focus trap
        if (e.shiftKey && document.activeElement === cancelBtnRef.current) {
          confirmBtnRef.current?.focus();
          e.preventDefault();
        } else if (!e.shiftKey && document.activeElement === confirmBtnRef.current) {
          cancelBtnRef.current?.focus();
          e.preventDefault();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, close]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {active && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#181511]/45 backdrop-blur-[2px] px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) close(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          aria-describedby={active.message ? "confirm-dialog-description" : undefined}
        >
          <div className="w-full max-w-md rounded-[1.25rem] bg-surface shadow-premium border border-border-strong overflow-hidden animate-fade-in">
            <div className="px-6 pt-5 pb-3">
              <h2
                id="confirm-dialog-title"
                className="text-lg font-serif font-semibold text-heading tracking-tight"
              >
                {active.title}
              </h2>
              {active.message && (
                <p
                  id="confirm-dialog-description"
                  className="mt-2 text-sm text-text-secondary leading-relaxed whitespace-pre-line max-h-[60vh] overflow-y-auto"
                >
                  {active.message}
                </p>
              )}
            </div>
            <div className="px-6 py-4 bg-secondary/60 flex justify-end gap-2.5 border-t border-border-subtle">
              <button
                ref={cancelBtnRef}
                type="button"
                onClick={() => close(false)}
                className="px-4 py-2 text-sm font-semibold text-text-secondary hover:text-text-primary rounded-full hover:bg-secondary transition-colors focus-visible:ring-2 focus-visible:ring-accent-bright focus-visible:outline-none"
              >
                {active.cancelLabel ?? "取消"}
              </button>
              <button
                ref={confirmBtnRef}
                type="button"
                onClick={() => close(true)}
                className={`px-5 py-2 text-sm font-semibold rounded-full shadow-sm transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none ${
                  active.danger
                    ? "bg-[#a64436] text-[#fffdf8] hover:bg-[#8d382c] focus-visible:ring-[#a64436]"
                    : "bg-primary text-[#fffdf8] hover:bg-primary-hover focus-visible:ring-accent-bright"
                }`}
              >
                {active.confirmLabel ?? "确定"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

/**
 * Promise-based replacement for window.confirm. Returns true when the user
 * confirms, false on cancel / Esc / backdrop click.
 *
 *   const confirm = useConfirm();
 *   if (!(await confirm({ title: "...", danger: true }))) return;
 */
export function useConfirm(): ConfirmFn {
  const fn = useContext(ConfirmContext);
  if (!fn) {
    throw new Error("useConfirm must be used inside <ConfirmProvider>");
  }
  return fn;
}
