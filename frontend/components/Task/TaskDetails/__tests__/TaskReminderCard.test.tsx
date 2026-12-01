import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import TaskReminderCard from '../TaskReminderCard';
import { Task } from '../../../../entities/Task';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (_key: string, fallback: string) => fallback,
    }),
}));

jest.mock('../../../../utils/reminderFormat', () => ({
    formatReminderDateTime: (value: string | null | undefined) =>
        value ? `formatted:${value}` : null,
}));

jest.mock('../../../Shared/DateTimePicker', () => {
    return function MockDateTimePicker(props: {
        value: string;
        onChange: (value: string) => void;
    }) {
        return (
            <input
                data-testid="picker"
                value={props.value}
                onChange={(e) => props.onChange(e.target.value)}
            />
        );
    };
});

const baseTask: Task = {
    id: 1,
    uid: 'abc',
    name: 'Call Sam',
    status: 0,
    completed_at: null,
};

const future = () => new Date(Date.now() + 3600 * 1000).toISOString();
const past = () => new Date(Date.now() - 3600 * 1000).toISOString();

describe('TaskReminderCard', () => {
    it('shows an empty state when there is no reminder', () => {
        render(<TaskReminderCard task={baseTask} onSave={jest.fn()} />);
        expect(screen.getByText('No reminder')).toBeInTheDocument();
    });

    it('shows the reminder time as text', () => {
        const reminder = future();
        render(
            <TaskReminderCard
                task={{ ...baseTask, reminder_at: reminder }}
                onSave={jest.fn()}
            />
        );
        expect(screen.getByText(`formatted:${reminder}`)).toBeInTheDocument();
        expect(screen.queryByText('(Sent)')).not.toBeInTheDocument();
    });

    it('marks a reminder that has already fired', () => {
        render(
            <TaskReminderCard
                task={{
                    ...baseTask,
                    reminder_at: past(),
                    reminder_notified_at: past(),
                }}
                onSave={jest.fn()}
            />
        );
        expect(screen.getByText('(Sent)')).toBeInTheDocument();
    });

    it('saves a new future reminder as an ISO string', async () => {
        const onSave = jest.fn().mockResolvedValue(undefined);
        render(<TaskReminderCard task={baseTask} onSave={onSave} />);

        fireEvent.click(screen.getByTestId('task-reminder-display'));
        const when = future();
        fireEvent.change(screen.getByTestId('picker'), {
            target: { value: when },
        });
        fireEvent.click(screen.getByTestId('task-reminder-save'));

        await waitFor(() => expect(onSave).toHaveBeenCalledWith(when));
        await waitFor(() =>
            expect(screen.queryByTestId('picker')).not.toBeInTheDocument()
        );
    });

    it('rejects a past time and keeps the editor open', async () => {
        const onSave = jest.fn();
        render(<TaskReminderCard task={baseTask} onSave={onSave} />);

        fireEvent.click(screen.getByTestId('task-reminder-display'));
        fireEvent.change(screen.getByTestId('picker'), {
            target: { value: past() },
        });
        fireEvent.click(screen.getByTestId('task-reminder-save'));

        expect(
            await screen.findByText('Choose a time in the future')
        ).toBeInTheDocument();
        expect(onSave).not.toHaveBeenCalled();
        expect(screen.getByTestId('picker')).toBeInTheDocument();
    });

    it('clears an existing reminder', async () => {
        const onSave = jest.fn().mockResolvedValue(undefined);
        render(
            <TaskReminderCard
                task={{ ...baseTask, reminder_at: future() }}
                onSave={onSave}
            />
        );

        fireEvent.click(screen.getByTestId('task-reminder-display'));
        fireEvent.click(screen.getByTestId('task-reminder-clear'));

        await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
    });

    it('does not offer to clear when there is no reminder', () => {
        render(<TaskReminderCard task={baseTask} onSave={jest.fn()} />);
        fireEvent.click(screen.getByTestId('task-reminder-display'));
        expect(
            screen.queryByTestId('task-reminder-clear')
        ).not.toBeInTheDocument();
    });

    it('keeps the editor open when saving fails', async () => {
        const onSave = jest.fn().mockRejectedValue(new Error('boom'));
        render(<TaskReminderCard task={baseTask} onSave={onSave} />);

        fireEvent.click(screen.getByTestId('task-reminder-display'));
        fireEvent.change(screen.getByTestId('picker'), {
            target: { value: future() },
        });
        fireEvent.click(screen.getByTestId('task-reminder-save'));

        await waitFor(() => expect(onSave).toHaveBeenCalled());
        expect(screen.getByTestId('picker')).toBeInTheDocument();
    });
});
