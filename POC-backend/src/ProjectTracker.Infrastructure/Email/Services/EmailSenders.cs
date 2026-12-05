using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;

namespace ProjectTracker.Infrastructure.Email.Services;

internal static class MimeBuilder
{
    public static MimeMessage Build(EmailOptions options, EmailMessage message)
    {
        var mime = new MimeMessage();
        mime.From.Add(MailboxAddress.Parse(options.From));
        mime.To.Add(MailboxAddress.Parse(message.To));
        mime.Subject = message.Subject;
        mime.Body = new BodyBuilder { HtmlBody = message.HtmlBody }.ToMessageBody();
        return mime;
    }
}

/// <summary>Writes each email as an .eml file (default for local runs; research R10).</summary>
public sealed class FileEmailSender(IOptions<EmailOptions> options, IWebHostEnvironment env) : IEmailSender
{
    public async Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        var dir = Path.IsPathRooted(options.Value.FileDirectory)
            ? options.Value.FileDirectory
            : Path.Combine(env.ContentRootPath, options.Value.FileDirectory);
        Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, $"{DateTime.UtcNow:yyyyMMdd-HHmmssfff}-{Guid.NewGuid():N}.eml");
        await MimeBuilder.Build(options.Value, message).WriteToAsync(path, ct);
    }
}

/// <summary>Sends through SMTP with MailKit when Email:Mode=Smtp.</summary>
public sealed class SmtpEmailSender(IOptions<EmailOptions> options) : IEmailSender
{
    public async Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        var smtp = options.Value.Smtp;
        using var client = new SmtpClient();
        await client.ConnectAsync(smtp.Host, smtp.Port,
            smtp.UseStartTls ? SecureSocketOptions.StartTls : SecureSocketOptions.Auto, ct);
        if (!string.IsNullOrEmpty(smtp.UserName))
            await client.AuthenticateAsync(smtp.UserName, smtp.Password, ct);
        await client.SendAsync(new SendRequest(MimeBuilder.Build(options.Value, message)), ct);
        await client.DisconnectAsync(true, ct);
    }
}
