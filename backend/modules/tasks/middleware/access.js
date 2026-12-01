const { hasAccess } = require('../../../middleware/authorize');
const taskRepository = require('../repository');

const requireTaskExists = async (req, res, next) => {
    try {
        const task = await taskRepository.findByUidOnly(req.params.uid);
        if (!task) {
            return res.status(404).json({ error: 'Task not found.' });
        }
        return next();
    } catch (error) {
        return next(error);
    }
};

const requireTaskReadAccess = hasAccess(
    'ro',
    'task',
    async (req) => {
        return req.params.uid;
    },
    { notFoundMessage: 'Task not found.' }
);

const requireTaskWriteAccess = hasAccess(
    'rw',
    'task',
    async (req) => {
        return req.params.uid;
    },
    { notFoundMessage: 'Task not found.' }
);

module.exports = {
    requireTaskExists,
    requireTaskReadAccess,
    requireTaskWriteAccess,
};
