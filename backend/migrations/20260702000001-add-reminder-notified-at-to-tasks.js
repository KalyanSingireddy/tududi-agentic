'use strict';

const { safeAddColumns, safeAddIndex } = require('../utils/migration-utils');

module.exports = {
    async up(queryInterface, Sequelize) {
        await safeAddColumns(queryInterface, 'tasks', [
            {
                name: 'reminder_notified_at',
                definition: {
                    type: Sequelize.DATE,
                    allowNull: true,
                    defaultValue: null,
                },
            },
        ]);

        await safeAddIndex(
            queryInterface,
            'tasks',
            ['reminder_at', 'reminder_notified_at'],
            { name: 'tasks_reminder_due_idx' }
        );
    },

    async down(queryInterface) {
        const tables = await queryInterface.showAllTables();
        if (!tables.includes('tasks')) return;

        const indexes = await queryInterface.showIndex('tasks');
        if (indexes.some((index) => index.name === 'tasks_reminder_due_idx')) {
            await queryInterface.removeIndex('tasks', 'tasks_reminder_due_idx');
        }

        const tableInfo = await queryInterface.describeTable('tasks');
        if ('reminder_notified_at' in tableInfo) {
            await queryInterface.removeColumn('tasks', 'reminder_notified_at');
        }
    },
};
