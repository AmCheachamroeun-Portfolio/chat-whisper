import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyText } from '@/utils/clipboard';

afterEach(() => vi.unstubAllGlobals());

function fakeDocument(copyResult: boolean | Error) {
  const field = { value: '', style: { cssText: '' }, setAttribute: vi.fn(), select: vi.fn(), setSelectionRange: vi.fn(), remove: vi.fn() };
  const doc = {
    activeElement: null,
    body: { appendChild: vi.fn() },
    createElement: vi.fn(() => field),
    execCommand: vi.fn(() => { if (copyResult instanceof Error) throw copyResult; return copyResult; }),
  };
  return { doc, field };
}

describe('copying text', () => {
  it('uses the clipboard when the browser allows it', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await copyText('hello')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('falls back to a hidden field when the clipboard is missing or refuses', async () => {
    for (const nav of [{}, { clipboard: { writeText: vi.fn(async () => { throw new Error('denied'); }) } }]) {
      vi.stubGlobal('navigator', nav);
      const { doc, field } = fakeDocument(true);
      vi.stubGlobal('document', doc);
      expect(await copyText('hello')).toBe(true);
      expect(field.value).toBe('hello');
      expect(doc.execCommand).toHaveBeenCalledWith('copy');
      expect(field.remove).toHaveBeenCalled();
    }
  });

  it('reports failure instead of throwing', async () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('document', fakeDocument(new Error('blocked')).doc);
    expect(await copyText('x')).toBe(false);
    vi.stubGlobal('document', fakeDocument(false).doc);
    expect(await copyText('x')).toBe(false);
  });
});
