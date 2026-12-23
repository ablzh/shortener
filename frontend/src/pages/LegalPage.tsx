import { useLayoutEffect, type ComponentProps } from "react";
import { BookOpenIcon, FileTextIcon, FlagIcon, ShieldCheckIcon } from "lucide-react";
import Markdown from "markdown-to-jsx/react";
import { Link, NavLink } from "react-router";
import { legalPages, type LegalDocument } from "@/lib/legal";
import privacy from "../../../docs/legal/privacy.md?raw";
import terms from "../../../docs/legal/terms.md?raw";
import abuse from "../../../docs/legal/abuse.md?raw";
import youngVisitors from "../../../docs/legal/young-visitors.md?raw";
import "./LegalPage.css";

const documents = {
  "privacy.md": { text: privacy, icon: ShieldCheckIcon },
  "terms.md": { text: terms, icon: FileTextIcon },
  "abuse.md": { text: abuse, icon: FlagIcon },
  "young-visitors.md": { text: youngVisitors, icon: BookOpenIcon },
} satisfies Record<LegalDocument["file"], { text: string; icon: typeof BookOpenIcon }>;

function DocumentLink({ href, children }: ComponentProps<"a">) {
  const target = legalPages.find((item) => item.file === href);
  if (target) return <Link to={target.path}>{children}</Link>;
  if (href === "https://ablzh.dev") return <Link to="/">{children}</Link>;
  return <a href={href} rel="noreferrer">{children}</a>;
}

export function LegalPage({ page }: { page: LegalDocument }) {
  useLayoutEffect(() => {
    const previousTitle = document.title;
    document.title = `${page.label} — Shortener`;
    window.scrollTo(0, 0);
    return () => {
      document.title = previousTitle;
    };
  }, [page]);

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-5 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-8">
      <nav
        aria-label="Policies and help"
        className="grid grid-cols-2 gap-1 md:sticky md:top-24 md:grid-cols-1 md:gap-1.5"
      >
        {legalPages.map(({ path, label, file }) => {
          const Icon = documents[file].icon;
          return (
            <NavLink
              key={file}
              to={path}
              end
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:gap-2.5 sm:px-3 ${
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`
              }
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {label}
            </NavLink>
          );
        })}
      </nav>

      <article className="legal-document min-w-0 rounded-2xl border bg-card px-5 py-6 text-card-foreground shadow-sm sm:p-9">
        <Markdown
          options={{
            disableParsingRawHTML: true,
            overrides: { a: DocumentLink },
          }}
        >
          {documents[page.file].text}
        </Markdown>
      </article>
    </div>
  );
}
