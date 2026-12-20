require('dotenv').config();
function plan(env = process.env) {
  const retention = Number(env.RDS_BACKUP_RETENTION_DAYS || 14);
  if (!Number.isInteger(retention) || retention < 7 || retention > 35) throw new Error('Approved backup retention must be 7-35 days.');
  if (!/^[a-z][a-z0-9-]{0,62}$/i.test(env.RDS_DB_INSTANCE_IDENTIFIER || '')) throw new Error('Configure the exact existing RDS instance identifier.');
  return { DBInstanceIdentifier: env.RDS_DB_INSTANCE_IDENTIFIER, BackupRetentionPeriod: retention, ApplyImmediately: false };
}
async function run() {
  const settings = plan();
  if (!process.argv.includes('--check') && !process.argv.includes('--apply')) {
    console.log('Preview only: schedule automated backups on the existing RDS instance.', JSON.stringify(settings));
    return;
  }
  const client = new (require('aws-sdk').RDS)({ region: process.env.AWS_REGION });
  const response = await client.describeDBInstances({ DBInstanceIdentifier: settings.DBInstanceIdentifier }).promise();
  const instance = response.DBInstances?.[0];
  if (!instance || instance.DBInstanceArn !== process.env.RDS_TARGET_ARN) throw new Error('The existing instance ARN must match the explicitly approved target.');
  if (!process.argv.includes('--apply')) {
    console.log(JSON.stringify({ retentionDays: instance.BackupRetentionPeriod, encrypted: instance.StorageEncrypted, latestRestorableTime: instance.LatestRestorableTime }));
    return;
  }
  if (!process.env.PRODUCTION_INFRA_APPROVAL_REFERENCE) throw new Error('Separate production infrastructure approval is required.');
  if (instance.StorageEncrypted !== true) throw new Error('Encrypted backups require an encrypted database. Plan an approved isolated migration first.');
  await client.modifyDBInstance(settings).promise();
  console.log('Approved backup retention change scheduled. Verify retention and perform an isolated restore drill after the maintenance window.');
}
if (require.main === module) run().catch((error) => { console.error('Backup configuration failed:', error.code || error.message); process.exitCode = 1; });
module.exports = { plan, run };
