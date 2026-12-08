'use client';

import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import type { Comment, ProjectDetail } from 'lib/api/types';
import { errorMessageKey } from 'lib/forms';
import { parseMentions, toEditorText, toStoredContent, type MentionPerson } from 'lib/mentions';
import { canDeleteComment, canEditComment, type Me } from 'lib/permissions';
import { useFormat } from 'lib/use-format';
import { Button, ConfirmDialog, EmptyState, Field, FormError, QueryState, useToast } from 'components/ui';
import { useProjectMembers } from 'features/projects/hooks';
import { useAddComment, useDeleteComment, useEditComment, useTaskComments } from './hooks';
import { MentionTextarea } from './MentionTextarea';
import { TASK_MAX, commentSchema, type CommentValues } from './schemas';

/** Comment thread (FR-016): add; edit while `canEdit`; delete per `canDeleteComment`; `@` mentions project members. */
export function Comments({ taskId, me, project, readOnly }: { taskId: number; me: Me | null; project: ProjectDetail | undefined; readOnly?: boolean }) {
  const t = useTranslations('tasks.comments');
  const query = useTaskComments(taskId);
  const people = useMentionablePeople(project, me);
  return (
    <div className="flex flex-col gap-4">
      <QueryState query={query} isEmpty={(d) => (d.items ?? []).length === 0} empty={<EmptyState title={t('empty')} />}>
        {(page) => (
          <ul aria-label={t('title')} className="flex flex-col gap-3">
            {(page.items ?? []).map((c) => (
              <CommentItem key={c.id} taskId={taskId} comment={c} me={me} people={people} canDelete={!readOnly && !!me && !!project && canDeleteComment(me, project, c)} canEdit={!readOnly && canEditComment(c)} />
            ))}
          </ul>
        )}
      </QueryState>
      {!readOnly && <AddComment taskId={taskId} people={people} />}
    </div>
  );
}

/** Who can be mentioned: the project's active members and its manager (everyone who can see the task), minus yourself. */
function useMentionablePeople(project: ProjectDetail | undefined, me: Me | null): MentionPerson[] {
  const members = useProjectMembers(project?.id ?? 0, !!project);
  const byId = new Map<string, MentionPerson>();
  for (const m of members.data ?? []) byId.set(m.user.id, m.user);
  if (project?.projectManager) byId.set(project.projectManager.id, project.projectManager);
  if (me) byId.delete(me.id);
  return [...byId.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/** Comment text with mentions shown as chips; mentions of you stand out. */
function CommentBody({ content, me }: { content: string; me: Me | null }) {
  return (
    <>
      {parseMentions(content).map((seg, i) =>
        seg.kind === 'text' ? (
          <bdi key={i}>{seg.text}</bdi>
        ) : (
          <bdi
            key={i}
            data-mention={seg.id}
            className={
              seg.id === me?.id
                ? 'rounded bg-brand-500 px-1 font-medium text-white'
                : 'rounded bg-brand-50 px-1 font-medium text-brand-600 dark:bg-navy-700 dark:text-brand-400'
            }
          >
            @{seg.name}
          </bdi>
        ),
      )}
    </>
  );
}

function CommentItem({ taskId, comment, me, people, canEdit, canDelete }: { taskId: number; comment: Comment; me: Me | null; people: MentionPerson[]; canEdit: boolean; canDelete: boolean }) {
  const t = useTranslations('tasks.comments');
  const tc = useTranslations('common');
  const fmt = useFormat();
  const toast = useToast();
  const edit = useEditComment(taskId);
  const remove = useDeleteComment(taskId);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const initial = useMemo(() => toEditorText(comment.content), [comment.content]);
  const [mentions] = useState(() => new Map(initial.mentions));
  const form = useForm<CommentValues>({ resolver: zodResolver(commentSchema), defaultValues: { content: initial.text } });

  const save = form.handleSubmit(({ content }) =>
    edit.mutate(
      { commentId: comment.id, content: toStoredContent(content.trim(), mentions) },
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
            {({ id, describedBy, invalid }) => (
              <Controller
                control={form.control}
                name="content"
                render={({ field }) => (
                  <MentionTextarea id={id} describedBy={describedBy} invalid={invalid} value={field.value} onChange={field.onChange} onBlur={field.onBlur} people={people} mentions={mentions} autoFocus />
                )}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                form.reset({ content: initial.text });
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
          <CommentBody content={comment.content} me={me} />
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

function AddComment({ taskId, people }: { taskId: number; people: MentionPerson[] }) {
  const t = useTranslations('tasks.comments');
  const add = useAddComment(taskId);
  const [error, setError] = useState<string | null>(null);
  const [mentions] = useState(() => new Map<string, string>());
  const form = useForm<CommentValues>({ resolver: zodResolver(commentSchema), defaultValues: { content: '' } });
  const submit = form.handleSubmit(({ content }) => {
    setError(null);
    add.mutate(toStoredContent(content.trim(), mentions), {
      onSuccess: () => {
        form.reset({ content: '' });
        mentions.clear();
      },
      onError: (e) => setError(errorMessageKey(e)),
    });
  });
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-2">
      <FormError messageKey={error} />
      <Field label={t('add')} error={form.formState.errors.content} errorValues={{ max: TASK_MAX.comment }}>
        {({ id, describedBy, invalid }) => (
          <Controller
            control={form.control}
            name="content"
            render={({ field }) => (
              <MentionTextarea id={id} describedBy={describedBy} invalid={invalid} value={field.value} onChange={field.onChange} onBlur={field.onBlur} people={people} mentions={mentions} />
            )}
          />
        )}
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={add.isPending}>
          {t('post')}
        </Button>
      </div>
    </form>
  );
}
