const { plan } = require('./configureBackups');
test('backup plans retain a safe recovery window without applying infrastructure changes', () => {
  expect(plan({ RDS_DB_INSTANCE_IDENTIFIER: 'existing-db', RDS_BACKUP_RETENTION_DAYS: '14' })).toEqual({
    DBInstanceIdentifier: 'existing-db', BackupRetentionPeriod: 14, ApplyImmediately: false,
  });
  expect(() => plan({ RDS_DB_INSTANCE_IDENTIFIER: 'existing-db', RDS_BACKUP_RETENTION_DAYS: '0' })).toThrow();
});
