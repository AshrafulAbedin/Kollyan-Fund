import { describe, expect, it } from 'vitest';
import {
  evaluateSocialCandidate,
  MAX_FEED_CAPTION,
  normalizeHandle,
  socialProfileUrl,
  truncateCaption,
  validateFeedPost,
} from './feed';

describe('feed & catch-up rules', () => {
  it('enforces picture-only posts and 180-character caption limits', () => {
    expect(MAX_FEED_CAPTION).toBe(180);
    expect(() =>
      validateFeedPost({ caption: 'Hello family', hasImage: false, source: 'direct', hasPerson: true })
    ).toThrow('FEED_IMAGE_REQUIRED');
    expect(() =>
      validateFeedPost({ caption: '   ', hasImage: true, source: 'direct', hasPerson: true })
    ).toThrow('FEED_CAPTION_EMPTY');
    expect(() =>
      validateFeedPost({ caption: 'a'.repeat(181), hasImage: true, source: 'direct', hasPerson: true })
    ).toThrow('FEED_CAPTION_LIMIT');
    expect(() =>
      validateFeedPost({ caption: 'Friday tea together!', hasImage: true, source: 'direct', hasPerson: true })
    ).not.toThrow();
  });

  it('requires explicit permission and person presence for social auto-reposts', () => {
    expect(() =>
      validateFeedPost({
        caption: 'From Instagram',
        hasImage: true,
        source: 'instagram',
        hasPerson: true,
        repostPermission: false,
      })
    ).toThrow('FEED_PERMISSION_REQUIRED');

    expect(() =>
      validateFeedPost({
        caption: 'Landscape only',
        hasImage: true,
        source: 'facebook',
        hasPerson: false,
        repostPermission: true,
      })
    ).toThrow('FEED_PERSON_REQUIRED');

    expect(() =>
      validateFeedPost({
        caption: 'Portrait with family',
        hasImage: true,
        source: 'x',
        hasPerson: true,
        repostPermission: true,
      })
    ).not.toThrow();
  });

  it('filters candidate social posts so only permitted portrait pictures are reposted', () => {
    const profile = {
      facebook: 'abdul.karim',
      instagram: 'karim.moments',
      x: 'akarim_bd',
      repost_permission: true,
      person_only_filter: true,
    };

    const portraitPost = evaluateSocialCandidate(
      {
        id: '1',
        platform: 'instagram',
        caption: 'With my brother after Jummah',
        media_type: 'image',
        has_person: true,
        image_url: 'data:image/svg+xml;utf8,<svg/>',
        posted_at: '2026-11-07T10:00:00Z',
      },
      profile
    );
    expect(portraitPost.eligible).toBe(true);

    const textOnlyPost = evaluateSocialCandidate(
      {
        id: '2',
        platform: 'x',
        caption: 'Just a text post on X',
        media_type: 'text',
        has_person: false,
        image_url: '',
        posted_at: '2026-11-07T10:00:00Z',
      },
      profile
    );
    expect(textOnlyPost).toEqual({
      eligible: false,
      reason: 'NOT_IMAGE',
      truncatedCaption: 'Just a text post on X',
    });

    const nonPersonImage = evaluateSocialCandidate(
      {
        id: '3',
        platform: 'facebook',
        caption: 'Sunset picture without people',
        media_type: 'image',
        has_person: false,
        image_url: 'https://example.com/sunset.jpg',
        posted_at: '2026-11-07T10:00:00Z',
      },
      profile
    );
    expect(nonPersonImage.eligible).toBe(false);
    expect(nonPersonImage.reason).toBe('NO_PERSON_DETECTED');

    const noPermission = evaluateSocialCandidate(
      {
        id: '4',
        platform: 'instagram',
        caption: 'Portrait photo',
        media_type: 'image',
        has_person: true,
        image_url: 'https://example.com/me.jpg',
        posted_at: '2026-11-07T10:00:00Z',
      },
      { ...profile, repost_permission: false }
    );
    expect(noPermission.eligible).toBe(false);
    expect(noPermission.reason).toBe('NO_PERMISSION');
  });

  it('normalizes FB, Instagram, and X handles and truncates long captions safely', () => {
    expect(normalizeHandle('https://www.instagram.com/karim.moments/?hl=en')).toBe('karim.moments');
    expect(normalizeHandle('@akarim_bd')).toBe('akarim_bd');
    expect(socialProfileUrl('facebook', 'abdul.karim')).toBe('https://www.facebook.com/abdul.karim');
    expect(socialProfileUrl('instagram', '@karim.moments')).toBe('https://www.instagram.com/karim.moments');
    expect(socialProfileUrl('x', 'https://twitter.com/akarim_bd')).toBe('https://x.com/akarim_bd');
    expect(truncateCaption('x'.repeat(220)).length).toBeLessThanOrEqual(MAX_FEED_CAPTION);
  });
});

