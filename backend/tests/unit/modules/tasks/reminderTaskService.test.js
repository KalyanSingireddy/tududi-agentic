const { Task, Notification, User } = require('../../../../models');
const {
    checkReminders,
} = require('../../../../modules/tasks/reminderTaskService');
const bcrypt = require('bcrypt');

describe('reminderTaskService', () => {
    let user;
    const minutesFromNow = (minutes) =>
        new Date(Date.now() + minutes * 60 * 1000);

    beforeEach(async () => {
        await Notification.destroy({ where: {} });
        user = await User.create({
            email: `reminder_${Date.now()}@example.com`,
            password_digest: await bcrypt.hash('password123', 10),
        });
    });

    const createTask = (attrs = {}) =>
        Task.create({
            name: 'Call Sam',
            user_id: user.id,
            status: Task.STATUS.NOT_STARTED,
            reminder_at: minutesFromNow(-1),
            ...attrs,
        });

    const reminderNotifications = () =>
        Notification.findAll({
            where: { user_id: user.id, type: 'reminder' },
        });

    it('sends one in-app notification linking to the task when the time is reached', async () => {
        const task = await createTask();

        const result = await checkReminders();

        expect(result.notificationsCreated).toBe(1);
        const notifications = await reminderNotifications();
        expect(notifications).toHaveLength(1);
        expect(notifications[0].message).toContain('Call Sam');
        expect(notifications[0].data.taskUid).toBe(task.uid);

        await task.reload();
        expect(task.reminder_notified_at).not.toBeNull();
    });

    it('does not send the same reminder twice', async () => {
        await createTask();

        await checkReminders();
        const second = await checkReminders();

        expect(second.notificationsCreated).toBe(0);
        expect(await reminderNotifications()).toHaveLength(1);
    });

    it('does not send reminders that are still in the future', async () => {
        const task = await createTask({ reminder_at: minutesFromNow(30) });

        const result = await checkReminders();

        expect(result.notificationsCreated).toBe(0);
        await task.reload();
        expect(task.reminder_notified_at).toBeNull();
    });

    it('catches up on reminders that became due while the scheduler was down', async () => {
        await createTask({ reminder_at: minutesFromNow(-180) });

        const result = await checkReminders();

        expect(result.notificationsCreated).toBe(1);
    });

    it.each([
        ['done', Task.STATUS.DONE],
        ['archived', Task.STATUS.ARCHIVED],
        ['cancelled', Task.STATUS.CANCELLED],
    ])('does not remind for %s tasks', async (_label, status) => {
        await createTask({ status });

        const result = await checkReminders();

        expect(result.notificationsCreated).toBe(0);
        expect(await reminderNotifications()).toHaveLength(0);
    });

    it.each([
        ['in progress', Task.STATUS.IN_PROGRESS],
        ['waiting', Task.STATUS.WAITING],
        ['planned', Task.STATUS.PLANNED],
    ])('reminds for %s tasks', async (_label, status) => {
        await createTask({ status });

        const result = await checkReminders();

        expect(result.notificationsCreated).toBe(1);
    });

    it('does not remind for tasks without a reminder', async () => {
        await createTask({ reminder_at: null });

        const result = await checkReminders();

        expect(result.tasksProcessed).toBe(0);
    });

    it('marks the reminder as handled without notifying when in-app reminders are off', async () => {
        await user.update({
            notification_preferences: {
                reminders: {
                    inApp: false,
                    email: false,
                    push: false,
                    telegram: false,
                },
            },
        });
        const task = await createTask();

        const result = await checkReminders();

        expect(result.notificationsCreated).toBe(0);
        expect(await reminderNotifications()).toHaveLength(0);
        await task.reload();
        expect(task.reminder_notified_at).not.toBeNull();
    });

    it('defaults to in-app delivery for users without a reminders preference', async () => {
        await user.update({
            notification_preferences: {
                dueTasks: {
                    inApp: false,
                    email: false,
                    push: false,
                    telegram: false,
                },
            },
        });
        await createTask();

        const result = await checkReminders();

        expect(result.notificationsCreated).toBe(1);
    });

    it('fires again after the reminder time is changed to a new time', async () => {
        const task = await createTask();
        await checkReminders();

        await task.update({ reminder_at: minutesFromNow(-1) });
        await task.reload();
        expect(task.reminder_notified_at).toBeNull();

        const result = await checkReminders();
        expect(result.notificationsCreated).toBe(1);
        expect(await reminderNotifications()).toHaveLength(2);
    });

    it('keeps the notified marker when unrelated fields change', async () => {
        const task = await createTask();
        await checkReminders();

        await task.reload();
        await task.update({ name: 'Renamed' });
        await task.reload();

        expect(task.reminder_notified_at).not.toBeNull();
        const result = await checkReminders();
        expect(result.notificationsCreated).toBe(0);
    });

    it('does not send twice when two checks run at the same time', async () => {
        await createTask();

        const [first, second] = await Promise.all([
            checkReminders(),
            checkReminders(),
        ]);

        expect(first.notificationsCreated + second.notificationsCreated).toBe(
            1
        );
        expect(await reminderNotifications()).toHaveLength(1);
    });

    it('lets the next run retry when creating the notification fails', async () => {
        const task = await createTask();
        const spy = jest
            .spyOn(Notification, 'createNotification')
            .mockRejectedValueOnce(new Error('boom'));

        const failed = await checkReminders();
        expect(failed.notificationsCreated).toBe(0);
        await task.reload();
        expect(task.reminder_notified_at).toBeNull();

        spy.mockRestore();
        const retried = await checkReminders();
        expect(retried.notificationsCreated).toBe(1);
    });
});
