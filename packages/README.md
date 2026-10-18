# packages/

Shared code for `apps/admin` and `apps/student` will live here, one npm workspace per
directory (each with its own `package.json`). Nothing has been extracted yet; the two apps
still carry their own copies. Any directory added here is picked up by the root
`workspaces` glob and by both apps' CI path filters.
