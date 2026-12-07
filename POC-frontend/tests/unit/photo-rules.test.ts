import { describe, expect, it } from 'vitest';
import { PHOTO_MAX_BYTES, fileExtension, photoProblem } from 'features/profile/schemas';

const file = (name: string, type: string, size = 10) => new File([new Uint8Array(size)], name, { type });

describe('photo rules (mirror the service PhotoRules)', () => {
  it('reads the last extension, lower-cased', () => {
    expect(fileExtension('me.PNG')).toBe('.png');
    expect(fileExtension('me.png.exe')).toBe('.exe');
    expect(fileExtension('me')).toBe('');
    expect(fileExtension('.png')).toBe(''); // a dot-file has no extension
  });

  it.each([
    ['me.png', 'image/png'],
    ['me.jpg', 'image/jpeg'],
    ['me.jpeg', 'image/jpeg'],
    ['ME.WEBP', 'image/webp'],
    ['me.webp', ''], // some systems report no MIME type: the extension decides
  ])('accepts %s (%s)', (name, type) => {
    expect(photoProblem(file(name, type))).toBeNull();
  });

  it.each([
    ['me.gif', 'image/gif'],
    ['me.bmp', 'image/bmp'],
    ['me.svg', 'image/svg+xml'],
    ['me.txt', 'text/plain'],
    ['me', ''],
    ['me.png.exe', 'application/octet-stream'],
    ['me.png', 'image/gif'], // allowed name, but the browser says it is a GIF
  ])('refuses %s (%s)', (name, type) => {
    expect(photoProblem(file(name, type))).toBe('profile.photo.errors.type');
  });

  it('refuses anything over 2 MB', () => {
    expect(photoProblem(file('me.png', 'image/png', PHOTO_MAX_BYTES))).toBeNull();
    expect(photoProblem(file('me.png', 'image/png', PHOTO_MAX_BYTES + 1))).toBe('profile.photo.errors.size');
  });
});
