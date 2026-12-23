import type { ReactNode } from "react";
import type { LegalDocument } from "@/lib/legal";

export function NoticeLink({
  to,
  children,
}: {
  to: LegalDocument["path"];
  children: ReactNode;
}) {
  // Keep partially completed forms (including the verification step) intact.
  return (
    <a
      href={to}
      target="_blank"
      rel="noopener noreferrer"
      className="rounded-sm font-medium text-primary underline underline-offset-4 hover:decoration-2 focus-visible:ring-2"
    >
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function FormNotice({
  id,
  children,
  action,
}: {
  id?: string;
  children: ReactNode;
  action?: string;
}) {
  return (
    <p id={id} className="text-xs leading-5 text-muted-foreground">
      {children} <NoticeLink to="/privacy">Privacy Notice</NoticeLink>.
      {action && (
        <>
          {" "}By selecting {action}, you agree to the{" "}
          <NoticeLink to="/terms">Terms of Use</NoticeLink>.
        </>
      )}
    </p>
  );
}

export function LinkFormNotice({
  id,
  action,
  guest = false,
}: {
  id: string;
  action: string;
  guest?: boolean;
}) {
  return (
    <FormNotice id={id} action={action}>
      Anyone with an active link can see its full destination and title. Keep
      private information and access tokens out of both.{" "}
      {guest ? (
        <>
          Guest links count visits and can’t be edited.{" "}
          <NoticeLink to="/abuse">Request removal</NoticeLink>.
        </>
      ) : (
        "Shortener counts visits and estimates unique visitors."
      )}
    </FormNotice>
  );
}
