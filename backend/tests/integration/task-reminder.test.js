const request = require('supertest');
const app = require('../../app');
const { Task, TaskEvent, sequelize } = require('../../models');
const { createTestUser } = require('../helpers/testUtils');

const login = async (user) => {
    const agent = request.agent(app);
    await agent
        .post('/api/login')
        .send({ email: user.email, password: 'password123' });
    return agent;
};

const isoIn = (minutes) =>
    new Date(Date.now() + minutes * 60 * 1000).toISOString();

describe('Task reminder', () => {
    let owner, stranger, ownerAgent, strangerAgent;

    beforeEach(async () => {
        const stamp = Date.now();
        owner = await createTestUser({
            email: `reminder_owner_${stamp}@example.com`,
        });
        stranger = await createTestUser({
            email: `reminder_stranger_${stamp}@example.com`,
        });
        ownerAgent = await login(owner);
        strangerAgent = await login(stranger);
    });

    afterAll(async () => {
        await sequelize.close();
    });

    const createTask = async (body = {}) => {
        const response = await ownerAgent
            .post('/api/task')
            .send({ name: 'Call Sam', ...body });
        expect(response.status).toBe(201);
        return response.body;
    };

    const setReminder = (agent, uid, reminder_at) =>
        agent.patch(`/api/task/${uid}/reminder`).send({ reminder_at });

    describe('POST /api/task', () => {
        it('has no reminder by default', async () => {
            const task = await createTask();
            expect(task.reminder_at).toBeNull();
        });

        it('stores a reminder given as an ISO date with timezone', async () => {
            const at = isoIn(120);
            const task = await createTask({ reminder_at: at });
            expect(new Date(task.reminder_at).toISOString()).toBe(at);

            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.reminder_at.toISOString()).toBe(at);
            expect(stored.reminder_notified_at).toBeNull();
        });

        it('converts offsets to the same instant', async () => {
            const task = await createTask({
                reminder_at: '2030-05-01T15:00:00+05:30',
            });
            expect(new Date(task.reminder_at).toISOString()).toBe(
                '2030-05-01T09:30:00.000Z'
            );
        });

        it('accepts null as no reminder', async () => {
            const task = await createTask({ reminder_at: null });
            expect(task.reminder_at).toBeNull();
        });

        it.each([
            ['not a date'],
            ['2030-05-01'],
            ['2030-05-01T15:00:00'],
            [12345],
            [true],
            [{}],
        ])('rejects invalid reminder_at %p with 400', async (value) => {
            const response = await ownerAgent
                .post('/api/task')
                .send({ name: 'Bad reminder', reminder_at: value });
            expect(response.status).toBe(400);
            expect(JSON.stringify(response.body)).toMatch(/reminder_at/);
            expect(await Task.count({ where: { name: 'Bad reminder' } })).toBe(
                0
            );
        });
    });

    describe('PATCH /api/task/:uid/reminder', () => {
        it('sets, changes and clears the reminder', async () => {
            const task = await createTask();
            const first = isoIn(60);
            const second = isoIn(180);

            let response = await setReminder(ownerAgent, task.uid, first);
            expect(response.status).toBe(200);
            expect(new Date(response.body.reminder_at).toISOString()).toBe(
                first
            );

            response = await setReminder(ownerAgent, task.uid, second);
            expect(new Date(response.body.reminder_at).toISOString()).toBe(
                second
            );

            response = await setReminder(ownerAgent, task.uid, null);
            expect(response.status).toBe(200);
            expect(response.body.reminder_at).toBeNull();
        });

        it('re-arms the reminder when the time changes', async () => {
            const task = await createTask({ reminder_at: isoIn(-5) });
            await Task.update(
                { reminder_notified_at: new Date() },
                { where: { uid: task.uid } }
            );

            await setReminder(ownerAgent, task.uid, isoIn(60));

            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.reminder_notified_at).toBeNull();
        });

        it('keeps the notified marker when the same time is sent again', async () => {
            const at = isoIn(-5);
            const task = await createTask({ reminder_at: at });
            const notifiedAt = new Date();
            await Task.update(
                { reminder_notified_at: notifiedAt },
                { where: { uid: task.uid } }
            );

            const response = await setReminder(ownerAgent, task.uid, at);
            expect(response.status).toBe(200);

            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.reminder_notified_at).not.toBeNull();
        });

        it.each([
            ['not a date'],
            ['2030-05-01T15:00:00'],
            [''.padEnd(3, 'x')],
            [42],
        ])(
            'rejects invalid value %p with 400 and keeps the reminder',
            async (value) => {
                const at = isoIn(60);
                const task = await createTask({ reminder_at: at });

                const response = await setReminder(ownerAgent, task.uid, value);
                expect(response.status).toBe(400);
                expect(response.body.error).toMatch(/reminder_at/);

                const stored = await Task.findOne({ where: { uid: task.uid } });
                expect(stored.reminder_at.toISOString()).toBe(at);
            }
        );

        it('rejects a body without the reminder_at key', async () => {
            const task = await createTask({ reminder_at: isoIn(60) });
            const response = await ownerAgent
                .patch(`/api/task/${task.uid}/reminder`)
                .send({});
            expect(response.status).toBe(400);
        });

        it("rejects another user's task and keeps the reminder", async () => {
            const at = isoIn(60);
            const task = await createTask({ reminder_at: at });

            const response = await setReminder(strangerAgent, task.uid, null);
            expect(response.status).toBe(403);

            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.reminder_at.toISOString()).toBe(at);
        });

        it('requires authentication', async () => {
            const task = await createTask();
            const response = await request(app)
                .patch(`/api/task/${task.uid}/reminder`)
                .send({ reminder_at: isoIn(60) });
            expect(response.status).toBe(401);
        });
    });

    describe('general PATCH /api/task/:uid', () => {
        it('ignores reminder_at so stale task copies cannot overwrite it', async () => {
            const at = isoIn(60);
            const task = await createTask({ reminder_at: at });

            const response = await ownerAgent
                .patch(`/api/task/${task.uid}`)
                .send({
                    ...task,
                    name: 'Renamed',
                    reminder_at: isoIn(600),
                });
            expect(response.status).toBe(200);
            expect(response.body.name).toBe('Renamed');

            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.reminder_at.toISOString()).toBe(at);
        });

        it('keeps the notified marker when other fields are saved', async () => {
            const task = await createTask({ reminder_at: isoIn(-5) });
            await Task.update(
                { reminder_notified_at: new Date() },
                { where: { uid: task.uid } }
            );

            await ownerAgent
                .patch(`/api/task/${task.uid}`)
                .send({ priority: 'high' });

            const stored = await Task.findOne({ where: { uid: task.uid } });
            expect(stored.reminder_notified_at).not.toBeNull();
        });
    });

    describe('history', () => {
        const events = (taskId) =>
            TaskEvent.findAll({
                where: { task_id: taskId, event_type: 'reminder_changed' },
                order: [['id', 'ASC']],
            });

        it('records an event per change with old and new values', async () => {
            const task = await createTask();
            const first = isoIn(60);
            const second = isoIn(120);

            await setReminder(ownerAgent, task.uid, first);
            await setReminder(ownerAgent, task.uid, second);
            await setReminder(ownerAgent, task.uid, null);

            const logged = await events(task.id);
            expect(logged).toHaveLength(3);
            expect(logged[0].field_name).toBe('reminder_at');
            expect(logged[0].old_value).toBeNull();
            expect(logged[0].new_value).toEqual({ reminder_at: first });
            expect(logged[1].old_value).toEqual({ reminder_at: first });
            expect(logged[1].new_value).toEqual({ reminder_at: second });
            expect(logged[2].old_value).toEqual({ reminder_at: second });
            expect(logged[2].new_value).toBeNull();
        });

        it('records nothing when the value is unchanged or rejected', async () => {
            const at = isoIn(60);
            const task = await createTask({ reminder_at: at });

            await setReminder(ownerAgent, task.uid, at);
            await setReminder(ownerAgent, task.uid, 'nope');
            await setReminder(strangerAgent, task.uid, null);

            expect(await events(task.id)).toHaveLength(0);
        });

        it('appears in the timeline endpoint', async () => {
            const task = await createTask();
            await setReminder(ownerAgent, task.uid, isoIn(60));

            const response = await ownerAgent.get(
                `/api/task/${task.uid}/timeline`
            );
            expect(response.status).toBe(200);
            const types = (response.body.timeline || response.body).map(
                (event) => event.event_type
            );
            expect(types).toContain('reminder_changed');
        });
    });

    describe('reading', () => {
        it('returns reminder_at in the task list and single task', async () => {
            const at = isoIn(60);
            const task = await createTask({ reminder_at: at });

            const single = await ownerAgent.get(`/api/task/${task.uid}`);
            expect(new Date(single.body.reminder_at).toISOString()).toBe(at);

            const list = await ownerAgent.get('/api/tasks?type=all');
            const found = list.body.tasks.find((t) => t.uid === task.uid);
            expect(new Date(found.reminder_at).toISOString()).toBe(at);
        });
    });
});
