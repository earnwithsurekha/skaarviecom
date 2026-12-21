const fields = [
  'companyName', 'brandName', 'contactPerson', 'businessType', 'gstNumber', 'panNumber',
  'address', 'city', 'state', 'pincode', 'bankAccountNumber', 'bankIfscCode',
  'bankAccountHolder', 'bankName', 'upiId',
];
const documents = { gstCertificate: 'gstCertificateUrl', panCard: 'panCardUrl', cancelledCheque: 'cancelledChequeUrl', companyLogo: 'companyLogoUrl' };

function validateProfile(body) {
  const changes = {};
  for (const key of Object.keys(body)) {
    if (!fields.includes(key)) throw new Error(`Unsupported profile field: ${key}`);
    if (typeof body[key] !== 'string' || body[key].length > (key === 'address' ? 1000 : 255))
      throw new Error(`Invalid ${key}`);
    changes[key] = body[key].trim();
  }
  for (const key of ['companyName', 'contactPerson', 'address', 'bankAccountNumber', 'bankAccountHolder', 'bankIfscCode', 'bankName'])
    if (changes[key] === '') throw new Error(`${key} cannot be empty`);
  for (const [key, pattern] of Object.entries({
    pincode: /^[1-9]\d{5}$/, gstNumber: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
    panNumber: /^[A-Z]{5}\d{4}[A-Z]$/, bankIfscCode: /^[A-Z]{4}0[A-Z0-9]{6}$/,
    bankAccountNumber: /^\d{9,18}$/,
  })) {
    if (changes[key] && !pattern.test(changes[key])) throw new Error(`Invalid ${key}`);
  }
  return changes;
}
module.exports = { fields, documents, validateProfile };
