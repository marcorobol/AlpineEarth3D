import { describe, expect, it } from 'vitest';
import { APK_URL, apkFrom } from '../src/config/appLinks';

describe('APK dell’ultima release', () => {
  it('sceglie il file con la versione nel nome, o quello fisso', () => {
    const assets = [{ name: 'alpine-earth-3d.apk', browser_download_url: 'https://x/a.apk' }, { name: 'alpine-earth-3d-0.25.0.apk', browser_download_url: 'https://x/a-0.25.0.apk' }];
    expect(apkFrom({ tag_name: 'v0.25.0', assets })).toEqual({ version: '0.25.0', url: 'https://x/a-0.25.0.apk' });
    expect(apkFrom({ tag_name: 'v0.26.0', assets })).toEqual({ version: '0.26.0', url: APK_URL });
    expect(apkFrom({})).toBeNull();
  });
});
