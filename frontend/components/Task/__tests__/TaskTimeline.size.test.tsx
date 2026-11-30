import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import TaskTimeline from '../TaskTimeline';
import { getTaskTimeline } from '../../../utils/taskEventService';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, fallback?: string) =>
            typeof fallback === 'string' ? fallback : key,
    }),
    initReactI18next: { type: '3rdParty', init: () => undefined },
}));

jest.mock('../../../utils/taskEventService', () => ({
    ...jest.requireActual('../../../utils/taskEventService'),
    getTaskTimeline: jest.fn(),
}));

const event = (
    id: number,
    oldValue: any,
    newValue: any,
    created_at: string
) => ({
    id,
    task_id: 1,
    user_id: 1,
    event_type: 'size_changed' as const,
    field_name: 'size',
    old_value: oldValue,
    new_value: newValue,
    created_at,
});

describe('TaskTimeline size events', () => {
    it('shows old and new sizes and treats missing values as Unset', async () => {
        (getTaskTimeline as jest.Mock).mockResolvedValue([
            event(1, null, { size: 'S' }, '2026-07-01T10:00:00Z'),
            event(2, { size: 'S' }, { size: 'XL' }, '2026-07-01T11:00:00Z'),
            event(3, { size: 'XL' }, null, '2026-07-01T12:00:00Z'),
        ]);

        render(<TaskTimeline taskUid="task-1" />);

        expect(await screen.findByText('Size: Unset → S')).toBeInTheDocument();
        expect(screen.getByText('Size: S → XL')).toBeInTheDocument();
        expect(screen.getByText('Size: XL → Unset')).toBeInTheDocument();
    });
});
