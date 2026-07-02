import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockParse = vi.fn().mockResolvedValue({
  subject: 'Test Subject',
  text: 'Hello body',
  html: '<p>Hello</p>',
});

vi.mock('postal-mime', () => {
  return {
    default: class MockPostalMime {
      parse = mockParse;
    },
  };
});

vi.mock('../db/queries', () => ({
  inboxExists: vi.fn(),
  createInbox: vi.fn(),
  insertMessage: vi.fn(),
}));

import { handleEmail } from '../email-handler';
import type { EmailHandlerEnv } from '../email-handler';
import { inboxExists, createInbox, insertMessage } from '../db/queries';

function createMockMessage(overrides: Partial<ForwardableEmailMessage> = {}): ForwardableEmailMessage {
  return {
    to: 'USER@Example.com',
    from: 'Sender@Other.com',
    raw: new ReadableStream(),
    rawSize: 100,
    headers: new Headers(),
    setReject: vi.fn(),
    forward: vi.fn(),
    reply: vi.fn(),
    ...overrides,
  } as unknown as ForwardableEmailMessage;
}

function createMockEnv(): EmailHandlerEnv {
  return {
    DB: {} as any,
    MAIL_DOMAIN: 'example.com',
  };
}

describe('handleEmail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lowercases to and from addresses', async () => {
    vi.mocked(inboxExists).mockResolvedValue(true);
    vi.mocked(insertMessage).mockResolvedValue(undefined);

    const msg = createMockMessage();
    await handleEmail(msg, createMockEnv());

    expect(vi.mocked(inboxExists)).toHaveBeenCalledWith(
      expect.anything(),
      'user@example.com'
    );
    expect(vi.mocked(insertMessage)).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        inbox_address: 'user@example.com',
        from_address: 'sender@other.com',
      })
    );
  });

  it('creates inbox when it does not exist', async () => {
    vi.mocked(inboxExists).mockResolvedValue(false);
    vi.mocked(createInbox).mockResolvedValue(undefined);
    vi.mocked(insertMessage).mockResolvedValue(undefined);

    await handleEmail(createMockMessage(), createMockEnv());

    expect(vi.mocked(createInbox)).toHaveBeenCalledWith(
      expect.anything(),
      'user@example.com'
    );
  });

  it('does not create inbox when it already exists', async () => {
    vi.mocked(inboxExists).mockResolvedValue(true);
    vi.mocked(insertMessage).mockResolvedValue(undefined);

    await handleEmail(createMockMessage(), createMockEnv());

    expect(vi.mocked(createInbox)).not.toHaveBeenCalled();
  });

  it('stores the message with parsed subject and body', async () => {
    vi.mocked(inboxExists).mockResolvedValue(true);
    vi.mocked(insertMessage).mockResolvedValue(undefined);

    await handleEmail(createMockMessage(), createMockEnv());

    expect(vi.mocked(insertMessage)).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        subject: 'Test Subject',
        body: 'Hello body',
      })
    );
  });

  it('uses html body when text is empty', async () => {
    mockParse.mockResolvedValueOnce({
      subject: 'HTML only',
      text: '',
      html: '<p>HTML content</p>',
    });
    vi.mocked(inboxExists).mockResolvedValue(true);
    vi.mocked(insertMessage).mockResolvedValue(undefined);

    await handleEmail(createMockMessage(), createMockEnv());

    expect(vi.mocked(insertMessage)).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        body: '<p>HTML content</p>',
      })
    );
  });

  it('uses "(no subject)" when subject is missing', async () => {
    mockParse.mockResolvedValueOnce({
      subject: '',
      text: 'body text',
      html: '',
    });
    vi.mocked(inboxExists).mockResolvedValue(true);
    vi.mocked(insertMessage).mockResolvedValue(undefined);

    await handleEmail(createMockMessage(), createMockEnv());

    expect(vi.mocked(insertMessage)).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        subject: '(no subject)',
      })
    );
  });

  it('generates a message ID with msg_ prefix', async () => {
    vi.mocked(inboxExists).mockResolvedValue(true);
    vi.mocked(insertMessage).mockResolvedValue(undefined);

    await handleEmail(createMockMessage(), createMockEnv());

    const call = vi.mocked(insertMessage).mock.calls[0];
    expect(call[1].id).toMatch(/^msg_\d+_[a-f0-9]+$/);
  });

  it('catches errors and does not throw', async () => {
    vi.mocked(inboxExists).mockRejectedValue(new Error('DB down'));

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(handleEmail(createMockMessage(), createMockEnv())).resolves.not.toThrow();
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
