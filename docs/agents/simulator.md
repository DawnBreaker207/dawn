# Isometric Simulator & Lab Pages Rules

> Split from [AGENTS.md](../../AGENTS.md). Read this before creating or modifying any lab page, scene in `src/data/scenes/**`, or simulator engine code in `src/lib/simulator/**`.
>
> **Note:** For the authoritative count/list of tracks, modules, and lessons, always check `src/data/curriculum.ts` and `src/data/scenes/index.ts`.

---

## 8. Lab Pages

Labs are interactive visual simulations. Each lab must follow this structure:

```
src/pages/lab/<name>.astro            page component
src/components/lab/<name>/            all UI components for this lab
src/scripts/lab/<name>/               vanilla TS for simulations
src/styles/lab-<name>.css             lab-specific CSS (scoped under .<name>-lab)
```

Requirements:
- `export const prerender = true` — all labs are static pages
- Interactive simulations → vanilla TS in `src/scripts/lab/` loaded via `<script>` tags
- Use React (`.tsx` + `client:idle`) only when the interaction genuinely needs
  React state management (e.g. a component with many inter-dependent state values)
- Lab CSS → isolated file, scoped under a root class (see `simulation.css` pattern)

### Simulator Isometric 2.5D Diagram Rules (MANDATORY FOR ALL SCENE GRAPHS)

> [!IMPORTANT]
> **SINGLE SOURCE OF TRUTH:** This section contains the complete architectural rules, concept-to-visual conversion formulas, projection mathematics, and visual specifications for all 108 Simulator simulation scene graphs across all 10 canonical tracks. No external plan files are required.

All architectural simulation scenes (`src/data/scenes/*`) render on a dimetric 2.5D isometric SVG canvas.
To prevent blocks from overlapping, colliding, or having unreadable cramped link arrows, every scene MUST strictly obey these rules:

