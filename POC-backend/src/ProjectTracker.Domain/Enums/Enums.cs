namespace ProjectTracker.Domain.Enums;

// Values per specs/002-project-tracker-mvp/data-model.md (Enums). Stored as integers so that
// ordering (e.g. by priority) follows declaration order.

public enum SystemRole { Admin, ProjectManager, TeamLeader, Member }

public enum ProjectStatus { New, Active, OnHold, Resolved, Closed, Archived }

public enum Priority { Low, Medium, High, Critical }

/// <summary>Task status. Named WorkTaskStatus to avoid clashing with System.Threading.Tasks.TaskStatus.</summary>
public enum WorkTaskStatus { New, ToDo, InProgress, InReview, Blocked, Resolved, Closed, Reopened }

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
}

public enum EmailStatus { Pending, Sent, Failed }

public static class EmailCategories
{
    public static readonly IReadOnlySet<EmailCategory> Essential = new HashSet<EmailCategory>
    {
        EmailCategory.Invitation, EmailCategory.PasswordReset, EmailCategory.EmailChange,
        EmailCategory.TaskAssignment, EmailCategory.TaskReassignment,
    };

    public static bool IsEssential(EmailCategory category) => Essential.Contains(category);

    public static IEnumerable<EmailCategory> NonEssential =>
        Enum.GetValues<EmailCategory>().Where(c => !IsEssential(c));
}
