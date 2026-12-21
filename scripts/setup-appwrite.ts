import {
  Client,
  Query,
  TablesDB,
  TablesDBIndexType,
  AppwriteException,
  type Models
} from 'node-appwrite';
import {
  APPWRITE_SCHEMA,
  DEFAULT_APPWRITE_DATABASE_ID,
  type AppwriteTableId
} from '../src/lib/infrastructure/appwrite/schema';

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

const endpoint = (
  process.env.APPWRITE_ENDPOINT ?? process.env.PUBLIC_APPWRITE_ENDPOINT
)?.trim();
const projectId = (
  process.env.APPWRITE_PROJECT_ID ?? process.env.PUBLIC_APPWRITE_PROJECT_ID
)?.trim();

if (!endpoint) throw new Error('APPWRITE_ENDPOINT is required.');
if (!projectId) throw new Error('APPWRITE_PROJECT_ID is required.');

const databaseId =
  process.env.APPWRITE_DATABASE_ID?.trim() ||
  process.env.PUBLIC_APPWRITE_DATABASE_ID?.trim() ||
  DEFAULT_APPWRITE_DATABASE_ID;

const client = new Client()
  .setEndpoint(endpoint.replace(/\/+$/, ''))
  .setProject(projectId)
  .setKey(requiredEnv('APPWRITE_API_KEY'));
const tables = new TablesDB(client);

await ensureDatabase();
for (const definition of APPWRITE_SCHEMA) {
  await ensureTable(definition);
}

if (process.argv.includes('--prune')) {
  await pruneUnmanagedTables();
}

console.log(`Appwrite schema is ready in database "${databaseId}".`);

const PAGE_SIZE = 100;

async function pruneUnmanagedTables(): Promise<void> {
  const known = new Set<string>(
    APPWRITE_SCHEMA.map((definition) => definition.id)
  );
  const toDelete: string[] = [];
  let cursor: string | null = null;

  while (true) {
    const queries = [Query.limit(PAGE_SIZE), Query.orderAsc('$id')];
    if (cursor !== null) queries.push(Query.cursorAfter(cursor));

    const result = await tables.listTables({ databaseId, queries });
    for (const table of result.tables) {
      if (!known.has(table.$id)) toDelete.push(table.$id);
    }

    const last = result.tables[result.tables.length - 1];
    if (result.tables.length < PAGE_SIZE || last === undefined) break;
    cursor = last.$id;
  }

  for (const tableId of toDelete) {
    await tables.deleteTable({
      databaseId,
      tableId: tableId as AppwriteTableId
    });
    console.log(`Dropped unmanaged table "${tableId}".`);
  }
}

async function ensureDatabase(): Promise<void> {
  try {
    await tables.get({ databaseId });
    console.log(`Database "${databaseId}" already exists.`);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    await tables.create({ databaseId, name: 'Neurelium' });
    console.log(`Created database "${databaseId}".`);
  }
}

async function ensureTable(
  definition: (typeof APPWRITE_SCHEMA)[number]
): Promise<void> {
  try {
    const existing = await tables.getTable({ databaseId, tableId: definition.id });
    await ensureColumns(definition, existing.columns);
    await ensureIndexes(definition, existing.indexes);
    await ensurePermissions(definition);
    console.log(`Table "${definition.id}" already exists.`);
    return;
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }

  await tables.createTable({
    databaseId,
    tableId: definition.id,
    name: definition.name,
    permissions: [],
    rowSecurity: true,
    columns: definition.columns.map((column) => ({ ...column })),
    indexes: definition.indexes.map((index) => ({
      ...index,
      attributes: [...index.attributes]
    }))
  });

  await waitForTable(definition.id);
  console.log(`Created table "${definition.id}".`);
}

async function ensureColumns(
  definition: (typeof APPWRITE_SCHEMA)[number],
  existing: Models.Table['columns']
): Promise<void> {
  const existingByKey = new Map(existing.map((column) => [column.key, column]));
  let added = 0;

  for (const column of definition.columns) {
    const current = existingByKey.get(column.key);
    if (current !== undefined) {
      warnColumnDrift(definition.id, column, current);
      continue;
    }

    const base = {
      databaseId,
      tableId: definition.id,
      key: column.key,
      required: column.required ?? false,
      array: column.array ?? false
    };
    switch (column.type) {
      case 'varchar':
        await tables.createVarcharColumn({ ...base, size: column.size ?? 255 });
        break;
      case 'text':
        await tables.createTextColumn(base);
        break;
      case 'double':
        await tables.createFloatColumn(base);
        break;
      case 'datetime':
        await tables.createDatetimeColumn(base);
        break;
      case 'boolean':
        await tables.createBooleanColumn(base);
        break;
      case 'integer':
        await tables.createIntegerColumn(base);
        break;
    }
    added += 1;
    console.log(`Added column "${definition.id}.${column.key}".`);
  }

  if (added > 0) await waitForTable(definition.id);
}

