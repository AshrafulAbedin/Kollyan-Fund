import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Grid2x2,
  Heart,
  ImagePlus,
  LayoutList,
  Link2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useStore } from '../lib/store';
import { dateLabel } from '../lib/domain';
import type { Asset } from '../lib/domain';
import {
  detectPersonInImage,
  evaluateSocialCandidate,
  getSampleSocialCandidates,
  MAX_FEED_CAPTION,
  normalizeHandle,
  readFeedPosts,
  readSocialProfiles,
  saveFeedPosts,
  saveSocialProfiles,
  socialProfileUrl,
  validateFeedImageFile,
  validateFeedPost,
} from '../lib/feed';
import type { FeedPost, FeedSource, SocialCandidatePost, SocialPlatform, SocialProfile } from '../lib/feed';
import { Button, Empty, ErrorMessage, Field, Modal } from '../components/ui';
import { Confirm } from '../components/forms';
import { PageHeading } from './FundPages';

const platformLabels: Record<SocialPlatform, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  x: 'X (Twitter)',
};

const sourceBadges: Record<FeedSource, [string, string]> = {
  direct: ['Direct photo', 'সরাসরি ছবি'],
  instagram: ['Reposted from Instagram', 'Instagram থেকে রিপোস্ট'],
  facebook: ['Reposted from Facebook', 'Facebook থেকে রিপোস্ট'],
  x: ['Reposted from X', 'X থেকে রিপোস্ট'],
};

