const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const argon2 = require('argon2');

async function main() {
  const envPath = path.join(__dirname, '.env');
  const env = fs.readFileSync(envPath, 'utf8');
  const uriLine = env.split('\n').find((l) => l.startsWith('MONGODB_URI='));
  const uri = uriLine ? uriLine.split('=').slice(1).join('=').trim() : '';
  if (!uri) throw new Error('MONGODB_URI no encontrada en apps/api/.env');
  const email = (env.match(/^SEED_ADMIN_EMAIL=(.*)$/m)?.[1] || 'terai.abril@gmail.com').trim();
  const password = (env.match(/^SEED_ADMIN_PASSWORD=(.*)$/m)?.[1] || 'KatanaAdmin433-').trim();

  console.log('Conectando a Atlas…');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const hash = await argon2.hash(password);
  const users = mongoose.connection.collection('users');
  await users.updateOne(
    { email },
    {
      $set: {
        email,
        passwordHash: hash,
        firstName: 'Admin',
        lastName: 'KTN',
        status: true,
        roleCodes: ['ADMIN'],
        permissions: ['users:read','users:write','products:read','patients:read','finance:read','dashboard:read'],
        pwaPinEnabled: false,
        pwaPinHash: null,
        failedPinAttempts: 0,
        pinLockedUntil: null,
      },
    },
    { upsert: true },
  );
  const user = await users.findOne({ email });
  console.log('Usuario OK:', user.email, user.roleCodes);
  await mongoose.disconnect();
}
main().catch((e) => { console.error('ERROR seed:', e.message); process.exit(1); });
