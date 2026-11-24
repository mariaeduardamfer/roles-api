import { MongoClient, type Db } from 'mongodb';
import type { Config } from '../config.js';

export interface MongoConnection {
  client: MongoClient;
  db: Db;
}

export async function connectMongo(
  config: Pick<Config, 'MONGODB_URI' | 'MONGODB_DB'>,
): Promise<MongoConnection> {
  const client = new MongoClient(config.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  return { client, db: client.db(config.MONGODB_DB) };
}
