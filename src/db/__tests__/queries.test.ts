import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getInbox,
  createInbox,
  inboxExists,
  getSessionInboxes,
  getMessages,
  insertMessage,
  ensureSession,
  sessionExists,
  linkInboxToSession,
  unlinkInboxFromSession,
  isInboxInSession,
} from '../queries';
import type { D1Database } from '@cloudflare/workers-types';

function createMockDb(overrides: Record<string, unknown> = {}): D1Database {
  const stmt = {
    bind: vi.fn().mockReturnThis(),
    first: vi.fn().mockResolvedValue(null),
    run: vi.fn().mockResolvedValue({ success: true }),
    all: vi.fn().mockResolvedValue({ results: [] }),
    ...overrides,
  };
  return {
    prepare: vi.fn().mockReturnValue(stmt),
    _stmt: stmt,
  } as unknown as D1Database & { _stmt: typeof stmt };
}

describe('queries – inboxes', () => {
  it('getInbox prepares correct SQL and binds address', async () => {
    const db = createMockDb();
    await getInbox(db, 'user@test.com');
    expect(db.prepare).toHaveBeenCalledWith('SELECT * FROM inboxes WHERE address = ?');
    expect((db as any)._stmt.bind).toHaveBeenCalledWith('user@test.com');
    expect((db as any)._stmt.first).toHaveBeenCalled();
  });

  it('getInbox returns the row from first()', async () => {
    const row = { address: 'a@b.com', created_at: '2024-01-01' };
    const db = createMockDb({ first: vi.fn().mockResolvedValue(row) });
    const result = await getInbox(db, 'a@b.com');
    expect(result).toEqual(row);
  });

  it('createInbox uses INSERT OR IGNORE', async () => {
    const db = createMockDb();
    await createInbox(db, 'new@test.com');
    expect(db.prepare).toHaveBeenCalledWith(
      'INSERT OR IGNORE INTO inboxes (address) VALUES (?)'
    );
    expect((db as any)._stmt.bind).toHaveBeenCalledWith('new@test.com');
    expect((db as any)._stmt.run).toHaveBeenCalled();
  });

  it('inboxExists returns true when row found', async () => {
    const db = createMockDb({ first: vi.fn().mockResolvedValue({ 1: 1 }) });
    expect(await inboxExists(db, 'x@y.com')).toBe(true);
  });

  it('inboxExists returns false when row is null', async () => {
    const db = createMockDb({ first: vi.fn().mockResolvedValue(null) });
    expect(await inboxExists(db, 'x@y.com')).toBe(false);
  });

  it('getSessionInboxes queries join and returns results', async () => {
    const rows = [{ address: 'a@b.com', created_at: '2024-01-01' }];
    const db = createMockDb({ all: vi.fn().mockResolvedValue({ results: rows }) });
    const result = await getSessionInboxes(db, 'sess-1');
    expect(result).toEqual(rows);
    expect((db as any)._stmt.bind).toHaveBeenCalledWith('sess-1');
  });
});

describe('queries – messages', () => {
  it('getMessages returns messages ordered by received_at DESC', async () => {
    const msgs = [
      { id: 'm1', inbox_address: 'a@b.com', from_address: 'c@d.com', subject: 'hi', body: 'hello', received_at: '2024-01-02' },
    ];
    const db = createMockDb({ all: vi.fn().mockResolvedValue({ results: msgs }) });
    const result = await getMessages(db, 'a@b.com');
    expect(result).toEqual(msgs);
    expect(db.prepare).toHaveBeenCalledWith(
      'SELECT * FROM messages WHERE inbox_address = ? ORDER BY received_at DESC'
    );
  });

  it('insertMessage binds all fields and runs', async () => {
    const db = createMockDb();
    await insertMessage(db, {
      id: 'msg_1',
      inbox_address: 'a@b.com',
      from_address: 'c@d.com',
      subject: 'Test',
      body: 'Body',
    });
    expect((db as any)._stmt.bind).toHaveBeenCalledWith(
      'msg_1', 'a@b.com', 'c@d.com', 'Test', 'Body'
    );
    expect((db as any)._stmt.run).toHaveBeenCalled();
  });
});

describe('queries – sessions', () => {
  it('ensureSession uses INSERT OR IGNORE', async () => {
    const db = createMockDb();
    await ensureSession(db, 'sess-abc');
    expect(db.prepare).toHaveBeenCalledWith('INSERT OR IGNORE INTO sessions (id) VALUES (?)');
    expect((db as any)._stmt.bind).toHaveBeenCalledWith('sess-abc');
  });

  it('sessionExists returns true when row found', async () => {
    const db = createMockDb({ first: vi.fn().mockResolvedValue({ 1: 1 }) });
    expect(await sessionExists(db, 'sess-1')).toBe(true);
  });

  it('sessionExists returns false when row is null', async () => {
    const db = createMockDb({ first: vi.fn().mockResolvedValue(null) });
    expect(await sessionExists(db, 'sess-1')).toBe(false);
  });
});

describe('queries – session-inbox links', () => {
  it('linkInboxToSession inserts with correct values', async () => {
    const db = createMockDb();
    await linkInboxToSession(db, 'sess-1', 'user@test.com');
    expect(db.prepare).toHaveBeenCalledWith(
      'INSERT OR IGNORE INTO session_inboxes (session_id, inbox_address) VALUES (?, ?)'
    );
    expect((db as any)._stmt.bind).toHaveBeenCalledWith('sess-1', 'user@test.com');
  });

  it('unlinkInboxFromSession deletes the link', async () => {
    const db = createMockDb();
    await unlinkInboxFromSession(db, 'sess-1', 'user@test.com');
    expect(db.prepare).toHaveBeenCalledWith(
      'DELETE FROM session_inboxes WHERE session_id = ? AND inbox_address = ?'
    );
    expect((db as any)._stmt.bind).toHaveBeenCalledWith('sess-1', 'user@test.com');
  });

  it('isInboxInSession returns true when row found', async () => {
    const db = createMockDb({ first: vi.fn().mockResolvedValue({ 1: 1 }) });
    expect(await isInboxInSession(db, 'sess-1', 'a@b.com')).toBe(true);
  });

  it('isInboxInSession returns false when row is null', async () => {
    const db = createMockDb({ first: vi.fn().mockResolvedValue(null) });
    expect(await isInboxInSession(db, 'sess-1', 'a@b.com')).toBe(false);
  });
});
