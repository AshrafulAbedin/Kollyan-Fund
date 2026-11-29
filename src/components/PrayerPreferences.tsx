import { Field } from './ui';
import { useStore } from '../lib/store';
import { prayerMethods } from '../lib/prayer';
import type { PrayerPreferences as Preferences } from '../lib/prayer';

const methods: Record<Preferences['method'], [string, string]> = {
  Karachi: ['Karachi (18° / 18°)', 'করাচি (১৮° / ১৮°)'],
  MuslimWorldLeague: ['Muslim World League', 'মুসলিম ওয়ার্ল্ড লীগ'],
  Egyptian: ['Egyptian survey authority', 'মিশরীয় জরিপ কর্তৃপক্ষ'],
  UmmAlQura: ['Umm al-Qura, Makkah', 'উম্মুল কুরা, মক্কা'],
  NorthAmerica: ['North America (ISNA)', 'উত্তর আমেরিকা (ইসনা)'],
};
export function PrayerPreferencesFields({ value, onChange }: { value: Preferences; onChange: (next: Preferences) => void }) {
  const { t } = useStore();
  const timeZones = [...new Set([value.timeZone, 'Asia/Dhaka', ...Intl.supportedValuesOf('timeZone')])];
  return <div className="prayer-preferences">
    <Field label={t('Calculation method', 'গণনা পদ্ধতি')}><select value={value.method} onChange={e => onChange({ ...value, method: e.target.value as Preferences['method'] })}>{prayerMethods.map(method => <option key={method} value={method}>{t(...methods[method])}</option>)}</select></Field>
    <Field label={t('Asr method', 'আসরের পদ্ধতি')}><select value={value.madhab} onChange={e => onChange({ ...value, madhab: e.target.value as Preferences['madhab'] })}><option value="Hanafi">{t('Hanafi', 'হানাফি')}</option><option value="Shafi">{t('Shafi / standard', 'শাফেয়ি / সাধারণ')}</option></select></Field>
    <Field label={t('Display time zone', 'সময় দেখানোর অঞ্চল')}><select value={value.timeZone} onChange={e => onChange({ ...value, timeZone: e.target.value })}>{timeZones.map(zone => <option key={zone}>{zone}</option>)}</select></Field>
  </div>;
}
