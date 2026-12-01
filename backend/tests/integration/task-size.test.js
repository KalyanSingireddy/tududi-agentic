const request = require('supertest');
const app = require('../../app');
const { Task, TaskEvent, Permission, sequelize } = require('../../models');
const { createTestUser } = require('../helpers/testUtils');

const login = async (user) => {
    const agent = request.agent(app);
    await agent
        .post('/api/login')
        .send({ email: user.email, password: 'password123' });
    return agent;
};

const today = () => new Date().toISOString().slice(0, 10);

describe('Task size', () => {
    let owner, rwUser, roUser, stranger;
    let ownerAgent, rwAgent, roAgent, strangerAgent;
    let project;

    beforeEach(async () => {
        const stamp = Date.now();
        owner = await createTestUser({
            email: `size_owner_${stamp}@example.com`,
            timezone: 'UTC',
        });
        rwUser = await createTestUser({
            email: `size_rw_${stamp}@example.com`,
            timezone: 'UTC',
        });
        roUser = await createTestUser({
            email: `size_ro_${stamp}@example.com`,
            timezone: 'UTC',
        });
        stranger = await createTestUser({
            email: `size_stranger_${stamp}@example.com`,
            timezone: 'UTC',
        });

        ownerAgent = await login(owner);
        rwAgent = await login(rwUser);
        roAgent = await login(roUser);
        strangerAgent = await login(stranger);

        const projectResponse = await ownerAgent
            .post('/api/project')
            .send({ name: 'Size project' });
        project = projectResponse.body;

        await ownerAgent.post('/api/shares').send({
            resource_type: 'project',
            resource_uid: project.uid,
            target_user_email: rwUser.email,
            access_level: 'rw',
        });
        await ownerAgent.post('/api/shares').send({
            resource_type: 'project',
            resource_uid: project.uid,
            target_user_email: roUser.email,
            access_level: 'ro',
        });
    });

    afterAll(async () => {
        await sequelize.close();
    });

    const createTask = async (agent, body = {}) => {
        const response = await agent
            .post('/api/task')
            .send({ name: 'Sized task', ...body });
        expect(response.status).toBe(201);
        return response.body;
    };

    const setSize = (agent, uid, size) =>
        agent.patch(`/api/task/${uid}/size`).send({ size });

    describe('default value', () => {
        it('is null for tasks created through the API without a size', async () => {
            const task = await createTask(ownerAgent);
            expect(task.size).toBeNull();

            const fetched = await ownerAgent.get(`/api/task/${task.uid}`);
            expect(fetched.body.size).toBeNull();
        });

        it('is null for tasks created directly in the database', async () => {
            const task = await Task.create({
                name: 'Plain',
                user_id: owner.id,
            });
            expect(task.size).toBeNull();
        });

        it('is stored as no value, not as a number', async () => {
            const task = await createTask(ownerAgent);
            const [rows] = await sequelize.query(
                'SELECT size FROM tasks WHERE uid = ?',
                { replacements: [task.uid] }
            );
            expect(rows[0].size).toBeNull();
        });
    });

    describe('POST /api/task', () => {
        it.each(['S', 'M', 'L', 'XL'])('accepts size %s', async (size) => {
            const task = await createTask(ownerAgent, { size });
            expect(task.size).toBe(size);
        });

        it('accepts null as Unset', async () => {
            const task = await createTask(ownerAgent, { size: null });
            expect(task.size).toBeNull();
        });

        it.each([['XS'], ['s'], ['xl'], [1], [''], ['unset'], [true]])(
            'rejects invalid size %p with 400 naming size',
            async (size) => {
                const response = await ownerAgent
                    .post('/api/task')
                    .send({ name: 'Bad size', size });
                expect(response.status).toBe(400);
                expect(response.body.error).toMatch(/size/i);
                expect(await Task.count({ where: { name: 'Bad size' } })).toBe(
                    0
                );
            }
        );
    });

    describe('PATCH /api/task/:uid/size', () => {
        it('sets, changes and clears the size and returns the task', async () => {
            const task = await createTask(ownerAgent);

            let response = await setSize(ownerAgent, task.uid, 'S');
            expect(response.status).toBe(200);
            expect(response.body.size).toBe('S');
            expect(response.body.can_edit).toBe(true);
            expect(response.body.uid).toBe(task.uid);

            response = await setSize(ownerAgent, task.uid, 'XL');
            expect(response.status).toBe(200);
            expect(response.body.size).toBe('XL');

            response = await setSize(ownerAgent, task.uid, null);
            expect(response.status).toBe(200);
            expect(response.body.size).toBeNull();

            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.size).toBeNull();
        });

        it.each([['XS'], ['s'], ['l'], [1], [''], ['unset'], [{}], [true]])(
            'rejects invalid size %p with 400 and keeps the stored value',
            async (size) => {
                const task = await createTask(ownerAgent, { size: 'M' });
                const response = await setSize(ownerAgent, task.uid, size);
                expect(response.status).toBe(400);
                expect(response.body.error).toMatch(/size/i);

                const stored = await Task.findOne({ where: { uid: task.uid } });
                expect(stored.size).toBe('M');
            }
        );

        it('rejects a body without the size key with 400', async () => {
            const task = await createTask(ownerAgent, { size: 'M' });
            const response = await ownerAgent
                .patch(`/api/task/${task.uid}/size`)
                .send({});
            expect(response.status).toBe(400);
            expect(response.body.error).toMatch(/size/i);

            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.size).toBe('M');
        });

        it('returns 404 for a task that does not exist', async () => {
            const response = await setSize(ownerAgent, 'does-not-exist', 'S');
            expect(response.status).toBe(404);
        });

        it("returns 403 for another user's task and keeps the value", async () => {
            const task = await createTask(ownerAgent, { size: 'M' });
            const response = await setSize(strangerAgent, task.uid, 'XL');
            expect(response.status).toBe(403);

            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.size).toBe('M');
        });

        it('requires authentication', async () => {
            const task = await createTask(ownerAgent);
            const response = await request(app)
                .patch(`/api/task/${task.uid}/size`)
                .send({ size: 'S' });
            expect(response.status).toBe(401);
        });

        it('is independent of priority in both directions', async () => {
            const task = await createTask(ownerAgent, { priority: 'high' });
            expect(task.priority).toBe(2);

            let response = await setSize(ownerAgent, task.uid, 'L');
            expect(response.body.size).toBe('L');
            expect(response.body.priority).toBe(2);

            response = await ownerAgent
                .patch(`/api/task/${task.uid}`)
                .send({ priority: 'low' });
            expect(response.status).toBe(200);
            expect(response.body.priority).toBe(0);
            expect(response.body.size).toBe('L');

            response = await setSize(ownerAgent, task.uid, null);
            expect(response.body.size).toBeNull();
            expect(response.body.priority).toBe(0);
        });

        it('works on completed tasks', async () => {
            const task = await createTask(ownerAgent, { status: 2 });
            const response = await setSize(ownerAgent, task.uid, 'M');
            expect(response.status).toBe(200);
            expect(response.body.size).toBe('M');
        });

        it('works on a subtask through its own uid and returns size in the subtasks list', async () => {
            const parent = await createTask(ownerAgent, { name: 'Parent' });
            const subtask = await Task.create({
                name: 'Child',
                user_id: owner.id,
                parent_task_id: parent.id,
            });

            const response = await setSize(ownerAgent, subtask.uid, 'S');
            expect(response.status).toBe(200);
            expect(response.body.size).toBe('S');

            const list = await ownerAgent.get(
                `/api/task/${parent.uid}/subtasks`
            );
            expect(list.status).toBe(200);
            expect(list.body[0].size).toBe('S');
        });
    });

    describe('general PATCH /api/task/:uid', () => {
        it('ignores size and can_edit in the body, even from a stale full copy', async () => {
            const task = await createTask(ownerAgent, { size: 'L' });

            const response = await ownerAgent
                .patch(`/api/task/${task.uid}`)
                .send({
                    ...task,
                    name: 'Renamed',
                    size: 'S',
                    can_edit: false,
                });
            expect(response.status).toBe(200);
            expect(response.body.name).toBe('Renamed');
            expect(response.body.size).toBe('L');

            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.size).toBe('L');
        });

        it.each([
            ['status', { status: 'in_progress' }],
            ['priority', { priority: 'high' }],
            ['name', { name: 'Another' }],
            ['due date', { due_date: today() }],
            ['project', null],
        ])('does not change size when %s is saved', async (_label, body) => {
            const task = await createTask(ownerAgent, { size: 'XL' });
            const payload = body || { project_id: project.id };
            const response = await ownerAgent
                .patch(`/api/task/${task.uid}`)
                .send(payload);
            expect(response.status).toBe(200);
            expect(response.body.size).toBe('XL');
        });
    });

    describe('history', () => {
        const sizeEvents = async (taskId) =>
            TaskEvent.findAll({
                where: { task_id: taskId, event_type: 'size_changed' },
                order: [['id', 'ASC']],
            });

        it('records one event per real change with old and new values', async () => {
            const task = await createTask(ownerAgent);

            await setSize(ownerAgent, task.uid, 'S');
            await setSize(ownerAgent, task.uid, 'L');
            await setSize(ownerAgent, task.uid, null);

            const events = await sizeEvents(task.id);
            expect(events).toHaveLength(3);
            expect(events.map((e) => e.field_name)).toEqual([
                'size',
                'size',
                'size',
            ]);
            expect(events[0].old_value).toBeNull();
            expect(events[0].new_value).toEqual({ size: 'S' });
            expect(events[1].old_value).toEqual({ size: 'S' });
            expect(events[1].new_value).toEqual({ size: 'L' });
            expect(events[2].old_value).toEqual({ size: 'L' });
            expect(events[2].new_value).toBeNull();
        });

        it('records no event when the same value is selected again', async () => {
            const task = await createTask(ownerAgent, { size: 'M' });

            const response = await setSize(ownerAgent, task.uid, 'M');
            expect(response.status).toBe(200);
            expect(response.body.size).toBe('M');

            expect(await sizeEvents(task.id)).toHaveLength(0);
        });

        it('records no event for a rejected request', async () => {
            const task = await createTask(ownerAgent);
            await setSize(ownerAgent, task.uid, 'XS');
            await setSize(strangerAgent, task.uid, 'S');
            expect(await sizeEvents(task.id)).toHaveLength(0);
        });

        it('is returned by the task timeline endpoint', async () => {
            const task = await createTask(ownerAgent);
            await setSize(ownerAgent, task.uid, 'XL');

            const response = await ownerAgent.get(
                `/api/task/${task.uid}/timeline`
            );
            expect(response.status).toBe(200);
            const types = (response.body.timeline || response.body).map(
                (event) => event.event_type
            );
            expect(types).toContain('size_changed');
        });

        it('accepts size_changed in the task event model', async () => {
            const task = await createTask(ownerAgent);
            const event = await TaskEvent.create({
                task_id: task.id,
                user_id: owner.id,
                event_type: 'size_changed',
                field_name: 'size',
            });
            expect(event.event_type).toBe('size_changed');
            await expect(
                TaskEvent.create({
                    task_id: task.id,
                    user_id: owner.id,
                    event_type: 'not_a_real_event',
                })
            ).rejects.toThrow();
        });
    });

    describe('permissions', () => {
        it('lets the project owner and rw collaborators change size', async () => {
            const task = await createTask(ownerAgent, {
                project_id: project.id,
            });

            const ownerResponse = await setSize(ownerAgent, task.uid, 'S');
            expect(ownerResponse.status).toBe(200);

            const rwResponse = await setSize(rwAgent, task.uid, 'M');
            expect(rwResponse.status).toBe(200);
            expect(rwResponse.body.size).toBe('M');
            expect(rwResponse.body.can_edit).toBe(true);
        });

        it('rejects read-only collaborators with 403 and keeps the value', async () => {
            const task = await createTask(ownerAgent, {
                project_id: project.id,
                size: 'M',
            });

            const response = await setSize(roAgent, task.uid, 'XL');
            expect(response.status).toBe(403);

            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.size).toBe('M');
        });

        it('returns size and can_edit for read-only and edit users', async () => {
            const task = await createTask(ownerAgent, {
                project_id: project.id,
                size: 'L',
            });

            const ro = await roAgent.get(`/api/task/${task.uid}`);
            expect(ro.status).toBe(200);
            expect(ro.body.size).toBe('L');
            expect(ro.body.can_edit).toBe(false);

            const rw = await rwAgent.get(`/api/task/${task.uid}`);
            expect(rw.body.size).toBe('L');
            expect(rw.body.can_edit).toBe(true);

            const own = await ownerAgent.get(`/api/task/${task.uid}`);
            expect(own.body.can_edit).toBe(true);
        });

        it('keeps edit rights for the creator after the share is reduced to read-only', async () => {
            const task = await createTask(rwAgent, {
                project_id: project.id,
            });

            await Permission.update(
                { access_level: 'ro' },
                {
                    where: {
                        user_id: rwUser.id,
                        resource_type: 'project',
                        resource_uid: project.uid,
                    },
                }
            );

            const fetched = await rwAgent.get(`/api/task/${task.uid}`);
            expect(fetched.body.can_edit).toBe(true);

            const own = await setSize(rwAgent, task.uid, 'S');
            expect(own.status).toBe(200);

            const ownerTask = await createTask(ownerAgent, {
                project_id: project.id,
            });
            const other = await setSize(rwAgent, ownerTask.uid, 'S');
            expect(other.status).toBe(403);
        });

        it('supports a task shared directly with edit access', async () => {
            const task = await createTask(ownerAgent, { name: 'Direct share' });
            await Permission.create({
                user_id: roUser.id,
                resource_type: 'task',
                resource_uid: task.uid,
                access_level: 'rw',
                propagation: 'direct',
                granted_by_user_id: owner.id,
            });

            const fetched = await roAgent.get(`/api/task/${task.uid}`);
            expect(fetched.body.can_edit).toBe(true);
            const response = await setSize(roAgent, task.uid, 'XL');
            expect(response.status).toBe(200);
        });
    });

    describe('list endpoints', () => {
        it('GET /api/tasks returns size and can_edit for every viewer', async () => {
            const task = await createTask(ownerAgent, {
                project_id: project.id,
                size: 'XL',
            });

            const findTask = (body) =>
                body.tasks.find((candidate) => candidate.uid === task.uid);

            const owned = await ownerAgent.get('/api/tasks?type=all');
            expect(findTask(owned.body).size).toBe('XL');
            expect(findTask(owned.body).can_edit).toBe(true);

            const shared = await rwAgent.get('/api/tasks?type=all');
            expect(findTask(shared.body).can_edit).toBe(true);

            const readOnly = await roAgent.get('/api/tasks?type=all');
            expect(findTask(readOnly.body).size).toBe('XL');
            expect(findTask(readOnly.body).can_edit).toBe(false);
        });

        it('GET /api/tasks with the today dashboard lists includes can_edit', async () => {
            const task = await createTask(ownerAgent, {
                due_date: today(),
                size: 'S',
            });

            const response = await ownerAgent.get(
                '/api/tasks?type=today&include_lists=true'
            );
            expect(response.status).toBe(200);
            const all = [
                ...response.body.tasks,
                ...(response.body.tasks_due_today || []),
                ...(response.body.tasks_today_plan || []),
                ...(response.body.tasks_overdue || []),
            ].filter((candidate) => candidate.uid === task.uid);
            expect(all.length).toBeGreaterThan(0);
            all.forEach((candidate) => {
                expect(candidate.size).toBe('S');
                expect(candidate.can_edit).toBe(true);
            });
        });

        it('project details include size and can_edit per task', async () => {
            const task = await createTask(ownerAgent, {
                project_id: project.id,
                size: 'M',
            });

            const readOnly = await roAgent.get(`/api/project/${project.uid}`);
            expect(readOnly.status).toBe(200);
            const roTask = readOnly.body.Tasks.find(
                (candidate) => candidate.uid === task.uid
            );
            expect(roTask.size).toBe('M');
            expect(roTask.can_edit).toBe(false);

            const owned = await ownerAgent.get(`/api/project/${project.uid}`);
            const ownTask = owned.body.Tasks.find(
                (candidate) => candidate.uid === task.uid
            );
            expect(ownTask.can_edit).toBe(true);
        });

        it('search results (saved views) include size and can_edit', async () => {
            await createTask(ownerAgent, {
                name: 'Searchable sized task',
                size: 'XL',
            });

            const response = await ownerAgent
                .get('/api/search')
                .query({ q: 'Searchable sized' });
            expect(response.status).toBe(200);
            const result = response.body.results.find(
                (candidate) => candidate.type === 'Task'
            );
            expect(result.size).toBe('XL');
            expect(result.can_edit).toBe(true);
        });
    });

    describe('recurring tasks', () => {
        it('keeps the size on the series and shows it on every occurrence', async () => {
            const task = await createTask(ownerAgent, {
                name: 'Daily sized',
                recurrence_type: 'daily',
                due_date: today(),
            });

            await setSize(ownerAgent, task.uid, 'L');

            const upcoming = await ownerAgent.get(
                '/api/tasks?type=upcoming&groupBy=day&maxDays=4'
            );
            expect(upcoming.status).toBe(200);
            const occurrences = Object.values(upcoming.body.groupedTasks)
                .flat()
                .filter((candidate) => candidate.uid === task.uid);
            expect(occurrences.length).toBeGreaterThan(1);
            occurrences.forEach((occurrence) => {
                expect(occurrence.size).toBe('L');
            });
        });

        it('keeps the size when the occurrence is completed and when template fields change', async () => {
            const task = await createTask(ownerAgent, {
                name: 'Daily keep',
                recurrence_type: 'daily',
                due_date: today(),
                size: 'M',
            });

            const completed = await ownerAgent
                .patch(`/api/task/${task.uid}`)
                .send({ status: 'done' });
            expect(completed.status).toBe(200);
            expect(completed.body.size).toBe('M');

            const renamed = await ownerAgent
                .patch(`/api/task/${task.uid}`)
                .send({ name: 'Daily keep renamed', priority: 'high' });
            expect(renamed.status).toBe(200);
            expect(renamed.body.size).toBe('M');

            const fetched = await ownerAgent.get(`/api/task/${task.uid}`);
            expect(fetched.body.size).toBe('M');
        });

        it('does not create regeneration side effects when only size changes', async () => {
            const task = await createTask(ownerAgent, {
                name: 'Daily no regen',
                recurrence_type: 'daily',
                due_date: today(),
            });
            const before = await Task.count();
            await setSize(ownerAgent, task.uid, 'S');
            expect(await Task.count()).toBe(before);
        });
    });
});
