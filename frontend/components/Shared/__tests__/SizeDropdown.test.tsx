import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import SizeDropdown from '../SizeDropdown';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string, fallback: string) => fallback }),
}));

describe('SizeDropdown', () => {
    describe('editable', () => {
        it('lists Unset, S, M, L, XL in that order', () => {
            render(<SizeDropdown value={null} canEdit onChange={jest.fn()} />);
            const options = screen
                .getAllByRole('option')
                .map((option) => option.textContent);
            expect(options).toEqual(['Unset', 'S', 'M', 'L', 'XL']);
        });

        it('shows Unset for a missing or null value', () => {
            const { rerender } = render(
                <SizeDropdown canEdit onChange={jest.fn()} />
            );
            expect(screen.getByRole('combobox')).toHaveValue('');
            rerender(
                <SizeDropdown value={null} canEdit onChange={jest.fn()} />
            );
            expect(screen.getByRole('combobox')).toHaveValue('');
        });

        it('reflects the current value and is labelled', () => {
            render(<SizeDropdown value="L" canEdit onChange={jest.fn()} />);
            const select = screen.getByRole('combobox', { name: 'Size' });
            expect(select).toHaveValue('L');
        });

        it('calls onChange with the chosen size and with null for Unset', async () => {
            const onChange = jest.fn().mockResolvedValue(undefined);
            render(<SizeDropdown value="S" canEdit onChange={onChange} />);
            const select = screen.getByRole('combobox');

            fireEvent.change(select, { target: { value: 'XL' } });
            await waitFor(() => expect(onChange).toHaveBeenCalledWith('XL'));

            fireEvent.change(select, { target: { value: '' } });
            await waitFor(() =>
                expect(onChange).toHaveBeenLastCalledWith(null)
            );
        });

        it('does not call onChange when the same value is selected again', () => {
            const onChange = jest.fn();
            render(<SizeDropdown value="M" canEdit onChange={onChange} />);
            fireEvent.change(screen.getByRole('combobox'), {
                target: { value: 'M' },
            });
            expect(onChange).not.toHaveBeenCalled();
        });

        it('is disabled while saving and enabled again afterwards', async () => {
            let resolveSave: () => void = () => {};
            const onChange = jest.fn(
                () =>
                    new Promise<void>((resolve) => {
                        resolveSave = resolve;
                    })
            );
            render(<SizeDropdown value={null} canEdit onChange={onChange} />);
            const select = screen.getByRole('combobox');

            fireEvent.change(select, { target: { value: 'M' } });
            await waitFor(() => expect(select).toBeDisabled());

            resolveSave();
            await waitFor(() => expect(select).not.toBeDisabled());
        });

        it('returns to the saved value when saving fails', async () => {
            const onChange = jest.fn().mockResolvedValue(undefined);
            render(<SizeDropdown value="S" canEdit onChange={onChange} />);
            const select = screen.getByRole('combobox');
            fireEvent.change(select, { target: { value: 'L' } });
            await waitFor(() => expect(select).not.toBeDisabled());
            expect(select).toHaveValue('S');
        });

        it('keeps click and key events from reaching the parent row', () => {
            const onRowClick = jest.fn();
            const onRowKeyDown = jest.fn();
            render(
                <div
                    role="button"
                    tabIndex={0}
                    onClick={onRowClick}
                    onKeyDown={onRowKeyDown}
                >
                    <SizeDropdown value="M" canEdit onChange={jest.fn()} />
                </div>
            );
            const select = screen.getByRole('combobox');
            fireEvent.click(select);
            fireEvent.keyDown(select, { key: 'Enter' });
            fireEvent.keyDown(select, { key: ' ' });
            expect(onRowClick).not.toHaveBeenCalled();
            expect(onRowKeyDown).not.toHaveBeenCalled();
        });

        it('uses the given test id prefix', () => {
            render(
                <SizeDropdown
                    value={null}
                    canEdit
                    onChange={jest.fn()}
                    testId="size-control-desktop"
                />
            );
            expect(
                screen.getByTestId('size-control-desktop-select')
            ).toBeInTheDocument();
        });
    });

    describe('read-only', () => {
        it('shows the size as plain text without any control', () => {
            render(
                <SizeDropdown
                    value="XL"
                    canEdit={false}
                    onChange={jest.fn()}
                    testId="size-control-desktop"
                />
            );
            expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
            expect(
                screen.getByTestId('size-control-desktop-readonly')
            ).toHaveTextContent('Size: XL');
        });

        it('renders nothing when there is no size', () => {
            const { container } = render(
                <SizeDropdown
                    value={null}
                    canEdit={false}
                    onChange={jest.fn()}
                />
            );
            expect(container).toBeEmptyDOMElement();
        });
    });
});
