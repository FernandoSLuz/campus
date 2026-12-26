# Campus changelog

## 0.1.0-rc.4

### Find the right agent

- Choose the source that saved a project. For a Claude Code session inside T3 Code, start with **T3 Code**. For a standalone session, choose **Claude Code**. A harness runs the agent and its tools. A model provider supplies access to the model.
- From a [source checkout](README.md#see-several-local-projects-together), open a combined, read-only view with `npm run projects -- t3 codex claude antigravity pi`. Filter by source, project and harness in Isometric, Explore, Platform and Flight. The desktop picker opens one source per tab. With T3 Code on desktop, select one local project folder.
- **All sources** counts a session once when the selected indexes share a verified native reference. It stays visible under both sources. Sessions with similar names, paths or models remain separate.
- Inspect the tools a session reports and the kinds of calls observed recently. A saved session can have a history without any current activity. Coverage depends on the [source](docs/tools.md).

### Explore the four worlds

- Follow agents, desk signs and provider symbols through redesigned studios, orbital decks and server rooms. Find destinations on the star map or fly from the new cockpit.
- In Explore, choose **Tram** or **Maglev** where available, then pick a stop. Keyboard users can press **T**.
- HDR environment lighting, textured surfaces, shadows and tone mapping give the worlds more depth. Capable devices also get bloom, temporal smoothing and motion blur. Reduced motion disables blur.
- On small screens, use touch controls to inspect agents and navigate projects. A personal HTML export captures one moment. Keep it private. The downloadable demo uses fictional projects.

### Fixes

- Embedded panels keep receiving updates while you scroll through their session list. Hiding the entire panel still pauses updates.
- The agent summary scrolls out of the way of the sidebar controls. When software rendering stalls repeatedly, Campus lowers the scene resolution during movement and restores it at rest.

### Update Campus

- Windows Setup recognizes unchanged RC3 installations on x64 and ARM64 and still checks for edited program files. Windows and macOS installers remain unsigned. See the [installation guide](docs/install.md).
- The desktop app uses a local server and an installed browser. The 3D views require WebGL 2. The session list works without it.

## 0.1.0-rc.3

The [previous release](https://github.com/FernandoSLuz/campus/releases/tag/v0.1.0-rc.3) introduced the Snapshot API, embedded views and destination checks for reviewed prompts.
