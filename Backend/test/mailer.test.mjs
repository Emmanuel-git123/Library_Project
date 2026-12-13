import { describe, it, expect } from 'vitest';
import { require } from './helpers.mjs';

const { brevoTransport, pickTransport } = require('../src/modules/access/mailer');

// A stand-in for fetch that records the request and answers like Brevo.
function fakeFetch(status = 201, body = { messageId: '<abc@smtp-relay.mailin.fr>' }) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) };
  };
  fn.calls = calls;
  return fn;
}

describe('Brevo transport (HTTP email API, used on Render where SMTP is blocked)', () => {
  it('POSTs the message to Brevo with the API key header', async () => {
    const fetch = fakeFetch();
    const send = brevoTransport({ apiKey: 'key-123', from: 'library@example.test', fromName: 'NITT Library', fetch });

    await send({ to: 'hod@example.test', subject: 'You are invited', html: '<p>Hi</p>' });

    expect(fetch.calls).toHaveLength(1);
    const { url, init } = fetch.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.method).toBe('POST');
    expect(init.headers['api-key']).toBe('key-123');
    expect(init.headers['content-type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({
      sender: { email: 'library@example.test', name: 'NITT Library' },
      to: [{ email: 'hod@example.test' }],
      subject: 'You are invited',
      htmlContent: '<p>Hi</p>',
    });
  });

  it('throws when Brevo rejects the message, without leaking the key', async () => {
    const fetch = fakeFetch(401, { code: 'unauthorized', message: 'Key not found' });
    const send = brevoTransport({ apiKey: 'secret-key', from: 'a@example.test', fetch });

    const err = await send({ to: 'b@example.test', subject: 's', html: 'h' }).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/401/);
    expect(err.message).not.toMatch(/secret-key/);
  });
});

describe('pickTransport (chosen from config)', () => {
  it('uses Brevo when BREVO_API_KEY is set, even if Gmail is also set', () => {
    const t = pickTransport({ brevoApiKey: 'k', from: 'a@example.test', user: 'g@gmail.com', pass: 'p' });
    expect(t.name).toBe('brevo');
  });

  it('uses Gmail SMTP when only EMAIL_USER is set (local dev)', () => {
    expect(pickTransport({ user: 'g@gmail.com', pass: 'p' }).name).toBe('gmail');
  });

  it('logs instead of sending when nothing is configured', () => {
    expect(pickTransport({}).name).toBe('none');
  });
});
