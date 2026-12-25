# Changelog

## Unreleased

- Input and output types work with TypeScript 7.1.
- Index signatures (`Record<string, X>`) and tuples with optional or rest elements keep their type text. They used to show up as `{}` or a plain tuple, which also reported unrelated functions as duplicates.
- A package.json `imports` entry with conditions no longer breaks the manifest.
- Functions without extracted types (`types: false`, no TypeScript) are no longer all reported as duplicates of each other.
- The manifest works on Node 18 and 20.
- Security: with Vite 6 the devtools' endpoints now sit behind Vite's Host check, as they already did with Vite 7 and 8. Before, a website could read captured arguments and results through DNS rebinding.
- `remote-functions-audit`: repeated calls with the same argument no longer count as N+1, and the script also runs through a symlink (pnpm, `skills add`).
- Playground: "copy curl" sends form values that start with `@` or `<` as they are, instead of making curl read a file, and types with property names like `content-type` are quoted.
- Playground: from the full page, functions with an argument can be called on SvelteKit 2, and calls in apps with `paths.base` no longer get a 404.
- The panel works with Svelte 5.25 to 5.28 again, which the peer range always allowed.
- Timeline: calls from another tab or an earlier page load no longer show up under a call of this page, a page with a query string no longer reads as a navigation, and your own data such as `{ class: 'btn' }` is no longer shown as a class instance.
- Accessibility: the resize handle shows a focus outline, animations respect reduced motion, and faded text in the light theme reaches 4.5:1 contrast.
- The npm package ships all of `src`, so source maps and the client's type imports resolve.

## 0.3.0

- New agent skill `remote-functions-audit` reads the dev server's JSON and finds duplicated functions, functions nothing imports, unvalidated inputs, N+1 queries and unhandled `.updates()`, then proposes fixes. Install it with `bunx skills add mastermakrela/sveltekit-remote-devtools`.

## 0.2.0

- The endpoint list now also opens as a full page at `/__remote-devtools/` on the dev server, with a file tree that finds each remote function by the module that declares it or the files that import it.
- Form playgrounds render real inputs from the form's schema and show the server's validation issues next to each field.
- Each endpoint lists the files that import it.
- The timeline and the Live tab show the values of `query.batch` and `query.live` calls instead of the resolver function and the iterator.
- The panel now needs Svelte 5.25 or later.

## 0.1.0

- First release: a dev-only panel with the Timeline, Live and Endpoints tabs for SvelteKit remote functions.
