import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BellIcon } from '@heroicons/react/24/outline';
import DateTimePicker from '../../Shared/DateTimePicker';
import { Task } from '../../../entities/Task';
import { formatReminderDateTime } from '../../../utils/reminderFormat';

interface TaskReminderCardProps {
    task: Task;
    onSave: (reminderAt: string | null) => Promise<void>;
}

const TaskReminderCard: React.FC<TaskReminderCardProps> = ({
    task,
    onSave,
}) => {
    const { t } = useTranslation();
    const [isEditing, setIsEditing] = useState(false);
    const [value, setValue] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const reminderLabel = formatReminderDateTime(task.reminder_at);
    const wasSent = Boolean(task.reminder_at && task.reminder_notified_at);

    const startEdit = () => {
        setValue(task.reminder_at || '');
        setError(null);
        setIsEditing(true);
    };

    const cancel = () => {
        setIsEditing(false);
        setError(null);
    };

    const persist = async (reminderAt: string | null) => {
        setSaving(true);
        try {
            await onSave(reminderAt);
            setIsEditing(false);
            setError(null);
        } catch {
            // The parent shows the error toast; keep the editor open.
        } finally {
            setSaving(false);
        }
    };

    const handleSave = async () => {
        if (!value) {
            if (task.reminder_at) {
                await persist(null);
            } else {
                cancel();
            }
            return;
        }

        const date = new Date(value);
        if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
            setError(
                t('task.reminderPastError', 'Choose a time in the future')
            );
            return;
        }

        if (value === task.reminder_at) {
            cancel();
            return;
        }

        await persist(date.toISOString());
    };

    return (
        <div data-testid="task-reminder-card">
            <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                {t('task.reminder', 'Reminder')}
            </h4>
            <div className="rounded-lg shadow-sm bg-white dark:bg-gray-900 border-2 border-gray-50 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700 p-4 transition-colors">
                {isEditing ? (
                    <div className="space-y-3">
                        <div className="overflow-visible">
                            <DateTimePicker
                                value={value}
                                onChange={(next) => {
                                    setValue(next);
                                    setError(null);
                                }}
                                placeholder={t(
                                    'task.reminderPlaceholder',
                                    'Select reminder date and time'
                                )}
                            />
                        </div>
                        {error && (
                            <p
                                className="text-sm text-red-600 dark:text-red-400"
                                role="alert"
                                data-testid="task-reminder-error"
                            >
                                {error}
                            </p>
                        )}
                        <div className="flex flex-wrap justify-end gap-2">
                            {task.reminder_at && (
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => persist(null)}
                                    className="px-4 py-2 text-sm bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 rounded hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors disabled:opacity-50"
                                    data-testid="task-reminder-clear"
                                >
                                    {t('task.clearReminder', 'Clear reminder')}
                                </button>
                            )}
                            <button
                                type="button"
                                disabled={saving}
                                onClick={handleSave}
                                className="px-4 py-2 text-sm bg-green-600 dark:bg-green-500 text-white rounded hover:bg-green-700 dark:hover:bg-green-600 transition-colors disabled:opacity-50"
                                data-testid="task-reminder-save"
                            >
                                {t('common.save', 'Save')}
                            </button>
                            <button
                                type="button"
                                disabled={saving}
                                onClick={cancel}
                                className="px-4 py-2 text-sm bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-gray-100 rounded hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors disabled:opacity-50"
                            >
                                {t('common.cancel', 'Cancel')}
                            </button>
                        </div>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={startEdit}
                        className="flex w-full items-center justify-between text-left"
                        data-testid="task-reminder-display"
                    >
                        {reminderLabel ? (
                            <div className="flex items-center space-x-2 flex-1 min-w-0 text-gray-900 dark:text-gray-100">
                                <BellIcon className="h-4 w-4 flex-shrink-0 text-gray-500 dark:text-gray-400" />
                                <span className="text-sm font-medium">
                                    {reminderLabel}
                                </span>
                                {wasSent && (
                                    <span className="text-sm italic text-gray-500 dark:text-gray-400">
                                        ({t('task.reminderSent', 'Sent')})
                                    </span>
                                )}
                            </div>
                        ) : (
                            <span className="text-sm text-gray-500 dark:text-gray-400 italic">
                                {t('task.noReminder', 'No reminder')}
                            </span>
                        )}
                    </button>
                )}
            </div>
        </div>
    );
};

export default TaskReminderCard;
