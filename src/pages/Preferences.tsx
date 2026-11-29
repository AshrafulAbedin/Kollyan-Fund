import { useState } from 'react';
import { Check, Languages, Moon, Sun } from 'lucide-react';
import { useStore } from '../lib/store';
import { PrayerPreferencesFields } from '../components/PrayerPreferences';
import { readPrayerPreferences } from '../lib/prayer';
import { PageHeading } from './FundPages';

export function Preferences({ dark, onThemeChange }: { dark: boolean; onThemeChange: (dark: boolean) => void }) {
  const { t, language, setLanguage } = useStore();
  const [prayer, setPrayer] = useState(readPrayerPreferences);
  return <><PageHeading title={t('Your settings', 'আপনার সেটিংস')} subtitle={t('Make this space feel like yours. Preferences stay on this device.', 'এই জায়গা নিজের মতো সাজান। পছন্দগুলো এই ডিভাইসে থাকে।')}/>
    <div className="preferences-grid"><section className="panel preference-panel"><h2>{t('Appearance', 'থিম')}</h2><p>{t('Choose a comfortable view, day or night.', 'দিন বা রাতের জন্য আরামদায়ক থিম বেছে নিন।')}</p><div className="preference-options">{[{ dark: false, title: t('Light', 'হালকা'), icon: Sun }, { dark: true, title: t('Dark', 'গাঢ়'), icon: Moon }].map(choice => <button className={`preference-choice ${dark === choice.dark ? 'preference-selected' : ''}`} key={choice.title} aria-pressed={dark === choice.dark} onClick={() => onThemeChange(choice.dark)}><span className={`theme-preview ${choice.dark ? 'theme-preview-dark' : 'theme-preview-light'}`} aria-hidden="true"><i/><span><b/><em/><em/></span></span><span className="theme-choice-label"><choice.icon size={18}/>{choice.title}</span>{dark === choice.dark && <Check size={16}/>}</button>)}</div></section>
    <section className="panel preference-panel"><h2><Languages size={20}/>{t('Language', 'ভাষা')}</h2><p>{t('Your interface, in a language you feel at home in.', 'যে ভাষায় আপনি স্বচ্ছন্দ, সেই ভাষায় অ্যাপ দেখুন।')}</p><div className="preference-options">{(['en', 'bn'] as const).map(value => <button className={`preference-choice ${language === value ? 'preference-selected' : ''}`} key={value} aria-pressed={language === value} onClick={() => setLanguage(value)}><span className="language-symbol">{value === 'en' ? 'Aa' : 'অ'}</span><span>{value === 'en' ? 'English' : 'বাংলা'}</span>{language === value && <Check size={16}/>}</button>)}</div></section></div>
    <section className="panel preference-panel prayer-settings-panel"><h2>{t('Salah preferences', 'নামাজের পছন্দ')}</h2><p>{t('Choose your local calculation convention. These settings do not request your location.', 'স্থানীয় গণনা পদ্ধতি বেছে নিন। এই সেটিংসে অবস্থানের অনুমতি চাওয়া হয় না।')}</p><PrayerPreferencesFields value={prayer} onChange={next => { setPrayer(next); localStorage.setItem('kollyan-prayer-preferences', JSON.stringify(next)); }}/></section>
  </>;
}