function warnColumnDrift(
  tableId: string,
  expected: (typeof APPWRITE_SCHEMA)[number]['columns'][number],
  actual: Models.Table['columns'][number]
): void {
  const diffs: string[] = [];
  const actualType = 'type' in actual ? String(actual.type) : 'unknown';
  if (actualType !== expected.type && !(expected.type === 'varchar' && actualType === 'string')) {
    diffs.push(`type expected "${expected.type}" got "${actualType}"`);
  }
  const expectedRequired = expected.required ?? false;
  if (actual.required !== expectedRequired) {
    diffs.push(`required expected ${expectedRequired} got ${actual.required}`);
  }
  const expectedArray = expected.array ?? false;
  if ((actual.array ?? false) !== expectedArray) {
    diffs.push(`array expected ${expectedArray} got ${actual.array ?? false}`);
  }
  if (expected.type === 'varchar') {
    const expectedSize = expected.size ?? 255;
    const actualSize = 'size' in actual ? actual.size : undefined;
    if (actualSize !== expectedSize) {
      diffs.push(`size expected ${expectedSize} got ${actualSize ?? 'unknown'}`);
    }
  }
  if (diffs.length > 0) {
    console.warn(
      `[schema-drift] Column "${tableId}.${expected.key}" differs from schema.ts: ${diffs.join(', ')}.`
    );
  }
}

async function ensureIndexes(
  definition: (typeof APPWRITE_SCHEMA)[number],
  existing: Models.Table['indexes']
): Promise<void> {
  const existingByKey = new Map(existing.map((index) => [index.key, index]));
  let added = 0;

  for (const index of definition.indexes) {
    const current = existingByKey.get(index.key);
    if (current !== undefined) {
      warnIndexDrift(definition.id, index, current);
      continue;
    }

    await tables.createIndex({
      databaseId,
      tableId: definition.id,
      key: index.key,
      type: index.type === 'unique' ? TablesDBIndexType.Unique : TablesDBIndexType.Key,
      columns: [...index.attributes]
    });
    added += 1;
    console.log(`Added index "${definition.id}.${index.key}".`);
  }

  if (added > 0) await waitForTable(definition.id);
}

function warnIndexDrift(
  tableId: string,
  expected: (typeof APPWRITE_SCHEMA)[number]['indexes'][number],
  actual: Models.Table['indexes'][number]
): void {
  const diffs: string[] = [];
  if (actual.type !== expected.type) {
    diffs.push(`type expected "${expected.type}" got "${actual.type}"`);
  }
  const actualColumns = actual.columns;
  const sameColumns =
    actualColumns.length === expected.attributes.length &&
    actualColumns.every((col, idx) => col === expected.attributes[idx]);
  if (!sameColumns) {
    diffs.push(
      `columns expected [${expected.attributes.join(', ')}] got [${actualColumns.join(', ')}]`
    );
  }
  if (diffs.length > 0) {
    console.warn(
      `[schema-drift] Index "${tableId}.${expected.key}" differs from schema.ts: ${diffs.join(', ')}.`
    );
  }
}

async function ensurePermissions(
  definition: (typeof APPWRITE_SCHEMA)[number]
): Promise<void> {
  await tables.updateTable({
    databaseId,
    tableId: definition.id,
    permissions: [],
    rowSecurity: true
  });
}

async function waitForTable(tableId: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const table = await tables.getTable({ databaseId, tableId });
    const pending = [...table.columns, ...table.indexes].find(
      (item) => item.status !== 'available'
    );

    if (pending === undefined) return;
    if (pending.status === 'failed') {
      throw new Error(
        `Table "${tableId}" failed to provision: ${pending.error || 'unknown error'}`
      );
    }

    await Bun.sleep(1000);
  }

  throw new Error(`Timed out waiting for table "${tableId}" to provision.`);
}

function isNotFound(error: unknown): boolean {
  return error instanceof AppwriteException && error.code === 404;
}
