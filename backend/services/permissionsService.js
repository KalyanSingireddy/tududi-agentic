const { Op } = require('sequelize');
const { Project, Task, Note, Permission } = require('../models');
const { isAdmin } = require('./rolesService');

const ACCESS = { NONE: 'none', RO: 'ro', RW: 'rw', ADMIN: 'admin' };

async function getSharedUidsForUser(resourceType, userId) {
    const rows = await Permission.findAll({
        where: { user_id: userId, resource_type: resourceType },
        attributes: ['resource_uid'],
        raw: true,
    });
    const set = new Set(rows.map((r) => r.resource_uid));
    return Array.from(set);
}

async function getAccess(userId, resourceType, resourceUid) {
    if (await isAdmin(userId)) return ACCESS.ADMIN;

    // ownership via model
    if (resourceType === 'project') {
        const proj = await Project.findOne({
            where: { uid: resourceUid },
            attributes: ['user_id'],
            raw: true,
        });
        if (!proj) return ACCESS.NONE;
        if (proj.user_id === userId) return ACCESS.RW;
    } else if (resourceType === 'task') {
        const t = await Task.findOne({
            where: { uid: resourceUid },
            attributes: ['user_id', 'project_id'],
            raw: true,
        });
        if (!t) return ACCESS.NONE;
        if (t.user_id === userId) return ACCESS.RW;

        // Check if user has access through the parent project
        if (t.project_id) {
            const project = await Project.findOne({
                where: { id: t.project_id },
                attributes: ['uid'],
                raw: true,
            });
            if (project) {
                const projectAccess = await getAccess(
                    userId,
                    'project',
                    project.uid
                );
                if (projectAccess !== ACCESS.NONE) {
                    return projectAccess; // Inherit access from project
                }
            }
        }
    } else if (resourceType === 'note') {
        const n = await Note.findOne({
            where: { uid: resourceUid },
            attributes: ['user_id', 'project_id'],
            raw: true,
        });
        if (!n) return ACCESS.NONE;
        if (n.user_id === userId) return ACCESS.RW;

        // Check if user has access through the parent project
        if (n.project_id) {
            const project = await Project.findOne({
                where: { id: n.project_id },
                attributes: ['uid'],
                raw: true,
            });
            if (project) {
                const projectAccess = await getAccess(
                    userId,
                    'project',
                    project.uid
                );
                if (projectAccess !== ACCESS.NONE) {
                    return projectAccess; // Inherit access from project
                }
            }
        }
    }

    // shared
    const perm = await Permission.findOne({
        where: {
            user_id: userId,
            resource_type: resourceType,
            resource_uid: resourceUid,
        },
        attributes: ['access_level'],
        raw: true,
    });
    return perm ? perm.access_level : ACCESS.NONE;
}

const EDIT_LEVELS = new Set([ACCESS.RW, ACCESS.ADMIN]);

// Batched equivalent of `getAccess(userId, 'task', uid)` that answers whether
// the user may edit each task, using a constant number of queries.
async function getTaskEditAccessMap(userId, tasks) {
    const result = new Map();
    const taskList = (tasks || []).filter((task) => task && task.uid);
    if (taskList.length === 0) return result;

    if (await isAdmin(userId)) {
        taskList.forEach((task) => result.set(task.uid, true));
        return result;
    }

    const pending = [];
    taskList.forEach((task) => {
        if (task.user_id === userId) {
            result.set(task.uid, true);
        } else {
            pending.push(task);
        }
    });
    if (pending.length === 0) return result;

    const projectIds = [
        ...new Set(pending.map((task) => task.project_id).filter(Boolean)),
    ];
    const projects = projectIds.length
        ? await Project.findAll({
              where: { id: { [Op.in]: projectIds } },
              attributes: ['id', 'uid', 'user_id'],
              raw: true,
          })
        : [];
    const projectById = new Map(projects.map((p) => [p.id, p]));

    const projectUids = projects.map((p) => p.uid);
    const taskUids = [...new Set(pending.map((task) => task.uid))];
    const permissionRows = await Permission.findAll({
        where: {
            user_id: userId,
            [Op.or]: [
                {
                    resource_type: 'project',
                    resource_uid: { [Op.in]: projectUids },
                },
                { resource_type: 'task', resource_uid: { [Op.in]: taskUids } },
            ],
        },
        attributes: ['resource_type', 'resource_uid', 'access_level'],
        raw: true,
    });
    const levelFor = (type, uid) => {
        const row = permissionRows.find(
            (r) => r.resource_type === type && r.resource_uid === uid
        );
        return row ? row.access_level : ACCESS.NONE;
    };

    pending.forEach((task) => {
        let access = ACCESS.NONE;
        const project = task.project_id
            ? projectById.get(task.project_id)
            : null;
        if (project) {
            access =
                project.user_id === userId
                    ? ACCESS.RW
                    : levelFor('project', project.uid);
        }
        if (access === ACCESS.NONE) {
            access = levelFor('task', task.uid);
        }
        result.set(task.uid, EDIT_LEVELS.has(access));
    });

    return result;
}

async function ownershipOrPermissionWhere(resourceType, userId, cache = null) {
    // Check cache first (request-scoped)
    const cacheKey = `permission_${resourceType}_${userId}`;
    if (cache && cache.has(cacheKey)) {
        return cache.get(cacheKey);
    }

    // Build WHERE clause for resource queries based on ownership and sharing permissions
    // Note: isAdmin expects a UID, but we might receive a numeric ID
    // Get the user's UID if we received a numeric ID
    let userUid = userId;
    if (typeof userId === 'number' || !isNaN(parseInt(userId))) {
        const { User } = require('../models');
        const user = await User.findByPk(userId, {
            attributes: ['uid', 'email'],
        });
        if (user) {
            userUid = user.uid;
        }
    }

    const isUserAdmin = await isAdmin(userUid);

    // Admin users should NOT see all resources automatically
    // They should only see their own resources and shared resources, like regular users
    // If admin-level system-wide visibility is needed, it should be via dedicated admin endpoints

    const sharedUids = await getSharedUidsForUser(resourceType, userId);

    // For tasks and notes, also include items from shared projects
    if (resourceType === 'task' || resourceType === 'note') {
        const sharedProjectUids = await getSharedUidsForUser('project', userId);

        // Get the project IDs for shared projects
        let sharedProjectIds = [];
        if (sharedProjectUids.length > 0) {
            const projects = await Project.findAll({
                where: { uid: { [Op.in]: sharedProjectUids } },
                attributes: ['id'],
                raw: true,
            });
            sharedProjectIds = projects.map((p) => p.id);
        }

        const conditions = [
            { user_id: userId }, // Items owned by user
        ];

        if (sharedUids.length > 0) {
            conditions.push({ uid: { [Op.in]: sharedUids } }); // Items directly shared with user
        }

        if (sharedProjectIds.length > 0) {
            conditions.push({ project_id: { [Op.in]: sharedProjectIds } }); // Items in shared projects
        }

        const result = { [Op.or]: conditions };
        if (cache) cache.set(cacheKey, result);
        return result;
    }

    // For other resource types (projects, etc.), use the original logic
    const result = {
        [Op.or]: [
            { user_id: userId },
            sharedUids.length
                ? { uid: { [Op.in]: sharedUids } }
                : { uid: null },
        ],
    };
    if (cache) cache.set(cacheKey, result);
    return result;
}

module.exports = {
    ACCESS,
    getAccess,
    getTaskEditAccessMap,
    ownershipOrPermissionWhere,
    getSharedUidsForUser,
};
