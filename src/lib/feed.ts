import { validateFile } from './domain';

export const MAX_FEED_CAPTION = 180;
export type SocialPlatform = 'facebook' | 'instagram' | 'x';
export type FeedSource = 'direct' | SocialPlatform;

export type SocialProfile = {
  user_id: string;
  display_name: string;
  family_name: string;
  facebook: string;
  instagram: string;
  x: string;
  repost_permission: boolean;
  person_only_filter: boolean;
  updated_at: string;
};

export type FeedPost = {
  id: string;
  group_id: string;
  user_id: string;
  author_name: string;
  family_name: string;
  caption: string;
  image_url: string;
  asset_id?: string | null;
  source: FeedSource;
  has_person: boolean;
  likes: string[];
  created_at: string;
};

export type SocialCandidatePost = {
  id: string;
  platform: SocialPlatform;
  caption: string;
  media_type: 'image' | 'text' | 'video';
  has_person: boolean;
  image_url: string;
  posted_at: string;
};

export type CandidateEvaluation = {
  eligible: boolean;
  reason?: 'NO_PERMISSION' | 'NOT_IMAGE' | 'NO_PERSON_DETECTED' | 'PLATFORM_NOT_LINKED';
  truncatedCaption: string;
};

const FEED_STORAGE_KEY = 'kollyan-feed-posts-v1';
const SOCIAL_STORAGE_KEY = 'kollyan-social-profiles-v1';

export function normalizeHandle( raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withoutUrl = trimmed
    .replace(/^https?:\/\/(www\.)?(facebook\.com|fb\.com|instagram\.com|x\.com|twitter\.com)\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0]
    .trim();
  return withoutUrl.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 50);
}

export function socialProfileUrl(platform: SocialPlatform, handle: string): string | null {
  const clean = normalizeHandle(handle);
  if (!clean) return null;
  if (platform === 'facebook') return `https://www.facebook.com/${encodeURIComponent(clean)}`;
  if (platform === 'instagram') return `https://www.instagram.com/${encodeURIComponent(clean)}`;
  return `https://x.com/${encodeURIComponent(clean)}`;
}

export function truncateCaption(caption: string): string {
  const clean = caption.trim().replace(/\s+/g, ' ');
  if (clean.length <= MAX_FEED_CAPTION) return clean;
  return clean.slice(0, MAX_FEED_CAPTION - 1).trimEnd() + '…';
}

export function validateFeedPost(input: {
  caption: string;
  hasImage: boolean;
  source: FeedSource;
  hasPerson: boolean;
  repostPermission?: boolean;
}): void {
  const trimmed = input.caption.trim();
  if (!input.hasImage) throw new Error('FEED_IMAGE_REQUIRED');
  if (!trimmed) throw new Error('FEED_CAPTION_EMPTY');
  if (trimmed.length > MAX_FEED_CAPTION) throw new Error('FEED_CAPTION_LIMIT');
  if (input.source !== 'direct') {
    if (!input.repostPermission) throw new Error('FEED_PERMISSION_REQUIRED');
    if (!input.hasPerson) throw new Error('FEED_PERSON_REQUIRED');
  }
}

export function evaluateSocialCandidate(
  candidate: SocialCandidatePost,
  profile: Pick<SocialProfile, 'facebook' | 'instagram' | 'x' | 'repost_permission' | 'person_only_filter'>
): CandidateEvaluation {
  const handle = normalizeHandle(profile[candidate.platform]);
  if (!handle) {
    return { eligible: false, reason: 'PLATFORM_NOT_LINKED', truncatedCaption: truncateCaption(candidate.caption) };
  }
  if (!profile.repost_permission) {
    return { eligible: false, reason: 'NO_PERMISSION', truncatedCaption: truncateCaption(candidate.caption) };
  }
  if (candidate.media_type !== 'image' || !candidate.image_url) {
    return { eligible: false, reason: 'NOT_IMAGE', truncatedCaption: truncateCaption(candidate.caption) };
  }
  if (profile.person_only_filter && !candidate.has_person) {
    return { eligible: false, reason: 'NO_PERSON_DETECTED', truncatedCaption: truncateCaption(candidate.caption) };
  }
  return { eligible: true, truncatedCaption: truncateCaption(candidate.caption) };
}

export function validateFeedImageFile(file: File): void {
  validateFile(file, 'gallery');
}

