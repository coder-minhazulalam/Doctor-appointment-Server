const { MongoClient } = require("mongodb");

let db;

async function connectDB() {
  const configuredUri = process.env.MONGODB_URI || process.env.AUTH_DB_URI;
  const uri = configuredUri && !configuredUri.includes('your_mongodb_uri_here')
    ? configuredUri
    : 'mongodb://127.0.0.1:27017';
  const client = new MongoClient(uri);
  await client.connect();
  db = client.db(process.env.MONGODB_DB_NAME || "medicare_connect");
  await ensureIndexes(db);
  console.log("Connected to MongoDB");
  return db;
}

async function ensureIndexes(database) {
  await Promise.all([
    database.collection('users').createIndex({ email: 1 }, { unique: true }),
    database.collection('doctors').createIndex({ specialization: 1, verificationStatus: 1 }),
    database.collection('appointments').createIndex({ patientId: 1, createdAt: -1 }),
    database.collection('appointments').createIndex({ doctorId: 1, appointmentDate: 1, appointmentTime: 1 }),
    database.collection('appointments').createIndex({ appointmentStatus: 1, paymentStatus: 1 }),
    database.collection('payments').createIndex({ appointmentId: 1 }, { unique: true, sparse: true }),
    database.collection('reviews').createIndex({ doctorId: 1, createdAt: -1 })
  ]);
}

function getDB() {
  if (!db) throw new Error("DB not connected");
  return db;
}

module.exports = { connectDB, getDB };
