const { QueryTypes } = require('sequelize');
const { resolveResellerId } = require('./resellerIdentity');

describe('resolveResellerId', () => {
  test('uses the reseller identity verified by access middleware', async () => {
    const sequelize = { query: jest.fn() };
    const resellerId = await resolveResellerId(
      { user: { id: 'user-1', resellerId: 'untrusted' }, reseller: { id: 'reseller-1' } },
      sequelize
    );

    expect(resellerId).toBe('reseller-1');
    expect(sequelize.query).not.toHaveBeenCalled();
  });

  test('does not trust an unverified session reseller ID', async () => {
    const sequelize = { query: jest.fn().mockResolvedValue([{ id: 'own-reseller' }]) };
    const resellerId = await resolveResellerId(
      { user: { id: 'user-1', resellerId: 'other-reseller' } }, sequelize
    );
    expect(resellerId).toBe('own-reseller');
    expect(sequelize.query.mock.calls[0][1].replacements).toEqual(['user-1']);
  });

  test('resolves reseller profile from the logged-in user ID', async () => {
    const sequelize = {
      query: jest.fn().mockResolvedValue([{ id: 'reseller-1' }]),
    };

    const resellerId = await resolveResellerId({ user: { id: 'user-1' } }, sequelize);

    expect(resellerId).toBe('reseller-1');
    expect(sequelize.query).toHaveBeenCalledWith(
      'SELECT id FROM resellers WHERE user_id = ?',
      expect.objectContaining({
        replacements: ['user-1'],
        type: QueryTypes.SELECT,
      })
    );
  });
});
