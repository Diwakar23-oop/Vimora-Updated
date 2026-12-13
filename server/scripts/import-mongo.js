import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { db } from '../src/db.js';

const mapping = {
  products: 'product',
  orders: 'order',
  newslettersubscribers: 'newsletterSubscriber',
  inventorymovements: 'inventoryMovement',
};
const collectionNames = Object.keys(mapping);
const uri = process.env.MONGODB_URI;
if (!uri || !process.env.DATABASE_URL) throw new Error('Configure MONGODB_URI and DATABASE_URL before importing.');
const client = new MongoClient(uri, { readPreference: 'primary', serverSelectionTimeoutMS: 10000 });
const validateOnly = process.argv.includes('--verify');
const pick = (source, keys) => Object.fromEntries(keys.filter(key => source[key] != null).map(key => [key, source[key]]));
const id = value => value == null ? null : String(value);
const requiredId = value => {
  const result = id(value);
  if (!result) throw new Error('missing_id');
  return result;
};

function money(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value * 100 - Math.round(value * 100)) > 0.00001) {
    throw new Error('invalid_currency_precision');
  }
  return value;
}

function dates(doc) {
  const createdAt = doc.createdAt || doc._id?.getTimestamp?.();
  if (!createdAt) throw new Error('missing_created_at');
  return { createdAt, updatedAt: doc.updatedAt || createdAt };
}

async function productRelation(tx, value) {
  const legacyId = requiredId(value);
  const existing = await tx.product.findUnique({ where: { id: legacyId }, select: { id: true } });
  return existing ? { productId: legacyId, legacyProductId: null } : { productId: null, legacyProductId: legacyId };
}

async function orderData(tx, doc) {
  const items = [];
  for (const [index, item] of (doc.items || []).entries()) {
    items.push({
      id: id(item._id) || `${doc._id}-${index}`,
      ...await productRelation(tx, item.productId),
      name: item.name, price: money(item.price), size: item.size, qty: item.qty,
    });
  }
  const customer = doc.customer ? pick(doc.customer, ['name', 'email', 'phone', 'address', 'city', 'state', 'pincode']) : null;
  return {
    data: {
      ...pick(doc, ['status', 'currency', 'paymentStatus', 'receipt', 'checkoutTokenHash', 'paymentId', 'razorpayOrderId']),
      legacyCustomerId: id(doc.customerId),
      amount: money(doc.amount),
    },
    items,
    customer,
  };
}

function assertRecord(actual, expected) {
  for (const [key, value] of Object.entries(expected)) {
    const stored = actual?.[key];
    const equal = value instanceof Date ? stored instanceof Date && stored.getTime() === value.getTime()
      : Array.isArray(value) ? JSON.stringify(value) === JSON.stringify(stored)
      : typeof value === 'number' && typeof stored === 'object' && stored != null ? Number(stored) === value
      : stored === value;
    if (!equal) throw new Error('field_mismatch_' + key);
  }
}

async function processDocument(tx, collection, doc) {
  const identity = { id: requiredId(doc._id), ...dates(doc) };
  let data;
  if (collection === 'products') {
    data = {
      ...pick(doc, ['name', 'slug', 'sku', 'description', 'category', 'subcategory', 'stock', 'active', 'featured']),
      sku: doc.sku || null, price: money(doc.price), originalPrice: doc.originalPrice == null ? null : money(doc.originalPrice),
      images: doc.images || [], sizes: doc.sizes || [],
    };
  } else if (collection === 'orders') {
    const order = await orderData(tx, doc);
    const where = { id: identity.id };
    const include = { items: true, customer: true };
    const found = await tx.order.findUnique({ where, include });
    const existing = found ?? (validateOnly ? null : await tx.order.create({
      data: { ...identity, ...order.data, items: { create: order.items }, ...(order.customer ? { customer: { create: order.customer } } : {}) }, include,
    }));
    if (!existing) throw new Error('missing_order');
    assertRecord(existing, { ...identity, ...order.data });
    if (existing.items.length !== order.items.length || Boolean(existing.customer) !== Boolean(order.customer)) throw new Error('order_relationship_mismatch');
    for (const item of order.items) assertRecord(existing.items.find(row => row.id === item.id), item);
    if (order.customer) assertRecord(existing.customer, order.customer);
    return { included: true, inserted: !found, missingProducts: order.items.filter(item => item.legacyProductId).length, items: order.items.length, addresses: Number(Boolean(order.customer)), legacyCustomers: Number(Boolean(order.data.legacyCustomerId)) };
  } else if (collection === 'inventorymovements') {
    data = {
      ...pick(doc, ['change', 'previousStock', 'newStock', 'reason', 'adminEmail']),
      ...await productRelation(tx, doc.productId),
    };
  } else {
    data = { email: doc.email };
  }
  const model = tx[mapping[collection]];
  const found = await model.findUnique({ where: { id: identity.id } });
  const existing = found ?? (validateOnly ? null : await model.create({ data: { ...identity, ...data } }));
  if (!existing) throw new Error('missing_record');
  assertRecord(existing, { ...identity, ...data });
  return { included: true, inserted: !found, missingProducts: Number(Boolean(data.legacyProductId)) };
}

try {
  await client.connect();
  const source = process.env.MONGODB_DATABASE ? client.db(process.env.MONGODB_DATABASE) : client.db();
  const lists = await source.listCollections({}, { nameOnly: true }).toArray();
  const names = new Set(lists.map(({ name }) => name));
  const unexpected = [...names].filter(name => !Object.hasOwn(mapping, name) && !name.startsWith('system.'));
  if (unexpected.length) throw new Error('Unexpected MongoDB collections found. Review the source database and extend the mapping before importing.');
  if (!collectionNames.some(name => names.has(name))) throw new Error('No known Vimora collections were found. Check MONGODB_DATABASE.');

  for (const name of collectionNames) {
    const collection = source.collection(name);
    const expected = await collection.countDocuments();
    const targetBefore = await db[mapping[name]].count();
    const counts = { checked: 0, inserted: 0, missingProducts: 0, items: 0, addresses: 0, legacyCustomers: 0 };
    for await (const doc of collection.find().sort({ _id: 1 }).batchSize(250)) {
      try {
        const result = await db.$transaction(tx => processDocument(tx, name, doc));
        counts.checked++;
        counts.inserted += Number(result.inserted);
        for (const key of ['missingProducts', 'items', 'addresses', 'legacyCustomers']) counts[key] += result[key] || 0;
      } catch (error) {
        const reason = error.code || (/^(?:invalid_|missing_|field_|order_relationship_)/.test(error.message) ? error.message : error.name);
        console.error(JSON.stringify({ collection: name, id: id(doc._id), reason }));
        throw new Error('Import stopped on a record that needs review.');
      }
    }
    const targetAfter = await db[mapping[name]].count();
    if (counts.checked !== expected || await collection.countDocuments() !== expected || targetAfter !== targetBefore + counts.inserted) {
      throw new Error('Record counts changed during import. Quiesce writes and rerun verification.');
    }
    console.log(JSON.stringify({ collection: name, source: expected, targetTotal: targetAfter, ...counts }));
  }
  console.log(validateOnly ? 'Source and target verification completed.' : 'Import and field-level verification completed.');
} catch (error) {
  console.error(error.message.startsWith('Mongo') ? 'MongoDB operation failed.' : error.message);
  process.exitCode = 1;
} finally {
  await Promise.all([client.close(), db.$disconnect()]);
}
