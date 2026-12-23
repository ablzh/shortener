import type { ReactNode } from "react";
import type { LegalDocument } from "@/lib/legal";

export function NoticeLink({
  to,
  children,
}: {
  to: LegalDocument["path"] | "/register" | "/login";
  children: ReactNode;
}) {
  // Keep partially completed forms (including the verification step) intact.
  return (
    <a
      href={to}
      target="_blank"
      rel="noopener noreferrer"
      className="whitespace-nowrap rounded-sm font-medium text-primary underline underline-offset-4 hover:decoration-2 focus-visible:ring-2"
    >
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function TermsCheckbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-5">
      <input
        type="checkbox"
        required
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
      />
      <span>
        I agree to the <NoticeLink to="/terms">Terms of Use</NoticeLink> and
        acknowledge the <NoticeLink to="/privacy">Privacy Notice</NoticeLink>.
      </span>
    </label>
  );
}

export function FormNotice({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs leading-5 text-muted-foreground">
      {children} <NoticeLink to="/privacy">Privacy Notice</NoticeLink>.
    </p>
  );
}

export function LinkFormNotice({
  id,
  guest = false,
}: {
  id: string;
  guest?: boolean;
}) {
  return (
    <p id={id} className="text-xs leading-5 text-muted-foreground">
      Anyone with an active link can see its full destination and title. Keep
      private information and access tokens out of both.{" "}
      {guest ? (
        <>
          Guest links count visits and can’t be edited.{" "}
          <NoticeLink to="/abuse">Request removal</NoticeLink>.
        </>
      ) : (
        "Shortener counts visits and estimates unique visitors."
      )}{" "}
      <NoticeLink to="/privacy">Privacy Notice</NoticeLink>
      {" · "}
      <NoticeLink to="/terms">Terms of Use</NoticeLink>
    </p>
  );
}
