import { describe, expect, it } from 'vitest';
import { initials } from 'features/profile/UserAvatar';

describe('initials', () => {
  it('uses the first letters of the first and last name', () => {
    expect(initials({ displayName: 'Custom Nickname', firstName: 'mona', lastName: 'Member' })).toBe('MM');
  });

  it('falls back to the display name when names are missing', () => {
    expect(initials({ displayName: 'Paul Manager' })).toBe('PM');
    expect(initials({ displayName: 'Ada', firstName: '', lastName: '' })).toBe('A');
  });
});
