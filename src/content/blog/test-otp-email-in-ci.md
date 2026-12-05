---
title: "How to test OTP and verification emails in CI"
description: "Testing that the OTP or reset email actually arrived is where suites flake. The reliable pattern: a disposable inbox, long-poll, assert the code, clean up."
date: 2026-07-09
updated: 2026-06-19
tags: ["testing", "ci", "otp", "email", "guide"]
author: "Ollastack"
readingTime: 9
faq:
  - q: "How do I test OTP emails in CI?"
    a: "Create a disposable test inbox, drive your signup with its address, long-poll the wait endpoint for the email, and assert on the extracted code — reliable, no sleeps."
  - q: "How do I keep the test from flaking?"
    a: "Use the long-poll wait endpoint instead of fixed sleeps, isolate parallel runs with a fresh inbox or a +tag subaddress, and bulk-clear between runs."
  - q: "Are test inboxes spam-filtered?"
    a: "No — they're never filtered, so a strict transactional email is never dropped from under your assertion."
---

"Did the email actually arrive?" is one of the most valuable things to test and one of the most commonly skipped — because doing it badly produces a flaky suite everyone learns to ignore. This is the pattern that doesn't flake. (For a tool-by-tool comparison, see [the Mailosaur alternative post](/blog/mailosaur-alternative); this one is the how-to.)

## Why naive email tests flake

The three classic mistakes:

1. **Mocking `sendEmail()`.** This tests that your code *called* the function, not that an email was delivered, templated correctly, and contained the right code. The interesting bugs live in the gap.
2. **Sleeping then polling.** `sleep(5000)` then checking an inbox is slow and racy — too short and you miss the email, too long and your suite crawls.
3. **Regex-ing raw HTML.** A template tweak breaks a test that has nothing to do with the change.

The fix for all three: a real disposable inbox, a long-poll that returns the instant the message lands, and structured extraction of the code/link.

## The pattern, end to end

```js
import { MailClient } from "@ollastack/client"; // HTTP works in any language
const mail = new MailClient({ baseUrl: "https://login.ollastack.com", token: process.env.TOKEN });

test("signup sends a 6-digit OTP", async () => {
  // 1. A fresh, real receiving address
  const box = await mail.createMailbox("signup", { mode: "test" });

  // 2. Drive your app — it emails the OTP to box.address
  const since = new Date();          // only mail that arrives after this counts
  await signUp(box.address);

  // 3. Long-poll: returns the moment the email arrives (no sleeps); throws WAIT_TIMEOUT if not
  const msg = await mail.waitForEmail({ mailboxId: box.id, since, timeoutMs: 60000 });

  // 4. Assert on the EXTRACTED code, not the HTML
  expect(msg.codes[0]).toMatch(/^\d{6}$/);
});
```

`codes[]` and `links[]` are pulled out of the message for you, so a template change that keeps the code intact doesn't break the test. The same shape works for a magic link:

```js
test("password reset sends a working link", async () => {
  const box = await mail.createMailbox("reset", { mode: "test" });
  const since = new Date();
  await requestReset(box.address);
  const msg = await mail.waitForEmail({ mailboxId: box.id, since, timeoutMs: 60000 });

  const resetUrl = msg.links.find((l) => l.includes("/reset"));
  expect(resetUrl).toBeTruthy();
  // ...then drive a browser to resetUrl and assert the flow completes.
});
```

## Isolating parallel test runs

The mistake that bites once you parallelize: two runs share an inbox and read each other's emails. Two clean fixes:

- **A fresh inbox per test** (cheap — they're disposable).
- **One inbox, isolated by subaddress tag.** Send to `slug+run123@…` and filter `?tag=run123`. A unique tag per run keeps each run's mail separate without provisioning new inboxes.

```js
// fetch only THIS run's messages (the ?tag= filter is HTTP-only for now)
const { data } = await fetch(
  `https://login.ollastack.com/api/mailboxes/${box.id}/messages?tag=${process.env.RUN_ID}`,
  { headers: { Authorization: `Bearer ${process.env.TOKEN}` } },
).then((r) => r.json());
const msgs = data.messages;
```

## Cleaning up between runs

Disposable inboxes accumulate. Clear an inbox in one call so a run starts clean:

```bash
curl -X DELETE "https://login.ollastack.com/api/mailboxes/$ID/messages" \
  -H "Authorization: Bearer $TOKEN"   # -> { "success": true, "data": { "cleared": N } }
```

Test inboxes also have a retention policy, so stale messages purge on their own — but an explicit clear at the start of a suite removes ambiguity.

## Prefer push? Use the inbound webhook

If your test harness is event-driven, register a webhook on the inbox and get a signed POST the moment mail arrives, instead of polling. `/wait` is simpler for a linear test; the webhook is better for a queue-based runner.

## A note on scope hygiene

Use a token scoped **`mail.test:*`** for CI. It can drive throwaway inboxes but cannot read or send from your persistent agent identities — so a leaked CI token can't reach real correspondence. (Agent identities use a separate `mail.agent:*` scope.) This separation is enforced server-side.

## The checklist

- ✅ Send to a **real** disposable address, not a mock.
- ✅ Use **`/wait`** (or the webhook), never sleep-and-poll.
- ✅ Assert on **`codes[]` / `links[]`**, not raw HTML.
- ✅ **Isolate** parallel runs (fresh inbox or `+tag`).
- ✅ **Clear** the inbox at suite start.
- ✅ Scope the CI token to **`mail.test:*`**.

Do those six and "did the email arrive?" becomes one of the most reliable tests in your suite instead of the flakiest.

[Grab a token](https://login.ollastack.com/register) and point your runner at the OpenAPI spec (`/api/openapi.json`) — it documents every mailbox endpoint.
