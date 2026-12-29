# Integrating approval decisions

The approval card displays a request and emits a proposed action. It does not authorize or apply a decision. Treat every event and every displayed field as untrusted input.

On the server, authenticate the actor and check authorization for the specific request on every attempt. Read the authoritative request and atomically transition it only if the request ID, expected version and pending state still match. A transaction or conditional write must ensure competing approvals and denials cannot both succeed. Handle retries idempotently and report the authoritative outcome back to the interface.

The test `packages/contract/test/approval-consumer-reference.test.ts` illustrates duplicate, stale, unauthorized and competing requests using a single-process in-memory test double. It is a starting point for consumer tests, not a production store or proof of distributed concurrency. Adapt those tests to the actual authorization service and transactional persistence, including failures and retries.
