# Embed Campus in your app

Put a workspace in an editor tab, side panel or dashboard. Pass Campus the same [v1 snapshot](integration.md) you would export to a file. Your app owns the sessions, permissions and navigation. Campus owns one resizable frame and its view settings.

## Try the working example

The quickest path is the [release assets](install.md#pick-a-download). Extract `Campus-0.1.0-rc.3-Embed-Example.zip` into an empty directory. Serve that directory with a static HTTP server and open `/campus-example/`. No sign-in, SDK or build is needed. For production, serve the separate `campus/` directory from `Campus-0.1.0-rc.3-Embed.zip` on your app’s origin. Skip to [Mount a panel](#mount-a-panel).

To build it yourself, use this checkout with Node.js 24 or 26 and `npm ci --ignore-scripts`. For the [local SDK](integration.md), use `npx --no-install campus` in place of `node bin/campus.mjs`.

```sh
node bin/campus.mjs build-embed ./public/campus --example
```

Serve `public` as your app's static root and visit `/campus/index.html` over HTTP or HTTPS. In the fictional [Field Notes host](../examples/embed/host.js), select **Review the legend**, choose **Details**, then **Open request in Field Notes**. Mark it complete. The host sends the new state to the panel and the pending request disappears. Reload to reset.

## Mount a panel

For production, run the same command **without** `--example`. This drops the sample page, CSS, script and sample data. Use a dedicated directory. The builder accepts an empty or missing directory and can replace its own unchanged output. Keep your application code outside it.

In your page, give the panel space and load your host module.

```html
<div id="world"></div>
<script type="module" src="/workspace.js"></script>
```

```css
#world { width: 100%; min-width: 0; height: clamp(27rem, 70dvh, 52rem); }
```

In `workspace.js`, import the generated entry directly. This works without a framework, build plugin, CDN, running Campus service or provider credentials.

```js
import { mountCampus } from "/campus/embed.js";

const panel = mountCampus(document.querySelector("#world"), {
  version: 1,
  name: "Sketchbook",
  sessions: [{ id: "s1", title: "Draw the map", status: "running" }],
}, {
  title: "Sketchbook workspace",
  onOpenSession(id) {
    // Replace this with your app's own authorized session lookup and router.
    console.log("Open session", id);
  },
});

await panel.ready;
panel.focusSession("s1", { details: true });
```

Send full replacements whenever your workspace changes. Keep IDs stable. Update the panel in place to preserve its camera and layout. No polling is required.

```js
panel.update({
  version: 1,
  name: "Sketchbook",
  sessions: [{ id: "s1", title: "Draw the map", status: "completed" }],
});
await panel.setView({ mode: "flight", pack: "orbital" });

// When your tab closes or component unmounts
panel.dispose();
```

## Bundlers and React

[Install the released SDK](integration.md#install-the-sdk) in your project, then import `campus/embed`. Serve the matching viewer ZIP’s `campus/` directory at `/campus/`. Override `assets` for other locations, such as `/editor/assets/campus/`. The direct static import resolves assets next to its own file. Always build the static directory and the host bundle from the **same version**. Importing the module during server rendering is safe. Mount only in a browser after the element is connected.

```jsx
import { useEffect, useRef } from "react";
import { mountCampus } from "campus/embed";

export function Workspace({ snapshot, openSession }) {
  const slot = useRef(null);
  const panel = useRef(null);
  const open = useRef(openSession);
  useEffect(() => { open.current = openSession; }, [openSession]);

  useEffect(() => {
    const instance = mountCampus(slot.current, { version: 1, sessions: [] }, {
      assets: "/campus/",
      onOpenSession: id => open.current(id),
    });
    panel.current = instance;
    return () => {
      panel.current = null;
      instance.dispose();
    };
  }, []);

  useEffect(() => { panel.current.update(snapshot); }, [snapshot]);
  return <div ref={slot} style={{ height: "32rem", minWidth: 0 }} />;
}
```

Pass a new snapshot object for each change. This example expects a validated snapshot and a routing function. Omit `onOpenSession` for a viewer without links back to your app.

## Panel contract

`mountCampus(element, initial, options?)` returns a [CampusPanel](../api/embed.d.ts) immediately. Use one connected HTML element per panel. Other children of that element are left alone. Give each panel a distinctive accessible `title`. The default is “Campus workspace”.

| Member | Behavior |
| --- | --- |
| `ready` | Promise for the current view. Resolves with `mode`, `pack` and `rendering` (`"webgl"` or `"text"`). Moving a panel between editor panes can reload the frame. Read `panel.ready` again after docking it. A failed startup shows an alert and rejects. An interrupted startup rejects with `AbortError`. |
| `update(next)` | Synchronously validates and replaces all metadata, including History. Works before readiness. An invalid update throws `SnapshotError`, flags the last good view as stale and blocks handoffs until a valid update arrives. |
| `focusSession(id, { details }?)` | Reveals a current top-level session. Pass `details: true` to open its screen. Returns `false` before readiness, while the panel is suspended or for an unknown, archived or nested ID. |
| `setView({ mode, pack })` | Accepts either or both settings and returns the new ready promise. Changing views replaces only the frame. Read `panel.ready` again after a user changes the view. |
| `dispose()` | Releases the frame, scene and subscriptions. Safe to repeat. Call it when your pane closes, including during failed startup. |

`mode` is `isometric` (default), `explore`, `platform` or `flight`. `pack` is `studio` (default) or `orbital`. Both are accepted on mount and on `setView`. The browser entry also exports `validateSnapshot`, `SnapshotError` and `SNAPSHOT_VERSION`. TypeScript declarations for `campus/embed` and `campus/api` ship in the separate [SDK tarball](integration.md). The static viewer ZIP contains the runtime files.

## Data and deployment

- Use a trusted copy on the **same HTTP(S) origin** as the host. An origin includes the scheme, hostname and port. The frame separates styles, shortcuts and view state. Same-origin scripts share trust. Never load user-controlled scripts or pack code as Campus assets.
- Serve JavaScript modules as JavaScript and the schema and manifests as `application/json`. Use a current browser with JSON module support. Keep the directory structure intact, including licenses. A host content policy must allow same-origin frames. The frame must allow its own modules, styles and same-origin manifest reads. Serve it with `frame-ancestors 'self'` when setting a response policy. Avoid redirecting missing assets to your app shell.
- A standalone Campus service URL, another origin and `file://` are unsupported as panel sources. Use the [standalone integration](integration.md) for a separate tab or a native shell without a same-origin web surface.
- Only pass display-safe metadata. The runtime keeps it in memory. It does not send snapshots to a backend, save them in browser storage, discover tools or submit prompts. Static requests still follow the host's normal browser policies. The host remains responsible for its logs, cookies and permissions.
- The viewer’s **Guide** links to the bundled `licenses.txt` and to Buy Me a Coffee. The support link opens a new tab only when someone selects it. It sends no session data or referring URL. Review this link if your host restricts external navigation.
- The optional `onOpenSession(id)` runs on explicit session, request or History actions. A request can belong to a child session. Look up the original ID in your current authorized workspace. Never execute it as a command or treat it as a URL. No action is taken on mount, focus or update.
- Run `npm run test:embed` with Chromium in the checkout to exercise the example, two simultaneous panels, keyboard navigation, text fallback, failed updates and teardown.
