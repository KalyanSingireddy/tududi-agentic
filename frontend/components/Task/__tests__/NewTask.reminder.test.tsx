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

    it('leaves ordinary names untouched', async () => {
        const onTaskCreate = jest.fn().mockResolvedValue(undefined);
        render(<NewTask onTaskCreate={onTaskCreate} />);

        submit('Call Sam tomorrow 5pm');

        await waitFor(() =>
            expect(onTaskCreate).toHaveBeenCalledWith('Call Sam tomorrow 5pm')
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
