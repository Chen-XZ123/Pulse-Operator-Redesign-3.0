# Regulatory Gateway PoC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a locally runnable, synthetic-data-only vertical PoC proving that a student request is authenticated, inspected, atomically reserved, audited, sent only to a Mock New API, output-buffered, settled, and cancellable by policy or pause.

**Scope distinction:** This is the regulatory gateway PoC, not the Classroom Tool product MVP. The product MVP is defined in [docs/MVP-range.docx](../../MVP-range.docx); learning assessment and participation-evaluation data remain outside this gateway PoC.

**Architecture:** A FastAPI process owns the regulatory execution plane and a SQLite database supplies PoC transactions and durable metadata. Protocol adapters preserve client wire formats while a common admission service composes execution projections, opaque credentials, versioned policy inspection, quota reservations, audit, active-stream cancellation, and an interchangeable upstream client. The Mock New API is the only default upstream; this is a PoC choice and does not select the production runtime or database.

**Tech Stack:** Python 3.13, FastAPI, Pydantic 2, stdlib `sqlite3`, HTTPX, pytest, pytest-asyncio, uv.

---

## File structure

```text
pyproject.toml                         project metadata and locked runtime/test dependencies
.gitignore                             local Python, database, and test artifacts
gateway/app.py                         FastAPI factory, lifespan, exception mapping, router composition
gateway/config.py                      environment-backed PoC configuration and invariant validation
gateway/domain/models.py               execution projection, credentials, decisions, reservations and usage types
gateway/storage/sqlite.py              schema plus transactional credential/quota/audit operations
gateway/services/projections.py        monotonic, idempotent execution-projection synchronization
gateway/services/credentials.py        one-time launch authorization and opaque workload credentials
gateway/services/policy.py             approved, versioned Policy Pack interface and deterministic PoC detectors
gateway/services/quota.py              atomic reserve, concurrency admission, settlement and reconciliation
gateway/services/audit.py              body-free admission/usage audit and bounded regulatory evidence
gateway/services/streams.py            per-student/per-course active stream registration and cancellation
gateway/services/inference.py          ordered fail-closed orchestration of the complete request lifecycle
gateway/adapters/protocols/base.py      common extracted-content and wire adapter contract
gateway/adapters/protocols/responses.py OpenAI Responses/compact/search parsing and SSE formatting
gateway/adapters/protocols/messages.py  Anthropic Messages/count_tokens boundary
gateway/adapters/protocols/chat.py      Chat Completions/Cursor boundary
gateway/adapters/upstream.py            upstream protocol plus deterministic, cancellable Mock New API
gateway/api/control.py                  service-authenticated projection, launch, pause/resume and emergency APIs
gateway/api/inference.py                models and required `/v1/*` inference routes
tests/conftest.py                       temporary database, app, policy and mock-upstream fixtures
tests/unit/                             domain, credential, policy, quota and evidence tests
tests/integration/                      full request, SSE, cancellation and fail-closed tests
docs/architecture/controlled-ai-coding-platform-design.md
                                       PoC choice/status note without changing production architecture
docs/specs/model-gateway-api-domain-contract.md
                                       exact PoC control paths and missing operator-pause state correction
docs/operations/model-gateway-deployment-runbook.md
                                       verified local setup, startup, smoke and test commands
docs/testing/model-gateway-poc-implementation-status.md
                                       evidence table distinguishing automated proof from unrun release gates
```

### Task 1: Freeze the PoC scaffold and configuration

**Files:**
- Create: `pyproject.toml`
- Create: `.gitignore`
- Create: `gateway/__init__.py`
- Create: `gateway/config.py`
- Test: `tests/unit/test_config.py`

- [ ] **Step 1: Write the failing configuration tests**

```python
def test_rejects_limits_above_contract():
    with pytest.raises(ValueError):
        Settings(student_concurrency_limit=5)

def test_defaults_are_poc_only_and_mock_upstream():
    settings = Settings()
    assert settings.environment == "poc"
    assert settings.upstream_mode == "mock"
```

- [ ] **Step 2: Run the focused test and confirm import/configuration failure**

Run: `uv run pytest tests/unit/test_config.py -q`

Expected: FAIL because `gateway.config.Settings` does not exist.

- [ ] **Step 3: Implement validated configuration**

Create a Pydantic settings object that defaults to synthetic-data PoC, Mock New API, 15-minute workload credentials, 60-second launch authorizations, four student requests, 200 course requests, and 8,192 evidence bytes. Reject limits that weaken the fixed contract.

- [ ] **Step 4: Run the focused tests**

Run: `uv run pytest tests/unit/test_config.py -q`

Expected: PASS.

### Task 2: Persist versioned execution projections

**Files:**
- Create: `gateway/domain/models.py`
- Create: `gateway/storage/sqlite.py`
- Create: `gateway/services/projections.py`
- Test: `tests/unit/test_projections.py`

- [ ] **Step 1: Write projection ordering and idempotency tests**

```python
async def test_newer_projection_wins(store, projection):
    assert (await store.apply_projection(projection)).applied_version == 1
    newer = projection.model_copy(update={"source_version": 2})
    assert (await store.apply_projection(newer)).applied_version == 2
    with pytest.raises(VersionConflict):
        await store.apply_projection(projection)

async def test_idempotency_key_replays_same_result(store, projection):
    first = await store.apply_projection(projection)
    second = await store.apply_projection(projection)
    assert second == first
```

- [ ] **Step 2: Run and observe failure before storage exists**

Run: `uv run pytest tests/unit/test_projections.py -q`

Expected: FAIL on missing store/service.

- [ ] **Step 3: Implement the SQLite schema and atomic projection replacement**

Store only `course_id`, internal `student_id`, eligibility, access state, tool/model scopes, approved policy version, access times, quotas and source versions. Do not add names, school accounts or passwords.

- [ ] **Step 4: Run focused tests**

Run: `uv run pytest tests/unit/test_projections.py -q`

Expected: PASS.

### Task 3: Issue one-time launch authorizations and workload credentials

**Files:**
- Create: `gateway/services/credentials.py`
- Extend: `gateway/storage/sqlite.py`
- Test: `tests/unit/test_credentials.py`

- [ ] **Step 1: Write expiry, one-time consumption, hash-only storage and revocation tests**

```python
async def test_launch_authorization_can_only_be_exchanged_once(credentials):
    launch = await credentials.issue_launch_authorization(...)
    workload = await credentials.exchange(launch.secret, ...)
    assert workload.expires_at - workload.issued_at == timedelta(minutes=15)
    with pytest.raises(CredentialInvalid):
        await credentials.exchange(launch.secret, ...)

async def test_plaintext_is_never_persisted(credentials, store):
    launch = await credentials.issue_launch_authorization(...)
    assert launch.secret not in await store.debug_text_dump()
```

- [ ] **Step 2: Run and confirm failure**

Run: `uv run pytest tests/unit/test_credentials.py -q`

Expected: FAIL on missing credential service.

- [ ] **Step 3: Implement opaque high-entropy secrets and atomic exchange**

Hash secrets with an HMAC pepper, bind both artifacts to course/student/instance/tool/entry/protocol, consume launch authorization in the same transaction that creates the 15-minute credential, and never create a refresh token.

- [ ] **Step 4: Run focused tests**

Run: `uv run pytest tests/unit/test_credentials.py -q`

Expected: PASS.

### Task 4: Add approved Policy Packs and protocol extraction boundaries

**Files:**
- Create: `gateway/services/policy.py`
- Create: `gateway/adapters/protocols/base.py`
- Create: `gateway/adapters/protocols/responses.py`
- Create: `gateway/adapters/protocols/messages.py`
- Create: `gateway/adapters/protocols/chat.py`
- Test: `tests/unit/test_policy.py`
- Test: `tests/unit/test_protocols.py`

- [ ] **Step 1: Write tests for all text sources, binary rejection and fail-closed policy lookup**

```python
def test_responses_extracts_instructions_history_tools_and_results(adapter):
    extracted = adapter.parse(FULL_RESPONSES_FIXTURE).inspection_units
    assert {unit.source for unit in extracted} >= {
        "instructions", "input.user", "tool.definition", "tool.result"
    }

def test_uninspectable_image_is_rejected(adapter):
    with pytest.raises(UnsupportedUninspectableInput):
        adapter.parse(IMAGE_FIXTURE)

async def test_missing_active_pack_fails_closed(policy_service):
    with pytest.raises(PolicyUnavailable):
        await policy_service.inspect("missing", [InspectionUnit(...)])
```

- [ ] **Step 2: Run and confirm failure**

Run: `uv run pytest tests/unit/test_policy.py tests/unit/test_protocols.py -q`

Expected: FAIL on missing adapters/policy service.

- [ ] **Step 3: Implement bounded extraction and an explicit Policy Pack interface**

The shipped pack contains only named synthetic PoC rules, severity/action mappings and immutable version metadata. It is not described as a legal determination or a production sensitive-word list. Detection errors raise system errors and never become student risk events.

- [ ] **Step 4: Run focused tests**

Run: `uv run pytest tests/unit/test_policy.py tests/unit/test_protocols.py -q`

Expected: PASS.

### Task 5: Implement atomic quota, concurrency and body-free audit

**Files:**
- Create: `gateway/services/quota.py`
- Create: `gateway/services/audit.py`
- Extend: `gateway/storage/sqlite.py`
- Test: `tests/unit/test_quota.py`
- Test: `tests/unit/test_audit.py`

- [ ] **Step 1: Write race, settlement, reconciliation and data-minimization tests**

```python
async def test_fifth_concurrent_request_is_rejected(quota):
    results = await asyncio.gather(
        *(quota.reserve(student_id="s1", request_id=str(i), credits=10) for i in range(5)),
        return_exceptions=True,
    )
    assert sum(isinstance(result, Reservation) for result in results) == 4
    assert sum(isinstance(result, StudentConcurrencyExceeded) for result in results) == 1

async def test_missing_usage_remains_reserved(quota):
    reservation = await quota.reserve(...)
    await quota.reconcile_missing_usage(reservation.request_id)
    assert (await quota.get(reservation.request_id)).status == "reconciliation_required"

async def test_normal_audit_contains_no_body(store, synthetic_canary):
    await audit.record_admission(...)
    assert synthetic_canary not in await store.debug_text_dump()
```

- [ ] **Step 2: Run and confirm failure**

Run: `uv run pytest tests/unit/test_quota.py tests/unit/test_audit.py -q`

Expected: FAIL on missing services/schema.

- [ ] **Step 3: Implement one SQLite immediate transaction for reservation, active concurrency and admission audit**

Use integer credits, reject negative available balance, cap student/course concurrency at 4/200, settle against actual usage, and retain reservations when usage is absent. Regulatory evidence is UTF-8 bounded to 8,192 bytes; secret evidence stores only rule ID, position, mask and HMAC fingerprint.

- [ ] **Step 4: Run focused tests**

Run: `uv run pytest tests/unit/test_quota.py tests/unit/test_audit.py -q`

Expected: PASS.

### Task 6: Compose the runnable Responses vertical slice

**Files:**
- Create: `gateway/adapters/upstream.py`
- Create: `gateway/services/streams.py`
- Create: `gateway/services/inference.py`
- Create: `gateway/api/inference.py`
- Create: `gateway/api/control.py`
- Create: `gateway/app.py`
- Create: `tests/conftest.py`
- Test: `tests/integration/test_responses_flow.py`
- Test: `tests/integration/test_fail_closed.py`

- [ ] **Step 1: Write an end-to-end happy-path test and pre-upstream blocking test**

```python
async def test_responses_request_is_inspected_reserved_audited_forwarded_and_settled(client, mock_upstream):
    response = await client.post("/v1/responses", headers=auth_headers(), json=SAFE_REQUEST)
    assert response.status_code == 200
    assert len(mock_upstream.requests) == 1
    assert await reservation_status(response.headers["x-request-id"]) == "settled"

async def test_blocked_input_never_reaches_upstream(client, mock_upstream):
    response = await client.post("/v1/responses", headers=auth_headers(), json=BLOCKED_REQUEST)
    assert response.status_code == 403
    assert mock_upstream.requests == []
```

- [ ] **Step 2: Run and confirm failure**

Run: `uv run pytest tests/integration/test_responses_flow.py tests/integration/test_fail_closed.py -q`

Expected: FAIL because the application routes do not exist.

- [ ] **Step 3: Implement strict lifecycle orchestration and the in-process Mock New API**

Authenticate from the opaque credential, read current projection and active pack, inspect before reserve, atomically reserve/audit, strip student identity before upstream, propagate root/attempt IDs, settle usage and map stable errors. The mock records sanitized calls and supports deterministic output, usage, errors and cancellation without external model spend.

- [ ] **Step 4: Run focused integration tests**

Run: `uv run pytest tests/integration/test_responses_flow.py tests/integration/test_fail_closed.py -q`

Expected: PASS.

### Task 7: Prove SSE buffering, policy cancellation and pause propagation

**Files:**
- Extend: `gateway/services/policy.py`
- Extend: `gateway/services/streams.py`
- Extend: `gateway/services/inference.py`
- Extend: `gateway/adapters/protocols/responses.py`
- Extend: `gateway/api/control.py`
- Test: `tests/integration/test_stream_safety.py`
- Test: `tests/integration/test_pause.py`

- [ ] **Step 1: Write cross-chunk leakage and active-stream cancellation tests**

```python
async def test_cross_chunk_secret_is_blocked_before_release(client, mock_upstream):
    mock_upstream.enqueue(["prefix ", "SYNTHETIC_", "SECRET_abc"])
    body = (await client.stream_request(SAFE_STREAM_REQUEST)).text
    assert "SYNTHETIC_SECRET_abc" not in body
    assert mock_upstream.last_call.cancelled is True

async def test_pause_cancels_existing_stream_and_revokes_credential(client, control_client):
    stream = await start_slow_stream(client)
    started = monotonic()
    result = await control_client.pause("course-poc", "student-1", reason="classroom intervention")
    assert monotonic() - started < 5
    assert await stream.was_cancelled()
    assert (await client.post("/v1/responses", ...)).status_code == 401
```

- [ ] **Step 2: Run and confirm failure**

Run: `uv run pytest tests/integration/test_stream_safety.py tests/integration/test_pause.py -q`

Expected: FAIL before buffering/cancellation is connected.

- [ ] **Step 3: Implement bounded holdback and cancellation registry**

Never pass raw upstream SSE through. Reassemble text/tool arguments, retain enough overlap for cross-chunk detectors, release only checked segments, cancel and discard pending bytes on a block, and settle or mark reconciliation. Pause/emergency actions synchronously revoke credentials, flip runtime state, signal registered streams and audit the result; resume never reactivates old credentials.

- [ ] **Step 4: Run focused tests**

Run: `uv run pytest tests/integration/test_stream_safety.py tests/integration/test_pause.py -q`

Expected: PASS and measured local cancellation below five seconds.

### Task 8: Complete required route boundaries and documentation

**Files:**
- Extend: `gateway/api/inference.py`
- Extend: `gateway/adapters/protocols/messages.py`
- Extend: `gateway/adapters/protocols/chat.py`
- Modify: `docs/adr/0001-separate-regulatory-gateway-and-new-api.md`
- Modify: `docs/architecture/controlled-ai-coding-platform-design.md`
- Modify: `docs/specs/model-gateway-api-domain-contract.md`
- Modify: `docs/operations/model-gateway-deployment-runbook.md`
- Create: `docs/testing/model-gateway-poc-implementation-status.md`
- Test: `tests/integration/test_route_boundaries.py`

- [ ] **Step 1: Test every required path and credential/protocol scope**

```python
@pytest.mark.parametrize("path", [
    "/v1/responses", "/v1/responses/compact", "/v1/alpha/search",
    "/v1/messages", "/v1/messages/count_tokens", "/v1/chat/completions",
])
async def test_required_post_route_exists(client, path):
    response = await client.post(path, headers=auth_headers(), json=route_fixture(path))
    assert response.status_code != 404
```

- [ ] **Step 2: Implement thin adapters without speculative cross-protocol conversion**

Models returns only the projection-authorized course wire IDs. Messages and Chat use their own extraction/error/SSE formatter boundaries; count-tokens performs authenticated bounded estimation; compact/search retain their own route identity and policy scope.

- [ ] **Step 3: Correct and synchronize documents**

Correct ADR-0001 so the teaching platform owns school identity and the gateway owns only its execution projection. Add the operator-pause state missing from the contract, exact PoC paths, external Sandbox/New API contract needs, local commands and an evidence table that marks real-client, capacity, legal, SSO, isolation, GPU and production gates as unverified.

- [ ] **Step 4: Run the full suite and inspect OpenAPI**

Run: `uv run pytest -q`

Run: `uv run python -c 'from gateway.app import create_app; assert len(create_app().openapi()["paths"]) >= 10'`

Expected: all automated tests PASS; OpenAPI contains every required inference path and the PoC control paths.

### Task 9: Final safety review

**Files:**
- Review: all files above

- [ ] **Step 1: Search for accidental body and credential logging**

Run: `rg -n "print\(|logger\.(debug|info|warning|error).*body|request\.json|response\.text" gateway tests`

Expected: no runtime logging of request/response content or plaintext credentials.

- [ ] **Step 2: Run all tests with warnings treated as errors**

Run: `uv run pytest -W error -q`

Expected: PASS.

- [ ] **Step 3: Check repository state and record only verified claims**

Run: `git status --short`

Expected: user-owned untracked baseline remains present; only the declared PoC files and synchronized documentation are added/modified. The final report distinguishes automated PoC proof from the unrun two-week, real-client, capacity and production gates.