#### 1. Projection Math, Depth Sorting & Layering (Painter's Algorithm)
The engine maps 3D coordinates `(x, y, z)` to 2D screen pixels `(sx, sy)` via:
$$\begin{cases} sx = 14 \times (x + y) \\ sy = 7 \times (x - y) - z \end{cases}$$
- **World Unit:** 1 grid unit = 28 screen pixels width $\times$ 14 screen pixels height (diamond tile).
- **Depth Sorting (Painter's Algorithm):** To eliminate visual clipping and guarantee proper z-ordering:
  | Entity Category | Depth Key | Visual Rendering Behavior |
  |---|:---:|---|
  | **`zone`, `ring`** | `-10000` | Flat floor boundary; always rendered first below all nodes |
  | **`queue`** | `-1000` | Horizontal message queue cylinder; renders below blocks, above zones |
  | **`block`, `db`, `device`** | `x - y` | Natural isometric depth; nodes with smaller $(x - y)$ sort behind |
  | **`panel`** | `+10000` | Screen-space HUD card; always rendered on top of canvas |

- **Lighting & Face Luminance Model:**
  Isometric blocks feature 3 distinct faces shaded for crisp 3D contrast:
  - **Top face:** Brightest ($\approx 100\%$ base color luminance)
  - **Right face:** Medium ($\approx 80\%$ base color luminance)
  - **Left face:** Darkest ($\approx 65\%$ base color luminance)
  - **Device / Server Rack:** Same shading, enter lift = $40\text{px}$ (blocks enter lift = $120\text{px}$).

- **Distance Thresholds:**
  - **CRITICAL OVERLAP THRESHOLD ($D < 90\text{px}$):** **STRICTLY FORBIDDEN.** Blocks intersect or touch faces.
  - **CROWDED THRESHOLD ($90\text{px} \le D < 125\text{px}$):** Discouraged. Link arrows become cramped.
  - **SAFE / HEALTHY DISTANCE ($D \ge 125\text{px}$):** Required for all major compute blocks, databases, and gateways.
  - **THE EXPANSION RULE (Expanding Distance):** When an element has tags, badge labels, or connects multiple links, default to expanding distance ($D \ge 160\sim 190\text{px}$) to avoid visual clutter.

#### 2. The Standard 4-Tier Layout Grid
Never invent arbitrary `(x, y)` coordinates. Assign components to these architectural tiers:
- **Tier 1 (Client / Traffic):** `y = -24` to `-18` (e.g. `fc: { x0: -9, x1: -1, y0: -24, y1: -18 }`).
- **Tier 2 (Ingress / Gateway / ALB / DNS):** `y = -8` to `-4`, centered at $x \approx -4$ to $-2$.
- **Tier 3 (Services / Compute / Workers):** `y = 2` to `6`, staggered across $x$ with step $\Delta x \ge 8$ units ($\Delta sx \ge 112\text{px}$).
- **Tier 4 (Persistence / Storage / Queues / Cache):** `y = 12` to `16` (placed behind respective services).

#### 3. Isometric 3D Grid Alignment & Link Straightness (Perspective Standard)
Every component placement and connection link MUST follow the canonical 3D isometric perspective grid:
- **Perspective Vectors:**
  - **Isometric X-axis:** $\vec{u}_x = (14, 7)$ (runs diagonally down-right at $26.5^\circ$).
  - **Isometric Y-axis:** $\vec{u}_y = (14, -7)$ (runs diagonally up-right at $-26.5^\circ$).
- **Perspective Alignment & Straight Depth Axis ($\Delta sx = 0$):**
  - To align two components straight along the screen's vertical depth axis without crooked sideways tilting ($\Delta sx = 0$), the coordinates MUST satisfy:
    $$\Delta x = -\Delta y \iff (x_1 + y_1) = (x_2 + y_2)$$
    *Example:* If a Service is at $(0, 0)$, its Database behind it must be placed at $(-4, 4)$ or $(-6, 6)$. Placing it at $(0, 4)$ causes a severe $30^\circ$ sideways drift ($\Delta sx = 56\text{px}$).
  - Reference Model: Microservices Step 1 Monolith (Gateway $\to$ Monolith $\to$ Database straight on depth axis).
- **FORBIDDEN: Dogleg / Z-Bends in Links:**
  - Strictly avoid artificial intermediate waypoints like `['gw', [t, 'gw'], t]` that create awkward, crooked $90^\circ$ zig-zag bends. Links must project directly from source to target `['gw', t]` or strictly follow the isometric grid rays.
- **Link Path Spacing & Parallel Clearance (MANDATORY: Minimum Gap >= 7px):**
  - When two or more link paths run parallel or near each other (e.g. forward Request path and return Response path, or multiple data lanes originating from a single gateway):
  - The perpendicular separation distance (gap) between link lines MUST be **at least $7\text{px}$** (`gap >= 7px`).
  - **STRICTLY FORBIDDEN: Merged Link Lines:** Never allow parallel links to run on top of each other (gap $< 7\text{px}$), which blurs SVG strokes, collides animated flow packets, and obscures arrowheads.
  - Separate two-way flows into distinct lanes via lateral offsets or waypoints to maintain the $\ge 7\text{px}$ clearance.
- **Inter-Block Spacing Flexibility:** Unlike the strict $\ge 7\text{px}$ gap for link paths, the distance between blocks is adaptive: it scales based on the domain, number of clustered nodes, and layout tiers, provided blocks do not collide and remain framed within the canvas.

#### 4. Block Dimensions, Text Wrapping & Glyph Clearance

##### A. The SVG Text Baseline Trap
In SVG rendering, the `y` attribute of a `<text>` element defines its **baseline**, NOT its top bounding box:
- Characters with ascenders (`h`, `t`, `k`, `B`) extend upwards by approximately $0.72 \times \text{fontSize}$ above the baseline.
- **The Visual Collision Bug:** If a text baseline is placed at $o + 7.5\text{px}$ with $\text{fontSize} = 11.5\text{px}$, the top of the characters reaches $o - 0.78\text{px}$. Meanwhile, a glyph icon centered at $o - 4$ with height $19\text{px}$ has its bottom edge at $o + 5.5\text{px}$. The glyph and the label intersect by over $6\text{px}$, causing severe visual clumping.

##### B. Mathematical Clearance Formula (Standard in `draw/entities/block.ts`)
To guarantee crisp readability and zero overlap:
$$\begin{cases} \text{iconY} = o - 9 \\ \text{minStartY} \ge o + 16.5\text{px} \\ \text{Physical Clearance} = (o + 16.5 - 0.72 \times \text{fontSize}) - (o - 9 + \text{iconRadius}) \ge 6.5\text{px} \end{cases}$$

##### C. Entity Dimension Sizing Matrix
Blocks must have sufficient height $h$ and diamond facet scale $s$ to accommodate the icon and all text lines within the front isometric facet without overflowing the bottom edge ($h \ge \text{minStartY} - o + \text{totalTextHeight} + 5\text{px}$):

| Entity Content | Minimum Scale ($s$) | Minimum Height ($h$) | Max Characters / Line |
|---|:---:|:---:|:---:|
| **Text Only (1-2 lines)** | $s \ge 3.5$ | $h \ge 36\text{px}$ | 18 chars |
| **Glyph + 1-line Label** | $s \ge 3.8$ | $h \ge 42\text{px}$ | 16 chars |
| **Glyph + 2-line Label** | $s \ge 4.2$ | $h \ge 46\text{px}$ | 14 chars / line |
| **Glyph + 2-line Label + Subtitle (`sub`)** | $s \ge 4.8$ | $h \ge 54\text{px}$ | 12 chars / line |
| **Flagship / Central Hub Nodes** | $s \ge 5.2$ | $h \ge 54\sim 58\text{px}$ | 14 chars / line |

- **FORBIDDEN: Cramped Blocks:** Never use $s < 4.0$ or $h < 46\text{px}$ for any node combining an icon glyph and 2+ lines of text.
- **Label Wrapping:** Split labels into short multi-line arrays: `label: ['Primary SQS', 'Queue']` rather than a single long string that exceeds diamond facet width.

##### D. The Zero-Spillover Block Containment Rule
In SVG isometric rendering, text elements are centered relative to the block's diamond facets. If text lines are too long or too numerous, they will **spill over the perimeter borders** of the 3D block:
- **Zero-Bleed Requirement:** Every character of glyphs, `label` lines, and `sub` subtitles MUST remain 100% enclosed within the illuminated front faces of the block. No letter may intersect or cross over the block's outline borders.
- **Strict Subtitle (`sub`) Constraint:**
  - `sub` is **strictly for a short category or state descriptor** (e.g. `'dirty tree'`, `'v1.0 tag'`, `'41-byte ref'`).
  - **MAX LENGTH:** `sub` MUST NEVER exceed **12 to 14 characters** ($\text{length} \le 14$).
  - **STRICTLY FORBIDDEN:** Full sentences or verbose descriptions in `sub` (e.g. `sub: 'Serializes directory tree.'` or `'100644 blob 3b18e5 app.ts'`). These 25+ character phrases protrude past the bottom vertex and puncture the block boundary.
- **Height Budget for Nodes with Subtitles:**
  - If a node contains both a `glyph`, 2 lines of `label`, AND a `sub`, the height budget requires $h \ge 54\text{px}$ to prevent `sub` from being shoved down past the bottom edge.

##### E. Floor Zone Typography & Clearance Rules
Floor boundary zones (`makeZone` / `x({ x0, x1, y0, y1 }, 'LABEL')`) render a dashed diamond perimeter with an angled isometric title in the SVG canvas:
- **Origin & Vector Projection of Floor Text:**
  - The renderer (`draw/entities/zone.ts`) places the zone text at `(x0 + 0.9, y0 + 0.55)` and projects it along the isometric $+x$ grid axis using SVG `matrix(1 0.5 -1 0.5 sx sy)`.
  - In screen pixel coordinates, this trajectory runs along vector $[dx, dy] = [1, 0.5]$ (down-right at $+26.57^\circ$, following the top-left to bottom dashed edge from $(x0, y0)$ toward $(x1, y0)$).
  - Each character occupies approximately $9.2\text{px}$ in screen width (font-size 10.5, font-weight 800, letter-spacing 1.6).
- **Zone Label Length Limit ($\le 14$ characters):**
  - Floor zone labels MUST be concise architectural tags (e.g. `'DEV SILO'`, `'OPS SILO'`, `'PUBLIC SUBNET'`, `'K8S CLUSTER'`).
  - **MAX LENGTH:** `zone.label` MUST NOT exceed **14 characters** (hard ceiling 16 characters).
  - **STRICTLY FORBIDDEN:** Long descriptive sentences or chapter titles (e.g. `'HISTORICAL SILOED ORGANIZATIONAL MODEL'`, `'SHIFT-LEFT QUALITY VERIFICATION'`). A 30+ character string spans $> 280\text{px}$ in screen space, slicing straight through entity nodes placed along the top tier.
- **Strict Anti-Dummy Wrapper Zone Rule:**
  - A `makeZone` is NOT a decorative picture frame for the entire canvas.
  - **STRICTLY FORBIDDEN:** Wrapping the entire diagram in an artificial scene-wide zone (e.g. `makeZone({ x0: -14, x1: 14, y0: -22, y1: 14 }, 'STEP TITLE')`). This is a severe anti-pattern that distorts camera auto-fit scaling, pollutes the background with redundant text, and stamps text directly under top-tier entities.
  - If architectural boundary isolation is not conceptually required, **omit the zone entirely**.
  - When boundary isolation IS required (e.g., dual silos Dev vs Ops, or Public vs Private Subnet), create localized, tightly-hugged zones enclosing only their respective member nodes. If a boundary line is desired without visual noise, pass an empty string `''` to render a clean dashed boundary with zero floor text.
- **Zone Label Clearance & Anti-Pill Stamping:**
  - Since text projects from $(x0, y0)$ toward $(x1, y0)$, any entity whose coordinates satisfy $y_e \approx y0$ (e.g. $|y_e - y0| \le 5$) and $x_e \in [x0, x0 + \frac{L \times 9.2}{14}]$ sits directly on top of the text trajectory.
  - Maintain at least **$40\text{px}$ physical separation** between any node base/tag pill and the floor zone title text. If space is tight, either omit the label (`label: ''`) or shift $y0$ safely behind the component tier ($y0 \le y_e - 4$).

##### F. Viewport Framing, Auto-Fit Camera & Compact Bounding Box Standard
The simulation canvas dynamically computes the bounding box of all scene entities (including floor zones) to auto-center and scale the camera:
$$\text{bounds} = [\min(sx), \min(sy), \max(sx), \max(sy)] \implies \text{scale} = \min\left(\frac{W_{\text{view}}}{\Delta sx + 120}, \frac{H_{\text{view}}}{\Delta sy + 120}\right)$$
- **The Empty Perimeter Trap (Cause of excessively small / zoomed-out diagrams):**
  - **STRICTLY FORBIDDEN:** Creating arbitrary massive floor zones (e.g. `makeZone({ x0: -14, x1: 14, y0: -22, y1: 14 })`) when nodes only occupy a small center region. This inflates the bounding box to $> 950\text{px} \times 520\text{px}$, forcing camera scale down to $0.65\times$ and turning blocks into tiny, unreadable specks.
  - **Floor Zone Tight-Hug Rule:** Only create a `makeZone` when boundary isolation (VPC subnet, OS boundary, transaction boundary) is conceptually essential. When used, its perimeter MUST tightly enclose its constituent nodes with padding $\le 2$ grid units.
- **Compact World Coordinates Budget ($\Delta x \le 18, \Delta y \le 16$):**
  - To ensure crisp, bold, prominent nodes with a natural camera zoom factor of **$1.2\times \sim 1.5\times$**, all entity world coordinates MUST sit within a compact cluster.
  - Node sizes MUST be generous: $s \in [4.8, 5.5]$, block heights $h \in [50, 60]\text{px}$, database cylinders $r \in [2.0, 2.5], h \in [44, 52]\text{px}$.

##### G. Mental Model-First Topology Design & Dynamic Storytelling
NEVER dogmatically repeat a generic template (such as an identical 3-node diagonal line `(-10, -18) -> (0, -6) -> (10, 8)` or a forced Y-shape) across every lesson.
Every computer science domain possesses a distinct **Mental Model (Data Structure & State Machine)**. Graphical topologies MUST obey the law of *"Form follows Function"*:

1. **Branching & Merging (DAG / Git Merges / Divergence):**
   - **Topology:** Y-Branch or Diamond DAG.
   - Base Ancestor at top `(-7, 7)` $(sx=0, sy=-98)$, two branches Ours and Theirs diverging left `(-7, -7)` and right `(7, 7)`, and Merge Commit converging at bottom `(7, -7)` $(sx=0, sy=+98)$ with dual parent links.
2. **Linear Trains & Surgery (Rebase, Timelines, Bisect):**
   - **Topology:** Sequential commit train.
   - Surgical Rebase: The old feature branch diverged from an obsolete parent is sliced off (turning into a muted ghost/slab), and its commit range is transplanted onto the tip of the new upstream trunk.
   - Git Bisect: Horizontal timeline array of commits, with a binary search pointer bisecting the search space at the midpoint across steps.
3. **Content-Addressable Storage & Plumbing (Blobs, Trees, Commits):**
   - **Topology:** 3-tier subsystem (UI/CLI Terminal $\to$ Plumbing Execution Engine $\to$ Object Storage `.git/objects/`).
   - Objects are faithfully depicted: Blobs (database cylinders storing raw zlib bytes), Trees (package blocks storing mode, name, and SHA entries), Commits (diamond blocks storing author metadata and parent pointers).
4. **Hub-and-Spoke (Git Worktrees, Multi-tenant, Central Registries):**
   - **Topology:** Central repository core (`.git` directory) at center hub, radiating outward to independent active worktrees (main, feature, hotfix), each maintaining its own HEAD pointer and index.
5. **Stacks & Append-Only Ledgers (Git Stash, Reflog, WAL Logs):**
   - **Topology:** Vertical LIFO stack (increasing $z$) or sequential ledger where new entries are pushed onto the head.
6. **Stream Pipes & Filter Drivers (CRLF/LF, Smudge/Clean Filters):**
   - **Topology:** Unidirectional stream pipeline (Working Copy $\to$ Filter Processors $\to$ Object Store), visualizing byte conversions (CRLF $\to$ LF on commit, LF $\to$ CRLF on checkout).
7. **Service Decomposition (Monolith vs Microservices):**
   - **Topology:** Reference standard `Monolith vs Microservices`: Step 1 renders a large unified monolith slab (`s: 5.5, h: 60`) sharing a single database cylinder. Subsequent steps dynamically decompose it into 4 isolated microservice blocks with dedicated databases.
8. **Circular Hash Rings (Consistent Hashing, Ring Buffers):**
   - **Topology:** Hash ring (`makeRing`) with physical nodes and virtual vnodes distributed along the perimeter, with keys mapped clockwise.
9. **Continuous Delivery & Progressive Rollouts (Pipelines, Canaries & Reconciliation):**
   - **Topology:** Multi-stage delivery flow that progressively unfolds across steps:
     - *Stage Flow:* Source events trigger execution runners, automated quality gates, and artifact persistence.
     - *Progressive Traffic Splitting:* Routing balancer directs primary traffic to stable targets while isolating canary workloads to verify live telemetry.
     - *Reconciliation Feedback:* Declarative target state compared against runtime state in a continuous feedback loop to identify and self-heal configuration drift.

**Dynamic Storytelling across Steps:**
A 6-step simulation lesson MUST NOT retain an identical, static node diagram from Step 1 to Step 6. Across steps, the learner MUST witness genuine architectural state transitions:
- New nodes emerge, monolithic blocks split, or obsolete branches dissolve.
- Packets circulate along routes; severed connections failover to dashed alert lines.
- Conflicts ignite in the center and are subsequently replaced by synthesized, sealed commits.

##### H. Progressive Mental Model & State Machine Standard
Interactive simulation scenes must NOT be treated as static presentation slides. Regardless of whether a lesson explains a distributed system, an internal data structure, a network protocol, or a programming language feature, it MUST be modeled as a **Dynamic State Machine that unfolds progressively over time**.

Every lesson must follow these fundamental principles:

1. **The Minimal Seed:**
   - **Step 1 begins with the minimal initiating actor** (e.g. an initiator device, a single raw file, an initial state variable, or a single component).
   - **Strictly forbidden:** Dumping the completed architecture onto the canvas at Step 1. The initial step must be clean and focused to eliminate cognitive overload.

2. **Persistent Anchors:**
   - Entities must preserve their semantic IDs and spatial positions across steps.
   - **Strictly forbidden:** Wiping the canvas clean between steps to spawn disconnected clumps. The animation engine relies on persistent entity keys to smoothly interpolate state transitions without jarring visual flickering.

3. **Single Operational Delta (`WHAT CHANGED`):**
   - Each subsequent step introduces **at most 1–2 new entities** or **1 state mutation** (e.g. an added caching layer, a split leaf node, a created data object, or an acquired lock).
   - The majority of the canvas acts as a persistent anchor; only the newly added or mutated component represents the active operational delta. Always document this in the `changes: [...]` array.

4. **Predetermined Spatial Staging:**
   - The initial seed actor's coordinates must be planned with the final expanded topology in mind.
   - New entities emerging in later steps slot cleanly into predetermined positions along isometric axes without colliding with or displacing existing nodes.

5. **Living Semantic Links:**
   - Links must represent meaningful domain interactions and protocol dialogue, accompanied by telemetry metrics (latency, resource load, pipeline speed) that quantify the engineering impact of each transition.

6. **Geometric Block Clearance & Non-Overlap Standard ($D \ge 185\text{px}$):**
   - **Diamond Footprint Math:** In dimetric 2.5D isometric projection ($sx = 14(x+y)$, $sy = 7(x-y)-h$), a block with scale $s$ occupies a 2D bounding diamond of width $W = 28 \times s$ pixels. For $s = 4.2 \sim 4.4$, $W \approx 118\text{px} \sim 123\text{px}$; for $s = 5.2$, $W \approx 146\text{px}$.
   - **Critical Clearance Standard:** Whenever multiple blocks or database cylinders exist on canvas simultaneously, the 2D Euclidean distance between any two node centers MUST satisfy:
     $$D = \sqrt{\Delta sx^2 + \Delta sy^2} \ge 185\text{px} \sim 240\text{px}$$
   - **Enforced Margin:** This guarantees at least $60\text{px} \sim 100\text{px}$ of visible blank canvas clearance between block vertices, preventing touching edges, visual clumping, or label clipping.
   - **Normalized Block Scale:** Standardize non-hub blocks in multi-node scenes to $s = 4.2 \sim 4.4$ with height $h \ge 50\text{px}$, reserving $s \ge 5.0$ solely for central monolithic hubs.

7. **Intermediate Node Occlusion Prevention (Anti-Through-Cutting & Diagonal Piercing Standard):**
   - **The Through-Cutting Defect:** When a link connects a distant source to a target across the canvas (e.g., from a left worktree to a right mutex across a central repository directory), a straight link line slices directly or diagonally through intermediate node blocks, tags, or database cylinders.
   - **Mandatory Prevention:** A link line MUST NEVER pass through, pierce, graze, or cross diagonally underneath any intervening entity.
   - **Clearance Metric ($d_{\perp} \ge 70\text{px}$):** The perpendicular distance from any link line segment to the center of any uninvolved node MUST be at least $70\text{px}$ (exceeding block diamond radius $r \approx 60\text{px}$).
   - **Resolution Strategies:**
     1. *Operational Domain Chaining:* Route the interaction logically through the intermediary (e.g., `worktree_main` $\to$ `objects_store` $\to$ `worktree_auth` $\to$ `branch_mutex`), reflecting the true system architecture.
     2. *Isometric Manhattan Waypoints:* If a direct relationship must bypass an intermediary, define explicit waypoints via `pts: [source, [offset_x, offset_y], target]` that route cleanly around the perimeter along canonical isometric grid rays.

8. **Independent Concurrent Flows vs Chained Routes:**
   - **The Sequential Chaining Pitfall:** When modeling concurrent workers or multi-branch operations (e.g., two independent worktrees committing to a shared object store simultaneously), DO NOT chain independent spoke links into a single sequential route array like `flows: [{ route: ['link_a', 'link_b'] }]`. The engine animates this as a single continuous packet journey, making it appear that packets unnaturally jump across independent branches.
   - **Parallel Flow Modeling:** Declare distinct parallel flow objects for independent concurrent actors:
     ```ts
     flows: [
       { route: ['auth_to_store'], type: 'sync', packetCount: 2 },
       { route: ['ui_to_store'], type: 'sync', packetCount: 2 },
     ]
     ```
   - Each flow animates its own packets concurrently along its own path, correctly illustrating local concurrency.

9. **Ephemeral Node Pruning & Teardown Semantics:**
   - **Clean Retirement over Artificial Nodes:** In cleanup, teardown, or garbage collection steps (e.g., `git worktree prune`, `git branch -d`, or connection pool disposal), DO NOT invent artificial, distant floating "command blocks" or "cleaner nodes" to represent the action, as they clutter the canvas and induce long occluding link lines.
   - **Standard Teardown Pattern:** The primary initiator node communicates directly with the persistent storage engine or lifecycle manager (e.g., sending a `prune metadata` packet to `.git/objects`), and the deleted ephemeral nodes cleanly retire or deactivate from the canvas. The terminal card documents the CLI invocation (e.g., `git worktree prune`).

10. **Maximum Link Length Budget ($D_{\text{link}} \le 360\text{px}$):**
    - **Sprawling Link Ban:** Direct link lines spanning $> 380\text{px}$ across the canvas are strictly forbidden. Excessive span times degrade packet animation velocity, slash across unrelated subsystems, and signal architectural anti-patterns (such as skipping domain tiers).
    - **Topology Restructuring:** When two communicating nodes exceed $360\text{px}$, relocate them closer within the isometric grid or introduce an intermediate coordinator/hub node.

#### 5. Labeled Link Clearance & Detached Label Prevention (Link Length & Anti-Teleport Standard)

##### A. Link Length vs Text Label Width ($L_{\text{effective}} \ge W_{\text{text}} + 30\text{px}$)
When a link features an explanatory text label (`label: '...'`):
- The center-to-center distance $D$ between the two connected nodes MUST satisfy:
  $$D \ge W_{\text{text}} + 120\text{px} \quad (\text{typically } D \ge 180 \sim 260\text{px})$$
- The effective visible link line length $L_{\text{effective}}$ after subtracting the collision radii of both endpoint blocks ($L_{\text{effective}} = D - (r_{\text{from}} + r_{\text{to}}) \approx D - 70\text{px}$) MUST exceed the rendered text label width by at least $30\text{px}$:
  $$L_{\text{effective}} \ge W_{\text{text}} + 30\text{px}$$
- **FORBIDDEN: Overwritten Link Paths:** If a link is too short ($D < 165\text{px}$), the text label badge ($W_{\text{text}} \approx \text{chars} \times 7.2 + 24\text{px}$) will physically overwrite the arrow line, clip into block corners, and collide with arrowheads.

##### B. Anti-Detached Label Rule (Preventing Floating Disconnected Labels)
The engine's collision avoidance algorithm (`placeLabel` in `stage/labels.ts`) calculates potential bounding box collisions around the link midpoint:
1. **Vertical Projection Trap ($\Delta sx = 0$):** When two nodes are aligned along the vertical screen depth axis ($\Delta x = -\Delta y$), the tangent vector forces the label laterally into the adjacent block or tag bounding box.
2. **Tag Collision Penalty:** If the source or target node has active tags (`tags: [...]`), the label area overlaps with the tag pill.
3. **The Detached Bug:** When the engine detects a collision penalty at the link edge, **it triggers an aggressive fallback offset ($+26\text{px} \sim +40\text{px}$)**, causing the label to be shoved far away from the link line, floating disconnected in empty space.
4. **Mandatory Standard:**
   - Always maintain a healthy $30^\circ$ isometric skew angle ($\Delta x \neq -\Delta y$) for labeled links.
   - When connecting to a node with a Tag, expand distance to $D \ge 220\text{px}$ and set `labelAt: 0.6` to bias the label safely away from the tag badge.

##### C. Maximum Link Length Budget ($D_{\text{max}} \le 360\text{px}$)
While links require a minimum distance to accommodate text labels ($D \ge 185\text{px}$), links MUST NOT sprawl excessively across the canvas:
- **Maximum Distance Limit:** The Euclidean center-to-center distance for any direct link MUST satisfy:
  $$D \le 360\text{px} \quad (\text{absolute ceiling: } D_{\text{max}} = 380\text{px})$$
- **The Sprawling Link Anti-Pattern:** When a link spans $> 380\text{px}$ across the entire screen:
  1. *Animation Sluggishness:* Packets take too long to traverse the canvas, causing flow animations to appear sparse, delayed, and uncoordinated.
  2. *Canvas Clutter:* An excessively long diagonal line dominates and slices the visual field, distracting the eye from focal architecture blocks.
  3. *Architectural Smelling:* Direct connections spanning across multiple tiers (e.g. Client directly to deep Shard storage) violate tiered architectural principles.
- **Remediation:** If two components are $> 360\text{px}$ apart, either:
  - Reposition the interacting components closer together within the isometric grid.
  - Route the interaction through intermediate architectural actors (e.g., Gateway, Router, or Dispatcher).
  - Use a Hub-and-Spoke topology with a central core.

##### D. Diagonal Piercing & Intervening Node Clearance ($d_{\perp} \ge 70\text{px}$)
- **The Diagonal Piercing Trap:** When two nodes are placed diagonally apart across quadrants, a straight link line can inadvertently graze, pierce, or slice diagonally across the 3D diamond faces of an unrelated intervening node.
- **Minimum Perpendicular Clearance ($d_{\perp} \ge 70\text{px}$):**
  For any link path between Node A and Node B, the perpendicular distance from the line segment $\overline{AB}$ to the center of any third node $C$ (not participating as source or target) MUST be:
  $$d_{\perp}(C, \overline{AB}) \ge 70\text{px}$$
  (This exceeds the diamond radius $r_{\text{block}} \approx 60\text{px}$ of standard blocks, ensuring zero visual intersection).
- **Mandatory Rerouting:** If $d_{\perp} < 70\text{px}$, the link is strictly forbidden from running straight. It MUST be rerouted via isometric Manhattan waypoints:
  ```ts
  pts: ['node_a', [waypoint_x, waypoint_y], 'node_b']
  ```
  routing cleanly around the outer perimeter of Node C along canonical isometric grid rays.

---

#### 6. Semantic Unique Link IDs Across Steps (Preventing Animation Snapping & Bypassed Tweens)

- **THE TELEPORT SNAP BUG (Link Draw Animation Bypass):**
  In `StageEngine`, links are stored in an active Map keyed by their Link ID:
  ```ts
  if (this.links.has(linkId)) {
    // Engine treats this as the SAME existing link!
    // Bypasses tween draw: from 0 to 1! Snap teleports coordinates!
    continue;
  }
  ```
  If Step 5 defines `links: { l1: makeLink('guardrail', 'llm', ...) }` and Step 6 defines `links: { l1: makeLink('llm', 'browser', ...) }`:
  - The engine sees `l1` already present in `this.links`.
  - **The link draw animation (`i.tween = { from: 0, to: 1, key: 'draw' }`) is COMPLETELY SKIPPED.**
  - The old link from Step 5 does NOT fade out cleanly.
  - The link abruptly snap-teleports in a single jarring frame from the old target to the new target.

- **MANDATORY STANDARD: Semantic Unique Link IDs:**
  **STRICTLY FORBIDDEN:** Never recycle generic IDs like `l1`, `l2`, `l3`, `l4` across consecutive steps when the endpoints, route, or semantic meaning changes.
  Every link MUST be assigned a contextual, descriptive semantic key:
  - Step RAG: `rag_inject`
  - Step MCP: `mcp_fs`, `mcp_terminal`
  - Step ReAct: `react_think_act`, `react_act_obs`, `react_obs_ref`
  - Step Harness: `harness_guard`, `harness_compact`
  - Step Skills: `skill_browser`, `skill_workflow`
  - Step State Machine: `graph_human`, `graph_store`
  - Step Swarm: `swarm_research`, `swarm_code`, `swarm_qa`
  - Step Cloud: `dns_query`, `edge_https`, `origin_fetch`, `alb_health`
  *Result:* Old links fade out smoothly (300ms fade-out), and new links animate into existence with a crisp line-drawing (`draw: 0 -> 1`) transition.

---

#### 7. Purpose-Driven Panel Standard: Technical Artifacts vs Generic Text

Floating panels in 2.5D SVG space (`card: makePanel`) **must be used strictly according to concrete technical necessity**, avoiding both dogmatic prohibition and indiscriminate overuse:

##### A. Valid Purpose — Technical Artifact Panels (MANDATORY TO KEEP)
A floating panel provides high pedagogical value when it presents a **concrete technical artifact or wire payload** that 3D blocks cannot visually represent on their own:
1. **Concrete Source Code & Database Queries:**
   - Java code (Loom, CompletableFuture, Spring annotations).
   - SQL queries (`EXPLAIN ANALYZE`, CTE, window functions).
   - Low-level C structs in Database / OS kernels (Redis `robj`, `sdshdr8`, Linux `epoll_event`).
2. **Network Protocols, HTTP Requests & Payload Samples:**
   - *Example:* **`Files & Media` (Step 5 - Presigned URL):**
     `PUT https://bucket…/videos/7a1e.mp4?expires=900&signature=3b9f…`
     `= one key · one upload · 15 minutes`
     `# the app never touches the bytes`
     *(This panel visualizes the exact signed URL string the client sends directly to object storage).*
   - Packet headers, JWT token claims, JSON-RPC schemas.
3. **State Transition Workflows & Mathematical Formulas:**
   - *Example:* **`Files & Media` (Step 6 - Multipart Upload):**
     `start      → upload id + 200 URLs`
     `part 1…200  10 MB each, 4 at a time`
     `! part 37 failed → send part 37 again`
     `= complete  → videos/7a1e.mp4`
   - Algorithmic formulas (HPA replica autoscaling math, Snowflake ID bit allocation, Token bucket leak rate).
4. **Declarative Manifests & CLI Commands:**
   - Dockerfile snippets, Kubernetes YAML manifests, commands for `iptables`, `kubectl`, `tcpdump`.

##### B. Prohibited Purpose — Generic Conceptual Summaries (MANDATORY TO REMOVE)
**NEVER** insert a floating panel into the SVG canvas when its content consists merely of **generic, qualitative theoretical summaries**:
- *Prohibited examples:* Panels displaying: `'# Raw statistical engine'`, `'= Stateless generation'`, `'Microservices are loosely coupled'`, `'Replication ensures high availability'`.
- *Root causes:*
  1. All conceptual theory, step titles, and explanations **ALREADY EXIST IN THE STEP GUIDE RAIL AND BOTTOM TIMELINE**.
  2. Floating rectangular panels displaying generic text occlude 3D architecture blocks, obstruct link routes, and clutter the canvas.

##### C. The Golden Litmus Test
> **Litmus Test:** *"If this panel is removed, does the learner lose an essential code snippet, an actual wire URL/payload, or a concrete technical formula?"*
> - If **YES** (e.g. presigned URLs, shell commands, SQL plans) $\implies$ **RETAIN IN SVG CANVAS**.
> - If **NO** (merely qualitative prose or summary sentences) $\implies$ **REMOVE FROM SVG CANVAS**, keeping the explanation strictly within the Step Guide rail.

---

#### 8. Viewport Containment & World Bounding Box
- **Canvas Framing Standard:** The entire diagram MUST fit comfortably within the camera viewport frame without clipping or overflowing the window edges.
- **World Coordinate Boundaries:** Keep all components strictly within $x \in [-16, 16]$ and $y \in [-24, 20]$.
- **FORBIDDEN: Extreme Coordinate Drifts:** Never place entities at extreme positions ($|x| > 18$ or $y > 22$). Such coordinates distort the camera's bounding box calculation (`camFromScene`), triggering aggressive zooming that cuts off top tiers or pushes bottom entities off-screen.

#### 9. Goal Card Deck Layout & Spacing (Minimum Gap >= 7px)
- **Checklist Separation:** In the Guide deck on the right rail, goal cards must ALWAYS maintain a clear visual gap of at least $7\text{px}$ (`margin-bottom >= 7px` or `gap >= 7px`).
- **FORBIDDEN: Clumping on Goal Hit:** Cards must NEVER collapse or stick together when highlighted (`.goal-hit`).

#### 10. Single Canvas Architecture & Code-Driven Presentation Standard
- **Single Canvas 3D Workbench:** All lessons (including Java and SQL) render exclusively on the Single Canvas 3D Isometric Workbench. 2D switch toggles (`[ 3D Simulator | 2D Deep-Dive ]`) are removed.
- **Code-Driven Floating Cards (`card: makePanel`):** Modeled after `sql-nosql`, code-centric topics (Java, SQL, Frameworks) MUST pair 3D visual transitions with a floating code panel card (`card: makePanel`) showing the exact code or queries driving that step.
- **Key Milestones Standard (Minimum 6 Steps):** Reject artificial 4-step templates and avoid 33 micro-step debugger traces. Every lesson must have **at least 6 milestone steps** (`>= 6`, with no upper cap when a topic genuinely needs deeper breakdown).

#### 11. Mandatory Automated Verification & Pre-Commit Validation
- **Zero Tolerance for Guesswork Editing:** No lesson modification or creation is considered done without automated verification against real browser rendering.
- **Automated Verification:**
  For every lesson created or touched, run the scene auditor and compare it with the run before your change — your change must not add findings:
  ```bash
  node scripts/audit-all-diagrams.mjs
  ```
  Then check the geometry rules (world bounds, node spacing, block sizes) and the camera zoom the engine picks:
  ```bash
  node scripts/check-diagram-geometry.mjs <lesson-id>     # exits 1 when a hard rule is broken
  ```
  (`npm run check:diagrams` runs both checkers.) Then open the lesson in the dev server and step through every step (light + dark): 0 console errors, nothing overlapping or clipped, goals light up on the step that teaches them.
- **Goals:** `goals[].step` is **1-based** (the goal is checked when the learner reaches that step). When inserting or removing steps, re-point every goal at or after the change.
- **Pre-Commit Validation:**
  ```bash
  node scripts/audit-all-diagrams.mjs
  cmd /c npm run build
  ```
  The scene linter and master auditor **MUST pass with 0 critical overlaps (`CLEAN`), 0 broken links, 0 goal alignment errors, and 0 glyph-label collision hazards**, and the static build must complete with exit code 0.

### Canonical Navigation & Domain Grouping (12 Topics on Navbar)

All interactive simulations are strictly partitioned into 12 mutually exclusive domain tracks on the Navbar / Sidebar Explorer:

| Nav Item | Domain Scope | Included Content & Exclusions | Total Lessons |
|---|---|---|:---:|
| **`network.sim`** | Network Protocols & Edge Scaling | TCP internals, TLS 1.3/mTLS, HTTP/3 QUIC, Anycast DNS, WebSockets, Request lifecycle, Latency & Percentiles, L4 DSR vs L7 Envoy, Caching, CDN, DDoS defense | **15** |
| **`storage.sim`** | Database & In-Memory Engines | **SQL Engines (10 lessons — PostgreSQL & MySQL InnoDB):** Query Engine/EXPLAIN/Tuning, 7-Step SQL Execution, Complex Queries/Temporal, B-Tree/GIN/BRIN Indexes, PgBouncer, Storage Engines, 8KB Page Footprint, SQL vs NoSQL, Transactions/MVCC/Locking/CDC, MySQL InnoDB vs PostgreSQL.<br>**Redis In-Memory Engine (6 lessons):** Single-thread event loop, Dict & SDS, Skiplist, Persistence (RDB/AOF), Sentinels, Cluster Sharding | **16** |
| **`git.sim`** | Git Internals & Branching Operations | 4 Git zones, commit DAG objects, symbolic refs, detached HEAD, worktree concurrency, 3-way diff3, rebase surgery, CRLF filters, bisect, submodules | **14** |
| **`angular.sim`** | Angular Architecture & Reactivity | Component lifecycle, standalone DI, interceptors, router pipeline, Ivy incremental DOM, Signals reactive DAG, zoneless runtime, non-destructive hydration | **14** |
| **`devops.sim`** | DevOps Engineering & Delivery | Team incentives & culture, toolchain evolution, pipeline runner internals & ephemeral isolation, GitOps reconciliation loop, 4 DORA metrics & error budgets, Testing Strategy, CI/CD & Deployments | **7** |
| **`distributed.sim`** | Distributed Systems Core | Streaming replication, sharding & partitioning, consistent hashing ring, Snowflake IDs, CAP theorem, Raft consensus | **6** |
| **`microservices.sim`** | Microservices, Kafka & Queues | Monolith vs microservices, service discovery, sagas, REST/gRPC.<br>**Apache Kafka (4 lessons):** Partition log, Consumer groups, ISR, Exactly-once.<br>**RabbitMQ (3 lessons):** AMQP Exchanges, DLQ & Retries, Quorum Queues | **14** |
| **`k8s.sim`** | Containers & Kubernetes Orchestration | Docker namespaces & cgroups, multi-stage builds, K8s Pods & ReplicaSets, Services, Ingress Controller, ConfigMaps/Secrets, StatefulSets & Storage, HPA & Autoscaling | **8** |
| **`java.sim`** | Java & Spring Runtime Engine | **Single Canvas 3D + Code Cards (6+ steps, Why & Core Mechanics):** Types/Boxing/Generics, String Pool & Compact Strings, HashMap & ConcurrentHashMap, Lambda & Lazy Streams, Modern Java & Core APIs, I/O/NIO.2/Selector, JDBC Pool/TX/Batch, Exceptions/Reflection/Proxy, ClassLoader & HotSpot JIT, JVM Memory/GC/Refs, Monitors/JMM/CAS/AQS, Pools/ThreadLocal/Loom, Spring IoC & Boot Auto-Config, AOP/@Transactional/@Async/Cache, MVC/Loom/WebFlux, JPA/N+1/Locking, Security/OAuth2, Actuator/Test Cache (18 lessons total) | **18** |
| **`system-design.sim`** | System Design & AI Agents | HLD vs LLD, TinyURL, News Feed, Chat app, redundancy, rate limiting, timeouts/retries, observability.<br>**Flagship Lesson:** `ai-agent-architecture` (8-step Onion Model: LLM, RAG, MCP, Loop, Harness, Superpowers, LangChain, BMAD Swarms) | **10** |
| **`security.sim`** | Security & Cryptography | Authentication, Authorization, Encryption & Secrets | **3** |
| **`aws-cloud.sim`** | AWS Cloud Architecture (SAA-C03) | **Full SAA-C03 Coverage (10 lessons):** VPC, Hybrid Networking, IAM & KMS Encryption, Edge Security, HA & DR Tiers, Compute, Storage, Databases, Serverless, Migration | **10** |
| **TOTAL** | **Complete 3D Architecture Simulation System** | **100% Single Canvas 3D + Code-Driven Cards** | **135 Lessons** |

### Unified Single Canvas 3D Architecture & Code-Driven Presentation Standard

All interactive simulation labs across all 8 canonical domains are unified under the **Single Canvas 3D Isometric Workbench**:

1. **Retirement of Split 2D Views:**
   - The dual-mode toggle switch (`[ 3D View | 2D Deep-Dive ]`) and standalone 2D visualizers (e.g. `SqlPipelineDiagram`, `ThreadStateDiagram`) have been permanently deprecated.
   - Dual visualizers fractured state synchronization across Astro page transitions and broke the unified simulator state machine.

2. **Code-Driven Floating Cards (`card: makePanel`):**
   - For algorithmic, runtime internals, or query engine topics (Java Concurrency, JVM Memory, Spring Lifecycle, SQL EXPLAIN, MVCC), the engine uses floating Code Panel Cards (`card: makePanel`) embedded directly on the 3D canvas (modeled after `sql-nosql`).
   - Each milestone step updates the panel's code snippets, query explanations, or state tables in lockstep with the isometric entity animations.

3. **Step Transition State Sync:**
   - All visual transitions, animated packet pulses, and floating cards listen exclusively to the global `wb:step-change` event dispatched by `SimulationWorkbench.astro`.

#### 12. Transition Animation Engine Timings & Tween Lifecycle
Every step transition in `StageEngine` executes across three overlapping lifecycle phases:
$$\text{exits} \longrightarrow \text{moves} \longrightarrow \text{enters}$$
- **Engine Timing Constants (in milliseconds):**
  - **`exit` = 420ms:** Node and label fade-out / fall animation.
  - **`move` = 820ms:** Node spatial coordinate tween (`(x, y, z)` interpolation along isometric grid).
  - **`enter` = 680ms:** New node fade-in and drop-down from enter-lift height ($120\text{px}$ for blocks, $40\text{px}$ for heavy devices).
  - **`draw` = 560ms:** Link path SVG line-draw interpolation (`i.tween = { from: 0, to: 1, key: 'draw' }`).
  - **`stagger` = 130ms:** Delay multiplier per staggered entity sequence.
- **Phase Coordination Delays:**
  - `exitPhaseDelay = exits.length ? exit * 0.55 : 0` ($\approx 231\text{ms}$)
  - `enterPhaseDelay = enters.length ? (changed.length ? exitPhaseDelay + move * 0.75 : (exits.length ? exit * 0.7 : 0)) : 0`
- **Result:** Transitions between diagram states feel fluid and cinematic rather than abrupt or jarring.

---

## 29. Isometric Simulator Engine — Structure & Verification

### Where things live

```
src/data/scenes/<domain>/[<module>/]<lesson>.ts   lesson data: steps, entities, links, flows, cards
src/data/scenes/index.ts               ALL_SCENES registry (add new lessons here)
src/data/curriculum.ts                 track / module / lesson ids and titles
src/lib/simulator/scene-builders.ts    makeBlock, makeDb, makeLink, makePanel… used by scenes
src/lib/simulator/stage/               StageEngine (transitions, camera, packets, labels, gestures)
src/lib/simulator/draw/                SVG renderers per entity type + shared drawing helpers
src/components/lab/architecture/       SimulationWorkbench (guide, HUD, timeline) + SceneRenderer island
src/layouts/ArchitectureLabLayout.astro  page shell for every lesson
src/pages/lab/[lesson].astro           renders /lab/<lessonId> and the track pages
```

### Adding a lesson

1. Create the lesson file using the scene builders. A `<domain>` folder that spans more than one curriculum module
   groups its lessons in `<module-id>/` subfolders, the same grouping the chapter dropdown shows (e.g.
   `src/data/scenes/git/git-core/git-dag-objects.ts`); a folder with a single module stays flat.
2. Register it in `src/data/scenes/index.ts` and add it to `src/data/curriculum.ts` under its module.
3. Follow the diagram rules in §8, then verify (below).

### Changing the engine

The engine's output is pure SVG markup, so refactors can be verified exactly: snapshot
the stage SVG of every lesson at every step (fake clock + seeded `Math.random`,
mid-animation frames included) before the change, and require byte-identical output
after it. Behavior changes are reviewed visually instead (light + dark, desktop + mobile).

### Forbidden

| ❌ Don't | ✅ Do instead |
|---|---|
| Embed a simulation in an iframe | Use `SceneRenderer` + `StageEngine` |
| Write a hand-rolled polygon renderer in a component | Add or extend a renderer in `src/lib/simulator/draw/entities/` |
| Put scene data in `src/lib/` or in components | `src/data/scenes/` |
| Add 2D side visualizers next to the 3D stage | Model the concept as 3D steps (+ a code card) |
| Add `@ts-nocheck` to engine files | Keep `src/lib/simulator/` fully typed |
