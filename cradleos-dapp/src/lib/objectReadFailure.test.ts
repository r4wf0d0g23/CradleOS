import { afterEach, expect, it, vi } from 'vitest';
import { rpcGetObject, rpcMultiGetObjects } from '../lib';
import { storageObjects } from './storageRead';
vi.mock('./storageRead', async importOriginal => ({ ...await importOriginal<object>(), storageObjects: vi.fn() }));
afterEach(() => vi.resetAllMocks());
it('propagates unavailable rather than reporting deleted or empty', async () => {
  vi.mocked(storageObjects).mockRejectedValue(Error('Object unavailable'));
  await expect(rpcGetObject('0x1')).rejects.toThrow(/unavailable/);
  await expect(rpcMultiGetObjects(['0x1'])).rejects.toThrow(/unavailable/);
});
it('preserves only validated explicit absence as deleted', async () => {
  vi.mocked(storageObjects).mockResolvedValue([null]);
  expect(await rpcGetObject('0x1')).toEqual({ _deleted: true });
});
