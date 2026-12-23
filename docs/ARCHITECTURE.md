# Architecture and local API

```mermaid
flowchart TD
  File[User result ZIP] --> Worker[Browser worker]
  Worker --> Reports[Typed reports and preview blobs]
  Reports --> UI[React dashboard]
  File --> Export[Exact original download]
  UI -->|Explicit local run controls| API[Next Node routes on loopback]
  API --> Lease[Exclusive run lease and atomic job.json]
  API --> Adapter[Python adapter and input checks]
  Inputs[Authorized local inputs] --> Adapter
  Adapter --> Model[Original style_weaver.py]
  Model --> Package[Report allowlist and provenance manifest]
  Package --> Verify[ZIP integrity and schema checks]
  Verify --> Lease
  Verify -->|Scoped download| Worker
```

## Boundaries

The client page composes components and hooks. The worker starts with the page for offline use. It receives a File and posts progress and validated data. Only the main thread owns object URLs. Replacing a file cancels earlier work, and an import generation counter prevents a late job download replacing a newer manual selection. Closing the dialog leaves its job running. Reopen **Run model** after a refresh to reconnect. Imported bytes stay in browser memory and disappear on reload.

The Node runtime uses app/api/model with a compatibility root and a catch-all subroute. lib/server/http.mjs validates host, origin, browser request site, intent and route parameters. lib/server/jobs.mjs owns the child handle and timeouts. lib/server/store.mjs scopes paths, leases and job manifests. These are single-host services on a writable local filesystem with atomic directory and file rename. A single Next server is the supported operating mode. The shared lease prevents duplicate launches across local workers. Cancellation is available only from the process that holds the child handle.

## HTTP contract

Use http://127.0.0.1:3000. Requests stay on the same origin. Browser POSTs must include the custom intent header and an empty body. A local CLI can omit Origin and must supply the same header. No credentials, file paths or user-configurable commands are accepted in requests. The scripts bind to loopback. Never forward the port, proxy it publicly or treat Host checks as authentication.

| Method and route | Result |
| --- | --- |
| GET /api/model | Current or latest job, or idle |
| POST /api/model | X-Style-Weaver header set to run. Returns 202 after reservation |
| GET /api/model?download=1 | Most recent successful archive even after another run fails |
| GET /api/model/preflight | Interpreter, lightweight dependency lookup, input metadata, output access, deployment mode, time limit. Full CRC and model validation occur during execution |
| GET /api/model/runs?page=1 | Ten newest summaries per page, total and latest successful ID |
| GET /api/model/runs/{id} | One UUID with timestamps, stage, bounded logs and sanitized errors |
| GET /api/model/runs/{id}/download | Checks stored SHA-256 and streams the managed ZIP |
| POST /api/model/runs/{id}/cancel | X-Style-Weaver header set to cancel. Returns 202 only for the owned active job |

The service starts directly in running. The legacy terminal spelling is complete. Other states include failed, cancel_requested, cancelled and interrupted. Status includes runId, startedAt, finishedAt, hasResults, canCancel, stage, error and code where applicable. Missing Python, invalid configuration, unavailable dependencies, timeouts and bad artifacts produce separate codes. Expect 400 for a body or invalid page, 403 for an unauthorized origin or intent, 404 for unavailable runs or artifacts, 409 for conflicts, 429 beyond six starts per minute per server process, and sanitized 500 for storage failures. Responses disable caching. Polling retries status with backoff and stops after repeated errors. Refresh explicitly to reconnect.

## Operations and threat model

* Keep the project, interpreter, environment, filesystem and OS account trusted. The API cannot isolate multiple users. Same-machine programs can issue CLI requests. SW_LOCAL_ORIGINS further restricts accepted loopback origins. SW_DISABLE_RUNS disables launching and preflight execution. Existing local job history remains readable.
* Only the adapter receives selected environment variables. Process output includes approved progress lines only. SW_MAX_LOG_BYTES defaults to 16000 (128–64000). SW_RUN_TIMEOUT_SECONDS defaults to 7200 (1–86400). Invalid timeout and log settings use defaults. The private pipe lets the Python interpreter exit on cancellation or server disconnect, including through a Windows launcher. An owned child handle provides fallback termination. No process is killed by a persisted PID.
* Jobs use fresh UUID folders. One directory lease covers execution and verification. Recovery checks owner and child liveness. A dead job becomes interrupted on read. A nonempty recovered lease prevents double reclamation. PID reuse or an unreadable lease may conservatively block a start. Inspect the server and running processes before manual recovery. Old directories without job.json remain untouched.
* Keep runs/ private. The original pipeline writes intermediates, HTML, serialized models and images. Failure or cancellation can leave extracted data. The adapter packages an allowlist and atomically publishes its archive. No automatic retention or delete API exists. Monitor free space and review any cleanup separately. Avoid synchronized/network drives and changes to active inputs. Path checks do not defend against another privileged local writer racing file operations.
* Archive content is untrusted. Never execute HTML or deserialize model artifacts. A byte-exact re-export can still contain unsafe files or spreadsheet formulas. Review it before extracting or sharing. The app emits no derivative spreadsheet downloads. The CSP limits scripts/assets to the app with Next inline bootstrap, blob images and development exceptions. Hosting publicly needs separate authentication, authorization, TLS, CSRF, isolation, quotas and consent design.
