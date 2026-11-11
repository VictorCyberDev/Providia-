/* eslint-disable */
/**
 * TEST DOUBLE #2 of 2 - outbound HTTP capture for the MAIN app (preloaded with NODE_OPTIONS=--require).
 *
 * What it stands in for: the three third-party HTTP APIs the main app calls from the server - Resend, Brevo (mail) and Paystack
 * (payment verification). It patches globalThis.fetch BEFORE Next.js starts, so the app's own code runs unchanged.
 *
 *   api.resend.com/emails            append {id,provider,to,from,subject,html,text,...} to the JSONL file in STACK_MAIL_LOG, answer {id:"re_<n>"}
 *   api.brevo.com/v3/smtp/email      same, answer {messageId:"<n@stack.test>"}
 *   api.paystack.co/transaction/verify/<ref>   answered from the JSON map file STACK_PAYSTACK_MAP: {ref:{amount,currency,status,...}}
 *   localhost / 127.0.0.1 / ::1      passed through untouched (the shim, the app itself)
 *   anything else                    refused with an error AND recorded in STACK_BLOCKED_LOG, so the runner can prove nothing escaped
 *
 * Failure injection (scenario 4): STACK_MAIL_CONTROL is a JSON file read on every mail send, e.g. {"failNext":1,"status":503}.
 * While failNext > 0 the send is answered with that HTTP status (and failNext is decremented) instead of being accepted.
 */
'use strict';
const fs = require('node:fs');

if (!globalThis.__stackOutboundCapture) {
  globalThis.__stackOutboundCapture = true;
  const MAIL_LOG = process.env.STACK_MAIL_LOG;
  const CONTROL = process.env.STACK_MAIL_CONTROL;
  const PAYSTACK_MAP = process.env.STACK_PAYSTACK_MAP;
  const BLOCKED_LOG = process.env.STACK_BLOCKED_LOG || (MAIL_LOG ? `${MAIL_LOG}.blocked` : null);
  const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

  const append = (file, obj) => { if (file) fs.appendFileSync(file, JSON.stringify(obj) + '\n'); };
  const readJson = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
  const nextSeq = () => { try { return fs.readFileSync(MAIL_LOG, 'utf8').split('\n').filter(Boolean).length + 1; } catch { return 1; } };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  /** Consumes one pending injected failure, if the control file asks for one. */
  function injectedFailure() {
    if (!CONTROL) return null;
    const c = readJson(CONTROL, null);
    if (!c || !(c.failNext > 0)) return null;
    c.failNext -= 1;
    fs.writeFileSync(CONTROL, JSON.stringify(c));
    return { status: Number(c.status) || 503 };
  }

  async function bodyText(input, init) {
    const b = init && init.body !== undefined ? init.body : null;
    if (typeof b === 'string') return b;
    if (b && (b instanceof Uint8Array)) return Buffer.from(b).toString('utf8');
    if (b instanceof URLSearchParams) return b.toString();
    if (typeof Request !== 'undefined' && input instanceof Request) { try { return await input.clone().text(); } catch { return ''; } }
    return '';
  }

  const realFetch = globalThis.fetch;
  globalThis.fetch = async function stackOutboundFetch(input, init) {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input && input.url ? input.url : String(input);
    let u;
    try { u = new URL(href); } catch { return realFetch(input, init); } // relative URLs are Next-internal
    if (LOCAL.has(u.hostname)) return realFetch(input, init);

    const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    const at = new Date().toISOString();

    if (u.hostname === 'api.resend.com' && u.pathname === '/emails' && method === 'POST') {
      const b = JSON.parse((await bodyText(input, init)) || '{}');
      const rec = { provider: 'resend', at, from: b.from, to: Array.isArray(b.to) ? b.to[0] : b.to, toAll: b.to, subject: b.subject, html: b.html, text: b.text, replyTo: b.reply_to };
      const fail = injectedFailure();
      if (fail) { append(MAIL_LOG, { ...rec, ok: false, status: fail.status, id: null }); return json(fail.status, { name: 'application_error', message: 'stack: injected provider failure', statusCode: fail.status }); }
      const id = `re_${nextSeq()}`;
      append(MAIL_LOG, { ...rec, ok: true, status: 200, id });
      return json(200, { id });
    }

    if (u.hostname === 'api.brevo.com' && u.pathname === '/v3/smtp/email' && method === 'POST') {
      const b = JSON.parse((await bodyText(input, init)) || '{}');
      const rec = { provider: 'brevo', at, from: b.sender ? `${b.sender.name ? b.sender.name + ' ' : ''}<${b.sender.email}>` : undefined, to: b.to && b.to[0] && b.to[0].email, toAll: (b.to || []).map((t) => t.email), subject: b.subject, html: b.htmlContent, text: b.textContent, replyTo: b.replyTo && b.replyTo.email };
      const fail = injectedFailure();
      if (fail) { append(MAIL_LOG, { ...rec, ok: false, status: fail.status, id: null }); return json(fail.status, { code: 'service_unavailable', message: 'stack: injected provider failure' }); }
      const id = `<${nextSeq()}@stack.test>`;
      append(MAIL_LOG, { ...rec, ok: true, status: 200, id });
      return json(200, { messageId: id });
    }

    const verify = /^\/transaction\/verify\/([^/]+)$/.exec(u.pathname);
    if (u.hostname === 'api.paystack.co' && verify && method === 'GET') {
      const ref = decodeURIComponent(verify[1]);
      const t = PAYSTACK_MAP ? readJson(PAYSTACK_MAP, {})[ref] : null;
      if (!t) return json(404, { status: false, message: 'Transaction reference not found' });
      return json(200, {
        status: true, message: 'Verification successful',
        data: { id: 1, status: t.status, reference: t.reference || ref, amount: t.amount, currency: t.currency, channel: t.channel || 'card', paid_at: t.paid_at || at, customer: { email: t.customer_email || 'customer@stack.test' } },
      });
    }

    append(BLOCKED_LOG, { at, method, url: href });
    throw new TypeError(`fetch failed (outbound-capture: external request blocked: ${method} ${u.origin}${u.pathname})`);
  };
}
