import { formatDateTimeByCountry, getUserTimezone } from './dateUtils';
import { getCountryFromTimezone } from './localeUtils';

export const formatReminderDateTime = (
    reminderAt: string | null | undefined
): string | null => {
    if (!reminderAt) return null;
    const date = new Date(reminderAt);
    if (Number.isNaN(date.getTime())) return null;
    const country = getCountryFromTimezone(getUserTimezone());
    return formatDateTimeByCountry(date, country);
};
