import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

// Use the same Markdown imports and JSX transforms as the client, without an HTTP server.
const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());

const { legalPages, TERMS_VERSION } = await vite.ssrLoadModule("/src/lib/legal.ts");
const { LegalPage } = await vite.ssrLoadModule("/src/pages/LegalPage.tsx");
const { LinkFormNotice, TermsCheckbox } = await vite.ssrLoadModule("/src/components/FormNotice.tsx");

const paths = ["/privacy", "/terms", "/abuse", "/privacy/young-visitors"];

test("the public navigation only includes visitor documents", () => {
  assert.deepEqual(legalPages.map((page) => page.path), paths);
});

for (const page of legalPages) {
  test(`${page.path} renders the published document and resolves internal links`, () => {
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: [page.path] }, createElement(LegalPage, { page })),
    );
    const article = html.match(/<article[^>]*>([\s\S]+)<\/article>/)?.[1];
    assert.ok(article);
    assert.match(article, /<h1\b/);
    assert.doesNotMatch(article, /\{\{|\}\}|[а-яё]|\.md\b/i);
    assert.match(article, /href="mailto:support@ablzh\.dev/);
    for (const [, href] of article.matchAll(/href="([^"]+)"/g)) {
      assert.ok(
        href === "/" || paths.includes(href) || href.startsWith("https://") ||
          href.startsWith("mailto:support@ablzh.dev"),
        `Unexpected link ${href}`,
      );
    }
    if (page.path === "/privacy" || page.path === "/terms") {
      assert.match(article, /Effective \d{1,2} [A-Z][a-z]+ \d{4}/);
    }
    if (page.path === "/terms") {
      const date = new Date(TERMS_VERSION).toLocaleDateString("en-GB", {
        dateStyle: "long", timeZone: "UTC",
      });
      assert.ok(article.includes("Effective " + date));
    }
    if (page.path === "/privacy") {
      assert.match(article, /legitimate interest/i);
      assert.match(article, /object to this processing/);
      assert.match(article, /<table\b/);
    }
    if (page.path === "/abuse") assert.match(article, /\?subject=Report%20a%20link/);
  });
}

test("the terms checkbox requires an explicit choice and links to both documents", () => {
  const html = renderToStaticMarkup(
    createElement(TermsCheckbox, { checked: false, onChange() {} }),
  );
  assert.match(html, /type="checkbox"[^>]*required/);
  assert.doesNotMatch(html, /\bchecked=/);
  assert.match(html, /I agree to the .*href="\/terms"/);
  assert.match(html, /acknowledge the .*href="\/privacy"/);
});

test("link forms explain visibility and keep the form open while reading policies", () => {
  for (const guest of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(LinkFormNotice, { id: "notice", guest }),
    );
    assert.match(html, /full destination/);
    assert.doesNotMatch(html, /By selecting/);
    assert.match(html, /href="\/privacy" target="_blank"/);
    assert.match(html, /href="\/terms" target="_blank"/);
    assert.equal(html.includes('href="/abuse"'), guest);
  }
});
