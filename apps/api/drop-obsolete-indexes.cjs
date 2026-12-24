const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

async function main() {
  const env = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
  const uri = env.split('\n').find((l) => l.startsWith('MONGODB_URI=')).split('=').slice(1).join('=').trim();
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db;

  const obsolete = [
    ['products', 'code_1'],
    ['patients', 'alias_1'],
  ];
  for (const [collection, index] of obsolete) {
    const indexes = await db.collection(collection).indexes().catch(() => []);
    console.log(collection, 'indices antes:', indexes.map((i) => i.name).join(', ') || '(ninguno)');
    if (indexes.some((i) => i.name === index)) {
      await db.collection(collection).dropIndex(index);
      console.log(`  -> dropIndex ${index} OK`);
    } else {
      console.log(`  -> ${index} no existe`);
    }
    const after = await db.collection(collection).indexes().catch(() => []);
    console.log(collection, 'indices despues:', after.map((i) => i.name).join(', ') || '(ninguno)');
  }
  await mongoose.disconnect();
}
main().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
