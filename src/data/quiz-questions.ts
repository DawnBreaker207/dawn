// Questions for /lab/quiz. Each question lists the correct choice first; the page shuffles them.

export type QuizDeck = 'http' | 'git' | 'incidents';

export interface QuizQuestion {
  deck: QuizDeck;
  prompt: string;
  /** Optional 1-line alert telemetry shown above incident questions. */
  telemetry?: string;
  /** Optional link to the matching 2.5D simulation lab shown after answering. */
  relatedLab?: { label: string; href: string };
  /** choices[0] is the correct one. */
  choices: [string, string, string, string];
  why: string;
}

export const QUIZ_DECKS: ReadonlyArray<{ id: QuizDeck; label: string; blurb: string }> = [
  { id: 'http', label: 'HTTP status codes', blurb: 'Which code fits the situation?' },
  { id: 'git', label: 'Git commands', blurb: 'Which command does the job?' },
  { id: 'incidents', label: 'Production incidents', blurb: 'Triage live outages and pick the right fix.' },
];

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  // ── HTTP ──────────────────────────────────────────────────────────────────
  {
    deck: 'http',
    prompt: 'The request body is not valid JSON, so the server cannot even parse it.',
    choices: ['400 Bad Request', '401 Unauthorized', '404 Not Found', '500 Internal Server Error'],
    why: 'The client sent something the server cannot parse. That is the client\'s fault, so it is a 4xx, and 400 is the generic "malformed request" code.',
  },
  {
    deck: 'http',
    prompt: 'There is no token on the request, but the endpoint requires you to be logged in.',
    choices: ['401 Unauthorized', '403 Forbidden', '400 Bad Request', '404 Not Found'],
    why: '401 means "I do not know who you are": credentials are missing or invalid.',
  },
  {
    deck: 'http',
    prompt: 'A signed-in user without admin rights calls an admin-only endpoint.',
    choices: ['403 Forbidden', '401 Unauthorized', '404 Not Found', '409 Conflict'],
    why: 'The server knows who you are and refuses anyway. 403 is about permission, not identity.',
  },
  {
    deck: 'http',
    prompt: 'The URL does not match any resource on the server.',
    choices: ['404 Not Found', '410 Gone', '400 Bad Request', '405 Method Not Allowed'],
    why: '404 is the default answer for "nothing here". 410 is only for something that was removed on purpose.',
  },
  {
    deck: 'http',
    prompt: 'A page moved for good to a new address, and clients should update their links.',
    choices: ['301 Moved Permanently', '302 Found', '304 Not Modified', '410 Gone'],
    why: '301 is the permanent redirect, so browsers and search engines update. 302 is temporary.',
  },
  {
    deck: 'http',
    prompt: 'A page is temporarily served from another address, but the old URL stays the real one.',
    choices: ['302 Found', '301 Moved Permanently', '404 Not Found', '200 OK'],
    why: '302 is a temporary redirect: clients should keep using the original URL next time.',
  },
  {
    deck: 'http',
    prompt: 'A POST created a new order, and the server points to the new resource.',
    choices: ['201 Created', '200 OK', '202 Accepted', '204 No Content'],
    why: '201 says "something new now exists", usually with a Location header pointing to it.',
  },
  {
    deck: 'http',
    prompt: 'The server accepted a request to build a report, but the job runs in the background and is not finished.',
    choices: ['202 Accepted', '200 OK', '201 Created', '204 No Content'],
    why: '202 means the request was accepted for processing, but the work is not complete yet.',
  },
  {
    deck: 'http',
    prompt: 'A DELETE succeeded and there is nothing to send back.',
    choices: ['204 No Content', '200 OK', '404 Not Found', '202 Accepted'],
    why: '204 is success with an empty body.',
  },
  {
    deck: 'http',
    prompt: 'The browser sends If-None-Match with a cached ETag, and the resource has not changed.',
    choices: ['304 Not Modified', '200 OK', '204 No Content', '412 Precondition Failed'],
    why: '304 tells the client to reuse its cached copy, so no body is sent.',
  },
  {
    deck: 'http',
    prompt: 'A client sent too many requests in a minute and is being throttled.',
    choices: ['429 Too Many Requests', '403 Forbidden', '503 Service Unavailable', '408 Request Timeout'],
    why: '429 is the rate-limit code, often with a Retry-After header.',
  },
  {
    deck: 'http',
    prompt: 'An unhandled exception crashed the request handler on the server.',
    choices: ['500 Internal Server Error', '400 Bad Request', '502 Bad Gateway', '503 Service Unavailable'],
    why: '500 is the catch-all for "the server broke while handling a valid request".',
  },
  {
    deck: 'http',
    prompt: 'A reverse proxy got an invalid response from the application server behind it.',
    choices: ['502 Bad Gateway', '500 Internal Server Error', '503 Service Unavailable', '504 Gateway Timeout'],
    why: '502 means a gateway or proxy received a bad answer from the upstream server.',
  },
  {
    deck: 'http',
    prompt: 'The service is down for maintenance and will be back soon.',
    choices: ['503 Service Unavailable', '500 Internal Server Error', '502 Bad Gateway', '504 Gateway Timeout'],
    why: '503 means the server cannot handle requests right now, usually temporarily.',
  },
  {
    deck: 'http',
    prompt: 'A proxy waited too long for the upstream server to answer.',
    choices: ['504 Gateway Timeout', '502 Bad Gateway', '408 Request Timeout', '503 Service Unavailable'],
    why: '504 is a timeout seen by a gateway. 408 is the server giving up waiting for the client.',
  },
  {
    deck: 'http',
    prompt: 'A POST was sent to a route that only supports GET.',
    choices: ['405 Method Not Allowed', '400 Bad Request', '404 Not Found', '415 Unsupported Media Type'],
    why: '405 means the route exists but not for that HTTP method, and the response lists the allowed ones.',
  },
  {
    deck: 'http',
    prompt: 'An article was deleted on purpose and will not come back.',
    choices: ['410 Gone', '404 Not Found', '301 Moved Permanently', '403 Forbidden'],
    why: '410 says the resource existed, is gone for good, and no forwarding address is known.',
  },
  {
    deck: 'http',
    prompt: 'Someone registers a username that already exists.',
    choices: ['409 Conflict', '400 Bad Request', '500 Internal Server Error', '404 Not Found'],
    why: '409 signals that the request conflicts with the current state of the resource. (Some APIs use 422 for this.)',
  },
  {
    deck: 'http',
    prompt: 'The uploaded file is larger than the server allows.',
    choices: ['413 Content Too Large', '400 Bad Request', '415 Unsupported Media Type', '431 Request Header Fields Too Large'],
    why: '413 (formerly "Payload Too Large") means the request body exceeds what the server will accept.',
  },
  {
    deck: 'http',
    prompt: 'The client sent XML, but the endpoint only accepts JSON.',
    choices: ['415 Unsupported Media Type', '406 Not Acceptable', '400 Bad Request', '422 Unprocessable Content'],
    why: '415 is about the format of what the client sent (Content-Type).',
  },
  {
    deck: 'http',
    prompt: 'The Accept header asks for a format the server cannot produce.',
    choices: ['406 Not Acceptable', '415 Unsupported Media Type', '400 Bad Request', '404 Not Found'],
    why: '406 is about the format the client wants back (Accept). Do not confuse it with 415.',
  },
  {
    deck: 'http',
    prompt: 'The JSON is valid and parsed, but the age field is -5 and fails validation.',
    choices: ['422 Unprocessable Content', '400 Bad Request', '409 Conflict', '500 Internal Server Error'],
    why: '422 means the syntax is fine but the content cannot be processed. Many APIs also use 400 for this.',
  },
  {
    deck: 'http',
    prompt: 'A WebSocket handshake succeeds and the connection switches protocol.',
    choices: ['101 Switching Protocols', '100 Continue', '200 OK', '426 Upgrade Required'],
    why: '101 confirms the server agrees to switch to the protocol requested in the Upgrade header.',
  },

  // ── Git ───────────────────────────────────────────────────────────────────
  {
    deck: 'git',
    prompt: 'Undo your last commit but keep its changes staged.',
    choices: ['git reset --soft HEAD~1', 'git reset --hard HEAD~1', 'git revert HEAD', 'git checkout HEAD~1'],
    why: '--soft moves the branch back and leaves the index and working tree untouched. --hard would throw the changes away.',
  },
  {
    deck: 'git',
    prompt: 'Undo your last commit but keep its changes in the working tree, unstaged.',
    choices: ['git reset HEAD~1', 'git reset --soft HEAD~1', 'git reset --hard HEAD~1', 'git stash'],
    why: 'A plain git reset is --mixed: it moves the branch back and unstages, but keeps your edits.',
  },
  {
    deck: 'git',
    prompt: 'Add a new commit that cancels an already pushed commit.',
    choices: ['git revert <sha>', 'git reset --hard <sha>', 'git rebase -i <sha>', 'git cherry-pick <sha>'],
    why: 'revert adds a new commit instead of rewriting history, which is why it is safe on shared branches.',
  },
  {
    deck: 'git',
    prompt: 'See who last changed each line of a file.',
    choices: ['git blame file', 'git log file', 'git diff file', 'git show file'],
    why: 'blame annotates every line with the commit and author that last touched it.',
  },
  {
    deck: 'git',
    prompt: 'Park uncommitted work so you can switch branches cleanly.',
    choices: ['git stash', 'git reset', 'git clean', 'git commit --amend'],
    why: 'stash saves your modifications on a stack and restores a clean working tree.',
  },
  {
    deck: 'git',
    prompt: 'Copy one specific commit from another branch onto yours.',
    choices: ['git cherry-pick <sha>', 'git rebase <sha>', 'git revert <sha>', 'git checkout <sha>'],
    why: 'cherry-pick replays a single commit on top of the current branch.',
  },
  {
    deck: 'git',
    prompt: 'Find the commit that introduced a bug by binary search.',
    choices: ['git bisect', 'git blame', 'git grep', 'git shortlog'],
    why: 'bisect halves the range of commits each time you mark one good or bad.',
  },
  {
    deck: 'git',
    prompt: 'Recover a commit after a bad reset by looking at where HEAD used to be.',
    choices: ['git reflog', 'git log', 'git status', 'git stash list'],
    why: 'The reflog records every move of HEAD, so lost commits can still be found and restored.',
  },
  {
    deck: 'git',
    prompt: 'Delete a local branch that has already been merged.',
    choices: ['git branch -d feature', 'git checkout -d feature', 'git rm feature', 'git reset feature'],
    why: 'branch -d refuses to delete a branch that is not fully merged. Use -D to force it.',
  },
  {
    deck: 'git',
    prompt: 'Download new commits from the remote without touching your working branch.',
    choices: ['git fetch', 'git pull', 'git push', 'git clone'],
    why: 'fetch only updates your remote-tracking branches. pull is fetch plus a merge or rebase.',
  },
  {
    deck: 'git',
    prompt: 'Replay your feature branch commits on top of the latest main.',
    choices: ['git rebase main', 'git cherry-pick main', 'git reset main', 'git revert main'],
    why: 'rebase re-applies your commits one by one on the new base, giving a linear history.',
  },
  {
    deck: 'git',
    prompt: 'Reorder, squash or edit the last three commits interactively.',
    choices: ['git rebase -i HEAD~3', 'git revert HEAD~3', 'git cherry-pick HEAD~3', 'git log --graph -3'],
    why: 'An interactive rebase opens a todo list where each commit can be picked, squashed, reworded or dropped.',
  },
  {
    deck: 'git',
    prompt: 'Stage only some of the changes inside a file.',
    choices: ['git add -p', 'git add .', 'git restore --staged .', 'git commit -a'],
    why: 'add -p walks through each hunk and asks whether to stage it.',
  },
  {
    deck: 'git',
    prompt: 'Throw away your unstaged edits to one file (modern command).',
    choices: ['git restore file', 'git rm file', 'git clean -f', 'git reset --soft'],
    why: 'restore puts the file back to the staged (or committed) version. Use it carefully: the edits are gone.',
  },
  {
    deck: 'git',
    prompt: 'Create a branch and switch to it in one command (modern syntax).',
    choices: ['git switch -c new-branch', 'git branch new-branch', 'git checkout new-branch', 'git merge new-branch'],
    why: 'switch -c creates and switches. branch alone only creates, and checkout without -b only switches.',
  },
  {
    deck: 'git',
    prompt: 'Force-push, but refuse if someone else pushed new commits.',
    choices: ['git push --force-with-lease', 'git push --force', 'git push --no-verify', 'git push --mirror'],
    why: '--force-with-lease checks that the remote is still where you last saw it before overwriting.',
  },
  {
    deck: 'git',
    prompt: 'Show the changes you have staged, ready for the next commit.',
    choices: ['git diff --staged', 'git diff', 'git status', 'git log -p'],
    why: 'A plain git diff shows unstaged changes. --staged (or --cached) shows what is in the index.',
  },
  {
    deck: 'git',
    prompt: 'Check out a second branch in another folder without cloning again.',
    choices: ['git worktree add', 'git submodule add', 'git stash apply', 'git switch'],
    why: 'A worktree is a second working directory that shares the same repository.',
  },
  {
    deck: 'git',
    prompt: 'Remove untracked files and folders from the working tree.',
    choices: ['git clean -fd', 'git reset --hard', 'git rm -r .', 'git stash drop'],
    why: 'clean deletes untracked files. reset --hard leaves untracked files alone.',
  },
  {
    deck: 'git',
    prompt: 'Fix the message of the commit you just made (not pushed yet).',
    choices: ['git commit --amend', 'git revert HEAD', 'git reset --hard', 'git rebase --abort'],
    why: 'amend replaces the last commit, so only do it before the commit is shared.',
  },
  {
    deck: 'git',
    prompt: 'Print a compact history with a branch graph.',
    choices: ['git log --oneline --graph', 'git show --stat', 'git reflog', 'git blame'],
    why: '--oneline gives one line per commit and --graph draws the branch structure.',
  },
  {
    deck: 'git',
    prompt: 'Mark the current commit as release v1.0 with a message.',
    choices: ["git tag -a v1.0 -m 'Release 1.0'", 'git branch v1.0', 'git commit -m v1.0', 'git stash save v1.0'],
    why: 'An annotated tag (-a) stores a message, author and date, which suits releases.',
  },

  // ── Production Incidents ──────────────────────────────────────────────────
  {
    deck: 'incidents',
    telemetry: 'ALERT · DB CPU 99% · p99 latency 4.8s · Seq Scan on orders (18M rows)',
    prompt: 'Checkout queries filtering by (user_id, created_at DESC) suddenly spike DB CPU to 99% after table growth. What is the highest-leverage fix?',
    relatedLab: { label: 'Database Indexes Lab', href: '/lab/indexes' },
    choices: [
      'Create a composite B-Tree index on (user_id, created_at DESC) CONCURRENTLY',
      'Double the application server replicas behind the load balancer',
      'Increase HikariCP maximumPoolSize from 20 to 200',
      'Switch the connection pool to autocommit=false',
    ],
    why: 'Adding app replicas or DB connections only sends more sequential scans to an already saturated CPU. A composite index on (user_id, created_at DESC) turns an 18M-row scan into a few B-Tree page reads, and CONCURRENTLY avoids blocking writes.',
  },
  {
    deck: 'incidents',
    telemetry: 'ALERT · HikariPool-1: Connection is not available, request timed out after 30000ms',
    prompt: 'An external payment webhook slowed down from 80ms to 12s, and now even unrelated health/read endpoints are timing out waiting for DB connections. Why and how do you fix it?',
    relatedLab: { label: 'SQL Connection Pool Lab', href: '/lab/sql-connection-pool' },
    choices: [
      'Move the external HTTP call outside the @Transactional block and set strict HTTP timeouts',
      'Set HikariCP connectionTimeout to 120 seconds so requests wait longer',
      'Disable prepared statement caching on the JDBC driver',
      'Run VACUUM FULL on the payments table',
    ],
    why: 'Holding a DB transaction open during a 12s third-party HTTP call pins a pool connection for 12s, starving every other request. Never perform network I/O inside an open DB transaction, and always bound external calls with timeouts.',
  },
  {
    deck: 'incidents',
    telemetry: 'ALERT · Redis hit rate dropped 99% -> 12% · DB QPS spiked 40x at :00:00',
    prompt: 'Every hour on the dot, a hot homepage cache key expires and 5,000 concurrent requests hammer PostgreSQL simultaneously. Which pattern prevents this cache stampede?',
    relatedLab: { label: 'Caching & Stampede Lab', href: '/lab/caching' },
    choices: [
      'Singleflight/mutex locking on cache miss plus jittered TTL or early background refresh',
      'Set Redis maxmemory-policy to noeviction',
      'Increase the TTL from 1 hour to 2 hours without jitter',
      'Add a second DNS A record for the database host',
    ],
    why: 'A thundering herd happens when thousands of requests miss the same expired key at once. Coalescing concurrent rebuilds (singleflight/lock) and adding TTL jitter or stale-while-revalidate keeps DB load flat.',
  },
  {
    deck: 'incidents',
    telemetry: 'ALERT · K8s Pod Restarting · Last State: Terminated (Reason: OOMKilled, Exit 137)',
    prompt: 'A Spring Boot pod with container memory limit 1 GiB gets OOMKilled under traffic spikes even though heap usage looks normal before crashes. What should you inspect and tune first?',
    relatedLab: { label: 'JVM Memory Model Lab', href: '/lab/java-jvm-memory' },
    choices: [
      'Cap -XX:MaxRAMPercentage (~70-75%) so heap + Metaspace + thread stacks + direct buffers fit inside the 1 GiB cgroup limit',
      'Set -Xmx1024m so the JVM can use 100% of the container limit',
      'Remove readinessProbe so Kubernetes stops restarting the pod',
      'Switch from HTTP/1.1 to HTTP/2 on the Ingress controller',
    ],
    why: 'JVM total RSS includes heap PLUS Metaspace, thread stacks, code cache, and off-heap direct buffers. Setting -Xmx equal to the container limit leaves zero room for non-heap memory, causing the Linux OOM killer to send SIGKILL (exit 137).',
  },
  {
    deck: 'incidents',
    telemetry: 'ALERT · Error rate 65% · Downstream traffic 6x normal during partial outage',
    prompt: 'A downstream inventory service degraded and started timing out. Upstream services began retrying aggressively, turning a 5% slowdown into a total outage. What breaks the retry storm?',
    relatedLab: { label: 'Timeouts & Retries Lab', href: '/lab/timeouts-retries' },
    choices: [
      'Exponential backoff with jitter, a retry budget, and a circuit breaker to fail fast',
      'Immediate retries in a tight loop up to 10 attempts per request',
      'Removing client timeouts so slow requests eventually succeed',
      'Disabling TLS between internal microservices',
    ],
    why: 'Immediate retries multiply load on an already struggling dependency. Exponential backoff with jitter spreads retry waves, while a circuit breaker sheds load so the downstream service can recover.',
  },
  {
    deck: 'incidents',
    telemetry: 'ALERT · Active queries blocked: 340 · Waiting on AccessExclusiveLock (users)',
    prompt: 'A migration ran ALTER TABLE users ADD COLUMN ... while a reporting query had been open for 20 minutes, stalling all reads and writes on users. Why did reads stall too?',
    relatedLab: { label: 'Transactions & Locks Lab', href: '/lab/transactions' },
    choices: [
      'The waiting AccessExclusiveLock blocks all subsequent queries behind it in PostgreSQL\'s lock queue; set a short lock_timeout and retry',
      'PostgreSQL cannot run SELECT statements on any table while a reporting query is active',
      'Adding a nullable column always rewrites the entire table in modern PostgreSQL',
      'The WAL buffer overflowed and paused all client sockets',
    ],
    why: 'Even if ALTER TABLE only waits behind a long SELECT, its pending AccessExclusiveLock queues every new SELECT/INSERT behind it. Always set a short lock_timeout (e.g. 2s) on DDL migrations and retry in a loop.',
  },
  {
    deck: 'incidents',
    telemetry: 'ALERT · Kafka lag 2.4M on partition-3 · Other 11 partitions lag = 0',
    prompt: 'You scaled the consumer group from 6 to 12 instances, yet lag keeps growing on a single partition while 11 consumers sit mostly idle. What is the root cause?',
    relatedLab: { label: 'Pub/Sub & Kafka Lab', href: '/lab/pubsub' },
    choices: [
      'A hot partition key (e.g. null or one giant tenant ID) routes most events to partition-3; redesign or salt the partition key',
      'You need to scale the consumer group to 24 instances',
      'Kafka auto-commit is disabled on the consumer',
      'The topic retention period is too short',
    ],
    why: 'At most one consumer in a group can read a given partition at a time. Adding consumers beyond the partition count does nothing if one hot key funnels all traffic into a single partition.',
  },
  {
    deck: 'incidents',
    telemetry: 'ALERT · GET /api/orders executes 201 SQL queries per request (1 + 200)',
    prompt: 'Listing 200 orders via Spring Data JPA triggers 1 query for orders plus 200 separate SELECTs to load each order\'s customer. What is the cleanest fix?',
    relatedLab: { label: 'Spring Data JPA Lab', href: '/lab/java-spring-jpa' },
    choices: [
      'Use JOIN FETCH or @EntityGraph (or batch fetching / DTO projection) to load needed associations in 1-2 queries',
      'Change every @ManyToOne relation to FetchType.EAGER globally',
      'Increase the database max_connections setting',
      'Wrap the controller method in @Async',
    ],
    why: 'This is the classic N+1 query problem. FetchType.EAGER globally causes over-fetching everywhere; targeted JOIN FETCH, @EntityGraph, or a lean DTO projection fetches only what the endpoint needs in one round-trip.',
  },
  {
    deck: 'incidents',
    telemetry: 'ALERT · Intermittent 502 Bad Gateway from ALB · Zero errors in app logs',
    prompt: 'Clients randomly see 502 Bad Gateway from the load balancer during normal traffic, while the backend app logs show no exceptions. What is the classic HTTP keep-alive mismatch?',
    relatedLab: { label: 'Reverse Proxy L4/L7 Lab', href: '/lab/reverse-proxy-l4-l7' },
    choices: [
      'The app server\'s keep-alive idle timeout is shorter than the load balancer\'s, causing the app to close a socket just as the LB reuses it',
      'The client browser disabled cookies',
      'The DNS TTL is set to 300 seconds',
      'The backend is returning 204 No Content instead of 200 OK',
    ],
    why: 'If the backend closes an idle keep-alive connection before the LB does, the LB writes a new request to a closing socket and returns 502. Always set the backend keep-alive timeout slightly higher than the LB idle timeout.',
  },
  {
    deck: 'incidents',
    telemetry: 'ALERT · User saved profile -> immediate redirect shows old avatar for 2 seconds',
    prompt: 'Writes go to the PostgreSQL primary, while reads are load-balanced across async read replicas with ~1.5s replication lag. How do you guarantee read-your-own-writes for the user who just edited?',
    relatedLab: { label: 'Replication Lab', href: '/lab/replication' },
    choices: [
      'Route reads for recently modified entities (or the acting user\'s short window) to the primary, or track replication LSN',
      'Disable read replicas completely for all traffic',
      'Switch HTTP POST to HTTP PUT',
      'Add a 5-second sleep() in the frontend after saving',
    ],
    why: 'Async replicas inevitably lag behind the primary. Pinning a user\'s own reads to the primary briefly after a write (or waiting until the replica catches up to the write\'s LSN) preserves replica scalability while fixing stale UX.',
  },
  {
    deck: 'incidents',
    telemetry: 'ALERT · Angular dashboard drops to 12 FPS · 60 WebSocket price ticks/sec',
    prompt: 'A live trading table built in Angular stutters badly whenever WebSocket messages arrive, because every tick triggers full-tree change detection. What is the modern Angular fix?',
    relatedLab: { label: 'Angular Signals DAG Lab', href: '/lab/angular-signals-dag' },
    choices: [
      'Use Signals + OnPush (or Zoneless) and throttle/batch high-frequency ticks so only affected views update',
      'Call ChangeDetectorRef.detectChanges() inside a setInterval every 16ms',
      'Move all WebSocket logic into a global window variable',
      'Disable Angular hydration on the server',
    ],
    why: 'With default Zone.js change detection, every WebSocket event walks the entire component tree. Fine-grained Signals + OnPush (and batching ticks) localize updates to only the DOM nodes whose data actually changed.',
  },
  {
    deck: 'incidents',
    telemetry: 'ALERT · HPA stuck at 2/10 replicas · CPU usage 95% · Warning: FailedGetResourceMetric',
    prompt: 'Traffic tripled and pods are pegged at 95% CPU, but the Kubernetes HorizontalPodAutoscaler refuses to scale out. What is the most common missing configuration?',
    relatedLab: { label: 'K8s Autoscaling HPA Lab', href: '/lab/k8s-autoscaling-hpa' },
    choices: [
      'Containers are missing spec.containers[].resources.requests.cpu (or metrics-server is not running), so HPA cannot compute % utilization',
      'The Deployment strategy is set to RollingUpdate instead of Recreate',
      'The Service type is ClusterIP instead of NodePort',
      'The container image tag uses a SHA digest instead of latest',
    ],
    why: 'HPA calculates target CPU utilization as (current usage / requested CPU). Without resources.requests.cpu defined on every container in the Pod—or without metrics-server—HPA cannot compute the percentage and will not scale.',
  },
];
