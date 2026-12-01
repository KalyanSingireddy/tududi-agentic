import { test, expect, Page } from '@playwright/test';

async function loginViaUI(page: Page, baseURL?: string) {
    const appUrl = baseURL ?? process.env.APP_URL ?? 'http://localhost:8080';
    await page.goto(`${appUrl}/login`);
    await page
        .getByTestId('login-email')
        .fill(process.env.E2E_EMAIL || 'test@tududi.com');
    await page
        .getByTestId('login-password')
        .fill(process.env.E2E_PASSWORD || 'password123');
    await page.getByTestId('login-submit').click();
    await page.waitForURL(/\/(dashboard|today)/, { timeout: 10000 });
}

test.describe('Task reminders', () => {
    test('"remind me" in a new task name sets a reminder and cleans the name', async ({
        page,
        context,
        baseURL,
    }) => {
        await loginViaUI(page, baseURL);
        const appUrl =
            baseURL ?? process.env.APP_URL ?? 'http://localhost:8080';
        const unique = `Pay rent ${Date.now()}`;

        await page.goto(`${appUrl}/tasks`);
        const input = page.getByTestId('new-task-input');
        await expect(input).toBeVisible();
        await input.fill(`remind me to ${unique} in 3 hours`);
        await input.press('Enter');

        const row = page
            .locator('.task-item-wrapper')
            .filter({ hasText: unique });
        await expect(row.first()).toBeVisible({ timeout: 10000 });
        await expect(row.first()).not.toContainText('remind me');
        await expect(row.first()).not.toContainText('in 3 hours');
        await expect(
            row.first().getByTestId('task-reminder-indicator').first()
        ).toBeVisible();

        const tasksResponse = await context.request.get(
            `${appUrl}/api/tasks?type=all`
        );
        const payload = await tasksResponse.json();
        const created = (payload.tasks as any[]).find(
            (task) => task.name === unique
        );
        expect(created).toBeTruthy();
        const msUntilReminder =
            new Date(created.reminder_at).getTime() - Date.now();
        expect(msUntilReminder).toBeGreaterThan(2.9 * 60 * 60 * 1000);
        expect(msUntilReminder).toBeLessThan(3.1 * 60 * 60 * 1000);

        await context.request.delete(`${appUrl}/api/task/${created.uid}`);
    });

    test('a time in a new task name sets a reminder without "remind me"', async ({
        page,
        context,
        baseURL,
    }) => {
        await loginViaUI(page, baseURL);
        const appUrl =
            baseURL ?? process.env.APP_URL ?? 'http://localhost:8080';
        const unique = `Call rex ${Date.now()}`;

        await page.goto(`${appUrl}/tasks`);
        const input = page.getByTestId('new-task-input');
        await input.fill(`${unique} tomorrow at 9 pm`);
        await input.press('Enter');

        const row = page
            .locator('.task-item-wrapper')
            .filter({ hasText: unique });
        await expect(row.first()).toBeVisible({ timeout: 10000 });
        await expect(row.first()).not.toContainText('tomorrow');
        await expect(
            row.first().getByTestId('task-reminder-indicator').first()
        ).toBeVisible();

        const tasksResponse = await context.request.get(
            `${appUrl}/api/tasks?type=all`
        );
        const payload = await tasksResponse.json();
        const created = (payload.tasks as any[]).find(
            (task) => task.name === unique
        );
        expect(created).toBeTruthy();
        expect(created.reminder_at).toBeTruthy();

        await context.request.delete(`${appUrl}/api/task/${created.uid}`);
    });

    test('a name without a date keeps its text and has no reminder', async ({
        page,
        context,
        baseURL,
    }) => {
        await loginViaUI(page, baseURL);
        const appUrl =
            baseURL ?? process.env.APP_URL ?? 'http://localhost:8080';
        const name = `Remind me to relax ${Date.now()}`;

        await page.goto(`${appUrl}/tasks`);
        const input = page.getByTestId('new-task-input');
        await input.fill(name);
        await input.press('Enter');

        const row = page
            .locator('.task-item-wrapper')
            .filter({ hasText: name });
        await expect(row.first()).toBeVisible({ timeout: 10000 });
        await expect(
            row.first().getByTestId('task-reminder-indicator')
        ).toHaveCount(0);

        const tasksResponse = await context.request.get(
            `${appUrl}/api/tasks?type=all`
        );
        const payload = await tasksResponse.json();
        const created = (payload.tasks as any[]).find(
            (task) => task.name === name
        );
        expect(created).toBeTruthy();
        expect(created.reminder_at).toBeNull();

        await context.request.delete(`${appUrl}/api/task/${created.uid}`);
    });

    test('a reminder can be cleared from Task Details', async ({
        page,
        context,
        baseURL,
    }) => {
        await loginViaUI(page, baseURL);
        const appUrl =
            baseURL ?? process.env.APP_URL ?? 'http://localhost:8080';
        const name = `Reminder detail ${Date.now()}`;

        const createResponse = await context.request.post(
            `${appUrl}/api/task`,
            {
                data: {
                    name,
                    status: 0,
                    reminder_at: new Date(
                        Date.now() + 2 * 60 * 60 * 1000
                    ).toISOString(),
                },
            }
        );
        expect(createResponse.ok()).toBeTruthy();
        const created = await createResponse.json();

        await page.goto(`${appUrl}/task/${created.uid}`);
        const card = page.getByTestId('task-reminder-card');
        await expect(card).toBeVisible({ timeout: 10000 });
        await expect(card).not.toContainText('No reminder');

        await card.getByTestId('task-reminder-display').click();
        await card.getByTestId('task-reminder-clear').click();
        await expect(card).toContainText('No reminder');

        const getResponse = await context.request.get(
            `${appUrl}/api/task/${created.uid}`
        );
        expect((await getResponse.json()).reminder_at).toBeNull();

        await context.request.delete(`${appUrl}/api/task/${created.uid}`);
    });
});
