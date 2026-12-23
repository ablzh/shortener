import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());

const { NotFound } = await vite.ssrLoadModule("/src/pages/NotFound.tsx");

test("unknown routes render the styled 404 page with a home link", () => {
  const html = renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: ["/does-not-exist"] },
      createElement(Routes, null, createElement(Route, { path: "*", element: createElement(NotFound) })),
    ),
  );
  assert.match(html, /404/);
  assert.match(html, /<h1[^>]*>Page not found<\/h1>/);
  assert.match(html, /href="\/"/);
  assert.doesNotMatch(html, /Unexpected Application Error/i);
});
