import { useEffect, useMemo, useRef, useState } from 'react';
import { AsciiSkeleton } from 'ascii-reveal';
import { Building2, Check, ChevronRight, Clock3, Compass, Flame, Hospital, LoaderCircle, LockKeyhole, MapPin, Moon, Navigation, Pill, RefreshCw, Settings2, ShieldCheck, ShoppingBag, Sunrise, Sun, Sunset } from 'lucide-react';
import { useStore } from '../lib/store';
import { useLocation } from '../lib/useLocation';
import type { LocationFix } from '../lib/useLocation';
import { countdown, intervalProgress, prayerNames, prayerSchedule, readPrayerPreferences, reliableHeading, relativeBearing } from '../lib/prayer';
import type { PrayerPreferences } from '../lib/prayer';
import { fetchNearby, placeCategories, placeMapUrl } from '../lib/nearby';
import type { NearbyPlace, PlaceCategory } from '../lib/nearby';
import { Button, ErrorMessage } from '../components/ui';
import { canUseAsciiReveal, SafeAsciiReveal } from '../components/PageReveal';
import { PrayerPreferencesFields } from '../components/PrayerPreferences';
import { PageHeading } from './FundPages';

const prayerIcons = { fajr: Sunrise, dhuhr: Sun, asr: Sun, maghrib: Sunset, isha: Moon };
const placeLabels: Record<PlaceCategory, [string, string]> = {
  shops: ['Shops & markets', 'দোকান ও বাজার'], hospital: ['Hospitals & clinics', 'হাসপাতাল ও ক্লিনিক'],
  fire: ['Fire stations', 'ফায়ার স্টেশন'], police: ['Police stations', 'থানা'],
  pharmacy: ['Pharmacies', 'ফার্মেসি'], mosque: ['Mosques', 'মসজিদ'],
};
const placeIcons = { shops: ShoppingBag, hospital: Hospital, fire: Flame, police: ShieldCheck, pharmacy: Pill, mosque: Building2 };

