Release checklist
=================

Run this before every release. The lines are wrapped
by hand, so reviews stay readable in a terminal.


Before you start
----------------

* Node 22 or newer
* A token from the [release dashboard][dash]
* __Never__ release on a Friday


Steps
-----

1) Bump the version in `package.json`.
2) Run `pnpm build` and check `dist/`.
3) Upload `dist/` to the bucket.

~~~sh
pnpm build
~~~

> _Note:_ the CDN picks up changes within a few
> minutes &mdash; no manual purge is needed.

[dash]: https://example.com/releases
