const { Task } = require('../../../models');
const { ValidationError } = require('../../../shared/errors');

const REMINDER_ERROR_MESSAGE =
    'Invalid reminder_at. Use an ISO 8601 date and time with a timezone, or null.';
const ISO_WITH_ZONE =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})$/;

function parsePriority(priority) {
    if (priority === undefined) return null;
    return typeof priority === 'string'
        ? Task.getPriorityValue(priority)
        : priority;
}

const SIZE_ERROR_MESSAGE = `Invalid size. Allowed values are ${Task.SIZES.join(', ')} or null.`;

function parseSize(size) {
    if (size === null) return null;
    if (typeof size === 'string' && Task.SIZES.includes(size)) return size;
    throw new ValidationError(SIZE_ERROR_MESSAGE);
}

function parseStatus(status, defaultStatus = Task.STATUS.NOT_STARTED) {
    if (status === undefined) return defaultStatus;
    return typeof status === 'string' ? Task.getStatusValue(status) : status;
}

function parseReminderAt(value) {
    if (value === null || value === '') return null;
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
    if (typeof value !== 'string' || !ISO_WITH_ZONE.test(value)) {
        throw new ValidationError(REMINDER_ERROR_MESSAGE);
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        throw new ValidationError(REMINDER_ERROR_MESSAGE);
    }
    return parsed;
}

module.exports = {
    parseReminderAt,
    parsePriority,
    parseSize,
    parseStatus,
};
