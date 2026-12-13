# Gameplay plan

## One workspace, four ways to move

Open **Gameplay** in the header or in **View** on a smaller screen. Choose the look separately in **Style**. The links below assume the local demo from the [quick start](../README.md#try-the-demo). Change the same query parameters on a connected installation.

| Mode | What you do | Studio | Orbital |
| --- | --- | --- | --- |
| Isometric | Survey buildings, zoom to a floor and select desks or racks. | [Campus map](http://127.0.0.1:4317/?mode=isometric&pack=studio) | [Station map](http://127.0.0.1:4317/?mode=isometric&pack=orbital) |
| Explore | Walk or run, look around, switch between first and third person and interact at a landmark. | [Employee](http://127.0.0.1:4317/?mode=explore&pack=studio) | [Astronaut](http://127.0.0.1:4317/?mode=explore&pack=orbital&camera=first) |
| Platform | Run and jump between work areas, return to the last checkpoint after a fall and switch between a side view and a route with depth. | [Side view](http://127.0.0.1:4317/?mode=platform&pack=studio&dimension=2d) | [Depth route](http://127.0.0.1:4317/?mode=platform&pack=orbital&dimension=3d) |
| Flight | Pilot a ship, steer around planets and moons or jump directly to a destination. | [Amber skies](http://127.0.0.1:4317/?mode=flight&pack=studio) | [Blue orbit](http://127.0.0.1:4317/?mode=flight&pack=orbital) |

### 1. Preserve the overview

Keep the existing renderer, camera, custom packs, live updates and text navigation as the default. Load one renderer at a time. A mode or style change reloads the view. Camera and dimension switches happen inside the current mode. Keep movement independent of ambient motion preferences.

### 2. Give each place a purpose

Start beside the campus transit kiosk or the station transport beacon. Interact to search for a destination by name, project or environment. Fast travel puts the player at a physical stop. Arriving never opens a chat, follows a link or approves a request. Use the nearby action separately. Return to the transit point from anywhere. Keep the text list, next request, archived chats and data centers available even if a jump proves difficult or graphics are unavailable.

Each view has its own scale. Isometric uses miniature buildings and cutaway rooms. Explore puts a transit map or an illuminated gate at eye level. Platform highlights the lip of each jump with hanging greenery in Studio and bright docking strips in Orbital. Flight uses a dark instrument panel and a swept-wing ship. Studio has coral paint and amber skies. Orbital uses blue trim and cyan engines.

### 3. Read the sky

Use **Overview** to pick a planet or **Star chart** to search the whole workspace. Selecting a destination moves the ship into position. Use **Enter** or the action below the ship to interact. While flying freely, approach an object until its action appears. Use the star chart if a label is hidden by another object.

| Object | Workspace meaning | Action |
| --- | --- | --- |
| Planet | Environment. Offline planets turn gray and keep their status. | Browse that system |
| Moon | Project | Browse that project's chats and archive |
| Satellite | Open chat. A gold halo marks a pending request. Small drones indicate subagents. | Open its screen or follow the request |
| Ring station | Provider. Cyan marks activity. Lights travel faster with higher measured output in Live mode. | Inspect usage |
| Asteroid field | Project archive | Browse archived chats filtered by project |

The [atlas](../pagina/flight-data.js) retains every destination. The nearest system draws up to seven project moons, three chat satellites per moon and five provider rings. Picking another item in the chart brings it into view. Global **Data centers** and **Archived chats** stay in the chart when the host supplies those actions. Providers without an environment appear around the local planet. Ring speed is a visual cue. Check the usage panel for reported values and unavailable measurements.

The pilot camera uses perspective. **Overview** uses a flat projection to keep distant planets easy to select. The sky and planet materials share a 512 × 512 noise field generated on the GPU when Flight opens. The field is rebuilt after graphics context recovery. There are no downloaded textures or full-screen bloom passes.

On narrow screens the ship, controls and pending requests take priority over extra labels. A diamond points to the object a label activates. **Star chart** still lists every destination.

### 4. Separate movement from the tool

- **Source** — Existing adapters publish a neutral world. Only the connected tool supplies validated links, permissions and data. The demo uses fictional records.
- **Tool bridge** — Translate the available capabilities into a directory of places with stable IDs, labels, status, location and an action. A provider can expose usage without a chat. An archived chat belongs in the archive. An unavailable source cannot invent actions or readings.
- **Mode** — The isometric scene consumes the existing world and host callbacks. The character modes consume a bounded physical route and a searchable directory. Flight builds local orbits from the same directory and world. All three report arrival and interaction separately. Neither physics nor geometry fetches data or follows URLs.
- **Style** — Studio supplies an employee and a campus. Orbital supplies an astronaut and a station. Custom isometric packs keep their existing contract. The character modes and Flight use the two built-in worlds.
- **Host** — Own the event stream, read-only panels, navigation, keyboard focus and text alternative. Recheck a destination against the latest directory before using it. Another tool can implement a different set of places and handlers without changing locomotion.

### 5. Validate before delivery

Exercise both styles, both cameras, both platform dimensions and keyboard and touch input. Check collisions, falls, long labels, empty and busy directories, linked providers, missing actions, live changes during travel, modal focus, suspended graphics and reduced motion. Build the static demo and run the existing isometric regression checks. Keep all public test data fictional.

Run `npm run prova:mobile` for the 320 × 568, 390 × 844 and 844 × 390 touch checks in Chromium. These check scene controls, draw counts, offscreen suspension, shader errors and Flight recovery after context loss. Confirm frame pacing on physical phones separately.

## Controls

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move | WASD or arrows | Drag the thumbstick |
| Run | Hold Shift while moving | Push the stick to its edge |
| Look around in Explore | Drag the scene or turn with Q and E | Drag the scene |
| Jump in Platform | Space | Jump |
| Boost in Flight | Shift | Push the stick to its edge |
| Brake in Flight | Space | Brake |
| See all planets in Flight | V | Overview |
| Search in Flight | R | Star chart |
| Interact at a stop | Enter or the nearby action | Tap the nearby action |
| Switch perspective or dimension | V | Camera or dimension button |
| Return to transit in Explore or Platform | R | Return button |
| Show or hide the list | F | List button |
| Browse all requests or usage | N for next request, U for usage | Next request or Data centers |

Focus the scene for movement shortcuts. Use Tab to leave it. Escape closes a dialog. The list stays usable without movement. The original [map controls](../README.md#camera-and-signs) apply in Isometric.


## Implementing a new tool

Use [the host bridge](../pagina/play-host.js) and [the directory](../pagina/play-directory.js) as the T3 example. Keep the neutral world and host actions together at this boundary. The [player](../pagina/play.js) accepts a directory with two maps, `floors` and `places`. Each stop has an opaque `id`, a landmark `kind`, a `label`, a `caption`, a searchable `path`, a `status` and the text and handler for its action. Optional `floor` and `environment` fields scope a stop. An optional `arrive` callback synchronizes the host selection. It must only navigate. `activate` runs when the player explicitly interacts.

For example, a tool with a read-only notebook could supply a single desk and no usage or archive stops.

```js
const notes = {
  id: "notebook", kind: "room", status: "idle", label: "Field notes",
  path: "Studio", caption: "Notebook", action: "Read notes",
  activate: () => openReadOnlyNotes(),
};
game.update({ floors: new Map(), places: new Map([[notes.id, notes]]) }, null);
```

The [route builder](../pagina/play-route.js) reserves transit and places up to nine other stops at once. Additional stops stay searchable. This keeps the number of meshes bounded even with hundreds of threads. Render only trusted action handlers from the tool integration. User-generated labels go through text nodes. Unsupported features should be absent. Adding a tool also requires its own source adapter and appropriate text panels. T3 is the connected integration in this release.

### Reproduce the checks

Run `npm run check` followed by `npm run test:browser` with Chromium installed. `npm run prova:gameplay` exercises Explore and Platform. `npm run prova:flight` covers piloting, the star chart, docking, mode-specific actions and live changes. The tests exercise fictional data and simulate touch. A physical phone is still useful for checking feel, reach and sustained frame rate.
