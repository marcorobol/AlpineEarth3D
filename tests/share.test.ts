import { describe, expect, it, vi } from 'vitest';
import { shareLink } from '../src/ui/share';

const data = { title: 'Sella · Alpine Earth 3D', url: 'https://example.org/#13/46.5/11.8/0/60' };

describe('share the current view', () => {
  it('uses the system share sheet when available', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    expect(await shareLink(data, { share, canShare: () => true })).toBe('shared');
    expect(share).toHaveBeenCalledWith(data);
  });

  it('closing the share sheet is not an error and copies nothing', async () => {
    const writeText = vi.fn();
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }));
    expect(await shareLink(data, { share, canShare: () => true, clipboard: { writeText } })).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('without a share sheet (desktop Chrome, Firefox) copies the link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await shareLink(data, { share: undefined as never, canShare: undefined as never, clipboard: { writeText } })).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(data.url);
  });

  it('clipboard permission denied: falls back to the legacy copy command', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    const legacy = vi.fn().mockReturnValue(true);
    expect(await shareLink(data, { share: undefined as never, canShare: undefined as never, clipboard: { writeText } }, legacy)).toBe('copied');
    expect(legacy).toHaveBeenCalledWith(data.url);
  });

  it('reports failure when nothing works', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    expect(await shareLink(data, { share: undefined as never, canShare: undefined as never, clipboard: { writeText } }, () => false)).toBe('failed');
  });
});
