import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../db/queries', () => ({
  getInbox: vi.fn(),
  createInbox: vi.fn(),
  inboxExists: vi.fn(),
  getSessionInboxes: vi.fn(),
  getMessages: vi.fn(),
  ensureSession: vi.fn(),
  linkInboxToSession: vi.fn(),
  unlinkInboxFromSession: vi.fn(),
  isInboxInSession: vi.fn(),
}));

vi.mock('../../utils/random-address', () => ({
  generateUniqueAddress: vi.fn().mockResolvedValue('random42@example.com'),
}));

import api from '../routes';
import type { ApiEnv } from '../routes';
import {
  getInbox,
  createInbox,
  inboxExists,
  getSessionInboxes,
  getMessages,
  ensureSession,
  linkInboxToSession,
  unlinkInboxFromSession,
  isInboxInSession,
} from '../../db/queries';
import { generateUniqueAddress } from '../../utils/random-address';

const mockEnv: ApiEnv = {
  DB: {} as any,
  APP_NAME: 'TestApp',
  MAIL_DOMAIN: 'example.com',
  WEB_HOST: 'mail.example.com',
};

function req(path: string, opts: RequestInit & { headers?: Record<string, string> } = {}): Request {
  const headers = new Headers(opts.headers || {});
  return new Request(`http://localhost${path}`, { ...opts, headers });
}

describe('GET /config', () => {
  it('returns app config', async () => {
    const res = await api.fetch(req('/config'), mockEnv);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      appName: 'TestApp',
      mailDomain: 'example.com',
      mailDomains: ['example.com'],
      webHost: 'mail.example.com',
    });
  });

  it('supports multiple domains in MAIL_DOMAIN', async () => {
    const env = { ...mockEnv, MAIL_DOMAIN: 'a.com, b.com' };
    const res = await api.fetch(req('/config'), env);
    const json = await res.json();
    expect(json.mailDomains).toEqual(['a.com', 'b.com']);
    expect(json.mailDomain).toBe('a.com');
  });
});

describe('GET /session', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates a new session when no x-session-id header', async () => {
    vi.mocked(ensureSession).mockResolvedValue(undefined);
    const res = await api.fetch(req('/session'), mockEnv);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.sessionId).toBeTruthy();
    expect(vi.mocked(ensureSession)).toHaveBeenCalled();
  });

  it('reuses session when x-session-id is provided', async () => {
    vi.mocked(ensureSession).mockResolvedValue(undefined);
    const res = await api.fetch(
      req('/session', { headers: { 'x-session-id': 'my-session' } }),
      mockEnv
    );
    const json = await res.json();
    expect(json.sessionId).toBe('my-session');
  });
});

describe('GET /inboxes', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 400 when no session id', async () => {
    const res = await api.fetch(req('/inboxes'), mockEnv);
    expect(res.status).toBe(400);
  });

  it('returns inboxes for session', async () => {
    const inboxes = [{ address: 'a@example.com', created_at: '2024-01-01' }];
    vi.mocked(getSessionInboxes).mockResolvedValue(inboxes);
    const res = await api.fetch(
      req('/inboxes', { headers: { 'x-session-id': 'sess-1' } }),
      mockEnv
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(inboxes);
  });
});

