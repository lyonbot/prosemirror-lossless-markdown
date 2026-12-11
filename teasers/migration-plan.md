Migration plan
==============

The agent keeps this list up to date. Lines are wrapped
by hand, so reviews stay readable in a terminal.


Status
------

| Step      | Owner | Due    |
|-----------|-------|--------|
| Schema    | Ana   | Dec 14 |
| Backfill  | Wei   | Dec 18 |

Tasks
-----

* [x] Freeze writes on the __old__ tables
* [ ] Run the migration on staging
* [ ] Check row counts against [the dashboard][dash]
* [ ] Switch reads to the new tables

~~~sh
pnpm db:migrate --env staging
~~~

> _Note:_ rollback takes about ten minutes &mdash;
> keep the old tables until Friday.

[dash]: https://example.com/db
