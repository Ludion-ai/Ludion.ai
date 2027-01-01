import type { Locale } from '../i18n';

const tagOf = (locale: Locale): string => (locale === 'ja' ? 'ja-JP' : 'en-US');

/** サーバーの日（UTC の日。YYYY-MM-DD）を、その言語の日付にする。今年なら、年は書かない。 */
export function dayOf(day: string, locale: Locale): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  const year = date.getUTCFullYear() === new Date().getFullYear() ? undefined : 'numeric';
  return new Intl.DateTimeFormat(tagOf(locale), { year, month: 'long', day: 'numeric', timeZone: 'UTC' }).format(date);
}
