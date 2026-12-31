# Circle — Instagram galaxy graph

Circle is a static React app that turns an Instagram data-export ZIP into an interactive, galaxy-like social network. ZIP parsing, relationship inference, graph construction and layout all run in the browser. There is no application backend, database, API or archive upload.

The map uses Sigma.js 4 (WebGL), Graphology and ForceAtlas2. Its visual direction is inspired by the [Reddit social-network explorer](https://redditstuff.github.io/sna/selfposts.html): force-directed communities, group-chat hubs, naturally branching member connections and generous negative space.

## Run locally

Requirements: Node.js 18 or newer and a browser with WebGL support.

```bash
npm install
npm test
npm run dev
```

Open <http://localhost:5173> and choose the complete Instagram export ZIP.

## Build for static hosting

```bash
npm run build
npm run preview
```

The static site is generated in `dist/`. Deploy that folder to GitHub Pages, Cloudflare Pages, Netlify, Vercel or another static host. No server functions are required. For a subpath deployment, set Vite's `base` option in `vite.config.js` to match the hosting path.

## What a line means

The canvas does **not** draw a central “You” node connected to every profile. That would create a star-shaped graph and hide real communities. Your own profile appears only if a recorded group participant list includes you, and is linked only to those actual groups.

A visible line means that two items occur together in a recorded Instagram group chat:

- A group-chat node is connected to each participant listed in that chat's export, including you when your name appears in the participant list.
- A profile that appears in multiple groups links those group communities together.
- If a group participant name cannot be matched to a profile in the export, Circle creates a group-only participant node using the name from the participant list.
- Circle does not infer friendship between two people merely because they follow you, like the same content, or message you separately.

Your personal relationship to a profile (Friend, Close friend, Fan, Celebrity, Crush or Ghosted) remains in the profile details and relationship filters. Those labels describe the relationship between you and that profile; they are not drawn as person-to-person edges.

## Archive counts from the supplied ZIP

The uploaded export contains **5 group chats**, **43 unique linked profile identities** and **7,892 unlinked profile records**. Of the 43 group participants, 19 matched existing profile records and 24 are represented by group-only display-name nodes because the export did not provide a matching account username for them. The group chats contain 52 unique membership edges. These figures describe this one archive; importing another ZIP recalculates them.

## Visual design and interactions

- **ForceAtlas2 layout:** ForceAtlas2 alone determines node positions from actual membership edges. There is no circular, ring or manually positioned layout. Members who occur in several group chats are pulled between those hubs by their real edges.
- **Degree encoding:** Node size and color reflect visible graph degree: bright blue for few links, pale cream for some, orange for many and bright red for the most-connected. Group hubs are slightly larger and aqua.
- **Loose gradient lines:** Membership lines hang in slack curves and are drawn on a canvas under the nodes. Hovering near a line pulls it, moving the hovered side much more than the far side.
- **Node size:** Radius is 0.5–5 px at zoom 1 and grows with √zoom, up to 200× zoom.
- **Labels:** A node shows its name (Arial 14 px, white) only while its on-screen radius is at least 6 px.
- **Fisheye:** Nodes within 140 px of the mouse are gently pushed apart and enlarged, always computed from their original positions.
- **Resting names:** You, group hubs and every connected person are named without hovering; overlapping names are skipped.
- **Hover:** The hovered node and every directly connected node get a white name tab above the graph. Nothing is dimmed and there is no tooltip or edge label.
- **Search:** Search a username, name or group title and press Enter to jump to its neighborhood.
- **Select:** Click an item to open its profile or group details. A profile with a username also offers an external Instagram profile link.
- **Move:** Pan, zoom and drag nodes. Use **Reset view** to fit the connected network again.
- **Unlinked profiles:** Profiles with no recorded group membership are hidden by default. They do not react to hovering; click one to name it. Use **Show unlinked** to add them to the map.
- **Relationship filters:** Hide or show profiles by your personal relationship category. The map's lines continue to mean shared group participation only.
- **Hub filtering:** Only non-group profile nodes with more than 75 recorded links are omitted from the visible map. Group chats remain as hubs even when they have many members. The original parsed archive data is not modified.

## Relationship labels

The labels are heuristics based on the export, not verified statements about someone's status or intentions.

- **Friend:** mutual follow or two-way direct-message conversation.
- **Close friend:** repeated two-way messages and interaction signals; being on Instagram's Close Friends list is not required.
- **Fan:** follows you without a follow-back, or has sent you a follow request.
- **Celebrity:** at most the top five qualifying accounts you follow that do not follow you back, ranked by recorded likes, liked comments, comments, story views, story likes, saves and poll interactions. This is an interaction-based heuristic, not verified celebrity status.
- **Ghosted:** a one-way follow, message or content interaction. All relationship categories are enabled on the first map load; filters remain available.
- **Crush:** manually assignable to a pending-request candidate. The export does not reliably establish gender or shared-friend status.
- **Bethak:** a group chat from the export, including former groups.

## Browser-side processing

- `@zip.js/zip.js` reads the ZIP through the browser's `File` object. Only relevant JSON entries are decompressed; photos, videos and audio are skipped.
- `src/parseInstagram.js` extracts follows, selected interactions, direct-message activity and group-chat participant lists, then assigns personal relationship labels.
- `src/SigmaGraph.jsx` builds an undirected Graphology graph from real group membership, attaches membership labels to each edge and context-aware labels to each node, hides unlinked profiles by default, runs ForceAtlas2 and creates/destroys the Sigma renderer with the React lifecycle.
- `src/graphLabels.js` creates identity, context and honest active/former membership labels from the export fields and real graph degree.
- `src/graphEffects.js` holds the size mapping, the fisheye lens and the label and hover drawing.
- `src/main.jsx` contains the upload flow, filters, search, logs and selected-item details.
- `src/style.css` contains the responsive charcoal galaxy interface. Fonts use system fallbacks; no remote font request is required.

## Performance

Sigma renders with WebGL. ForceAtlas2 layout passes are reduced as graph size increases. Hover picking allows 4 px around each dot. The first view is fitted around the connected membership network; names appear only on nodes at least 6 px in radius, and unlinked profiles remain hidden unless explicitly revealed. The browser's available memory and WebGL implementation still limit the practical archive size. For the supplied archive, the graph contains 5 group chats, 43 unique linked profile identities and 7,892 unlinked profile records (hidden initially). The map reports live counts after relationship filters are applied.

## Pointer-interaction checks

`npm test` covers neighbour selection, label text, size mapping and the lens formula. It does not drive a browser, so also check by hand: hover a group hub and a node with no links (show unlinked profiles), then repeat after zooming and panning.

The React container and one of Sigma's own canvases both use the class `sigma-stage`. Keep the container's CSS selector as `div.sigma-stage`, or that canvas covers Sigma's mouse layer and hover, zoom and drag stop working.

## Diagnostics and privacy

- ZIP processing and map construction create timestamped messages in the Processing details panel and browser console (prefixed with `[Circle]`).
- The processing log records discovered JSON files, progress, relationship analysis, omitted broad profile hubs, hidden unlinked profiles and ForceAtlas2 layout steps.
- A loading overlay appears while the graph is being prepared and closes once Sigma is initialized and the camera has fitted the network.
- Sigma instances are destroyed with `kill()` when the graph is rebuilt or the component unmounts.
- The app makes no network request to process or transmit the Instagram archive. The only external navigation is the optional Instagram profile link from a selected profile.

## Troubleshooting

- If Sigma cannot infer node drag coordinates, confirm node styles bind `x` and `y` to graph attributes and `dragPositionToAttributes` returns numeric coordinates. Both are present in this version.
- If the map is blank, check browser WebGL support, open Processing details and inspect `[Circle]` errors in DevTools.
- If npm installation fails, retry on a network that can reach the npm registry. The project needs its listed dependencies before `npm run dev` or `npm run build` can run.