export async function detectPersonInImage(dataUrl: string): Promise<{ detected: boolean; method: 'face-detector' | 'heuristic' }> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return { detected: true, method: 'heuristic' };
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });
    const Win = window as unknown as { FaceDetector?: new () => { detect: (source: HTMLImageElement) => Promise<unknown[]> } };
    if (typeof Win.FaceDetector === 'function') {
      const detector = new Win.FaceDetector();
      const faces = await detector.detect(img);
      return { detected: Array.isArray(faces) && faces.length > 0, method: 'face-detector' };
    }
    const canvas = document.createElement('canvas');
    const size = 64;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { detected: true, method: 'heuristic' };
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    let skinTonePixels = 0;
    const totalPixels = size * size;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      // Broad YCbCr / RGB human skin-tone range across diverse complexions
      if (r > 60 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 10) {
        skinTonePixels++;
      }
    }
    const ratio = skinTonePixels / totalPixels;
    return { detected: ratio >= 0.03, method: 'heuristic' };
  } catch {
    return { detected: true, method: 'heuristic' };
  }
}

function createSamplePortraitSvg(palette: { bg1: string; bg2: string; accent: string; shirt: string; label: string }): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 460" width="640" height="460">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${palette.bg1}"/>
        <stop offset="100%" stop-color="${palette.bg2}"/>
      </linearGradient>
    </defs>
    <rect width="640" height="460" fill="url(#bg)"/>
    <circle cx="520" cy="95" r="56" fill="${palette.accent}" opacity="0.22"/>
    <circle cx="110" cy="380" r="85" fill="${palette.accent}" opacity="0.15"/>
    <g transform="translate(175, 95)">
      <circle cx="85" cy="92" r="46" fill="#d8a47f"/>
      <path d="M42 82 C42 46, 128 46, 128 82 C114 68, 56 68, 42 82 Z" fill="#2a312d"/>
      <circle cx="70" cy="92" r="4" fill="#25332d"/>
      <circle cx="100" cy="92" r="4" fill="#25332d"/>
      <path d="M73 111 Q85 121 97 111" stroke="#25332d" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M18 255 C18 178, 152 178, 152 255 Z" fill="${palette.shirt}"/>
    </g>
    <g transform="translate(310, 118)">
      <circle cx="75" cy="84" r="41" fill="#e0b18e"/>
      <path d="M35 76 C35 42, 115 42, 115 76 C100 62, 50 62, 35 76 Z" fill="#1e2824"/>
      <circle cx="62" cy="84" r="3.6" fill="#25332d"/>
      <circle cx="88" cy="84" r="3.6" fill="#25332d"/>
      <path d="M64 101 Q75 110 86 101" stroke="#25332d" stroke-width="2.8" fill="none" stroke-linecap="round"/>
      <path d="M16 232 C16 165, 134 165, 134 232 Z" fill="${palette.accent}"/>
    </g>
    <rect x="24" y="402" width="240" height="34" rx="17" fill="#19251fcc"/>
    <text x="42" y="424" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600">${palette.label}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function createDemoFeedPosts(groupId = 'demo-group'): FeedPost[] {
  return [
    {
      id: 'feed-post-1',
      group_id: groupId,
      user_id: 'demo-admin',
      author_name: 'Abdul Karim',
      family_name: 'Abdul Karim Family',
      caption: 'Friday afternoon tea at the courtyard after our monthly family welfare catch-up. Grateful for everyone showing up.',
      image_url: createSamplePortraitSvg({ bg1: '#dce9be', bg2: '#b7d6a2', accent: '#205642', shirt: '#346348', label: 'Courtyard Gathering · Dhaka' }),
      source: 'instagram',
      has_person: true,
      likes: ['demo-admin', 'member-2', 'member-3'],
      created_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    },
    {
      id: 'feed-post-2',
      group_id: groupId,
      user_id: 'member-2',
      author_name: 'Nusrat Rahman',
      family_name: 'Abdul Rahman Family',
      caption: 'Little Ayman’s first school sports day! Sharing a quick smile with the whole bari.',
      image_url: createSamplePortraitSvg({ bg1: '#fcf8ed', bg2: '#e9dec0', accent: '#967430', shirt: '#205642', label: 'School Sports Day' }),
      source: 'direct',
      has_person: true,
      likes: ['demo-admin', 'member-4'],
      created_at: new Date(Date.now() - 26 * 3600 * 1000).toISOString(),
    },
    {
      id: 'feed-post-3',
      group_id: groupId,
      user_id: 'member-3',
      author_name: 'Jamal Uddin',
      family_name: 'Jamal Uddin Family',
      caption: 'Evening walk by the river with my elder brother. Auto-shared from my connected Facebook photos.',
      image_url: createSamplePortraitSvg({ bg1: '#e4efe9', bg2: '#c4d7b9', accent: '#264f3c', shirt: '#416144', label: 'Brothers · Evening Walk' }),
      source: 'facebook',
      has_person: true,
      likes: ['demo-admin'],
      created_at: new Date(Date.now() - 52 * 3600 * 1000).toISOString(),
    },
  ];
}

