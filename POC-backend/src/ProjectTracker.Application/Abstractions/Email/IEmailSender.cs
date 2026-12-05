namespace ProjectTracker.Application.Abstractions.Email;

public sealed record EmailMessage(string To, string Subject, string HtmlBody);

/// <summary>Delivers one rendered email. Implementations throw on failure; the outbox retries.</summary>
public interface IEmailSender
{
    Task SendAsync(EmailMessage message, CancellationToken ct);
}
