const {
    exportUserData,
    importUserData,
} = require('../../../services/backupService');
const { Task, sequelize } = require('../../../models');
const { createTestUser } = require('../../helpers/testUtils');

describe('task reminder in backup', () => {
    let user;

    beforeEach(async () => {
        user = await createTestUser({
            email: `reminder_backup_${Date.now()}@example.com`,
        });
    });

    afterAll(async () => {
        await sequelize.close();
    });

    const importTasks = async (tasks) => {
        const backup = await exportUserData(user.id);
        backup.data.tasks = tasks;
        await importUserData(user.id, backup, { merge: true });
    };

    it('exports reminder_at and restores a future reminder as pending', async () => {
        const at = new Date(Date.now() + 3600 * 1000);
        await Task.create({
            name: 'Future',
            user_id: user.id,
            reminder_at: at,
        });

        const backup = await exportUserData(user.id);
        expect(new Date(backup.data.tasks[0].reminder_at).toISOString()).toBe(
            at.toISOString()
        );

        await Task.destroy({ where: { user_id: user.id } });
        await importUserData(user.id, backup, { merge: true });

        const restored = await Task.findOne({ where: { user_id: user.id } });
        expect(restored.reminder_at.toISOString()).toBe(at.toISOString());
        expect(restored.reminder_notified_at).toBeNull();
    });

    it('does not re-fire an imported reminder that is already in the past', async () => {
        await importTasks([
            {
                uid: 'pastreminder001',
                name: 'Old',
                status: 0,
                reminder_at: new Date(Date.now() - 3600 * 1000).toISOString(),
            },
        ]);

        const task = await Task.findOne({ where: { uid: 'pastreminder001' } });
        expect(task.reminder_at).not.toBeNull();
        expect(task.reminder_notified_at).not.toBeNull();
    });

    it('keeps the notified marker from the backup', async () => {
        const notified = new Date(Date.now() - 1800 * 1000);
        await importTasks([
            {
                uid: 'notifiedremind01',
                name: 'Done',
                status: 0,
                reminder_at: new Date(Date.now() - 3600 * 1000).toISOString(),
                reminder_notified_at: notified.toISOString(),
            },
        ]);

        const task = await Task.findOne({ where: { uid: 'notifiedremind01' } });
        expect(task.reminder_notified_at.toISOString()).toBe(
            notified.toISOString()
        );
    });

    it.each([['garbage'], [''], [null]])(
        'imports invalid reminder %p as no reminder',
        async (value) => {
            await importTasks([
                {
                    uid: 'badreminder0001',
                    name: 'Bad',
                    status: 0,
                    reminder_at: value,
                },
            ]);

            const task = await Task.findOne({
                where: { uid: 'badreminder0001' },
            });
            expect(task).not.toBeNull();
            expect(task.reminder_at).toBeNull();
            expect(task.reminder_notified_at).toBeNull();
        }
    );
});
