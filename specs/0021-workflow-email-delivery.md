# 0021 — Workflow email delivery truthfulness

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-23

## Goal

Remove the simulated-success email action from the production workflow engine. A workflow must never
claim an email was sent unless an external mail provider accepted the message.

## Provider boundary

Resend is the v1 transactional email provider for workflow delivery.

Server-only configuration:

- `RESEND_API_KEY`
- `EMAIL_FROM` — verified sender address/domain in Resend

No provider secret reaches the browser or tenant database.

## Contract

`email.respond`:

1. validates the recipient and non-empty body;
2. fails visibly with `email_transport_not_configured` when provider configuration is missing;
3. sends through the Resend HTTPS API with a bounded timeout and a deterministic `Idempotency-Key` derived from workflow run + node so runner retries cannot duplicate the email;
4. treats non-2xx or missing provider message id as failure;
5. writes `workflow.email.respond` audit evidence only **after** provider acceptance, including
   `transport: "resend"` and the provider message id;
6. returns `sent: true` only after provider acceptance.

The existing workflow retry/backoff policy owns transient delivery failures.

## Acceptance impact

Historical simulated `workflow.email.respond` audit rows are not proof of live delivery. The v1
acceptance harness must require provider-backed delivery evidence for criterion 3 before declaring
that criterion complete.

## External launch requirement

A verified Resend sender and real server-only credentials are required to complete live reference
workflow acceptance. They must not be invented or replaced with a fake success path.
