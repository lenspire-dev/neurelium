import { describe, expect, test } from 'bun:test';
import type { Functions } from 'appwrite';
import { FunctionError, isUnauthorizedError } from './errors';
import { AppwriteTrustedWriter } from './trusted-writer';

function functionsWith(
  response: { status: number; body: unknown },
  onCall?: (body: Record<string, unknown>) => void
): Functions {
  return {
    async createExecution({ body }: { body: string }) {
      onCall?.(JSON.parse(body) as Record<string, unknown>);
      return {
        responseStatusCode: response.status,
        responseBody: JSON.stringify(response.body)
      };
    }
  } as unknown as Functions;
}

describe('AppwriteTrustedWriter', () => {
  test('returns the row created by the function', async () => {
    const writer = new AppwriteTrustedWriter(
      functionsWith({ status: 200, body: { ok: true, row: { $id: 'row-a' } } }),
      'import-tree'
    );

    expect(await writer.createRow('tasks', 'row-a', { title: 'Read' })).toMatchObject({
      $id: 'row-a'
    });
  });

  test('surfaces function errors as FunctionError with status, code and params', async () => {
    const writer = new AppwriteTrustedWriter(
      functionsWith({
        status: 403,
        body: {
          error: 'Free plan allows 500 tasks',
          code: 'PLAN_LIMIT_TASKS',
          params: { limit: 500 }
        }
      }),
      'import-tree'
    );

    try {
      await writer.createRow('tasks', 'row-a', {});
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(FunctionError);
      const fnError = error as FunctionError;
      expect(fnError.message).toBe('Free plan allows 500 tasks');
      expect(fnError.status).toBe(403);
      expect(fnError.code).toBe('PLAN_LIMIT_TASKS');
      expect(fnError.params).toEqual({ limit: 500 });
    }
  });

  test('isUnauthorizedError recognizes 401 FunctionError', () => {
    expect(isUnauthorizedError(new FunctionError('Unauthorized', 401))).toBe(true);
    expect(isUnauthorizedError(new FunctionError('Forbidden', 403))).toBe(false);
  });

  test('calls new server actions with expected payloads', async () => {
    const calls: Record<string, unknown>[] = [];
    const writer = new AppwriteTrustedWriter(
      functionsWith({ status: 200, body: { ok: true, row: { $id: 'ws-1' } } }, (body) =>
        calls.push(body)
      ),
      'import-tree'
    );

    await writer.updateMemberRole({
      workspaceId: 'ws-1',
      membershipId: 'm-1',
      role: 'learner'
    });
    await writer.removeMember({ workspaceId: 'ws-1', membershipId: 'm-1' });
    await writer.resendInvite({
      workspaceId: 'ws-1',
      membershipId: 'm-1',
      email: 'test@example.com',
      role: 'member',
      redirectUrl: 'https://example.com/accept-invite'
    });
    await writer.recordTaskProgress({
      workspaceId: 'ws-1',
      taskId: 't-1',
      status: 'done',
      doneDate: '2026-12-21'
    });
    await writer.transferOwnership('ws-1', 'u-2', true);
    await writer.deleteWorkspace('ws-1');

    expect(calls.map((c) => c.action)).toEqual([
      'updateMemberRole',
      'removeMember',
      'resendInvite',
      'recordTaskProgress',
      'transferOwnership',
      'deleteWorkspace'
    ]);
  });
});
