import { Permission, Query, Role, type TablesDB } from 'appwrite';
import type { WorkspaceId } from '../../domain/models/identifiers';
import { isConflictError, isNotFoundError } from './errors';
import type { RowData, StoredRow } from './mappers';
import type { RowWriter } from './trusted-writer';
import { deleteRolesFor, updateRolesFor } from './permission-rules';

const PAGE_SIZE = 100;

export abstract class AppwriteRepository<TEntity> {
  private readonly knownIds = new Set<string>();

  constructor(
    protected readonly tables: TablesDB,
    protected readonly databaseId: string,
    protected readonly tableId: string,
    private readonly writer: RowWriter
  ) {}

  protected abstract rowId(entity: TEntity): string;
  protected abstract fromRow(row: StoredRow): TEntity;
  protected abstract toData(entity: TEntity): RowData;

  protected rememberId(id: string): void {
    this.knownIds.add(id);
  }

  protected async findEntity(
    workspaceId: WorkspaceId,
    entityId: string
  ): Promise<TEntity | null> {
    try {
      const row = await this.tables.getRow<StoredRow>({
        databaseId: this.databaseId,
        tableId: this.tableId,
        rowId: entityId
      });
      if (!this.belongsTo(row, workspaceId)) return null;
      this.knownIds.add(row.$id);
      return this.fromRow(row);
    } catch (error) {
      if (isNotFoundError(error)) {
        this.knownIds.delete(entityId);
        return null;
      }
      throw error;
    }
  }

  protected async listEntities(
    workspaceId: WorkspaceId,
    filters: readonly string[] = []
  ): Promise<readonly TEntity[]> {
    const rows = await this.listRows(workspaceId, filters);
    for (const row of rows) this.knownIds.add(row.$id);
    return rows.map((row) => this.fromRow(row));
  }

  protected async createEntity(entity: TEntity): Promise<TEntity> {
    const rowId = this.rowId(entity);
    const data = this.toData(entity);
    const row = await this.writer.createRow(this.tableId, rowId, data);
    this.knownIds.add(row.$id);
    return this.fromRow(row);
  }

  protected async updateEntity(entity: TEntity): Promise<TEntity> {
    const rowId = this.rowId(entity);
    const data = this.toData(entity);
    const row = await this.tables.updateRow<StoredRow>({
      databaseId: this.databaseId,
      tableId: this.tableId,
      rowId,
      data
    });
    this.knownIds.add(row.$id);
    return this.fromRow(row);
  }

  protected async saveEntity(entity: TEntity): Promise<TEntity> {
    const rowId = this.rowId(entity);
    if (this.knownIds.has(rowId)) {
      try {
        return await this.updateEntity(entity);
      } catch (error) {
        if (!isNotFoundError(error)) throw error;
        this.knownIds.delete(rowId);
        return this.createEntity(entity);
      }
    }

    try {
      return await this.createEntity(entity);
    } catch (error) {
      if (!isConflictError(error)) throw error;
      return this.updateEntity(entity);
    }
  }

  protected async deleteEntity(
    workspaceId: WorkspaceId,
    entityId: string
  ): Promise<void> {
    const existing = await this.findEntity(workspaceId, entityId);
    if (existing === null) return;

    try {
      await this.tables.deleteRow({
        databaseId: this.databaseId,
        tableId: this.tableId,
        rowId: entityId
      });
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    } finally {
      this.knownIds.delete(entityId);
    }
  }

  private async listRows(
    workspaceId: WorkspaceId,
    filters: readonly string[]
  ): Promise<readonly StoredRow[]> {
    const rows: StoredRow[] = [];
    let cursor: string | null = null;

    while (true) {
      const queries = [
        Query.equal('workspaceId', workspaceId),
        ...filters,
        Query.orderAsc('$id'),
        Query.limit(PAGE_SIZE)
      ];
      if (cursor !== null) queries.push(Query.cursorAfter(cursor));

      const page = await this.tables.listRows<StoredRow>({
        databaseId: this.databaseId,
        tableId: this.tableId,
        queries
      });

      rows.push(...page.rows);
      if (page.rows.length < PAGE_SIZE) return rows;
      const last = page.rows[page.rows.length - 1];
      if (last === undefined) return rows;
      cursor = last.$id;
    }
  }

  private belongsTo(row: StoredRow, workspaceId: string): boolean {
    return row.workspaceId === workspaceId;
  }
}

export function workspaceRowPermissions(workspaceId: string): string[] {
  return [
    Permission.read(Role.team(workspaceId)),
    Permission.update(Role.team(workspaceId, 'owner')),
    Permission.delete(Role.team(workspaceId, 'owner'))
  ];
}

export function workspacePermissions(
  workspaceId: string,
  tableId: string
): string[] {
  if (workspaceId === '') return [];
  return [
    Permission.read(Role.team(workspaceId)),
    ...updateRolesFor(tableId).map((role) => Permission.update(Role.team(workspaceId, role))),
    ...deleteRolesFor(tableId).map((role) => Permission.delete(Role.team(workspaceId, role)))
  ];
}
