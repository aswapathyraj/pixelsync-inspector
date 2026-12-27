import { describe, expect, it } from 'vitest';
import {
  FALLBACK_PAGE_TITLE,
  MAX_PAGE_TITLE_LENGTH,
  MAX_PATHNAME_LENGTH,
  displayHost,
  isSupportedPageUrl,
  sanitizePageTitle,
  sanitizePathname,
  toPageIdentity,
} from '@/core/domain/elements/page-identity';

describe('page identity domain', () => {
  describe('isSupportedPageUrl', () => {
    it.each([
      ['https://example.com', true],
      ['http://example.com/path?x=1', true],
      ['http://127.0.0.1:4173/fixture.html', true],
      ['chrome://extensions', false],
      ['file:///C:/secret.txt', false],
      ['about:blank', false],
      ['chrome-extension://abc/sidepanel.html', false],
      ['https://', false],
      ['not a url', false],
      ['', false],
    ])('%s → %s', (url, expected) => {
      expect(isSupportedPageUrl(url)).toBe(expected);
    });
  });

  describe('sanitizePathname', () => {
    it('keeps a rooted path unchanged', () => {
      expect(sanitizePathname('/docs/getting-started')).toBe('/docs/getting-started');
    });

    it('returns the root for empty or whitespace-only input', () => {
      expect(sanitizePathname('')).toBe('/');
      expect(sanitizePathname('   ')).toBe('/');
    });

    it('adds a leading slash, removes query/hash, and collapses duplicate slashes', () => {
      expect(sanitizePathname('docs//guide?token=secret#section')).toBe('/docs/guide');
    });

    it('strips control characters', () => {
      expect(sanitizePathname('/a\u0000b\u001fc\u007f')).toBe('/abc');
    });

    it('caps very long paths', () => {
      const longPath = `/${'a'.repeat(MAX_PATHNAME_LENGTH + 100)}`;
      const sanitized = sanitizePathname(longPath);
      expect(sanitized).toHaveLength(MAX_PATHNAME_LENGTH);
      expect(sanitized.startsWith('/')).toBe(true);
    });

    it('handles a query-only path', () => {
      expect(sanitizePathname('?x=1')).toBe('/');
    });
  });

  describe('sanitizePageTitle', () => {
    it('collapses whitespace', () => {
      expect(sanitizePageTitle('  Hello\n\t world  ')).toBe('Hello world');
    });

    it('falls back when empty', () => {
      expect(sanitizePageTitle('   ')).toBe(FALLBACK_PAGE_TITLE);
    });

    it('truncates with an ellipsis', () => {
      const longTitle = 'T'.repeat(MAX_PAGE_TITLE_LENGTH + 20);
      const sanitized = sanitizePageTitle(longTitle);
      expect(sanitized).toHaveLength(MAX_PAGE_TITLE_LENGTH);
      expect(sanitized.endsWith('…')).toBe(true);
    });

    it('keeps a title at the exact limit untouched', () => {
      const title = 'T'.repeat(MAX_PAGE_TITLE_LENGTH);
      expect(sanitizePageTitle(title)).toBe(title);
    });
  });

  describe('toPageIdentity', () => {
    it('drops query strings, hashes, and credentials', () => {
      const identity = toPageIdentity(
        'https://user:pass@example.com:8443/app//settings?token=secret#section',
        '  My   Page  ',
      );
      expect(identity).toEqual({
        url: 'https://example.com:8443/app/settings',
        origin: 'https://example.com:8443',
        pathname: '/app/settings',
        title: 'My Page',
      });
    });

    it('keeps the root pathname as a slash', () => {
      const identity = toPageIdentity('https://example.com/?secret=1#hash', 'Example');
      expect(identity).toEqual({
        url: 'https://example.com/',
        origin: 'https://example.com',
        pathname: '/',
        title: 'Example',
      });
    });

    it('returns null for unsupported pages and malformed URLs', () => {
      expect(toPageIdentity('chrome://settings', 'Settings')).toBeNull();
      expect(toPageIdentity('file:///tmp/index.html', 'File')).toBeNull();
      expect(toPageIdentity('::::', 'Broken')).toBeNull();
    });
  });

  describe('displayHost', () => {
    it('returns the host including port from an origin', () => {
      expect(displayHost('http://127.0.0.1:4173')).toBe('127.0.0.1:4173');
      expect(displayHost('https://sub.example.com')).toBe('sub.example.com');
    });

    it('extracts the host from full URLs and falls back for non-URL values', () => {
      expect(displayHost('https://example.com/path')).toBe('example.com');
      expect(displayHost('http://localhost:3000/docs')).toBe('localhost:3000');
      expect(displayHost('example.com')).toBe('example.com');
    });

    it('uses a safe label for an empty string', () => {
      expect(displayHost('')).toBe('Unknown page');
    });
  });
});
