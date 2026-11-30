import { test, expect, Page } from '@playwright/test';

test.describe('Task size', () => {
    async function loginViaUI(page: Page, baseURL?: string) {
        const appUrl =
            baseURL ?? process.env.APP_URL ?? 'http://localhost:8080';
        await page.goto(`${appUrl}/login`);
        await page
            .getByTestId('login-email')
            .fill(process.env.E2E_EMAIL || 'test@tududi.com');
        await page
            .getByTestId('login-password')
            .fill(process.env.E2E_PASSWORD || 'password123');
        await page.getByTestId('login-submit').click();
        await page.waitForURL(/\/(dashboard|today)/, { timeout: 10000 });
        return appUrl;
    }

    async function createTask(
        page: Page,
        appUrl: string,
        data: Record<string, unknown>
    ) {
        const response = await page
            .context()
            .request.post(`${appUrl}/api/task`, {
                data,
            });
        expect(response.ok()).toBeTruthy();
        return response.json();
    }

    test('changes size from the task list and Task Details and keeps priority separate', async ({
        page,
        baseURL,
    }) => {
        const appUrl = await loginViaUI(page, baseURL);
        const name = `Sized task ${Date.now()}`;
        const task = await createTask(page, appUrl, {
            name,
            status: 1,
            priority: 2,
        });

        try {
            await page.goto(`${appUrl}/today`);
            const row = page
                .getByTestId('planned-section')
                .getByTestId(`task-item-${task.id}`);
            await expect(row).toBeVisible({ timeout: 10000 });

            const select = row.getByTestId('size-control-desktop-select');
            await expect(select).toHaveValue('');

            const saved = page.waitForResponse(
                (response) =>
                    response.url().includes(`/api/task/${task.uid}/size`) &&
                    response.request().method() === 'PATCH'
            );
            await select.selectOption('M');
            expect((await saved).status()).toBe(200);
            await expect(select).toHaveValue('M');

            await expect(page).toHaveURL(/\/today/);

            await page.reload();
            const reloadedRow = page
                .getByTestId('planned-section')
                .getByTestId(`task-item-${task.id}`);
            await expect(
                reloadedRow.getByTestId('size-control-desktop-select')
            ).toHaveValue('M');

            await reloadedRow
                .getByText(name)
                .filter({ visible: true })
                .first()
                .click();
            await expect(page).toHaveURL(new RegExp(`/task/${task.uid}`));

            const detailsSelect = page.getByTestId(
                'size-control-details-select'
            );
            await expect(detailsSelect).toHaveValue('M');
            await detailsSelect.selectOption('XL');
            await expect(detailsSelect).toHaveValue('XL');
            await page.getByRole('button', { name: 'Activity' }).click();
            await expect(page.getByText('Size: M → XL')).toBeVisible();

            await detailsSelect.selectOption('');
            await expect(detailsSelect).toHaveValue('');
            await expect(page.getByText('Size: XL → Unset')).toBeVisible();

            const stored = await page
                .context()
                .request.get(`${appUrl}/api/task/${task.uid}`);
            const body = await stored.json();
            expect(body.size).toBeNull();
            expect(body.priority).toBe(2);
        } finally {
            await page
                .context()
                .request.delete(`${appUrl}/api/task/${task.uid}`);
        }
    });

    test('rejects an invalid size through the API', async ({
        page,
        baseURL,
    }) => {
        const appUrl = await loginViaUI(page, baseURL);
        const task = await createTask(page, appUrl, {
            name: `Invalid size ${Date.now()}`,
        });

        try {
            const response = await page
                .context()
                .request.patch(`${appUrl}/api/task/${task.uid}/size`, {
                    data: { size: 'XXL' },
                });
            expect(response.status()).toBe(400);
        } finally {
            await page
                .context()
                .request.delete(`${appUrl}/api/task/${task.uid}`);
        }
    });
});
