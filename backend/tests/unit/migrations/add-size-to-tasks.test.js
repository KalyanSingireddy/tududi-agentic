const { Sequelize, DataTypes } = require('sequelize');
const migration = require('../../../migrations/20260701000001-add-size-to-tasks');

describe('add-size-to-tasks migration', () => {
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
        });
        await queryInterface.bulkInsert('tasks', [{ name: 'Existing task' }]);
    });

    afterEach(async () => {
        await sequelize.close();
    });

    it('adds a nullable size column and leaves existing rows unset', async () => {
        await migration.up(queryInterface, Sequelize);

        const columns = await queryInterface.describeTable('tasks');
        expect(columns.size).toBeDefined();
        expect(columns.size.allowNull).toBe(true);

        const [rows] = await sequelize.query('SELECT name, size FROM tasks');
        expect(rows).toEqual([{ name: 'Existing task', size: null }]);
    });

    it('can run twice without failing', async () => {
        await migration.up(queryInterface, Sequelize);
        await expect(
            migration.up(queryInterface, Sequelize)
        ).resolves.not.toThrow();
    });

    it('removes the column on down and tolerates running down twice', async () => {
        await migration.up(queryInterface, Sequelize);
        await migration.down(queryInterface);
        expect('size' in (await queryInterface.describeTable('tasks'))).toBe(
            false
        );
        await expect(migration.down(queryInterface)).resolves.not.toThrow();
    });

    it('supports up, down, up and keeps other data', async () => {
        await migration.up(queryInterface, Sequelize);
        await migration.down(queryInterface);
        await migration.up(queryInterface, Sequelize);

        const [rows] = await sequelize.query('SELECT name, size FROM tasks');
        expect(rows).toEqual([{ name: 'Existing task', size: null }]);
    });
});
