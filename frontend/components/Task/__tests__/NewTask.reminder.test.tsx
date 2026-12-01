import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import NewTask from '../NewTask';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (_key: string, fallback: string) => fallback,
    }),
}));

jest.mock('../../Shared/ToastContext', () => ({
    useToast: () => ({ showErrorToast: jest.fn() }),
}));

jest.mock('../../../utils/profileService', () => ({
    getTaskIntelligenceEnabled: jest.fn().mockResolvedValue(false),
}));

jest.mock('../../../utils/dateUtils', () => ({
    getUserTimezone: () => 'UTC',
}));

const submit = (text: string) => {
    const input = screen.getByTestId('new-task-input');
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: 'Enter' });
};

describe('NewTask reminder detection', () => {
    beforeEach(() => {
        jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
        jest.setSystemTime(new Date('2026-12-01T10:00:00.000Z'));
        localStorage.setItem('taskIntelligenceEnabled', 'false');
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('passes the cleaned name and reminder time for "remind me" names', async () => {
        const onTaskCreate = jest.fn().mockResolvedValue(undefined);
        render(<NewTask onTaskCreate={onTaskCreate} />);

        submit('remind me to call Sam tomorrow 5pm');

        await waitFor(() =>
            expect(onTaskCreate).toHaveBeenCalledWith('Call Sam', {
                reminder_at: '2026-12-02T17:00:00.000Z',
            })
        );
    });

    it('sets a reminder for names with a time but no "remind me"', async () => {
        const onTaskCreate = jest.fn().mockResolvedValue(undefined);
        render(<NewTask onTaskCreate={onTaskCreate} />);

        submit('call rex today at 9 pm');

        await waitFor(() =>
            expect(onTaskCreate).toHaveBeenCalledWith('Call rex', {
                reminder_at: '2026-12-01T21:00:00.000Z',
            })
        );
    });

    it('leaves names without a date or time untouched', async () => {
        const onTaskCreate = jest.fn().mockResolvedValue(undefined);
        render(<NewTask onTaskCreate={onTaskCreate} />);

        submit('Read chapter 5');

        await waitFor(() =>
            expect(onTaskCreate).toHaveBeenCalledWith('Read chapter 5')
        );
        expect(onTaskCreate).toHaveBeenCalledTimes(1);
    });

    it('leaves names with "remind me" but no date untouched', async () => {
        const onTaskCreate = jest.fn().mockResolvedValue(undefined);
        render(<NewTask onTaskCreate={onTaskCreate} />);

        submit('Remind me to water the plants');

        await waitFor(() =>
            expect(onTaskCreate).toHaveBeenCalledWith(
                'Remind me to water the plants'
            )
        );
    });

    it('restores the original text when creation fails', async () => {
        const onTaskCreate = jest.fn().mockRejectedValue(new Error('fail'));
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        render(<NewTask onTaskCreate={onTaskCreate} />);

        submit('remind me to call Sam tomorrow 5pm');

        await waitFor(() =>
            expect(screen.getByTestId('new-task-input')).toHaveValue(
                'remind me to call Sam tomorrow 5pm'
            )
        );
    });
});