describe('POST /inboxes', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 400 when no session id', async () => {
    const res = await api.fetch(
      req('/inboxes', { method: 'POST', body: '{}' }),
      mockEnv
    );
    expect(res.status).toBe(400);
  });

  it('creates inbox with random address when no localPart', async () => {
    vi.mocked(createInbox).mockResolvedValue(undefined);
    vi.mocked(linkInboxToSession).mockResolvedValue(undefined);
    vi.mocked(getInbox).mockResolvedValue({ address: 'random42@example.com', created_at: '2024-01-01' });

    const res = await api.fetch(
      req('/inboxes', {
        method: 'POST',
        headers: { 'x-session-id': 'sess-1', 'content-type': 'application/json' },
        body: '{}',
      }),
      mockEnv
    );
    expect(res.status).toBe(201);
    expect(vi.mocked(generateUniqueAddress)).toHaveBeenCalled();
  });

  it('creates inbox with specific localPart', async () => {
    vi.mocked(createInbox).mockResolvedValue(undefined);
    vi.mocked(linkInboxToSession).mockResolvedValue(undefined);
    vi.mocked(getInbox).mockResolvedValue({ address: 'myname@example.com', created_at: '2024-01-01' });

    const res = await api.fetch(
      req('/inboxes', {
        method: 'POST',
        headers: { 'x-session-id': 'sess-1', 'content-type': 'application/json' },
        body: JSON.stringify({ localPart: 'MyName' }),
      }),
      mockEnv
    );
    expect(res.status).toBe(201);
    expect(vi.mocked(createInbox)).toHaveBeenCalledWith(expect.anything(), 'myname@example.com');
  });

  it('rejects invalid domain', async () => {
    const res = await api.fetch(
      req('/inboxes', {
        method: 'POST',
        headers: { 'x-session-id': 'sess-1', 'content-type': 'application/json' },
        body: JSON.stringify({ domain: 'evil.com' }),
      }),
      mockEnv
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('Invalid domain');
  });

  it('uses requested domain when valid', async () => {
    const env = { ...mockEnv, MAIL_DOMAIN: 'a.com,b.com' };
    vi.mocked(createInbox).mockResolvedValue(undefined);
    vi.mocked(linkInboxToSession).mockResolvedValue(undefined);
    vi.mocked(getInbox).mockResolvedValue({ address: 'test@b.com', created_at: '2024-01-01' });

    const res = await api.fetch(
      req('/inboxes', {
        method: 'POST',
        headers: { 'x-session-id': 'sess-1', 'content-type': 'application/json' },
        body: JSON.stringify({ localPart: 'test', domain: 'b.com' }),
      }),
      env
    );
    expect(res.status).toBe(201);
    expect(vi.mocked(createInbox)).toHaveBeenCalledWith(expect.anything(), 'test@b.com');
  });
});

describe('DELETE /inboxes/:address', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 400 when no session id', async () => {
    const res = await api.fetch(
      req('/inboxes/user%40test.com', { method: 'DELETE' }),
      mockEnv
    );
    expect(res.status).toBe(400);
  });

  it('unlinks inbox from session', async () => {
    vi.mocked(unlinkInboxFromSession).mockResolvedValue(undefined);
    const res = await api.fetch(
      req('/inboxes/user%40test.com', {
        method: 'DELETE',
        headers: { 'x-session-id': 'sess-1' },
      }),
      mockEnv
    );
    expect(res.status).toBe(200);
    expect(vi.mocked(unlinkInboxFromSession)).toHaveBeenCalledWith(
      expect.anything(),
      'sess-1',
      'user@test.com'
    );
  });
});

describe('GET /inboxes/:address/messages', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 400 when no session id', async () => {
    const res = await api.fetch(
      req('/inboxes/user%40test.com/messages'),
      mockEnv
    );
    expect(res.status).toBe(400);
  });

  it('returns 403 when inbox not in session', async () => {
    vi.mocked(isInboxInSession).mockResolvedValue(false);
    const res = await api.fetch(
      req('/inboxes/user%40test.com/messages', {
        headers: { 'x-session-id': 'sess-1' },
      }),
      mockEnv
    );
    expect(res.status).toBe(403);
  });

  it('returns messages when inbox is in session', async () => {
    vi.mocked(isInboxInSession).mockResolvedValue(true);
    const msgs = [{ id: 'm1', inbox_address: 'user@test.com', from_address: 'a@b.com', subject: 'hi', body: 'yo', received_at: '2024-01-01' }];
    vi.mocked(getMessages).mockResolvedValue(msgs);

    const res = await api.fetch(
      req('/inboxes/user%40test.com/messages', {
        headers: { 'x-session-id': 'sess-1' },
      }),
      mockEnv
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(msgs);
  });
});
