const { Task } = require('../../../models');
const { ValidationError } = require('../../../shared/errors');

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

module.exports = {
    parsePriority,
    parseSize,
    parseStatus,
};
