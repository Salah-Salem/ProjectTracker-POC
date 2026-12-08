namespace ProjectTracker.Application.Abstractions.Email;

/// <summary>Template keys; each maps to an email template rendered by Infrastructure.</summary>
public static class EmailTemplateKeys
{
    public const string Invitation = "invitation";
    public const string Activation = "activation";
    public const string PasswordReset = "password-reset";
    public const string PasswordChangeCode = "password-change-code";
    public const string EmailChange = "email-change";
    public const string TaskAssignment = "task-assignment";
    public const string TaskReassignment = "task-reassignment";
    public const string DueDateReminder = "due-date-reminder";
    public const string ProjectMembership = "project-membership";
}