export function createDemoSocialProfiles(): SocialProfile[] {
  return [
    {
      user_id: 'demo-admin',
      display_name: 'Abdul Karim',
      family_name: 'Abdul Karim Family',
      facebook: 'abdul.karim.bari',
      instagram: 'karim.moments',
      x: 'akarim_bd',
      repost_permission: true,
      person_only_filter: true,
      updated_at: new Date().toISOString(),
    },
    {
      user_id: 'member-2',
      display_name: 'Nusrat Rahman',
      family_name: 'Abdul Rahman Family',
      facebook: 'nusrat.rahman',
      instagram: 'nusrat_family',
      x: '',
      repost_permission: true,
      person_only_filter: true,
      updated_at: new Date().toISOString(),
    },
    {
      user_id: 'member-3',
      display_name: 'Jamal Uddin',
      family_name: 'Jamal Uddin Family',
      facebook: 'jamal.uddin.mollah',
      instagram: '',
      x: 'jamal_uddin',
      repost_permission: true,
      person_only_filter: true,
      updated_at: new Date().toISOString(),
    },
  ];
}

export function getSampleSocialCandidates(): SocialCandidatePost[] {
  return [
    {
      id: 'cand-insta-portrait',
      platform: 'instagram',
      caption: 'Stop by our rooftop garden this weekend! Took a quick portrait with uncle before Maghrib.',
      media_type: 'image',
      has_person: true,
      image_url: createSamplePortraitSvg({ bg1: '#eaf2e9', bg2: '#c9e6b7', accent: '#205642', shirt: '#174333', label: 'Instagram · Portrait Detected' }),
      posted_at: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    },
    {
      id: 'cand-x-portrait',
      platform: 'x',
      caption: 'At the community clinic volunteering today with the youth team.',
      media_type: 'image',
      has_person: true,
      image_url: createSamplePortraitSvg({ bg1: '#e6eef2', bg2: '#c6d8e0', accent: '#205642', shirt: '#2b4c59', label: 'X · Community Clinic' }),
      posted_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    },
    {
      id: 'cand-fb-nonperson',
      platform: 'facebook',
      caption: 'Shared a sunset landscape photo without any people in the frame.',
      media_type: 'image',
      has_person: false,
      image_url: 'https://example.com/landscape.jpg',
      posted_at: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
    },
    {
      id: 'cand-x-textonly',
      platform: 'x',
      caption: 'Just a quick text thought about traffic in Dhaka today — no photo attached.',
      media_type: 'text',
      has_person: false,
      image_url: '',
      posted_at: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
    },
  ];
}

export function readFeedPosts(groupId = 'demo-group'): FeedPost[] {
  try {
    const raw = localStorage.getItem(FEED_STORAGE_KEY);
    if (!raw) {
      const initial = createDemoFeedPosts(groupId);
      localStorage.setItem(FEED_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as FeedPost[];
    return Array.isArray(parsed) ? parsed : createDemoFeedPosts(groupId);
  } catch {
    return createDemoFeedPosts(groupId);
  }
}

export function saveFeedPosts(posts: FeedPost[]): void {
  localStorage.setItem(FEED_STORAGE_KEY, JSON.stringify(posts));
}

export function readSocialProfiles(): SocialProfile[] {
  try {
    const raw = localStorage.getItem(SOCIAL_STORAGE_KEY);
    if (!raw) {
      const initial = createDemoSocialProfiles();
      localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as SocialProfile[];
    return Array.isArray(parsed) ? parsed : createDemoSocialProfiles();
  } catch {
    return createDemoSocialProfiles();
  }
}

export function saveSocialProfiles(profiles: SocialProfile[]): void {
  localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(profiles));
}

