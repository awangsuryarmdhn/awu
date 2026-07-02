import { describe, it, expect, vi } from 'vitest';
import { generateUniqueAddress } from '../random-address';

describe('generateUniqueAddress', () => {
  it('returns an address with the given domain', async () => {
    const exists = vi.fn().mockResolvedValue(false);
    const address = await generateUniqueAddress(exists, 'example.com');
    expect(address).toMatch(/@example\.com$/);
  });

  it('calls exists at least once', async () => {
    const exists = vi.fn().mockResolvedValue(false);
    await generateUniqueAddress(exists, 'test.io');
    expect(exists).toHaveBeenCalled();
  });

  it('retries when exists returns true', async () => {
    const exists = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const address = await generateUniqueAddress(exists, 'test.io');
    expect(exists).toHaveBeenCalledTimes(3);
    expect(address).toMatch(/@test\.io$/);
  });

  it('generates local part from word lists with optional number suffix', async () => {
    const exists = vi.fn().mockResolvedValue(false);
    const address = await generateUniqueAddress(exists, 'mail.com');
    const localPart = address.split('@')[0];
    // Local part should be non-empty and contain only lowercase letters and digits
    expect(localPart).toMatch(/^[a-z]+[a-z0-9]*$/);
    expect(localPart.length).toBeGreaterThan(2);
  });

  it('falls back to timestamp suffix after 50 collisions', async () => {
    let callCount = 0;
    const exists = vi.fn().mockImplementation(async () => {
      callCount++;
      // First 50 calls return true (collision), then false
      return callCount <= 50;
    });
    const address = await generateUniqueAddress(exists, 'fallback.com');
    expect(address).toMatch(/@fallback\.com$/);
    expect(exists).toHaveBeenCalledTimes(51);
  });

  it('throws when even the fallback address already exists', async () => {
    // All 50 attempts + both fallback checks return true
    const exists = vi.fn().mockResolvedValue(true);
    await expect(
      generateUniqueAddress(exists, 'fail.com')
    ).rejects.toThrow('Failed to generate unique inbox address');
  });

  it('produces different addresses on successive calls', async () => {
    const exists = vi.fn().mockResolvedValue(false);
    const addresses = new Set<string>();
    for (let i = 0; i < 20; i++) {
      addresses.add(await generateUniqueAddress(exists, 'd.com'));
    }
    // With randomness, 20 calls should produce at least a few unique values
    expect(addresses.size).toBeGreaterThan(1);
  });
});
