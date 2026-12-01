import * as chrono from 'chrono-node';
import { getTimezoneOffset } from 'date-fns-tz';

export interface ParsedReminder {
    name: string;
    reminderAt: string;
}

export interface ParseReminderOptions {
    now?: Date;
    timezone?: string;
}

const TRIGGER_WITH_FILLER = /\bremind\s+me(?:\s+(?:to|about|of|that))?\b/gi;
const TIME_OF_DAY_WORDS =
    /\b(morning|noon|afternoon|evening|tonight|night|midnight|eod|end of day)\b/i;
const EDGE_CONNECTORS =
    /^(?:(?:on|at|by|in|for|to|around|about|before|after|until|till)\s+)+|(?:\s+(?:on|at|by|in|for|to|around|about|before|after|until|till))+$/i;
const DEFAULT_HOUR = 9;

const getOffsetMinutes = (timezone: string, at: Date): number =>
    getTimezoneOffset(timezone, at) / 60000;

const defaultTimezone = (): string => {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
        return 'UTC';
    }
};

interface Candidate {
    text: string;
    index: number;
    date: Date;
    hasExplicitZone: boolean;
}

const parseAtOffset = (
    input: string,
    now: Date,
    offsetMinutes: number
): Candidate | null => {
    const results = chrono.parse(
        input,
        { instant: now, timezone: offsetMinutes },
        { forwardDate: true }
    );

    for (const result of results) {
        const { start, text, index } = result;
        // A month alone ("for March") is too vague to schedule a reminder.
        const hasDay = start.isCertain('day') || start.isCertain('weekday');
        const hasTime = start.isCertain('hour');
        if (!hasDay && !hasTime) {
            continue;
        }

        // A bare hour ("at 5") could be morning or evening.
        if (hasTime && !start.isCertain('meridiem') && !/\d[:.]\d/.test(text)) {
            continue;
        }

        // Bare short weekday words such as "sat" or "sun" are usually just words.
        if (!hasTime && start.isCertain('weekday') && text.trim().length <= 4) {
            continue;
        }

        const hasExplicitZone = start.isCertain('timezoneOffset');
        let date = start.date();
        if (!hasTime && !TIME_OF_DAY_WORDS.test(text)) {
            const impliedMs =
                (start.get('hour') ?? 0) * 3600000 +
                (start.get('minute') ?? 0) * 60000 +
                (start.get('second') ?? 0) * 1000 +
                (start.get('millisecond') ?? 0);
            date = new Date(
                date.getTime() - impliedMs + DEFAULT_HOUR * 3600000
            );
        }

        return { text, index, date, hasExplicitZone };
    }

    return null;
};

const stripReminderPhrase = (input: string, match: Candidate): string => {
    const withoutDate =
        input.slice(0, match.index) +
        ' ' +
        input.slice(match.index + match.text.length);

    return withoutDate
        .replace(TRIGGER_WITH_FILLER, ' ')
        .replace(/\s+/g, ' ')
        .replace(/\s+([,.;:!?])/g, '$1')
        .replace(/^[\s,.;:\-–—]+|[\s,.;:\-–—]+$/g, '')
        .replace(EDGE_CONNECTORS, '')
        .replace(/^[\s,.;:\-–—]+|[\s,.;:\-–—]+$/g, '')
        .trim();
};

const capitalizeFirst = (value: string): string =>
    value.charAt(0).toUpperCase() + value.slice(1);

/**
 * Detects a date and/or time in a task name, optionally introduced by
 * "remind me". Returns the name without the date/time (and "remind me") and
 * the reminder instant, or null when there is no usable date/time or the
 * time is in the past.
 */
export const parseReminderFromTaskName = (
    taskName: string,
    options: ParseReminderOptions = {}
): ParsedReminder | null => {
    const input = taskName.trim();
    if (!input) {
        return null;
    }

    const now = options.now ?? new Date();
    const timezone = options.timezone || defaultTimezone();

    let offsetMinutes = getOffsetMinutes(timezone, now);
    let match = parseAtOffset(input, now, offsetMinutes);
    if (!match) {
        return null;
    }

    if (!match.hasExplicitZone) {
        const targetOffset = getOffsetMinutes(timezone, match.date);
        if (targetOffset !== offsetMinutes) {
            offsetMinutes = targetOffset;
            match = parseAtOffset(input, now, offsetMinutes) ?? match;
        }
    }

    if (Number.isNaN(match.date.getTime()) || match.date <= now) {
        return null;
    }

    const cleaned = stripReminderPhrase(input, match);
    return {
        name: cleaned ? capitalizeFirst(cleaned) : input,
        reminderAt: match.date.toISOString(),
    };
};
