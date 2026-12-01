const { Sequelize, DataTypes } = require('sequelize');
const migration = require('../../../migrations/20260702000001-add-reminder-notified-at-to-tasks');

describe('add-reminder-notified-at-to-tasks migration', () => {
    let sequelize;
    let queryInterface;

    beforeEach(async () => {
        sequelize = new Sequelize('sqlite::memory:', { logging: false });
        queryInterface = sequelize.getQueryInterface();
        await queryInterface.createTable('tasks', {
            id: {
                type: DataTypes.INTEGER,
                primaryKey: true,
                autoIncrement: true,
            },
            name: { type: DataTypes.STRING, allowNull: false },
            reminder_at: { type: DataTypes.DATE, allowNull: true },
        });
        await queryInterface.bulkInsert('tasks', [
            { name: 'Existing', reminder_at: new Date() },
        ]);
    });

    afterEach(async () => {
        await sequelize.close();
    });

    it('adds a nullable notified column and an index, leaving rows untouched', async () => {
        await migration.up(queryInterface, Sequelize);

        const columns = await queryInterface.describeTable('tasks');
        expect(columns.reminder_notified_at).toBeDefined();
        expect(columns.reminder_notified_at.allowNull).toBe(true);

        const indexes = await queryInterface.showIndex('tasks');
        expect(
            indexes.some((index) => index.name === 'tasks_reminder_due_idx')
        ).toBe(true);

        const [rows] = await sequelize.query(
            'SELECT name, reminder_notified_at FROM tasks'
        );
        expect(rows).toEqual([
            { name: 'Existing', reminder_notified_at: null },
        ]);
    });

    it('can run twice without failing', async () => {
        await migration.up(queryInterface, Sequelize);
        await expect(
            migration.up(queryInterface, Sequelize)
        ).resolves.not.toThrow();
    });

    it('supports down, down again, and up again', async () => {
        await migration.up(queryInterface, Sequelize);
        await migration.down(queryInterface);

        const columns = await queryInterface.describeTable('tasks');
        expect('reminder_notified_at' in columns).toBe(false);
        expect(columns.reminder_at).toBeDefined();

        await expect(migration.down(queryInterface)).resolves.not.toThrow();
        await migration.up(queryInterface, Sequelize);
        expect(
            'reminder_notified_at' in
                (await queryInterface.describeTable('tasks'))
        ).toBe(true);
    });
});
