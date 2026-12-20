jest.mock('../utils/imageValidation', () => ({ validateImageBatch: jest.fn() }));
jest.mock('../config/aws', () => ({ s3: {}, bucket: 'test' }));

const { validateImageQuality } = require('./upload');
const { validateImageBatch } = require('../utils/imageValidation');

test('validates both desktop and mobile banner uploads', async () => {
  const desktop = { mimetype: 'image/png', originalname: 'desktop.png' };
  const mobile = { mimetype: 'image/png', originalname: 'mobile.png' };
  validateImageBatch.mockResolvedValueOnce({ allValid: true });
  const next = jest.fn();
  await validateImageQuality({ files: { image: [desktop], mobileImage: [mobile] } }, {}, next);
  expect(validateImageBatch).toHaveBeenCalledWith([desktop, mobile], expect.any(Object));
  expect(next).toHaveBeenCalled();
});
