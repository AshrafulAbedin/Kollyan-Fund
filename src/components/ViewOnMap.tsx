import { useId, useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { ExternalLink, Loader2, Map, MapPin, X } from 'lucide-react';
import { useStore } from '../lib/store';

export type ViewOnMapProps = {
  locationName?: string;
  address: string;
  className?: string;
};

const springConfig = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 30,
  mass: 0.8,
};

/**
 * Parses a plain address, coordinates, Google Maps URL, short maps.app.goo.gl link,
 * or Google Maps <iframe> embed snippet into a live embeddable map URL + external link.
 */
export function parseGoogleMapsLocation(raw: string, fallbackName?: string): { label: string; embedUrl: string; externalUrl: string; isShortFallback?: boolean } {
  const trimmed = raw.trim();

  // Support pasted Google Maps <iframe src="https://www.google.com/maps/embed?pb=..."> snippets
  const iframeSrcMatch = trimmed.match(/src=["'](https:\/\/www\.google\.com\/maps\/embed\?[^"']+)["']/i);
  if (iframeSrcMatch) {
    const src = iframeSrcMatch[1];
    const q = encodeURIComponent(fallbackName || 'Google Maps');
    return {
      label: fallbackName || 'Google Maps',
      embedUrl: src,
      externalUrl: `https://www.google.com/maps/search/?api=1&query=${q}`,
    };
  }

  const isHttp = /^https?:\/\//i.test(trimmed);
  if (!isHttp) {
    const q = encodeURIComponent(trimmed);
    return {
      label: trimmed,
      embedUrl: `https://maps.google.com/maps?q=${q}&t=&z=15&ie=UTF8&iwloc=&output=embed`,
      externalUrl: `https://www.google.com/maps/search/?api=1&query=${q}`,
    };
  }

  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();

    // Direct Google Maps embed URL
    if (host.includes('google.') && url.pathname.startsWith('/maps/embed')) {
      const q = encodeURIComponent(fallbackName || 'Google Maps');
      return {
        label: fallbackName || 'Google Maps',
        embedUrl: trimmed,
        externalUrl: `https://www.google.com/maps/search/?api=1&query=${q}`,
      };
    }

    // Short share links (maps.app.goo.gl / goo.gl/maps): preview using the group name in the iframe,
    // and keep the exact short link on the "Open in Google Maps" button.
    if (host === 'maps.app.goo.gl' || (host === 'goo.gl' && url.pathname.startsWith('/maps'))) {
      const searchLabel = fallbackName?.trim() || 'Bangladesh';
      return {
        label: searchLabel,
        embedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(searchLabel)}&t=&z=14&ie=UTF8&iwloc=&output=embed`,
        externalUrl: trimmed,
        isShortFallback: true,
      };
    }

    // Extract place name from /maps/place/Place+Name/...
    const placeMatch = url.pathname.match(/\/maps\/place\/([^/]+)/i);
    const decodedPlace = placeMatch ? decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')) : '';

    // Extract exact pin coordinates from !3dLAT!4dLNG or @LAT,LNG or ?q=LAT,LNG
    const pinMatch = trimmed.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    const atMatch = trimmed.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    const qParam = url.searchParams.get('q') || url.searchParams.get('query') || '';

    const coords = pinMatch ? `${pinMatch[1]},${pinMatch[2]}` : atMatch ? `${atMatch[1]},${atMatch[2]}` : '';
    const embedQuery = coords || qParam || decodedPlace || fallbackName || 'Bangladesh';

    return {
      label: decodedPlace || qParam || (coords ? `${fallbackName || 'Location'} (${coords})` : fallbackName || 'Google Maps'),
      embedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(embedQuery)}&t=&z=16&ie=UTF8&iwloc=&output=embed`,
      externalUrl: trimmed,
    };
  } catch {
    const q = encodeURIComponent(trimmed);
    return {
      label: trimmed,
      embedUrl: `https://maps.google.com/maps?q=${q}&t=&z=15&ie=UTF8&iwloc=&output=embed`,
      externalUrl: `https://www.google.com/maps/search/?api=1&query=${q}`,
    };
  }
}

export function ViewOnMap({ locationName, address, className = '' }: ViewOnMapProps) {
  const { t } = useStore();
  const [isOpen, setIsOpen] = useState(false);
  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const reduced = useReducedMotion();
  const uid = useId();
  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

  const parsed = useMemo(() => parseGoogleMapsLocation(address, locationName), [address, locationName]);

  const toggleOpen = () => {
    setIsOpen(prev => {
      if (prev) setIsMapLoaded(false);
      return !prev;
    });
  };

  return (
    <div className={`where-map-wrap ${className}`}>
      <LayoutGroup id={`where-map-${uid}`}>
        <AnimatePresence mode="popLayout">
          {!isOpen ? (
            <motion.button
              key="pill"
              type="button"
              layoutId="where-map-card"
              onClick={toggleOpen}
              className="where-map-pill"
              aria-expanded={false}
              aria-label={`${t('Where are we?', 'আমরা কোথায়?')} — ${parsed.label}`}
              initial={reduced ? false : { opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduced ? undefined : { opacity: 0, scale: 0.95 }}
              transition={springConfig}
              whileHover={reduced ? undefined : { scale: 1.02 }}
              whileTap={reduced ? undefined : { scale: 0.98 }}
            >
              <span className="where-map-icon" aria-hidden="true"><Map size={16} /></span>
              <span className="where-map-copy">
                <strong>{t('Where are we?', 'আমরা কোথায়?')}</strong>
                <small>{parsed.label}</small>
              </span>
            </motion.button>
          ) : (
            <motion.div
              key="expanded"
              layoutId="where-map-card"
              className="where-map-expanded"
              transition={springConfig}
            >
              <div className="where-map-bar">
                <div className="where-map-bar-copy">
                  <MapPin size={15} />
                  <div>
                    <strong>{t('Where are we?', 'আমরা কোথায়?')}</strong>
                    <small>{locationName && parsed.label !== locationName ? `${locationName} · ` : ''}{parsed.label}</small>
                  </div>
                </div>
                <div className="where-map-bar-actions">
                  <a
                    href={parsed.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="icon-button"
                    aria-label={t('Open in Google Maps', 'Google Maps-এ খুলুন')}
                    title={t('Open in Google Maps', 'Google Maps-এ খুলুন')}
                  >
                    <ExternalLink size={15} />
                  </a>
                  <motion.button
                    type="button"
                    className="icon-button where-map-close"
                    onClick={toggleOpen}
                    aria-label={t('Close map', 'মানচিত্র বন্ধ করুন')}
                    whileTap={reduced ? undefined : { scale: 0.9 }}
                  >
                    <X size={16} strokeWidth={2.5} />
                  </motion.button>
                </div>
              </div>

              <div className="where-map-frame">
                {!isMapLoaded && (
                  <div className="where-map-loader" role="status">
                    <Loader2 size={24} className="spin" />
                    <span>{t('Loading map…', 'মানচিত্র লোড হচ্ছে…')}</span>
                  </div>
                )}
                <iframe
                  title={`${t('Google Map for', 'মানচিত্র:')} ${locationName || parsed.label}`}
                  width="100%"
                  height="100%"
                  referrerPolicy="no-referrer-when-downgrade"
                  style={{
                    border: 0,
                    filter: isDark ? 'invert(90%) hue-rotate(180deg) contrast(0.95)' : 'none',
                  }}
                  src={parsed.embedUrl}
                  allowFullScreen
                  onLoad={() => setIsMapLoaded(true)}
                  className="where-map-iframe is-loaded"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </LayoutGroup>
    </div>
  );
}
