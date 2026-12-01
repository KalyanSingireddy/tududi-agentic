import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import TaskHeader from '../TaskHeader';
import { Task } from '../../../entities/Task';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string, fallback: string) => fallback }),
    initReactI18next: { type: '3rdParty', init: () => undefined },
}));

jest.mock('../TaskStatusControl', () => ({
    __esModule: true,
    default: () => <div data-testid="status-control" />,
}));

jest.mock('../../../utils/tasksService', () => ({
    fetchSubtasks: jest.fn().mockResolvedValue([]),
}));

const baseTask: Task = {
    id: 1,
    uid: 'task-1',
    name: 'Write report',
    status: 0,
    completed_at: null,
};

const renderHeader = (
    task: Partial<Task>,
    props: Partial<React.ComponentProps<typeof TaskHeader>> = {}
) =>
    render(
        <MemoryRouter>
            <TaskHeader
                task={{ ...baseTask, ...task }}
                onTaskClick={jest.fn()}
                onToggleCompletion={jest.fn()}
                onSizeChange={jest.fn().mockResolvedValue(undefined)}
                {...props}
            />
        </MemoryRouter>
    );

describe('TaskHeader size control', () => {
    it('shows an editable Unset control on desktop and mobile when the user can edit', () => {
        renderHeader({ can_edit: true, size: null });
        const desktop = screen.getByTestId('size-control-desktop-select');
        const mobile = screen.getByTestId('size-control-mobile-select');
        expect(desktop).toHaveValue('');
        expect(mobile).toHaveValue('');
        expect(screen.getAllByText('Unset').length).toBeGreaterThan(0);
    });

    it('shows the current size in the editable control', () => {
        renderHeader({ can_edit: true, size: 'L' });
        expect(screen.getByTestId('size-control-desktop-select')).toHaveValue(
            'L'
        );
        expect(screen.getByTestId('size-control-mobile-select')).toHaveValue(
            'L'
        );
    });

    it('shows plain text for read-only viewers', () => {
        renderHeader({ can_edit: false, size: 'M' });
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        expect(
            screen.getByTestId('size-control-desktop-readonly')
        ).toHaveTextContent('Size: M');
        expect(
            screen.getByTestId('size-control-mobile-readonly')
        ).toHaveTextContent('Size: M');
    });

    it('shows nothing for read-only viewers when size is unset', () => {
        renderHeader({ can_edit: false, size: null });
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        expect(screen.queryByText(/Size:/)).not.toBeInTheDocument();
        expect(screen.queryByText('Unset')).not.toBeInTheDocument();
    });

    it('treats a missing can_edit flag as read-only', () => {
        renderHeader({ size: 'S' });
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        expect(
            screen.getByTestId('size-control-desktop-readonly')
        ).toBeInTheDocument();
    });

    it('is read-only when no save handler is provided', () => {
        renderHeader(
            { can_edit: true, size: 'S' },
            { onSizeChange: undefined }
        );
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    });

    it('saves through onSizeChange without opening the task', async () => {
        const onTaskClick = jest.fn();
        const onSizeChange = jest.fn().mockResolvedValue(undefined);
        renderHeader(
            { can_edit: true, size: null },
            { onTaskClick, onSizeChange }
        );

        const select = screen.getByTestId('size-control-desktop-select');
        fireEvent.click(select);
        fireEvent.keyDown(select, { key: 'Enter' });
        fireEvent.change(select, { target: { value: 'XL' } });

        await waitFor(() => expect(onSizeChange).toHaveBeenCalledWith('XL'));
        expect(onTaskClick).not.toHaveBeenCalled();
    });

    it('does not depend on or change priority display', () => {
        renderHeader({ can_edit: true, size: 'M', priority: 'high' });
        expect(screen.getByTestId('size-control-desktop-select')).toHaveValue(
            'M'
        );
        renderHeader({ can_edit: true, size: null, priority: 'low' });
        expect(
            screen.getAllByTestId('size-control-desktop-select')[1]
        ).toHaveValue('');
    });
});