export function Tools() {
  const { t, language } = useStore();
  const { point, busy, error, request, forget } = useLocation();
  const [now, setNow] = useState(() => new Date());
  const [preferences, setPreferences] = useState(readPrayerPreferences);
  const [showPreferences, setShowPreferences] = useState(false);
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(timer); }, []);
  const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: preferences.timeZone }).format(now);
  const result = useMemo(() => {
    if (!point) return null;
    try { return { schedule: prayerSchedule(point, now, preferences), error: '' }; }
    catch { return { schedule: null, error: 'PRAYER_UNAVAILABLE' }; }
    // The schedule only needs recalculation at local midnight or after preferences/location change.
  }, [point, preferences, dayKey]);
  const schedule = result?.schedule;
  const next = schedule?.slots.find(s => s.start > now) || (point ? (() => {
    try { return prayerSchedule(point, now, preferences).next; } catch { return null; }
  })() : null);
  const remaining = next ? countdown(next.start, now) : null;
  const time = (date: Date) => new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-GB', { timeZone: preferences.timeZone, hour: 'numeric', minute: '2-digit', hour12: true }).format(date);
  const number = (value: number) => value.toLocaleString(language === 'bn' ? 'bn-BD' : 'en-GB', { minimumIntegerDigits: 2 });
  const updatePreferences = (next: PrayerPreferences) => { setPreferences(next); localStorage.setItem('kollyan-prayer-preferences', JSON.stringify(next)); };
  return <>
    <PageHeading title={t('Tools & Emergency', 'টুলস ও জরুরি সেবা')} subtitle={t('Salah, Qibla and nearby services, with your location permission.', 'আপনার অবস্থানের অনুমতিতে নামাজ, কিবলা ও কাছের সেবা।')}
      action={<Button variant="secondary" onClick={() => setShowPreferences(!showPreferences)} aria-expanded={showPreferences}><Settings2 size={16}/>{t('Prayer settings', 'নামাজের সেটিংস')}</Button>}/>
    <section className={`location-panel ${point ? 'location-enabled' : ''}`} aria-label={t('Location permission', 'অবস্থানের অনুমতি')}>
      <span className="location-symbol">{point ? <Check size={22}/> : <MapPin size={23}/>}</span>
      <div className="grow"><h2>{point ? t('Location is available for this visit', 'এই ভিজিটের জন্য অবস্থান পাওয়া গেছে') : t('Your location, only with your permission', 'শুধু আপনার অনুমতিতে আপনার অবস্থান')}</h2>
        <p>{point ? `${t('Accuracy about', 'আনুমানিক নির্ভুলতা')} ±${Math.round(point.accuracy).toLocaleString(language === 'bn' ? 'bn-BD' : 'en-GB')} m. ${t('Prayer times and Qibla are calculated on this device.', 'নামাজের সময় ও কিবলা এই ডিভাইসেই গণনা করা হয়।')}` : t('Allow location to unlock Salah times, Qibla and nearby searches. Coordinates are not saved to your profile or shared with your group.', 'নামাজের সময়, কিবলা ও কাছের স্থান খুঁজতে অবস্থানের অনুমতি দিন। স্থানাঙ্ক প্রোফাইলে রাখা হয় না বা গ্রুপে শেয়ার হয় না।')}</p>
      </div>
      <div className="button-group">{point && <Button variant="ghost" onClick={forget}>{t('Clear location', 'অবস্থান মুছুন')}</Button>}<Button disabled={busy} onClick={request}>{busy ? <LoaderCircle size={16} className="spin"/> : <MapPin size={16}/>} {point ? t('Refresh location', 'অবস্থান হালনাগাদ') : busy ? t('Locating…', 'অবস্থান খোঁজা হচ্ছে…') : t('Use my location', 'আমার অবস্থান ব্যবহার')}</Button></div>
    </section>
    {error && <ErrorMessage error={error}/>}
    {showPreferences && <section className="panel tool-preferences"><h2>{t('Make the times right for you', 'আপনার জন্য সঠিক সময় বেছে নিন')}</h2><PrayerPreferencesFields value={preferences} onChange={updatePreferences}/><p className="muted">{t('Saved on this device. Choose your local calculation convention and time zone.', 'এই ডিভাইসে সংরক্ষিত। স্থানীয় গণনা পদ্ধতি ও সময় অঞ্চল বেছে নিন।')}</p></section>}
    <section className="salah-section" aria-label={t('Today’s Salah times', 'আজকের নামাজের সময়')}>
      <div className="section-heading"><div><div className="eyebrow">{t('A MOMENT TO PAUSE', 'একটু থামার সময়')}</div><h2>{t('Today’s Salah', 'আজকের নামাজ')}</h2><p>{new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-GB', { timeZone: preferences.timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(now)} · {preferences.timeZone}</p></div>
        {next && remaining && <div className="next-prayer"><span>{t('Next', 'পরবর্তী')} · {t(...prayerNames[next.id])}</span><strong aria-label={t('Countdown to the next prayer start', 'পরবর্তী নামাজের শুরু পর্যন্ত সময়')}>{number(remaining.hours)}:{number(remaining.minutes)}:{number(remaining.seconds)}</strong></div>}
      </div>
      {result?.error && <ErrorMessage error={result.error}/>}
      <div className="prayer-grid" tabIndex={0} role="region" aria-label={t('Scrollable daily prayer schedule', 'স্ক্রল করে দিনের নামাজের সময় দেখুন')}>{(Object.keys(prayerNames) as (keyof typeof prayerNames)[]).map(id => {
        const slot = schedule?.slots.find(s => s.id === id); const Icon = prayerIcons[id];
        const active = !!slot && now >= slot.start && now < slot.end;
        const past = !!slot && now >= slot.end;
        const progress = slot ? intervalProgress(slot.start, slot.end, now) : 0;
        return <article className={`prayer-card ${active ? 'prayer-active' : ''} ${!point ? 'prayer-locked' : ''}`} key={id}>
          <div className="prayer-card-top"><span className="prayer-icon"><Icon size={21} strokeWidth={1.5}/></span><span className="prayer-state">{!point ? <LockKeyhole size={13}/> : active ? <><span className="live-dot"/>{t('Now', 'এখন')}</> : past ? t('Earlier', 'আগে') : t('Upcoming', 'পরবর্তী')}</span></div>
          <h3>{t(...prayerNames[id])}</h3><div className="prayer-time">{slot ? time(slot.start) : '— : —'}</div>
          <div className="prayer-progress" role="progressbar" aria-label={`${t(...prayerNames[id])} ${t('time interval elapsed', 'সময়ের অগ্রগতি')}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><span style={{ width: `${progress}%` }}/></div>
          <small>{!point ? t('Location required', 'অবস্থান প্রয়োজন') : slot ? `${id === 'fajr' ? t('Sunrise', 'সূর্যোদয়') : t('Next start', 'পরবর্তী শুরু')} ${time(slot.end)}` : t('Unavailable', 'পাওয়া যায়নি')}</small>
        </article>;
      })}</div>
      <p className="prayer-scroll-hint">{t('Swipe across to see all five prayers →', 'পাঁচ ওয়াক্ত দেখতে পাশে সোয়াইপ করুন →')}</p><p className="prayer-note"><Clock3 size={14}/>{t('Calculated start times, not mosque jamaat times. Progress shows elapsed time, not whether you have prayed or a ruling on prayer deadlines. Follow your local timetable.', 'এগুলো গণনা করা শুরুর সময়, মসজিদের জামাতের সময় নয়। অগ্রগতি সময় দেখায়, নামাজ আদায় বা শেষ সময়ের বিধান নয়। স্থানীয় সময়সূচি অনুসরণ করুন।')}</p>
    </section>
    <div className="tools-lower-grid"><QiblaCard key={point?.timestamp || 'locked'} point={point} bearing={schedule?.qibla}/></div>
    <NearbyPlaces key={point?.timestamp || 'locked'} point={point}/>
  </>;
}

function QiblaCard({ point, bearing }: { point: LocationFix | null; bearing?: number }) {
  const { t, language } = useStore();
  const [heading, setHeading] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState('');
  const cleanup = useRef<() => void>(() => {});
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; cleanup.current(); }; }, []);
  const startCompass = async () => {
    if (!point) return;
    cleanup.current(); setMessage(''); setHeading(null);
    if (!('DeviceOrientationEvent' in window)) { setMessage('COMPASS_UNAVAILABLE'); return; }
    try {
      const orientation = DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
      if (orientation.requestPermission && await orientation.requestPermission() !== 'granted') { if (mounted.current) setMessage('COMPASS_DENIED'); return; }
      if (!mounted.current) return;
      setListening(true);
      let received = false;
      const listener = (event: DeviceOrientationEvent) => {
        if (screen.orientation?.angle && screen.orientation.angle !== 0) { setHeading(null); setMessage('COMPASS_PORTRAIT'); return; }
        const value = reliableHeading(event);
        if (value === null) return;
        received = true; setHeading(value); setMessage('');
      };
      window.addEventListener('deviceorientationabsolute', listener as EventListener);
      window.addEventListener('deviceorientation', listener);
      const timeout = setTimeout(() => { if (!received) { cleanup.current(); setListening(false); setMessage('COMPASS_UNAVAILABLE'); } }, 8000);
      cleanup.current = () => { clearTimeout(timeout); window.removeEventListener('deviceorientationabsolute', listener as EventListener); window.removeEventListener('deviceorientation', listener); };
    } catch { if (mounted.current) setMessage('COMPASS_DENIED'); }
  };
  const direction = bearing === undefined ? 0 : heading === null ? bearing : relativeBearing(bearing, heading);
  return <section className="panel qibla-card"><div className="panel-heading"><div><h2><Compass size={18}/>{t('Find your Qibla', 'কিবলার দিক খুঁজুন')}</h2><p>{t('True-north bearing and optional device guidance.', 'প্রকৃত উত্তরভিত্তিক দিক ও ঐচ্ছিক ডিভাইস নির্দেশনা।')}</p></div><span className="soft-badge">{!point ? t('Locked', 'লক করা') : heading === null ? t('North-up', 'উত্তর ওপরে') : t('Device compass', 'ডিভাইস কম্পাস')}</span></div>
    <div className="qibla-content"><div className={`compass-dial ${!point ? 'compass-locked' : ''}`} role="img" aria-label={bearing === undefined ? t('Qibla requires location', 'কিবলার জন্য অবস্থান প্রয়োজন') : `${t('Qibla', 'কিবলা')}: ${bearing.toFixed(1)}° ${t('from true north', 'প্রকৃত উত্তর থেকে')}`}>
      <div className="compass-cardinals" style={{ transform: `rotate(${heading === null ? 0 : -heading}deg)` }}><span className="compass-n">N</span><span className="compass-e">E</span><span className="compass-s">S</span><span className="compass-w">W</span></div>
      <div className="compass-inner"/>{point && bearing !== undefined ? <><div className="qibla-arrow" style={{ transform: `rotate(${direction}deg)` }}><Navigation size={35} fill="currentColor" style={{ transform: 'rotate(-45deg)' }}/></div><span className="compass-center"/></> : <LockKeyhole className="compass-lock" size={25}/>}
    </div><div className="qibla-details"><strong>{bearing === undefined ? '—°' : `${bearing.toLocaleString(language === 'bn' ? 'bn-BD' : 'en-GB', { maximumFractionDigits: 1 })}°`}</strong><span>{t('Clockwise from true north', 'প্রকৃত উত্তর থেকে ঘড়ির কাঁটার দিকে')}</span><p>{heading === null ? t('The dial is north-up, not aligned to your phone. Enable the compass for device guidance.', 'ডায়ালের ওপরের দিক উত্তর; ফোনের দিক অনুযায়ী নয়। ফোনের দিক জানতে কম্পাস চালু করুন।') : t('Hold the phone flat in portrait. Sensor readings are approximate and may use magnetic north; keep away from metal and magnets.', 'ফোনটি পোর্ট্রেটে সমতল রাখুন। সেন্সরের পাঠ আনুমানিক এবং চৌম্বক উত্তর ব্যবহার করতে পারে; ধাতু ও চুম্বক থেকে দূরে রাখুন।')}</p>
      <Button variant="secondary" disabled={!point} onClick={listening ? () => { cleanup.current(); setHeading(null); setListening(false); setMessage(''); } : () => void startCompass()}><Compass size={16}/>{listening ? t('Stop compass', 'কম্পাস বন্ধ') : t('Enable compass', 'কম্পাস চালু')}</Button>
    </div></div>{message && <div className="qibla-message"><ErrorMessage error={message}/></div>}
  </section>;
}

function NearbyPlaces({ point }: { point: LocationFix | null }) {
  const { t, language } = useStore();
  const [places, setPlaces] = useState<NearbyPlace[] | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [searchedAt, setSearchedAt] = useState(0); const [clock, setClock] = useState(Date.now());
  const [expanded, setExpanded] = useState<PlaceCategory | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 1000); return () => { clearInterval(timer); controller.current?.abort(); }; }, []);
  const search = async () => {
    if (!point || busy || Date.now() - searchedAt < 10000) return;
    const abort = new AbortController(); controller.current = abort;
    setBusy(true); setError('');
    const timeout = setTimeout(() => abort.abort('timeout'), 25000);
    try { const results = await fetchNearby(point, abort.signal, language); if (!abort.signal.aborted) { setPlaces(results); setSearchedAt(Date.now()); } }
    catch (e) { if (!abort.signal.aborted || abort.signal.reason === 'timeout') setError(abort.signal.reason === 'timeout' ? 'NEARBY_BUSY' : (e as Error).message); }
    finally { clearTimeout(timeout); if (!abort.signal.aborted || abort.signal.reason === 'timeout') setBusy(false); }
  };
  const cooldown = Math.max(0, Math.ceil((searchedAt + 10000 - clock) / 1000));
  return <section className="nearby-section"><div className="section-heading"><div><div className="eyebrow">{t('CLOSE TO YOU', 'আপনার কাছাকাছি')}</div><h2>{t('Nearby places & essential services', 'কাছের স্থান ও প্রয়োজনীয় সেবা')}</h2><p>{t('Within about 3 km, ordered by straight-line distance.', 'প্রায় ৩ কিমির মধ্যে, সরলরেখার দূরত্ব অনুযায়ী।')}</p></div><Button disabled={!point || busy || cooldown > 0} onClick={() => void search()}>{busy ? <LoaderCircle className="spin" size={16}/> : <RefreshCw size={16}/>} {busy ? t('Searching…', 'খোঁজা হচ্ছে…') : cooldown > 0 ? `${t('Wait', 'অপেক্ষা')} ${cooldown}s` : places ? t('Refresh places', 'স্থান হালনাগাদ') : t('Find nearby places', 'কাছের স্থান খুঁজুন')}</Button></div>
    <p className="nearby-consent"><ShieldCheck size={15}/>{t('Searching sends approximate coordinates (rounded to ~100 m) to OpenStreetMap’s Overpass service. No search runs automatically.', 'খুঁজলে আনুমানিক স্থানাঙ্ক (প্রায় ১০০ মিটারে রাউন্ড করা) OpenStreetMap-এর Overpass সেবায় পাঠানো হয়। নিজে থেকে খোঁজা হয় না।')}</p>
    {error && <ErrorMessage error={error}/>}
    <div className="nearby-grid">{placeCategories.map((category, idx) => {
      const Icon = placeIcons[category]; const all = (places || []).filter(p => p.category === category); const list = expanded === category ? all.slice(0, 20) : all.slice(0, 2);
      return <article className="panel nearby-card" key={category}><div className="nearby-card-heading"><span className={`nearby-icon nearby-${category}`}><Icon size={22}/></span><h3>{t(...placeLabels[category])}</h3>{places !== null && <span className="soft-badge">{all.length}</span>}</div>
        {!point ? <div className="nearby-placeholder"><LockKeyhole size={15}/>{t('Allow location to find nearby places', 'কাছের স্থান খুঁজতে অবস্থানের অনুমতি দিন')}</div> : busy && places === null ? <div className="nearby-placeholder nearby-skeleton-wrap"><span><LoaderCircle className="spin" size={17}/>{t('Searching the map…', 'মানচিত্রে খোঁজা হচ্ছে…')}</span><AsciiSkeleton variant="scan" lines={2} widths={['78%', '52%']} seed={idx * 17 + 5} animate={canUseAsciiReveal()}/></div> : places === null ? <p className="nearby-placeholder">{t('Ready when you choose “Find nearby places”.', '“কাছের স্থান খুঁজুন” বেছে নিলে খোঁজা হবে।')}</p> : !all.length ? <p className="nearby-placeholder">{t('No mapped results in this area. This doesn’t mean no service exists.', 'এই এলাকায় মানচিত্রে ফল পাওয়া যায়নি। এর অর্থ সেবা নেই এমন নয়।')}</p> : <SafeAsciiReveal preset="decode" duration="fast" className="nearby-results">{list.map(place => <div className="nearby-result" key={place.id}><div><strong>{place.name || t(...placeLabels[category])}</strong><small>{place.distance < 1000 ? `${Math.round(place.distance / 10) * 10} m` : `${(place.distance / 1000).toFixed(1)} km`}{place.address && ` · ${place.address}`}</small></div><a href={placeMapUrl(place)} target="_blank" rel="noopener noreferrer" aria-label={`${t('Open map for', 'মানচিত্রে দেখুন')} ${place.name || t(...placeLabels[category])}`}><Navigation size={15}/><span>{t('Map', 'মানচিত্র')}</span></a></div>)}</SafeAsciiReveal>}
        {all.length > 2 && <button className="text-button nearby-more" onClick={() => setExpanded(expanded === category ? null : category)}>{expanded === category ? t('Show less', 'কম দেখুন') : t('More nearby', 'আরও কাছের স্থান')}<ChevronRight size={14}/></button>}
      </article>;
    })}</div>
    <div className="nearby-footer"><span>{t('Map data', 'মানচিত্রের তথ্য')}: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>{searchedAt > 0 && places !== null && ` · ${t('Fetched', 'সংগ্রহ')} ${new Date(searchedAt).toLocaleTimeString(language === 'bn' ? 'bn-BD' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}`}</span><p>{t('Map listings may be incomplete or outdated; availability is not verified. This is a directory, not an emergency dispatch service.', 'মানচিত্রের তথ্য অসম্পূর্ণ বা পুরোনো হতে পারে; সেবার প্রাপ্যতা যাচাই করা হয়নি। এটি তথ্যের তালিকা, জরুরি সেবা প্রেরণের ব্যবস্থা নয়।')}</p></div>
  </section>;
}
