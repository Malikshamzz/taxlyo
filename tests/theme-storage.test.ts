import { describe, expect, it } from 'vitest';
import {
  APP_THEME_STORAGE_KEY,
  WEBSITE_THEME_STORAGE_KEY,
  getThemeStorageKey,
} from '@/lib/theme-storage';

describe('theme storage isolation', () => {
  it('keeps public website routes on the website theme key', () => {
    expect(getThemeStorageKey('/')).toBe(WEBSITE_THEME_STORAGE_KEY);
    expect(getThemeStorageKey('/blog/freelancer-tax-guide')).toBe(WEBSITE_THEME_STORAGE_KEY);
    expect(getThemeStorageKey('/pricing')).toBe(WEBSITE_THEME_STORAGE_KEY);
  });

  it('keeps application routes on the app theme key', () => {
    expect(getThemeStorageKey('/dashboard')).toBe(APP_THEME_STORAGE_KEY);
    expect(getThemeStorageKey('/settings/profile')).toBe(APP_THEME_STORAGE_KEY);
    expect(getThemeStorageKey('/income')).toBe(APP_THEME_STORAGE_KEY);
    expect(getThemeStorageKey('/tax-returns/new')).toBe(APP_THEME_STORAGE_KEY);
  });
});
