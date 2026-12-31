const express = require('express');
const request = require('supertest');

const mockPut = jest.fn(async pathname => ({ url: `https://store123.public.blob.vercel-storage.com/${pathname}` }));
jest.mock('@vercel/blob', () => ({ put: (...args) => mockPut(...args) }));
jest.mock('../src/common/middlewares/auth.middleware', () => ({
  authenticate: (req, res, next) => { req.user = { userId: 'user-1', role: 'user' }; next(); }
}));

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

let app;
beforeAll(() => {
  process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
  jest.isolateModules(() => {
    const uploadRoutes = require('../src/modules/products/upload.route');
    const { errorHandler } = require('../src/common/middlewares/error.middleware');
    app = express();
    app.use('/api/upload', uploadRoutes);
    app.use(errorHandler);
  });
});
afterAll(() => { delete process.env.BLOB_READ_WRITE_TOKEN; });

test('evidence is stored in Vercel Blob and the returned url is accepted as evidence', async () => {
  const response = await request(app).post('/api/upload/evidence').attach('files', PNG, 'proof.png');
  expect(response.status).toBe(200);
  const [file] = response.body.data;
  expect(mockPut).toHaveBeenCalledWith(expect.stringMatching(/^evidence\/temp\/.+\.png$/), expect.any(Buffer), expect.objectContaining({ access: 'public' }));
  expect(file.path).toMatch(/^https:\/\/store123\.public\.blob\.vercel-storage\.com\/evidence\/temp\/[\w.-]+\.png$/);
});

test('content that does not match the extension is rejected before reaching Blob', async () => {
  mockPut.mockClear();
  const response = await request(app).post('/api/upload/evidence').attach('files', Buffer.from('not an image data'), 'fake.png');
  expect(response.status).toBe(400);
  expect(mockPut).not.toHaveBeenCalled();
});
