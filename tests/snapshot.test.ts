import { describe, expect, it, vi } from 'vitest';
import { wrap } from '../src/map/snapshot';
import { shareLink } from '../src/ui/share';

describe('immagine condivisa', () => {
  it('va a capo per parole', () => {
    expect(wrap('aaa bbb ccc', 7, (t) => t.length)).toEqual(['aaa bbb', 'ccc']);
  });

  it('con il file il link va nel testo; senza supporto ai file resta il solo link', async () => {
    const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    const share = vi.fn(async () => undefined);
    expect(await shareLink({ title: 't', url: 'u' }, { share, canShare: () => true }, () => false, file)).toBe('shared');
    expect(share).toHaveBeenLastCalledWith({ title: 't', text: 'u', files: [file] });
    await shareLink({ title: 't', url: 'u' }, { share, canShare: (d) => !d?.files }, () => false, file);
    expect(share).toHaveBeenLastCalledWith({ title: 't', url: 'u' });
  });
});
