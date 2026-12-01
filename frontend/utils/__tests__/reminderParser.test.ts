import { parseReminderFromTaskName } from '../reminderParser';

// Tuesday 1 Dec 2026, 10:00 in Asia/Kolkata (UTC+5:30)
const NOW = new Date('2026-12-01T04:30:00.000Z');
const KOLKATA = { now: NOW, timezone: 'Asia/Kolkata' };

describe('parseReminderFromTaskName', () => {
    describe('when there is nothing to remind', () => {
        it.each([
            ['trigger without a date or time', 'Remind me to call Sam'],
            ['a name without a date or time', 'Read chapter 5'],
            ['plain numbers', 'Watch season 2 episode 3'],
            ['a month on its own', 'Book flight for March'],
            ['a bare hour without am/pm', 'Meet Sam at 5'],
            ['empty name', ''],
            ['whitespace only', '   '],
        ])('returns null for %s', (_label, name) => {
            expect(parseReminderFromTaskName(name, KOLKATA)).toBeNull();
        });

        it.each([
            ['yesterday', 'Remind me to call Sam yesterday'],
            ['an explicit past date', 'Remind me on 1 Jan 2020 to call Sam'],
            ['an earlier time today with a date', 'remind me today at 9am'],
        ])('returns null when the time is in the past (%s)', (_l, name) => {
            expect(parseReminderFromTaskName(name, KOLKATA)).toBeNull();
        });

        it('does not treat a bare "sat" as a weekday', () => {
            expect(
                parseReminderFromTaskName(
                    'remind me to fix the sat nav',
                    KOLKATA
                )
            ).toBeNull();
        });
    });

    describe('names without "remind me"', () => {
        it.each([
            ['call rex today at 9 pm', 'Call rex', '2026-12-01T15:30:00.000Z'],
            ['call mohit at 10 pm', 'Call mohit', '2026-12-01T16:30:00.000Z'],
            [
                'call mohit at 10.30 am',
                'Call mohit',
                '2026-12-01T05:00:00.000Z',
            ],
            ['Call mom on Sunday', 'Call mom', '2026-12-06T03:30:00.000Z'],
            [
                'Reminder to call Sam tomorrow 5pm',
                'Reminder to call Sam',
                '2026-12-02T11:30:00.000Z',
            ],
        ])('"%s" becomes "%s" with a reminder', (input, name, reminderAt) => {
            expect(parseReminderFromTaskName(input, KOLKATA)).toEqual({
                name,
                reminderAt,
            });
        });

        it('returns null for a time that already passed today', () => {
            expect(
                parseReminderFromTaskName('call mohit today at 9 am', KOLKATA)
            ).toBeNull();
        });
    });

    describe('trigger phrase', () => {
        it.each([
            'remind me to call Sam tomorrow at 5pm',
            'REMIND ME to call Sam tomorrow at 5pm',
            'Remind   me to call Sam tomorrow at 5pm',
            'Call Sam, remind me tomorrow at 5pm',
        ])('is matched case-insensitively: %s', (name) => {
            expect(parseReminderFromTaskName(name, KOLKATA)?.reminderAt).toBe(
                '2026-12-02T11:30:00.000Z'
            );
        });
    });

    describe('absolute and relative dates', () => {
        it('parses tomorrow with a time and cleans the name', () => {
            expect(
                parseReminderFromTaskName(
                    'remind me to call Sam tomorrow 5pm',
                    KOLKATA
                )
            ).toEqual({
                name: 'Call Sam',
                reminderAt: '2026-12-02T11:30:00.000Z',
            });
        });

        it('parses "in N minutes" relative to now', () => {
            expect(
                parseReminderFromTaskName(
                    'remind me to stretch in 30 minutes',
                    KOLKATA
                )
            ).toEqual({
                name: 'Stretch',
                reminderAt: '2026-12-01T05:00:00.000Z',
            });
        });

        it('parses "in N hours"', () => {
            expect(
                parseReminderFromTaskName('remind me in 2 hours', KOLKATA)
                    ?.reminderAt
            ).toBe('2026-12-01T06:30:00.000Z');
        });

        it('parses an ISO date and time in the user timezone', () => {
            expect(
                parseReminderFromTaskName(
                    'remind me 2026-12-05 15:00 to submit the report',
                    KOLKATA
                )
            ).toEqual({
                name: 'Submit the report',
                reminderAt: '2026-12-05T09:30:00.000Z',
            });
        });

        it('parses a weekday as the next occurrence', () => {
            expect(
                parseReminderFromTaskName(
                    'remind me next Monday 9am to plan the week',
                    KOLKATA
                )
            ).toEqual({
                name: 'Plan the week',
                reminderAt: '2026-12-07T03:30:00.000Z',
            });
        });

        it('parses a time of day later today', () => {
            expect(
                parseReminderFromTaskName(
                    'remind me at 11am to ping the team',
                    KOLKATA
                )
            ).toEqual({
                name: 'Ping the team',
                reminderAt: '2026-12-01T05:30:00.000Z',
            });
        });

        it('honours an explicit time zone in the text', () => {
            expect(
                parseReminderFromTaskName(
                    'remind me to join the call tomorrow 3pm EST',
                    KOLKATA
                )?.reminderAt
            ).toBe('2026-12-02T20:00:00.000Z');
        });
    });

    describe('date without a time', () => {
        it('defaults to 9:00 AM in the user timezone', () => {
            expect(
                parseReminderFromTaskName(
                    'remind me on 5 Dec to pay rent',
                    KOLKATA
                )
            ).toEqual({
                name: 'Pay rent',
                reminderAt: '2026-12-05T03:30:00.000Z',
            });
        });

        it('defaults to 9:00 AM for "tomorrow"', () => {
            expect(
                parseReminderFromTaskName(
                    'remind me to renew the passport tomorrow',
                    KOLKATA
                )?.reminderAt
            ).toBe('2026-12-02T03:30:00.000Z');
        });

        it('keeps a time-of-day word instead of the 9:00 AM default', () => {
            expect(
                parseReminderFromTaskName(
                    'remind me to call Sam tonight',
                    KOLKATA
                )?.reminderAt
            ).toBe('2026-12-01T16:30:00.000Z');
        });
    });

    describe('time zones', () => {
        it('interprets the same text in the given zone', () => {
            const text = 'remind me tomorrow 5pm to call Sam';
            expect(
                parseReminderFromTaskName(text, {
                    now: NOW,
                    timezone: 'America/New_York',
                })?.reminderAt
            ).toBe('2026-12-01T22:00:00.000Z');
            expect(
                parseReminderFromTaskName(text, { now: NOW, timezone: 'UTC' })
                    ?.reminderAt
            ).toBe('2026-12-02T17:00:00.000Z');
        });

        it('uses the target date UTC offset across a DST change', () => {
            // New York is UTC-5 on 1 Mar 2027 and UTC-4 from 14 Mar 2027.
            const now = new Date('2027-03-01T15:00:00.000Z');
            expect(
                parseReminderFromTaskName('remind me on 20 Mar 2027 at 9am', {
                    now,
                    timezone: 'America/New_York',
                })?.reminderAt
            ).toBe('2027-03-20T13:00:00.000Z');
        });

        it('uses the user date, not UTC date, to resolve "tomorrow"', () => {
            // 23:30 UTC on 1 Dec is already 2 Dec in Kolkata.
            const now = new Date('2026-12-01T23:30:00.000Z');
            expect(
                parseReminderFromTaskName('remind me tomorrow 9am', {
                    now,
                    timezone: 'Asia/Kolkata',
                })?.reminderAt
            ).toBe('2026-12-03T03:30:00.000Z');
        });
    });

    describe('name cleanup', () => {
        it.each([
            ['remind me to call Sam tomorrow 5pm', 'Call Sam'],
            ['Remind me on 5 Dec to pay rent', 'Pay rent'],
            ['Call Sam remind me tomorrow 5pm', 'Call Sam'],
            ['remind me about the invoice tomorrow 5pm', 'The invoice'],
            ['Buy milk, remind me tomorrow 5pm.', 'Buy milk'],
        ])('turns "%s" into "%s"', (input, expected) => {
            expect(parseReminderFromTaskName(input, KOLKATA)?.name).toBe(
                expected
            );
        });

        it('keeps the original name when nothing else is left', () => {
            expect(
                parseReminderFromTaskName('remind me tomorrow 5pm', KOLKATA)
            ).toEqual({
                name: 'remind me tomorrow 5pm',
                reminderAt: '2026-12-02T11:30:00.000Z',
            });
        });

        it('keeps the original name when only the filler is left', () => {
            expect(
                parseReminderFromTaskName(
                    'Remind me to tomorrow at 5pm',
                    KOLKATA
                )?.name
            ).toBe('Remind me to tomorrow at 5pm');
        });
    });
});