export function Feed() {
  const { t, language, group, data, user, userId, demo, isAdmin } = useStore();
  const activeGroupId = group?.id || 'demo-group';
  const defaultName = demo
    ? 'Abdul Karim'
    : user?.email?.split('@')[0]?.replace(/[._-]/g, ' ') || t('Group member', 'গ্রুপ সদস্য');
  const myMembership = data.memberships.find(m => m.group_id === activeGroupId && m.user_id === userId);
  const myFamily = data.families.find(f => f.id === myMembership?.family_id)?.name || t('Member family', 'সদস্য পরিবার');

  const [posts, setPosts] = useState<FeedPost[]>(() => readFeedPosts(activeGroupId));
  const [profiles, setProfiles] = useState<SocialProfile[]>(readSocialProfiles);
  const [view, setView] = useState<'feed' | 'grid'>('feed');
  const [sourceFilter, setSourceFilter] = useState<'all' | FeedSource>('all');
  const [composeOpen, setComposeOpen] = useState(false);
  const [socialModalOpen, setSocialModalOpen] = useState(false);
  const [syncPreviewOpen, setSyncPreviewOpen] = useState(false);
  const [DeletingPost, setDeletingPost] = useState<FeedPost | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [syncNotice, setSyncNotice] = useState('');

  useEffect(() => {
    setPosts(readFeedPosts(activeGroupId));
  }, [activeGroupId]);

  const myProfile: SocialProfile = profiles.find(p => p.user_id === userId) || {
    user_id: userId,
    display_name: defaultName,
    family_name: myFamily,
    facebook: '',
    instagram: '',
    x: '',
    repost_permission: false,
    person_only_filter: true,
    updated_at: new Date().toISOString(),
  };

  const groupPosts = posts
    .filter(p => p.group_id === activeGroupId && (sourceFilter === 'all' || p.source === sourceFilter))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const legacyGalleryAssets = group
    ? data.assets.filter(a => a.group_id === group.id && a.kind === 'gallery')
    : [];

  const candidates = getSampleSocialCandidates();
  const evaluations = candidates.map(c => ({
    candidate: c,
    result: evaluateSocialCandidate(c, myProfile),
    alreadyReposted: posts.some(p => p.id === `repost-${c.id}` && p.group_id === activeGroupId),
  }));
  const eligibleCandidates = evaluations.filter(e => e.result.eligible && !e.alreadyReposted);

  const toggleLike = (postId: string) => {
    const updated = posts.map(post => {
      if (post.id !== postId) return post;
      const hasLiked = post.likes.includes(userId);
      const likes = hasLiked ? post.likes.filter(id => id !== userId) : [...post.likes, userId];
      return { ...post, likes };
    });
    setPosts(updated);
    saveFeedPosts(updated);
  };

  const handleAddPost = (newPost: FeedPost) => {
    const updated = [newPost, ...posts];
    setPosts(updated);
    saveFeedPosts(updated);
  };

  const handleDeletePost = async () => {
    if (!DeletingPost) return;
    const updated = posts.filter(p => p.id !== DeletingPost.id);
    setPosts(updated);
    saveFeedPosts(updated);
    setDeletingPost(null);
  };

  const handleSaveProfile = (nextProfile: SocialProfile) => {
    const others = profiles.filter(p => p.user_id !== userId);
    const updated = [nextProfile, ...others];
    setProfiles(updated);
    saveSocialProfiles(updated);
    setSocialModalOpen(false);
  };

  const handleRepostCandidate = (candidate: SocialCandidatePost) => {
    const check = evaluateSocialCandidate(candidate, myProfile);
    if (!check.eligible) return;
    validateFeedPost({
      caption: check.truncatedCaption,
      hasImage: true,
      source: candidate.platform,
      hasPerson: candidate.has_person,
      repostPermission: myProfile.repost_permission,
    });
    const newPost: FeedPost = {
      id: `repost-${candidate.id}`,
      group_id: activeGroupId,
      user_id: userId,
      author_name: myProfile.display_name || defaultName,
      family_name: myProfile.family_name || myFamily,
      caption: check.truncatedCaption,
      image_url: candidate.image_url,
      source: candidate.platform,
      has_person: true,
      likes: [userId],
      created_at: new Date().toISOString(),
    };
    handleAddPost(newPost);
    setSyncNotice(
      t(
        `Reposted portrait photo from ${platformLabels[candidate.platform]}.`,
        `${platformLabels[candidate.platform]} থেকে আপনার ছবির পোস্ট রিপোস্ট হয়েছে।`
      )
    );
  };

  const handleAutoSyncAllEligible = () => {
    if (!eligibleCandidates.length) return;
    const created: FeedPost[] = eligibleCandidates.map(({ candidate, result }) => ({
      id: `repost-${candidate.id}`,
      group_id: activeGroupId,
      user_id: userId,
      author_name: myProfile.display_name || defaultName,
      family_name: myProfile.family_name || myFamily,
      caption: result.truncatedCaption,
      image_url: candidate.image_url,
      source: candidate.platform,
      has_person: true,
      likes: [userId],
      created_at: new Date().toISOString(),
    }));
    const updated = [...created, ...posts];
    setPosts(updated);
    saveFeedPosts(updated);
    setSyncNotice(
      t(
        `Auto-reposted ${created.length} verified portrait photo(s) from your connected profiles.`,
        `সংযুক্ত প্রোফাইল থেকে ${created.length}টি যাচাইকৃত ছবির পোস্ট স্বয়ংক্রিয়ভাবে রিপোস্ট হয়েছে।`
      )
    );
  };

  return (
    <>
      <PageHeading
        title={t('Feed & Catch Up', 'ফিড ও খোঁজখবর')}
        subtitle={t(
          'Picture-only updates with short captions — plus permission-based reposting of photos with you in them.',
          'সংক্ষিপ্ত ক্যাপশনসহ ছবির আপডেট — সাথে আপনার অনুমতিতে শুধু আপনার ছবি থাকা পোস্টের অটো-রিপোস্ট।'
        )}
        action={
          <div className="button-group">
            <Button variant="secondary" onClick={() => setSocialModalOpen(true)}>
              <Link2 size={16} />
              {t('Catch Up & Social Sync', 'সোশ্যাল লিংক ও অনুমতি')}
            </Button>
            <Button onClick={() => setComposeOpen(true)}>
              <Camera size={16} />
              {t('Post a photo', 'ছবি পোস্ট করুন')}
            </Button>
          </div>
        }
      />

      {/* Catch Up Strip: Member Social Profiles & Permission Status */}
      <section className="panel catchup-panel" aria-label={t('Catch up with members', 'সদস্যদের খোঁজখবর')}>
        <div className="panel-heading">
          <div>
            <div className="eyebrow">
              <Sparkles size={13} />
              {t('CATCH UP WITH FAMILY', 'পরিবারের সবার খোঁজখবর')}
            </div>
            <h2>{t('Connected profiles & auto-repost rules', 'সংযুক্ত সোশ্যাল প্রোফাইল ও অটো-রিপোস্ট')}</h2>
            <p>
              {t(
                'Link Facebook, Instagram or X. When permission is on, only picture posts featuring you are reposted (up to 180 chars).',
                'Facebook, Instagram বা X যুক্ত করুন। অনুমতি চালু থাকলে শুধু আপনার ছবি থাকা পোস্টগুলোই রিপোস্ট হবে (সর্বোচ্চ ১৮০ অক্ষর)।'
              )}
            </p>
          </div>
          <div className="button-group">
            <Button variant="secondary" onClick={() => setSyncPreviewOpen(!syncPreviewOpen)} aria-expanded={syncPreviewOpen}>
              <RefreshCw size={15} />
              {t('Check social sync', 'সোশ্যাল সিঙ্ক দেখুন')}
              {eligibleCandidates.length > 0 && <span className="feed-count-pill">{eligibleCandidates.length}</span>}
            </Button>
          </div>
        </div>

        <div className="catchup-profiles-grid">
          {profiles.map((prof, idx) => {
            const fbUrl = socialProfileUrl('facebook', prof.facebook);
            const igUrl = socialProfileUrl('instagram', prof.instagram);
            const xUrl = socialProfileUrl('x', prof.x);
            const isMe = prof.user_id === userId;
            return (
              <article className={`catchup-profile-card ${isMe ? 'catchup-profile-me' : ''}`} key={prof.user_id}>
                <div className="catchup-profile-top">
                  <span className={`avatar avatar-${idx % 4}`}>
                    {prof.display_name
                      .split(' ')
                      .slice(0, 2)
                      .map(w => w[0])
                      .join('')
                      .toUpperCase()}
                  </span>
                  <div className="grow">
                    <strong>
                      {prof.display_name}{' '}
                      {isMe && <span className="soft-badge">{t('You', 'আপনি')}</span>}
                    </strong>
                    <small>{prof.family_name}</small>
                  </div>
                </div>
                <div className="catchup-links">
                  {fbUrl && (
                    <a href={fbUrl} target="_blank" rel="noopener noreferrer" className="social-pill social-fb">
                      <span>FB</span>
                      <small>@{normalizeHandle(prof.facebook)}</small>
                      <ExternalLink size={11} />
                    </a>
                  )}
                  {igUrl && (
                    <a href={igUrl} target="_blank" rel="noopener noreferrer" className="social-pill social-ig">
                      <span>IG</span>
                      <small>@{normalizeHandle(prof.instagram)}</small>
                      <ExternalLink size={11} />
                    </a>
                  )}
                  {xUrl && (
                    <a href={xUrl} target="_blank" rel="noopener noreferrer" className="social-pill social-x">
                      <span>X</span>
                      <small>@{normalizeHandle(prof.x)}</small>
                      <ExternalLink size={11} />
                    </a>
                  )}
                  {!fbUrl && !igUrl && !xUrl && (
                    <span className="muted" style={{ fontSize: 11 }}>
                      {t('No social handles linked yet', 'এখনো কোনো সোশ্যাল প্রোফাইল যুক্ত হয়নি')}
                    </span>
                  )}
                </div>
                <div className="catchup-rule-status">
                  {prof.repost_permission ? (
                    <span className="status status-paid">
                      <UserCheck size={12} />
                      {t('Auto-repost: Portrait photos only', 'অটো-রিপোস্ট: শুধু নিজের ছবি')}
                    </span>
                  ) : (
                    <span className="soft-badge">
                      {t('Auto-repost paused', 'অটো-রিপোস্ট বন্ধ')}
                    </span>
                  )}
                  {isMe && (
                    <button className="text-button" onClick={() => setSocialModalOpen(true)}>
                      {t('Edit', 'সম্পাদনা')}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {syncNotice && (
          <div className="success-message" role="status" style={{ margin: '0 24px 20px' }}>
            <ShieldCheck size={16} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />
            {syncNotice}
          </div>
        )}

        {syncPreviewOpen && (
          <div className="social-sync-drawer">
            <div className="social-sync-header">
              <div>
                <h3>
                  <ShieldCheck size={17} />
                  {t(
                    'Permission & Portrait Filter Queue (FB / Instagram / X)',
                    'অনুমতি ও পোর্ট্রেট ফিল্টার কিউ (FB / Instagram / X)'
                  )}
                </h3>
                <p className="muted">
                  {t(
                    'Only image posts where you appear are eligible. Text-only posts and non-person photos are skipped automatically.',
                    'শুধু আপনাকে দেখা যাচ্ছে এমন ছবির পোস্ট গ্রহণযোগ্য। লেখার পোস্ট এবং মানুষবিহীন ছবি স্বয়ংক্রিয়ভাবে বাদ দেওয়া হয়।'
                  )}
                </p>
              </div>
              {eligibleCandidates.length > 0 && (
                <Button onClick={handleAutoSyncAllEligible}>
                  <Check size={15} />
                  {t(
                    `Auto-repost ${eligibleCandidates.length} eligible photo(s)`,
                    `${eligibleCandidates.length}টি যোগ্য ছবি রিপোস্ট করুন`
                  )}
                </Button>
              )}
            </div>

            <div className="candidate-list">
              {evaluations.map(({ candidate, result, alreadyReposted }) => {
                const reasonText: Record<NonNullable<typeof result.reason>, [string, string]> = {
                  PLATFORM_NOT_LINKED: [
                    `${platformLabels[candidate.platform]} handle not connected in your Catch Up settings`,
                    `আপনার সেটিংসে ${platformLabels[candidate.platform]} যুক্ত করা নেই`,
                  ],
                  NO_PERMISSION: [
                    'Paused — requires your explicit auto-repost permission',
                    'বিরত — আপনার অটো-রিপোস্ট অনুমতি প্রয়োজন',
                  ],
                  NOT_IMAGE: [
                    'Skipped automatically — text-only post (pictures only)',
                    'স্বয়ংক্রিয়ভাবে বাদ — শুধু লেখার পোস্ট (কেবল ছবি অনুমোদিত)',
                  ],
                  NO_PERSON_DETECTED: [
                    'Skipped automatically — no person/portrait detected in image',
                    'স্বয়ংক্রিয়ভাবে বাদ — ছবিতে কোনো ব্যক্তির উপস্থিতি পাওয়া যায়নি',
                  ],
                };
                return (
                  <div className={`candidate-row ${result.eligible ? 'candidate-eligible' : 'candidate-skipped'}`} key={candidate.id}>
                    <div className="candidate-badge-col">
                      <span className="soft-badge">{platformLabels[candidate.platform]}</span>
                      {result.eligible ? (
                        <span className="status status-paid">
                          <Check size={11} />
                          {t('Portrait verified', 'ব্যক্তি যাচাইকৃত')}
                        </span>
                      ) : (
                        <span className="status status-pending">
                          <XCircle size={11} />
                          {t('Filtered out', 'ফিল্টারে বাদ')}
                        </span>
                      )}
                    </div>
                    <div className="grow">
                      <strong>“{result.truncatedCaption}”</strong>
                      <small>
                        {alreadyReposted
                          ? t('Already shared to Kollyan Feed', 'ইতিমধ্যে কল্যাণ ফিডে শেয়ার করা হয়েছে')
                          : result.eligible
                            ? t('Ready to repost · Picture with person & within 180 chars', 'রিপোস্টের জন্য প্রস্তুত · ব্যক্তি-সংবলিত ছবি ও ১৮০ অক্ষরের মধ্যে')
                            : result.reason
                              ? t(...reasonText[result.reason])
                              : ''}
                      </small>
                    </div>
                    {result.eligible && !alreadyReposted && (
                      <Button variant="secondary" className="compact-button" onClick={() => handleRepostCandidate(candidate)}>
                        <RefreshCw size={13} />
                        {t('Repost now', 'রিপোস্ট করুন')}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Toolbar: Feed vs Classic Gallery Grid + Source Filter */}
      <div className="feed-toolbar panel">
        <div className="segmented" aria-label={t('Filter by source', 'উৎস অনুযায়ী ফিল্টার')}>
          {(
            [
              ['all', t('All moments', 'সব মুহূর্ত')],
              ['direct', t('Direct', 'সরাসরি')],
              ['instagram', 'Instagram'],
              ['facebook', 'Facebook'],
              ['x', 'X'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              className={sourceFilter === val ? 'active' : ''}
              aria-pressed={sourceFilter === val}
              onClick={() => setSourceFilter(val)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="segmented" aria-label={t('View layout', 'দেখার ধরন')}>
          <button className={view === 'feed' ? 'active' : ''} aria-pressed={view === 'feed'} onClick={() => setView('feed')}>
            <LayoutList size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 5 }} />
            {t('Feed view', 'ফিড ভিউ')}
          </button>
          <button className={view === 'grid' ? 'active' : ''} aria-pressed={view === 'grid'} onClick={() => setView('grid')}>
            <Grid2x2 size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 5 }} />
            {t('Album grid', 'অ্যালবাম গ্রিড')}
          </button>
        </div>
      </div>

      {/* Main Content: Instagram-style Feed OR Album Grid */}
      {view === 'feed' ? (
        groupPosts.length > 0 ? (
          <div className="feed-stream">
            {groupPosts.map((post, idx) => {
              const liked = post.likes.includes(userId);
              const canDelete = isAdmin || post.user_id === userId;
              return (
                <article className="panel feed-card" key={post.id}>
                  <header className="feed-card-header">
                    <span className={`avatar avatar-${idx % 4}`}>
                      {post.author_name
                        .split(' ')
                        .slice(0, 2)
                        .map(s => s[0])
                        .join('')
                        .toUpperCase()}
                    </span>
                    <div className="grow">
                      <strong>{post.author_name}</strong>
                      <small>
                        {post.family_name} · {dateLabel(post.created_at, language)}
                      </small>
                    </div>
                    <div className="feed-card-badges">
                      <span className={`feed-source-badge feed-source-${post.source}`}>
                        {t(...sourceBadges[post.source])}
                      </span>
                      {post.has_person && (
                        <span className="soft-badge" title={t('Verified photo with member/family', 'সদস্য/পরিবারের ছবি যাচাইকৃত')}>
                          <UserCheck size={12} />
                        </span>
                      )}
                    </div>
                  </header>

                  <button
                    className="feed-image-button"
                    onClick={() => setLightboxIndex(idx)}
                    aria-label={`${t('View full photo by', 'পূর্ণ ছবি দেখুন:')} ${post.author_name}`}
                  >
                    <img className="feed-card-image" src={post.image_url} alt={post.caption} loading="lazy" />
                  </button>

                  <div className="feed-card-body">
                    <div className="feed-card-actions">
                      <button
                        className={`feed-like-button ${liked ? 'feed-liked' : ''}`}
                        onClick={() => toggleLike(post.id)}
                        aria-pressed={liked}
                      >
                        <Heart size={17} fill={liked ? 'currentColor' : 'none'} />
                        <span>
                          {post.likes.length}{' '}
                          {t(post.likes.length === 1 ? 'warm wish' : 'warm wishes', 'শুভকামনা')}
                        </span>
                      </button>
                      <span className="feed-char-tag">
                        {post.caption.length}/{MAX_FEED_CAPTION} {t('chars', 'অক্ষর')}
                      </span>
                      {canDelete && (
                        <button
                          className="icon-button"
                          aria-label={t('Delete post', 'পোস্ট মুছুন')}
                          onClick={() => setDeletingPost(post)}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                    <p className="feed-caption">
                      <strong>{post.author_name}</strong> {post.caption}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <section className="panel">
            <Empty
              title={t('No photo updates in this view yet', 'এই ভিউতে এখনো কোনো ছবির আপডেট নেই')}
              text={t(
                'Share a picture with a short caption or sync eligible portrait photos from your connected social profiles.',
                'সংক্ষিপ্ত ক্যাপশনসহ একটি ছবি শেয়ার করুন অথবা সংযুক্ত সোশ্যাল প্রোফাইল থেকে ছবি সিঙ্ক করুন।'
              )}
              action={
                <Button onClick={() => setComposeOpen(true)}>
                  <ImagePlus size={16} />
                  {t('Share first photo', 'প্রথম ছবি শেয়ার করুন')}
                </Button>
              }
            />
          </section>
        )
      ) : (
        <div className="gallery-grid">
          {groupPosts.map((post, idx) => (
            <section className="panel asset-card" key={post.id}>
              <button className="image-button" onClick={() => setLightboxIndex(idx)}>
                <img className="gallery-image" src={post.image_url} alt={post.caption} loading="lazy" />
              </button>
              <div className="asset-info">
                <h3>{post.caption}</h3>
                <small className="muted">
                  {post.author_name} · {t(...sourceBadges[post.source])} · {dateLabel(post.created_at, language)}
                </small>
              </div>
            </section>
          ))}
          {legacyGalleryAssets.map(asset => (
            <LegacyGalleryCard key={asset.id} asset={asset} />
          ))}
        </div>
      )}

      {/* Create Direct Photo Post Modal */}
      {composeOpen && (
        <CreateFeedPostModal
          authorName={myProfile.display_name || defaultName}
          familyName={myProfile.family_name || myFamily}
          groupId={activeGroupId}
          userId={userId}
          onCreated={handleAddPost}
          onClose={() => setComposeOpen(false)}
        />
      )}

      {/* Social Catch-Up & Permission Settings Modal */}
      {socialModalOpen && (
        <SocialCatchUpModal
          profile={myProfile}
          onSave={handleSaveProfile}
          onClose={() => setSocialModalOpen(false)}
        />
      )}

      {/* Delete Confirmation Modal */}
      {DeletingPost && (
        <Confirm
          title={t('Remove this photo post?', 'এই ছবির পোস্টটি মুছে ফেলবেন?')}
          description={t(
            'This removes the photo from the group feed.',
            'এটি গ্রুপের ফিড থেকে ছবিটি সরিয়ে দেবে।'
          )}
          onConfirm={handleDeletePost}
          onClose={() => setDeletingPost(null)}
        />
      )}

      {/* Lightbox Modal */}
      {lightboxIndex !== null && groupPosts[lightboxIndex] && (
        <Modal
          wide
          title={`${groupPosts[lightboxIndex].author_name} · ${groupPosts[lightboxIndex].family_name}`}
          description={groupPosts[lightboxIndex].caption}
          onClose={() => setLightboxIndex(null)}
        >
          <img
            className="slideshow-image"
            src={groupPosts[lightboxIndex].image_url}
            alt={groupPosts[lightboxIndex].caption}
          />
          <div className="slideshow-controls">
            <Button
              variant="secondary"
              aria-label={t('Previous photo', 'আগের ছবি')}
              onClick={() => setLightboxIndex((lightboxIndex - 1 + groupPosts.length) % groupPosts.length)}
            >
              <ChevronLeft size={18} />
            </Button>
            <span>
              {lightboxIndex + 1} / {groupPosts.length}
            </span>
            <Button
              variant="secondary"
              aria-label={t('Next photo', 'পরের ছবি')}
              onClick={() => setLightboxIndex((lightboxIndex + 1) % groupPosts.length)}
            >
              <ChevronRight size={18} />
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function LegacyGalleryCard({ asset }: { asset: Asset }) {
  const { assetUrl, t, language } = useStore();
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    assetUrl(asset)
      .then(u => {
        if (alive) setUrl(u);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [asset, assetUrl]);
  return (
    <section className="panel asset-card">
      {url ? <img className="gallery-image" src={url} alt={asset.title} loading="lazy" /> : <div className="image-placeholder" />}
      <div className="asset-info">
        <h3>{asset.title}</h3>
        <small className="muted">
          {t('Family gallery', 'পারিবারিক গ্যালারি')} · {dateLabel(asset.created_at, language)}
        </small>
      </div>
    </section>
  );
}

function CreateFeedPostModal({
  authorName,
  familyName,
  groupId,
  userId,
  onCreated,
  onClose,
}: {
  authorName: string;
  familyName: string;
  groupId: string;
  userId: string;
  onCreated: (post: FeedPost) => void;
  onClose: () => void;
}) {
  const { t, demo } = useStore();
  const [caption, setCaption] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [hasPerson, setHasPerson] = useState(true);
  const [scanNote, setScanNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onFileChange = (file: File | undefined) => {
    setError('');
    setScanNote('');
    if (!file) {
      setPreviewUrl('');
      return;
    }
    try {
      validateFeedImageFile(file);
      if (demo && file.size > 2 * 1024 * 1024) throw new Error('DEMO_FILE_SIZE');
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result);
        setPreviewUrl(dataUrl);
        const scan = await detectPersonInImage(dataUrl);
        setHasPerson(scan.detected);
        setScanNote(
          scan.detected
            ? t('Person/portrait detected in photo', 'ছবিতে ব্যক্তির উপস্থিতি শনাক্ত হয়েছে')
            : t('No clear portrait detected — confirm below if family is in this photo', 'স্পষ্ট পোর্ট্রেট পাওয়া যায়নি — ছবিতে পরিবারের কেউ থাকলে নিচে টিক দিন')
        );
      };
      reader.readAsDataURL(file);
    } catch (e) {
      setPreviewUrl('');
      setError((e as Error).message);
    }
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      validateFeedPost({
        caption,
        hasImage: !!previewUrl,
        source: 'direct',
        hasPerson,
      });
      onCreated({
        id: `feed-${crypto.randomUUID()}`,
        group_id: groupId,
        user_id: userId,
        author_name: authorName,
        family_name: familyName,
        caption: caption.trim(),
        image_url: previewUrl,
        source: 'direct',
        has_person: hasPerson,
        likes: [userId],
        created_at: new Date().toISOString(),
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t('Post a photo to the Feed', 'ফিডে একটি ছবি পোস্ট করুন')}
      description={t(
        'Picture-only updates keep the family feed warm and clutter-free. Captions are limited to 180 characters.',
        'শুধু ছবির পোস্ট পারিবারিক ফিডকে সুন্দর ও গোছানো রাখে। ক্যাপশন সর্বোচ্চ ১৮০ অক্ষরের হতে পারে।'
      )}
      onClose={onClose}
    >
      <form className="form-stack" onSubmit={submit}>
        <Field
          label={t('Select photo (PNG or JPG required)', 'ছবি নির্বাচন করুন (PNG বা JPG আবশ্যক)')}
          hint={t('Text-only posts are disabled. Up to 2 MB in Demo mode.', 'শুধু লেখার পোস্ট করা যাবে না। ডেমো মোডে সর্বোচ্চ ২ মেগাবাইট।')}
        >
          <input
            type="file"
            accept=".png,.jpg,.jpeg,image/png,image/jpeg"
            required
            onChange={e => onFileChange(e.target.files?.[0])}
          />
        </Field>

        {previewUrl && (
          <div className="feed-upload-preview">
            <img src={previewUrl} alt={t('Selected photo preview', 'নির্বাচিত ছবির প্রিভিউ')} />
          </div>
        )}
        {scanNote && (
          <div className="soft-badge" style={{ alignSelf: 'flex-start' }}>
            <UserCheck size={12} style={{ marginRight: 5 }} />
            {scanNote}
          </div>
        )}

        <Field
          label={`${t('Short caption', 'সংক্ষিপ্ত ক্যাপশন')} (${caption.length}/${MAX_FEED_CAPTION})`}
          hint={t('Share the moment in a sentence or two.', 'এক-দুই বাক্যে মুহূর্তটি তুলে ধরুন।')}
        >
          <textarea
            value={caption}
            onChange={e => setCaption(e.target.value)}
            maxLength={MAX_FEED_CAPTION}
            rows={3}
            placeholder={t('What’s happening in this photo?', 'এই ছবিতে কী ঘটছে?')}
            required
          />
        </Field>

        <label className="checkbox-label">
          <input type="checkbox" checked={hasPerson} onChange={e => setHasPerson(e.target.checked)} />
          <span>
            {t(
              'This photo includes me or our family members (portrait/person photo)',
              'এই ছবিতে আমি বা আমাদের পরিবারের সদস্যরা আছেন (ব্যক্তি/পরিবারের ছবি)'
            )}
          </span>
        </label>

        {error && <ErrorMessage error={error} />}

        <div className="dialog-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('Cancel', 'বাতিল')}
          </Button>
          <Button disabled={busy}>
            <Plus size={15} />
            {t('Share photo post', 'ছবি পোস্ট করুন')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function SocialCatchUpModal({
  profile,
  onSave,
  onClose,
}: {
  profile: SocialProfile;
  onSave: (next: SocialProfile) => void;
  onClose: () => void;
}) {
  const { t } = useStore();
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [facebook, setFacebook] = useState(profile.facebook);
  const [instagram, setInstagram] = useState(profile.instagram);
  const [x, setX] = useState(profile.x);
  const [repostPermission, setRepostPermission] = useState(profile.repost_permission);
  const [personOnlyFilter, setPersonOnlyFilter] = useState(profile.person_only_filter);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSave({
      ...profile,
      display_name: displayName.trim() || profile.display_name,
      facebook: normalizeHandle(facebook),
      instagram: normalizeHandle(instagram),
      x: normalizeHandle(x),
      repost_permission: repostPermission,
      person_only_filter: personOnlyFilter,
      updated_at: new Date().toISOString(),
    });
  };

  return (
    <Modal
      title={t('Catch Up & Auto-Repost Permission', 'সোশ্যাল প্রোফাইল ও অটো-রিপোস্ট অনুমতি')}
      description={t(
        'Add your Facebook, Instagram or X profile so family members can catch up with you. Control how your picture posts are reposted.',
        'আপনার Facebook, Instagram বা X প্রোফাইল যোগ করুন যাতে পরিবারের সবাই খোঁজখবর রাখতে পারেন। আপনার ছবির পোস্ট কীভাবে রিপোস্ট হবে তা নিয়ন্ত্রণ করুন।'
      )}
      onClose={onClose}
    >
      <form className="form-stack" onSubmit={submit}>
        <Field label={t('Your display name', 'আপনার প্রদর্শিত নাম')}>
          <input value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={80} required />
        </Field>

        <div className="form-grid">
          <Field label="Facebook" hint={t('Username or profile URL', 'ইউজারনেম বা প্রোফাইল লিংক')}>
            <input
              value={facebook}
              onChange={e => setFacebook(e.target.value)}
              placeholder="e.g. abdul.karim"
            />
          </Field>
          <Field label="Instagram" hint={t('Username or @handle', 'ইউজারনেম বা @হ্যান্ডেল')}>
            <input
              value={instagram}
              onChange={e => setInstagram(e.target.value)}
              placeholder="e.g. @karim.moments"
            />
          </Field>
        </div>

        <Field label="X (Twitter)" hint={t('Username or @handle', 'ইউজারনেম বা @হ্যান্ডেল')}>
          <input value={x} onChange={e => setX(e.target.value)} placeholder="e.g. @akarim_bd" />
        </Field>

        <div className="social-permission-box">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={repostPermission}
              onChange={e => setRepostPermission(e.target.checked)}
            />
            <span>
              <strong>
                {t(
                  'Grant permission to auto-repost from my connected profiles',
                  'আমার সংযুক্ত প্রোফাইল থেকে অটো-রিপোস্ট করার অনুমতি দিন'
                )}
              </strong>
            </span>
          </label>

          <label className="checkbox-label" style={{ marginTop: 10 }}>
            <input
              type="checkbox"
              checked={personOnlyFilter}
              disabled={!repostPermission}
              onChange={e => setPersonOnlyFilter(e.target.checked)}
            />
            <span>
              {t(
                'Only repost picture posts with my image/person in them (skip text posts, memes, landscapes & objects)',
                'শুধু আমার ছবি আছে এমন পোস্টই রিপোস্ট করুন (লেখার পোস্ট, মিম বা প্রকৃতির ছবি বাদ দিন)'
              )}
            </span>
          </label>
        </div>

        <div className="dialog-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('Cancel', 'বাতিল')}
          </Button>
          <Button type="submit">
            <ShieldCheck size={15} />
            {t('Save preferences', 'পছন্দ সংরক্ষণ করুন')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
