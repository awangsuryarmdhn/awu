import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../api/routes', () => ({
  default: {
    fetch: vi.fn().mockResolvedValue(new Response('api ok', { status: 200 })),
  },
}));

vi.mock('../email-handler', () => ({
  handleEmail: vi.fn().mockResolvedValue(undefined),
}));

import worker from '../index';
import api from '../api/routes';
import { handleEmail } from '../email-handler';

const mockEnv = {
  DB: {} as any,
  APP_NAME: 'Test',
  MAIL_DOMAIN: 'test.com',
  WEB_HOST: 'mail.test.com',
};

const mockCtx = {
  waitUntil: vi.fn(),
  passThroughOnException: vi.fn(),
} as unknown as ExecutionContext;

describe('worker fetch handler', () => {
  beforeEach(() => vi.clearAllMocks());

  it('routes /api/* requests to the Hono API', async () => {
    const request = new Request('http://localhost/api/config');
    const res = await worker.fetch(request, mockEnv, mockCtx);
    expect(vi.mocked(api.fetch)).toHaveBeenCalled();
    const calledRequest = vi.mocked(api.fetch).mock.calls[0][0] as Request;
    // The /api prefix should be stripped
    expect(new URL(calledRequest.url).pathname).toBe('/config');
  });

  it('strips /api prefix correctly for nested paths', async () => {
    const request = new Request('http://localhost/api/inboxes/user%40test.com/messages');
    await worker.fetch(request, mockEnv, mockCtx);
    const calledRequest = vi.mocked(api.fetch).mock.calls[0][0] as Request;
    expect(new URL(calledRequest.url).pathname).toBe('/inboxes/user%40test.com/messages');
  });

  it('returns 404 for non-API paths', async () => {
    const request = new Request('http://localhost/unknown');
    const res = await worker.fetch(request, mockEnv, mockCtx);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('Not found');
  });

  it('returns 404 for root path', async () => {
    const request = new Request('http://localhost/');
    const res = await worker.fetch(request, mockEnv, mockCtx);
    expect(res.status).toBe(404);
  });
});

describe('worker email handler', () => {
  beforeEach(() => vi.clearAllMocks());

  it('delegates to handleEmail', async () => {
    const mockMessage = { to: 'a@b.com', from: 'c@d.com' } as any;
    await worker.email(mockMessage, mockEnv, mockCtx);
    expect(vi.mocked(handleEmail)).toHaveBeenCalledWith(mockMessage, mockEnv);
  });
});
