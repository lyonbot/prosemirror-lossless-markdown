Deploying the docs site
=======================

This guide is maintained by hand. Lines are wrapped at
about 70 characters so reviews stay readable in a terminal.

Before you start
----------------

* Node 22 or newer
* Access to the `docs-prod` bucket
* A token from the [release dashboard][dash]

Build
-----

1) Install dependencies with `pnpm install`.
2) Run `pnpm build`. Output lands in `dist/`.
3) Open `dist/index.html` and check the home page.

~~~sh
pnpm install
pnpm build
~~~

Publish
-------

Upload `dist/` to the bucket. The CDN picks up changes within
a few minutes &mdash; no manual purge is needed.

> **Note:** never publish from a dirty working tree. Commit
> first, so the release tag points at what you shipped.

Rollback
--------

If something looks wrong, re-run the publish step from the
previous tag. See the [incident checklist][incidents] for
who to notify.

[dash]: https://example.com/releases
[incidents]: https://example.com/runbooks/incidents
