export const WRITER_ROLES: Set<string>;
export const LEARNER_ACTIVITY_ACTIONS: Set<string>;

export function updateRolesFor(tableId: string): string[];
export function deleteRolesFor(tableId: string): string[];
export function canCreateRow(role: string, tableId: string): boolean;
