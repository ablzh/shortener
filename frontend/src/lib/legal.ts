export const legalPages = [
  { file: "privacy.md", path: "/privacy", label: "Privacy Notice" },
  { file: "terms.md", path: "/terms", label: "Terms of Use" },
  { file: "abuse.md", path: "/abuse", label: "Report a link" },
  {
    file: "young-visitors.md",
    path: "/privacy/young-visitors",
    label: "For younger visitors",
  },
] as const;

export type LegalDocument = (typeof legalPages)[number];
