---
title: "Node.js email API: send and receive (free)"
description: "Send and receive email in Node.js with a free HTTP API — no Nodemailer, no SMTP. The send call with fetch, how to receive replies, and why it beats SMTP."
date: 2026-06-21
updated: 2026-06-21
tags: ["email-api", "nodejs", "javascript", "tutorial"]
author: "Ollastack"
readingTime: 6
faq:
  - q: "How do I send email in Node.js without SMTP?"
    a: "Use fetch to POST to the send endpoint with a Bearer token and a JSON body (to, subject, text/html). No Nodemailer, no SMTP host or credentials — one HTTPS call that returns a message id."
  - q: "Can Node.js receive email too?"
    a: "Yes. fetch the wait endpoint with the same token to long-poll for the next inbound message, then read msg.codes or msg.text. SMTP-based libraries can only send; an inbox API receives as well."
  - q: "Why use an API instead of Nodemailer?"
    a: "Nodemailer needs an SMTP transport — host, port, auth — and only sends. An HTTP API is one fetch call, returns structured errors, and can also receive mail."
  - q: "Is it free?"
    a: "The free tier sends and receives with no credit card."
---

Sending email from Node usually means Nodemailer plus an SMTP transport you have to configure and babysit — and it can only send. A free HTTP email API is one `fetch` call, and it can read the reply too.

## Send with fetch

```js
const API = "https://login.ollastack.com";
const TOKEN = process.env.OLLASTACK_API_TOKEN;
const h = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };

// create a mailbox once
const mbx = await fetch(`${API}/api/mailboxes`, {
  method: "POST", headers: h,
  body: JSON.stringify({ name: "node", mode: "agent", handle: "node" }),
}).then((r) => r.json()).then((j) => j.data);

// send
await fetch(`${API}/api/mailboxes/${mbx.id}/send`, {
  method: "POST", headers: h,
  body: JSON.stringify({ to: "user@example.com", subject: "Hi", text: "Sent from Node." }),
});
```

No transport config, no port 587 — native `fetch` (Node 18+).

## Receive a reply

```js
const msg = await fetch(
  `${API}/api/mailboxes/${mbx.id}/wait?timeout=55`,
  { headers: { Authorization: `Bearer ${TOKEN}` } },
).then((r) => r.json()).then((j) => j.data.message); // null if nothing arrived within 55s

console.log(msg?.subject, msg?.codes); // OTP already extracted
```

That's the part Nodemailer can't do — read inbound mail and pull the code without scraping.

## Why an API beats SMTP from Node

Nodemailer owns the transport: host, port, auth, pooling, and every connection error. The API is one `fetch` that returns a `msg_…` id or a structured error — and it also receives. Less to configure, more it can do.

## Poll an inbox in a loop

Because `wait` long-polls and returns as soon as a message lands, you can drain an inbox in a simple loop — each call blocks until the next message or the timeout, so there's no manual back-off:

```js
async function drain(mbxId, onMessage) {
  let since = new Date().toISOString();
  while (true) {
    const res = await fetch(
      `${API}/api/mailboxes/${mbxId}/wait?timeout=55&since=${since}`,
      { headers: { Authorization: `Bearer ${TOKEN}` } },
    );
    if (!res.ok) throw new Error(`wait failed: ${res.status}`);
    const { message } = (await res.json()).data;
    if (!message) continue;                  // nothing within the window — poll again
    // resume just after this message (receivedAt is millisecond-precision; +1 ms
    // stops the same message being returned again)
    since = new Date(new Date(message.receivedAt).getTime() + 1).toISOString();
    onMessage(message);                      // { fromAddress, subject, codes, links, … }
  }
}
```

For production, give the mailbox a `webhook_url` instead and let inbound mail POST to your endpoint (HMAC-signed, retried) — push beats polling once you're past a quick script.

## Error handling

Check `res.ok` and read the structured error body on failure rather than assuming the send went through — the API returns a `code` and `message` you can log and act on, unlike a thrown SMTP socket error.

See the [email API overview](/email-api), [free API to send email](/email-api/), and the [Python version](/blog/python-email-api).

[Get a free token](https://login.ollastack.com/register) — send and receive from Node, no card.
