namespace ProjectTracker.Infrastructure.Email;

/// <summary>Email:* configuration.</summary>
public sealed class EmailOptions
{
    public string Mode { get; set; } = "File";
    public string From { get; set; } = "Project Tracker <no-reply@projecttracker.local>";
    public string FileDirectory { get; set; } = "App_Data/mail";
    public string AppBaseUrl { get; set; } = "http://localhost:5112";
    public SmtpOptions Smtp { get; set; } = new();

    public sealed class SmtpOptions
    {
        public string Host { get; set; } = "";
        public int Port { get; set; } = 587;
        public bool UseStartTls { get; set; } = true;
        public string UserName { get; set; } = "";
        public string Password { get; set; } = "";
    }
}
