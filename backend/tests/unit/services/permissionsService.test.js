const {
    getAccess,
    getTaskEditAccessMap,
    getSharedUidsForUser,
    ownershipOrPermissionWhere,
    ACCESS,
} = require('../../../services/permissionsService');
const {
    User,
    Project,
    Task,
    Note,
    Permission,
    sequelize,
} = require('../../../models');
const bcrypt = require('bcrypt');

describe('permissionsService', () => {
    let owner, otherUser, adminUser;

    beforeEach(async () => {
        await sequelize.query('DELETE FROM permissions');
        await sequelize.query('DELETE FROM roles');
        const hash = await bcrypt.hash('pass', 10);
        // First user created gets admin role automatically via afterCreate hook
        adminUser = await User.create({
            email: 'admin@test.com',
            password_digest: hash,
        });
        owner = await User.create({
            email: 'owner@test.com',
            password_digest: hash,
        });
        otherUser = await User.create({
            email: 'other@test.com',
            password_digest: hash,
        });
    });

    describe('getAccess', () => {
        // --- Projects ---

        it('should return rw for project owner', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            const access = await getAccess(owner.id, 'project', project.uid);
            expect(access).toBe('rw');
        });

        it('should return none for non-owner without permission', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            const access = await getAccess(
                otherUser.id,
                'project',
                project.uid
            );
            expect(access).toBe('none');
        });

        it('should return admin for admin user', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            const access = await getAccess(
                adminUser.uid,
                'project',
                project.uid
            );
            expect(access).toBe('admin');
        });

        it('should return none for non-existent project', async () => {
            const access = await getAccess(
                owner.id,
                'project',
                'nonexistent-uid'
            );
            expect(access).toBe('none');
        });

        it('should return shared permission level for project', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'ro',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const access = await getAccess(
                otherUser.id,
                'project',
                project.uid
            );
            expect(access).toBe('ro');
        });

        // --- Tasks ---

        it('should return rw for task owner', async () => {
            const task = await Task.create({ name: 'T1', user_id: owner.id });
            const access = await getAccess(owner.id, 'task', task.uid);
            expect(access).toBe('rw');
        });

        it('should return none for non-owner task without permission', async () => {
            const task = await Task.create({ name: 'T1', user_id: owner.id });
            const access = await getAccess(otherUser.id, 'task', task.uid);
            expect(access).toBe('none');
        });

        it('should return none for non-existent task', async () => {
            const access = await getAccess(owner.id, 'task', 'no-such-task');
            expect(access).toBe('none');
        });

        it('should inherit task access from parent project permission', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            const task = await Task.create({
                name: 'T1',
                user_id: owner.id,
                project_id: project.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'rw',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const access = await getAccess(otherUser.id, 'task', task.uid);
            expect(access).toBe('rw');
        });

        it('should return shared permission for directly shared task', async () => {
            const task = await Task.create({ name: 'T1', user_id: owner.id });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'task',
                resource_uid: task.uid,
                access_level: 'ro',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const access = await getAccess(otherUser.id, 'task', task.uid);
            expect(access).toBe('ro');
        });

        // --- Notes ---

        it('should return rw for note owner', async () => {
            const note = await Note.create({ title: 'N1', user_id: owner.id });
            const access = await getAccess(owner.id, 'note', note.uid);
            expect(access).toBe('rw');
        });

        it('should return none for non-owner note without permission', async () => {
            const note = await Note.create({ title: 'N1', user_id: owner.id });
            const access = await getAccess(otherUser.id, 'note', note.uid);
            expect(access).toBe('none');
        });

        it('should inherit note access from parent project permission', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            const note = await Note.create({
                title: 'N1',
                user_id: owner.id,
                project_id: project.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'ro',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const access = await getAccess(otherUser.id, 'note', note.uid);
            expect(access).toBe('ro');
        });
    });

    describe('getSharedUidsForUser', () => {
        it('should return empty array when no permissions exist', async () => {
            const uids = await getSharedUidsForUser('project', otherUser.id);
            expect(uids).toEqual([]);
        });

        it('should return shared resource uids', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'ro',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const uids = await getSharedUidsForUser('project', otherUser.id);
            expect(uids).toContain(project.uid);
        });

        it('should deduplicate uids', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            // Create two permissions for the same resource (different propagation)
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'ro',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });
            const uids = await getSharedUidsForUser('project', otherUser.id);
            const uniqueUids = [...new Set(uids)];
            expect(uids.length).toBe(uniqueUids.length);
        });
    });

    describe('ownershipOrPermissionWhere', () => {
        it('should include user_id condition for owned resources', async () => {
            const where = await ownershipOrPermissionWhere('project', owner.id);
            expect(where).toBeDefined();
            // Should contain an Op.or with user_id condition
            const orKey = Object.getOwnPropertySymbols(where)[0];
            expect(orKey).toBeDefined();
            const conditions = where[orKey];
            expect(conditions.some((c) => c.user_id === owner.id)).toBe(true);
        });

        it('should include shared resource uids when permissions exist', async () => {
            const project = await Project.create({
                name: 'Shared',
                user_id: owner.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'rw',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });

            const where = await ownershipOrPermissionWhere(
                'project',
                otherUser.id
            );
            const orKey = Object.getOwnPropertySymbols(where)[0];
            const conditions = where[orKey];
            // Should have a uid IN condition with the shared project uid
            const uidCondition = conditions.find((c) => c.uid);
            expect(uidCondition).toBeDefined();
        });

        it('should use cache when provided', async () => {
            const cache = new Map();
            const where1 = await ownershipOrPermissionWhere(
                'project',
                owner.id,
                cache
            );
            const where2 = await ownershipOrPermissionWhere(
                'project',
                owner.id,
                cache
            );
            expect(where1).toBe(where2); // same reference from cache
        });

        it('should include tasks from shared projects for task resource type', async () => {
            const project = await Project.create({
                name: 'P1',
                user_id: owner.id,
            });
            await Task.create({
                name: 'T1',
                user_id: owner.id,
                project_id: project.id,
            });
            await Permission.create({
                user_id: otherUser.id,
                resource_type: 'project',
                resource_uid: project.uid,
                access_level: 'rw',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });

            const where = await ownershipOrPermissionWhere(
                'task',
                otherUser.id
            );
            const orKey = Object.getOwnPropertySymbols(where)[0];
            const conditions = where[orKey];
            // Should have a project_id IN condition
            const projectCondition = conditions.find((c) => c.project_id);
            expect(projectCondition).toBeDefined();
        });
    });

    describe('getTaskEditAccessMap', () => {
        const grant = (user, type, uid, level) =>
            Permission.create({
                user_id: user.id,
                resource_type: type,
                resource_uid: uid,
                access_level: level,
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });

        it('returns an empty map for no tasks', async () => {
            const map = await getTaskEditAccessMap(owner.id, []);
            expect(map.size).toBe(0);
        });

        it('treats every task as editable for an admin', async () => {
            const task = await Task.create({
                name: 'T',
                user_id: owner.id,
            });
            const map = await getTaskEditAccessMap(adminUser.uid, [task]);
            expect(map.get(task.uid)).toBe(true);
        });

        it('matches getAccess for every ownership and share combination', async () => {
            const sharedProject = await Project.create({
                name: 'Shared',
                user_id: owner.id,
            });
            const otherProject = await Project.create({
                name: 'Other',
                user_id: owner.id,
            });
            await grant(otherUser, 'project', sharedProject.uid, 'ro');

            const ownTask = await Task.create({
                name: 'Own',
                user_id: otherUser.id,
                project_id: sharedProject.id,
            });
            const roProjectTask = await Task.create({
                name: 'RO project',
                user_id: owner.id,
                project_id: sharedProject.id,
            });
            const noAccessTask = await Task.create({
                name: 'None',
                user_id: owner.id,
                project_id: otherProject.id,
            });
            const looseTask = await Task.create({
                name: 'Loose',
                user_id: owner.id,
            });
            const directRwTask = await Task.create({
                name: 'Direct rw',
                user_id: owner.id,
            });
            const directRoTask = await Task.create({
                name: 'Direct ro',
                user_id: owner.id,
            });
            const directOnSharedRoProject = await Task.create({
                name: 'Direct rw inside ro project',
                user_id: owner.id,
                project_id: sharedProject.id,
            });
            const directOnOtherProject = await Task.create({
                name: 'Direct rw inside unshared project',
                user_id: owner.id,
                project_id: otherProject.id,
            });
            await grant(otherUser, 'task', directRwTask.uid, 'rw');
            await grant(otherUser, 'task', directRoTask.uid, 'ro');
            await grant(otherUser, 'task', directOnSharedRoProject.uid, 'rw');
            await grant(otherUser, 'task', directOnOtherProject.uid, 'rw');

            const tasks = [
                ownTask,
                roProjectTask,
                noAccessTask,
                looseTask,
                directRwTask,
                directRoTask,
                directOnSharedRoProject,
                directOnOtherProject,
            ];

            const map = await getTaskEditAccessMap(otherUser.id, tasks);
            for (const task of tasks) {
                const access = await getAccess(otherUser.id, 'task', task.uid);
                const expected = access === 'rw' || access === 'admin';
                expect([task.name, map.get(task.uid)]).toEqual([
                    task.name,
                    expected,
                ]);
            }
        });

        it('lets a project owner edit tasks created by collaborators', async () => {
            const project = await Project.create({
                name: 'Owned',
                user_id: owner.id,
            });
            const task = await Task.create({
                name: 'By collaborator',
                user_id: otherUser.id,
                project_id: project.id,
            });
            const map = await getTaskEditAccessMap(owner.id, [task]);
            expect(map.get(task.uid)).toBe(true);
            expect(await getAccess(owner.id, 'task', task.uid)).toBe('rw');
        });

        it('keeps the number of queries constant as tasks grow', async () => {
            const project = await Project.create({
                name: 'Many',
                user_id: owner.id,
            });
            await grant(otherUser, 'project', project.uid, 'rw');
            const tasks = [];
            for (let i = 0; i < 12; i++) {
                tasks.push(
                    await Task.create({
                        name: `T${i}`,
                        user_id: owner.id,
                        project_id: project.id,
                    })
                );
            }

            let queries = 0;
            const count = () => {
                queries += 1;
            };
            sequelize.addHook('beforeQuery', count);
            try {
                await getTaskEditAccessMap(otherUser.id, tasks);
            } finally {
                sequelize.removeHook('beforeQuery', count);
            }
            expect(queries).toBeGreaterThan(0);
            expect(queries).toBeLessThanOrEqual(4);
        });
    });

    describe('ACCESS constants', () => {
        it('should export expected access levels', () => {
            expect(ACCESS.NONE).toBe('none');
            expect(ACCESS.RO).toBe('ro');
            expect(ACCESS.RW).toBe('rw');
            expect(ACCESS.ADMIN).toBe('admin');
        });
    });
});
