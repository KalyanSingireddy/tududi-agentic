const { Task, Notification, User } = require('../../models');
const { Op } = require('sequelize');
const { logError } = require('../../services/logService');
const {
    shouldSendInAppNotification,
} = require('../../utils/notificationPreferences');

const NOT_DONE_STATUSES = [
    Task.STATUS.NOT_STARTED,
    Task.STATUS.IN_PROGRESS,
    Task.STATUS.WAITING,
    Task.STATUS.PLANNED,
];

async function claimReminder(task, now) {
    const [claimed] = await Task.update(
        { reminder_notified_at: now },
        { where: { id: task.id, reminder_notified_at: null } }
    );
    return claimed > 0;
}

async function releaseReminder(task) {
    await Task.update(
        { reminder_notified_at: null },
        { where: { id: task.id } }
    );
}

/**
 * Send an in-app notification for every task whose reminder time has been
 * reached and that has not been notified yet. Each reminder fires once.
 */
async function checkReminders(now = new Date()) {
    try {
        const dueTasks = await Task.findAll({
            where: {
                reminder_at: { [Op.not]: null, [Op.lte]: now },
                reminder_notified_at: null,
                status: { [Op.in]: NOT_DONE_STATUSES },
            },
            include: [
                {
                    model: User,
                    attributes: [
                        'id',
                        'email',
                        'name',
                        'notification_preferences',
                    ],
                },
            ],
        });

        let notificationsCreated = 0;

        for (const task of dueTasks) {
            let claimed = false;
            try {
                claimed = await claimReminder(task, now);
                if (!claimed) continue;

                if (!shouldSendInAppNotification(task.User, 'reminder')) {
                    continue;
                }

                await Notification.createNotification({
                    userId: task.user_id,
                    type: 'reminder',
                    title: 'Reminder',
                    message: `Reminder: "${task.name}"`,
                    level: 'info',
                    sources: [],
                    data: {
                        taskUid: task.uid,
                        taskName: task.name,
                        reminderAt: task.reminder_at,
                    },
                    sentAt: now,
                });

                notificationsCreated++;
            } catch (error) {
                logError(`Error sending reminder for task ${task.id}:`, error);
                if (claimed) {
                    try {
                        await releaseReminder(task);
                    } catch (releaseError) {
                        logError(
                            `Error releasing reminder for task ${task.id}:`,
                            releaseError
                        );
                    }
                }
            }
        }

        return {
            success: true,
            tasksProcessed: dueTasks.length,
            notificationsCreated,
        };
    } catch (error) {
        logError('Error checking task reminders:', error);
        throw error;
    }
}

module.exports = { checkReminders };
