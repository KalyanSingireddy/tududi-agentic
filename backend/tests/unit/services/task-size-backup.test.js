const {
    exportUserData,
    importUserData,
} = require('../../../services/backupService');
const { Task, sequelize } = require('../../../models');
const { createTestUser } = require('../../helpers/testUtils');
const {
    parseVTODOToTask,
} = require('../../../modules/caldav/icalendar/vtodo-parser');

describe('task size in backup and sync paths', () => {
    let user;

    beforeEach(async () => {
        user = await createTestUser({
            email: `size_backup_${Date.now()}@example.com`,
        });
    });

    afterAll(async () => {
        await sequelize.close();
    });

    describe('backup', () => {
        it('exports size and restores it on import, including Unset', async () => {
            await Task.create({ name: 'Sized', user_id: user.id, size: 'XL' });
            await Task.create({ name: 'Unsized', user_id: user.id });

            const backup = await exportUserData(user.id);
            const exported = Object.fromEntries(
                backup.data.tasks.map((task) => [task.name, task.size])
            );
            expect(exported).toEqual({ Sized: 'XL', Unsized: null });

            await Task.destroy({ where: { user_id: user.id } });
            const stats = await importUserData(user.id, backup, {
                merge: true,
            });
            expect(stats.tasks.created).toBe(2);

            const restored = await Task.findAll({
                where: { user_id: user.id },
            });
            const bySize = Object.fromEntries(
                restored.map((task) => [task.name, task.size])
            );
            expect(bySize).toEqual({ Sized: 'XL', Unsized: null });
        });

        it('imports a backup written before sizes existed with Unset', async () => {
            const backup = await exportUserData(user.id);
            backup.data.tasks = [
                { uid: 'legacytask0001', name: 'Legacy', status: 0 },
            ];

            await importUserData(user.id, backup, { merge: true });

            const task = await Task.findOne({
                where: { uid: 'legacytask0001' },
            });
            expect(task.size).toBeNull();
        });

        it.each([['XXL'], ['s'], [3], ['']])(
            'imports invalid size %p as Unset instead of failing',
            async (size) => {
                const backup = await exportUserData(user.id);
                backup.data.tasks = [
                    {
                        uid: 'badsizetask001',
                        name: 'Bad size',
                        status: 0,
                        size,
                    },
                ];

                await importUserData(user.id, backup, { merge: true });

                const task = await Task.findOne({
                    where: { uid: 'badsizetask001' },
                });
                expect(task).not.toBeNull();
                expect(task.size).toBeNull();
            }
        );

        it('only imports into the importing user and never changes another user task', async () => {
            const other = await createTestUser({
                email: `size_backup_other_${Date.now()}@example.com`,
            });
            const otherTask = await Task.create({
                name: 'Other user task',
                user_id: other.id,
                size: 'S',
            });

            const backup = await exportUserData(user.id);
            backup.data.tasks = [
                {
                    uid: otherTask.uid,
                    name: 'Hostile',
                    status: 0,
                    size: 'XL',
                },
            ];
            await importUserData(user.id, backup, { merge: true }).catch(
                () => {}
            );

            await otherTask.reload();
            expect(otherTask.size).toBe('S');
            expect(otherTask.name).toBe('Other user task');
        });
    });

    describe('other writers leave size alone', () => {
        it('model default is Unset for tasks created by capture paths', async () => {
            const task = await Task.create({
                name: 'Captured from inbox',
                user_id: user.id,
            });
            expect(task.size).toBeNull();
        });

        it('a CalDAV pull update does not touch size', async () => {
            const task = await Task.create({
                name: 'Local name',
                user_id: user.id,
                size: 'L',
            });
            const remote = await parseVTODOToTask(`BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Test//EN
BEGIN:VTODO
UID:size-caldav-1
SUMMARY:Remote name
DTSTAMP:20260414T120000Z
STATUS:NEEDS-ACTION
END:VTODO
END:VCALENDAR`);
            expect('size' in remote).toBe(false);

            await task.update({ ...remote, user_id: user.id });
            await task.reload();
            expect(task.name).toBe('Remote name');
            expect(task.size).toBe('L');
        });
    });
});
