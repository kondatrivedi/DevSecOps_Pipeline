const { describe, test, before, after, afterEach } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../app');

const TEST_MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/taskflow_test';

before(async () => {
  await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 5000 });
});

afterEach(async () => {
  await mongoose.connection.db.dropDatabase();
});

after(async () => {
  await mongoose.disconnect();
});

describe('GET /health', () => {
  test('returns 200', async () => {
    const res = await request(app).get('/health');
    assert.strictEqual(res.statusCode, 200);
  });
});

describe('Tasks API', () => {
  test('creates a task', async () => {
    const res = await request(app)
      .post('/api/tasks')
      .send({ title: 'Write tests', priority: 'high' });

    assert.strictEqual(res.statusCode, 201);
    assert.strictEqual(res.body.title, 'Write tests');
    assert.strictEqual(res.body.completed, false);
  });

  test('rejects a task without a title', async () => {
    const res = await request(app).post('/api/tasks').send({ priority: 'low' });
    assert.strictEqual(res.statusCode, 400);
  });

  test('lists tasks', async () => {
    await request(app).post('/api/tasks').send({ title: 'Task A' });
    await request(app).post('/api/tasks').send({ title: 'Task B' });

    const res = await request(app).get('/api/tasks');
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.body.length, 2);
  });
});