import { money, monthLabel } from './domain';
import type { Language, Notice } from './domain';

/** The heading and detail line of one notification. The kinds and their data come from nhost/011_notifications.sql. */
export function noticeText(notice: Notice, language: Language): { title: string; detail: string } {
  const t = (en: string, bn: string) => language === 'en' ? en : bn;
  // Notifications from before 011 have no data, so every part of the text is optional.
  const { group = '', family = '', person = '', purpose = '', role, amount, month, last_month } = notice.data || {};
  const join = (...parts: string[]) => parts.filter(Boolean).join(' · ');
  const taka = amount === undefined ? '' : money(Number(amount), language);
  const months = !month ? '' : last_month && last_month !== month ? `${monthLabel(month, language, true)} – ${monthLabel(last_month, language, true)}` : monthLabel(month, language);
  const contribution = join(taka, months, family, group);
  const expense = join(purpose, taka, family, group);
  switch (notice.kind) {
    case 'join_request': return { title: person ? t(`${person} wants to join`, `${person} যোগ দিতে চান`) : t('New group join request', 'নতুন যোগদানের আবেদন'), detail: join(family, group) };
    case 'approved': return { title: t('Your join request was approved', 'আপনার আবেদন অনুমোদিত হয়েছে'), detail: join(family, group) };
    case 'rejected': return { title: t('Your join request was declined', 'আপনার আবেদন প্রত্যাখ্যান হয়েছে'), detail: group };
    case 'member_joined': return { title: person ? t(`${person} joined the group`, `${person} গ্রুপে যোগ দিয়েছেন`) : t('A new member joined the group', 'একজন নতুন সদস্য গ্রুপে যোগ দিয়েছেন'), detail: join(family || t('No family assigned yet', 'এখনও পরিবার নির্ধারিত হয়নি'), group) };
    case 'family_assigned': return { title: t(`You were added to ${family}`, `আপনাকে ${family}-এ যুক্ত করা হয়েছে`), detail: group };
    case 'family_unassigned': return { title: t(`You were removed from ${family}`, `আপনাকে ${family} থেকে সরানো হয়েছে`), detail: group };
    case 'role_changed': return { title: role === 'host' ? t('You are now the host', 'আপনি এখন হোস্ট') : role === 'admin' ? t('You are now an admin', 'আপনি এখন অ্যাডমিন') : t('You are no longer an admin', 'আপনি আর অ্যাডমিন নন'), detail: group };
    case 'member_removed': return { title: t('You were removed from the group', 'আপনাকে গ্রুপ থেকে সরানো হয়েছে'), detail: group };
    case 'payment_paid': return { title: t('Contribution received from your family', 'আপনার পরিবারের চাঁদা জমা হয়েছে'), detail: contribution };
    case 'payment_pending': return { title: t('Your family’s contribution is pending', 'আপনার পরিবারের চাঁদা বাকি আছে'), detail: contribution };
    case 'payment_updated': return { title: t('Your family’s contribution was changed', 'আপনার পরিবারের চাঁদার পরিমাণ বদলেছে'), detail: contribution };
    case 'expense_added': return { title: t('Expense added for your family', 'আপনার পরিবারের জন্য খরচ যোগ হয়েছে'), detail: expense };
    case 'expense_updated': return { title: t('Your family’s expense was changed', 'আপনার পরিবারের খরচ বদলেছে'), detail: expense };
    case 'expense_removed': return { title: t('Your family’s expense was removed', 'আপনার পরিবারের খরচ মুছে ফেলা হয়েছে'), detail: expense };
    default: return { title: t('New update in your group', 'আপনার গ্রুপে নতুন খবর'), detail: group };
  }
}
