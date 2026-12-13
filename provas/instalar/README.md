# Check the packaged app

This optional integration test runs the local npm tarball in a rootless Podman container. It needs Linux, Podman, Chromium and access to the container and npm registries. Only the tarball is mounted, read-only. The test uses a temporary port on the host and does not need a T3 session.

From a checkout with dependencies installed, run

```sh
npm run prova:instalar
```

The default image is `docker.io/library/node:24-slim`. Set `CAMPUS_NODE_IMAGE` to use another trusted Node image. If Chromium is elsewhere, set `CHROMIUM` to the executable path.

1. The test runs `npx --yes --package=/in/t3-campus.tgz t3-campus --demo=small` inside the container and checks the resulting WebGL scene.
2. It creates a new pack, changes the background from `#e6e6e6` to `#1d3557` and checks the actual corner pixels in a second frame.
3. A separate package with the loader removed must fail the same check. A success here would mean the test missed a real packaging mistake.

Screenshots and the local report are written under `provas/app/saidas/install/`. Keep those generated files out of commits.
