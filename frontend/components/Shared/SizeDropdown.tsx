import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SizeType } from '../../entities/Task';

export const TASK_SIZES: Exclude<SizeType, null>[] = ['S', 'M', 'L', 'XL'];

interface SizeDropdownProps {
    value?: SizeType;
    canEdit: boolean;
    onChange: (size: SizeType) => Promise<void> | void;
    testId?: string;
    className?: string;
}

const stopEvent = (event: React.SyntheticEvent) => {
    event.stopPropagation();
};

const SizeDropdown: React.FC<SizeDropdownProps> = ({
    value,
    canEdit,
    onChange,
    testId = 'size-control',
    className = '',
}) => {
    const { t } = useTranslation();
    const [isSaving, setIsSaving] = useState(false);
    const currentValue: SizeType = value ?? null;
    const label = t('tasks.size.label', 'Size');

    if (!canEdit) {
        if (!currentValue) return null;
        return (
            <span
                data-testid={`${testId}-readonly`}
                className={`inline-flex items-center text-xs font-medium text-gray-500 dark:text-gray-400 ${className}`}
                title={label}
            >
                {label}: {currentValue}
            </span>
        );
    }

    const handleChange = async (
        event: React.ChangeEvent<HTMLSelectElement>
    ) => {
        const next = (event.target.value || null) as SizeType;
        if (next === currentValue) return;
        setIsSaving(true);
        try {
            await onChange(next);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <span
            className={`inline-flex items-center ${className}`}
            onClick={stopEvent}
            onKeyDown={stopEvent}
            onKeyUp={stopEvent}
            onMouseDown={stopEvent}
        >
            <select
                data-testid={`${testId}-select`}
                aria-label={label}
                title={label}
                value={currentValue ?? ''}
                disabled={isSaving}
                aria-busy={isSaving}
                onChange={handleChange}
                className="rounded-full border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-0.5 text-xs font-medium text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-wait cursor-pointer"
            >
                <option value="">{t('tasks.size.unset', 'Unset')}</option>
                {TASK_SIZES.map((size) => (
                    <option key={size} value={size}>
                        {size}
                    </option>
                ))}
            </select>
        </span>
    );
};

export default SizeDropdown;
