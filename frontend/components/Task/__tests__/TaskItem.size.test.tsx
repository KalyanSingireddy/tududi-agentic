import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import TaskItem from '../TaskItem';
import { Task } from '../../../entities/Task';
import { updateTaskSize } from '../../../utils/tasksService';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string, fallback: string) => fallback }),
    initReactI18next: { type: '3rdParty', init: () => undefined },
}));

const showErrorToast = jest.fn();
jest.mock('../../Shared/ToastContext', () => ({
    useToast: () => ({
        showErrorToast,
        showSuccessToast: jest.fn(),
        showUndoToast: jest.fn(),
    }),
}));

jest.mock('../TaskStatusControl', () => ({
    __esModule: true,
    default: () => <div data-testid="status-control" />,
}));

jest.mock('../../../utils/tasksService', () => ({
    fetchSubtasks: jest.fn().mockResolvedValue([]),
    toggleTaskCompletion: jest.fn(),
    updateTask: jest.fn(),
    updateTaskSize: jest.fn(),
}));

const task: Task = {
    id: 7,
    uid: 'task-7',
    name: 'Plan sprint',
    status: 0,
    completed_at: null,
    size: null,
    can_edit: true,
};

const renderItem = (
    overrides: Partial<Task> = {},
    onTaskCompletionToggle?: (task: Task) => void
) => {
    const onTaskUpdate = jest.fn().mockResolvedValue(undefined);
    render(
        <MemoryRouter>
            <TaskItem
                task={{ ...task, ...overrides }}
                onTaskUpdate={onTaskUpdate}
                onTaskCompletionToggle={onTaskCompletionToggle}
                onTaskDelete={jest.fn()}
                projects={[]}
            />
        </MemoryRouter>
    );
    return { onTaskUpdate };
};

describe('TaskItem size changes', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('saves immediately, then shows the confirmed size and informs the list', async () => {
        (updateTaskSize as jest.Mock).mockResolvedValue({
            ...task,
            size: 'M',
            can_edit: true,
        });
        const onTaskCompletionToggle = jest.fn();
        const { onTaskUpdate } = renderItem({}, onTaskCompletionToggle);

        fireEvent.change(screen.getByTestId('size-control-desktop-select'), {
            target: { value: 'M' },
        });

        await waitFor(() =>
            expect(updateTaskSize).toHaveBeenCalledWith('task-7', 'M')
        );
        await waitFor(() =>
            expect(
                screen.getByTestId('size-control-desktop-select')
            ).toHaveValue('M')
        );
        expect(onTaskCompletionToggle).toHaveBeenCalledWith(
            expect.objectContaining({ id: 7, size: 'M', can_edit: true })
        );
        expect(onTaskUpdate).not.toHaveBeenCalled();
        expect(showErrorToast).not.toHaveBeenCalled();
    });

    it('can clear the size back to Unset', async () => {
        (updateTaskSize as jest.Mock).mockResolvedValue({
            ...task,
            size: null,
        });
        renderItem({ size: 'L' });

        fireEvent.change(screen.getByTestId('size-control-desktop-select'), {
            target: { value: '' },
        });

        await waitFor(() =>
            expect(updateTaskSize).toHaveBeenCalledWith('task-7', null)
        );
        await waitFor(() =>
            expect(
                screen.getByTestId('size-control-desktop-select')
            ).toHaveValue('')
        );
    });

    it('keeps the old size and shows an error toast when saving fails', async () => {
        (updateTaskSize as jest.Mock).mockRejectedValue(new Error('boom'));
        const onTaskCompletionToggle = jest.fn();
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        renderItem({ size: 'S' }, onTaskCompletionToggle);

        fireEvent.change(screen.getByTestId('size-control-desktop-select'), {
            target: { value: 'XL' },
        });

        await waitFor(() =>
            expect(showErrorToast).toHaveBeenCalledWith(
                'Failed to update task size.'
            )
        );
        expect(screen.getByTestId('size-control-desktop-select')).toHaveValue(
            'S'
        );
        expect(onTaskCompletionToggle).not.toHaveBeenCalled();
    });

    it('shows read-only text for users without edit permission', () => {
        renderItem({ can_edit: false, size: 'L' });
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        expect(
            screen.getByTestId('size-control-desktop-readonly')
        ).toHaveTextContent('Size: L');
    });
});
