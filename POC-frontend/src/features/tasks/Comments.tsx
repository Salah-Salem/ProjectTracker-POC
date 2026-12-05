'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import type { Comment, ProjectDetail } from 'lib/api/types';
import { errorMessageKey } from 'lib/forms';
import { canDeleteComment, canEditComment, type Me } from 'lib/permissions';
import { useFormat } from 'lib/use-format';
import { Button, ConfirmDialog, EmptyState, Field, FormError, QueryState, Textarea, useToast } from 'components/ui';
import { useAddComment, useDeleteComment, useEditComment, useTaskComments } from './hooks';
import { TASK_MAX, commentSchema, type CommentValues } from './schemas';

/** Comment thread (FR-016): add; edit while `canEdit`; delete per `canDeleteComment`. */
export function Comments({ taskId, me, project, readOnly }: { taskId: number; me: Me | null; project: ProjectDetail | undefined; readOnly?: boolean }) {
  const t = useTranslations('tasks.comments');
  const query = useTaskComments(taskId);
  return (
    <div className="flex flex-col gap-4">
      <QueryState query={query} isEmpty={(d) => (d.items ?? []).length === 0} empty={<EmptyState title={t('empty')} />}>
        {(page) => (
          <ul aria-label={t('title')} className="flex flex-col gap-3">
            {(page.items ?? []).map((c) => (
              <CommentItem key={c.id} taskId={taskId} comment={c} canDelete={!readOnly && !!me && !!project && canDeleteComment(me, project, c)} canEdit={!readOnly && canEditComment(c)} />
            ))}
          </ul>
        )}
      </QueryState>
      {!readOnly && <AddComment taskId={taskId} />}
    </div>
  );
}

function CommentItem({ taskId, comment, canEdit, canDelete }: { taskId: number; comment: Comment; canEdit: boolean; canDelete: boolean }) {
  const t = useTranslations('tasks.comments');
  const tc = useTranslations('common');
  const fmt = useFormat();
  const toast = useToast();
  const edit = useEditComment(taskId);
  const remove = useDeleteComment(taskId);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const form = useForm<CommentValues>({ resolver: zodResolver(commentSchema), defaultValues: { content: comment.content } });

  const save = form.handleSubmit(({ content }) =>
    edit.mutate(
      { commentId: comment.id, content },
      { onSuccess: () => setEditing(false), onError: (e) => toast.error(errorMessageKey(e) ?? 'errors.unavailable') },
    ),
  );

  return (
    <li className="rounded-xl border border-gray-100 p-3 dark:border-navy-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          <bdi className="font-medium text-navy-700 dark:text-white">{comment.author.displayName}</bdi>
          <span className="ms-2 text-xs text-gray-500">
            <time dateTime={comment.createdAt}>{fmt.instant(comment.createdAt)}</time>
            {comment.updatedAt !== comment.createdAt && <> · {t('edited')}</>}
          </span>
        </p>
        {!editing && (canEdit || canDelete) && (
          <div className="flex gap-1">
            {canEdit && (
              <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                {tc('edit')}
              </Button>
            )}
            {canDelete && (
              <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
                {tc('delete')}
              </Button>
            )}
          </div>
        )}
      </div>
      {editing ? (
        <form noValidate onSubmit={save} className="mt-2 flex flex-col gap-2">
          <Field label={t('editLabel')} error={form.formState.errors.content} errorValues={{ max: TASK_MAX.comment }}>
            {({ id, describedBy, invalid }) => <Textarea id={id} aria-describedby={describedBy} invalid={invalid} {...form.register('content')} />}
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                form.reset({ content: comment.content });
                setEditing(false);
              }}
            >
              {tc('cancel')}
            </Button>
            <Button type="submit" size="sm" loading={edit.isPending}>
              {tc('save')}
            </Button>
          </div>
        </form>
      ) : (
        <p className="mt-1 whitespace-pre-wrap text-sm text-gray-800 dark:text-gray-200">
          <bdi>{comment.content}</bdi>
        </p>
      )}
      <ConfirmDialog
        open={confirming}
        danger
        busy={remove.isPending}
        title={t('deleteTitle')}
        body={t('deleteBody')}
        confirmLabel={t('deleteConfirm')}
        onCancel={() => setConfirming(false)}
        onConfirm={() =>
          remove.mutate(comment.id, {
            onSuccess: () => setConfirming(false),
            onError: (e) => {
              setConfirming(false);
              toast.error(errorMessageKey(e) ?? 'errors.unavailable');
            },
          })
        }
      />
    </li>
  );
}

function AddComment({ taskId }: { taskId: number }) {
  const t = useTranslations('tasks.comments');
  const add = useAddComment(taskId);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<CommentValues>({ resolver: zodResolver(commentSchema), defaultValues: { content: '' } });
  const submit = form.handleSubmit(({ content }) => {
    setError(null);
    add.mutate(content, { onSuccess: () => form.reset({ content: '' }), onError: (e) => setError(errorMessageKey(e)) });
  });
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-2">
      <FormError messageKey={error} />
      <Field label={t('add')} error={form.formState.errors.content} errorValues={{ max: TASK_MAX.comment }}>
        {({ id, describedBy, invalid }) => <Textarea id={id} aria-describedby={describedBy} invalid={invalid} {...form.register('content')} />}
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={add.isPending}>
          {t('post')}
        </Button>
      </div>
    </form>
  );
}
