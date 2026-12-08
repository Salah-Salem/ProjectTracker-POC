namespace ProjectTracker.Domain.Enums;

// Values per specs/002-project-tracker-mvp/data-model.md (Enums). Stored as integers so that
// ordering (e.g. by priority) follows declaration order.

public enum SystemRole { Admin, ProjectManager, TeamLeader, Member }

public enum ProjectStatus { New, Active, OnHold, Resolved, Closed, Archived }

public enum Priority { Low, Medium, High, Critical }

/// <summary>Task status. Named WorkTaskStatus to avoid clashing with System.Threading.Tasks.TaskStatus.</summary>
/// <summary>
/// Task workflow statuses. Stored as numbers, so each value is pinned: the old InProgress (2) became Active, and the
/// removed InReview (3), Blocked (4) and Reopened (7) must never be reused (migration UnifyTaskStatuses maps them to Active).
/// </summary>
public enum WorkTaskStatus { New = 0, ToDo = 1, Active = 2, Resolved = 5, Closed = 6 }

public enum AssignmentKind { Assigned, Reassigned, Unassigned, SelfAssigned }

public enum NotificationType
{
    TaskAssigned,
    TaskReassigned,
    TaskUnassigned,
    TaskSelfAssigned,
    TaskStatusChanged,
    TaskDueDateChanged,
    TaskCommented,
    ProjectMemberAdded,
    ProjectMemberRemoved,
    TeamMemberAdded,
    TeamMemberRemoved,
    ProjectStatusChanged,
    TaskDueSoon,
    TaskOverdue,
    ProjectManagerAssigned,
    TaskMentioned,
}

public enum EmailCategory
{
    // Essential (always sent)
    Invitation,
    PasswordReset,
    EmailChange,
    TaskAssignment,
    TaskReassignment,

    // Non-essential (Admin can disable globally; users can opt out)
    DueDateReminder,
    ProjectMembership,

    // Essential; appended so the stored numbers of the values above do not change.
    PasswordChangeCode,
}

public enum EmailStatus { Pending, Sent, Failed }

public static class EmailCategories
{
    public static readonly IReadOnlySet<EmailCategory> Essential = new HashSet<EmailCategory>
    {
        EmailCategory.Invitation, EmailCategory.PasswordReset, EmailCategory.EmailChange,
        EmailCategory.TaskAssignment, EmailCategory.TaskReassignment, EmailCategory.PasswordChangeCode,
    };

    public static bool IsEssential(EmailCategory category) => Essential.Contains(category);

    public static IEnumerable<EmailCategory> NonEssential =>
        Enum.GetValues<EmailCategory>().Where(c => !IsEssential(c));
}
