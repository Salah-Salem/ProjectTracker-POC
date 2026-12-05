namespace ProjectTracker.Infrastructure.FileStorage;

/// <summary>
/// Profile photos under <c>Files:PhotoDirectory</c> (default App_Data/uploads/photos), outside any web root.
/// Accepted only by content signature (JPEG/PNG/WebP) and size ≤ 2 MB; the client's file name and
/// MIME type are ignored and the stored name is <c>{userId}.{ext}</c> (research R13, data-model.md AppUser.PhotoFileName).
/// </summary>
public sealed class PhotoStorage : IPhotoStorage
{
    public const long MaxBytes = 2 * 1024 * 1024;

    private static readonly Dictionary<string, string> ContentTypes = new()
    {
        ["jpg"] = "image/jpeg",
        ["png"] = "image/png",
        ["webp"] = "image/webp",
    };

    private readonly string _directory;

    public PhotoStorage(IConfiguration config, IWebHostEnvironment env)
    {
        var configured = config["Files:PhotoDirectory"] ?? Path.Combine("App_Data", "uploads", "photos");
        _directory = Path.IsPathRooted(configured) ? configured : Path.Combine(env.ContentRootPath, configured);
    }

    /// <summary>Detects the image type from the first bytes; null when not an accepted image.</summary>
    public static string? DetectExtension(ReadOnlySpan<byte> head)
    {
        if (head.Length >= 3 && head[0] == 0xFF && head[1] == 0xD8 && head[2] == 0xFF) return "jpg";
        if (head.Length >= 8 && head[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return "png";
        if (head.Length >= 12 && head[..4].SequenceEqual("RIFF"u8) && head[8..12].SequenceEqual("WEBP"u8)) return "webp";
        return null;
    }

    /// <summary>Validates and stores the photo; returns the stored file name, or an error message.</summary>
    public async Task<(string? FileName, string? Error)> SaveAsync(string userId, Stream content, long length, CancellationToken ct)
    {
        if (length == 0) return (null, "The file is empty.");
        if (length > MaxBytes) return (null, "The photo must be 2 MB or smaller.");

        using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, ct);
        var extension = DetectExtension(buffer.GetBuffer().AsSpan(0, (int)Math.Min(buffer.Length, 16)));
        if (extension is null) return (null, "Only JPEG, PNG or WebP images are accepted.");

        Directory.CreateDirectory(_directory);
        DeleteAll(userId);
        var fileName = $"{SafeId(userId)}.{extension}";
        await File.WriteAllBytesAsync(Path.Combine(_directory, fileName), buffer.ToArray(), ct);
        return (fileName, null);
    }

    public (string Path, string ContentType)? Open(string? fileName)
    {
        if (string.IsNullOrEmpty(fileName)) return null;
        var path = Path.Combine(_directory, Path.GetFileName(fileName));
        if (!File.Exists(path)) return null;
        var extension = Path.GetExtension(path).TrimStart('.');
        return ContentTypes.TryGetValue(extension, out var type) ? (path, type) : null;
    }

    public void DeleteAll(string userId)
    {
        foreach (var extension in ContentTypes.Keys)
        {
            var path = Path.Combine(_directory, $"{SafeId(userId)}.{extension}");
            if (File.Exists(path)) File.Delete(path);
        }
    }

    /// <summary>User ids are server-generated GUIDs; strip anything else defensively.</summary>
    private static string SafeId(string userId) => new(userId.Where(c => char.IsLetterOrDigit(c) || c == '-').ToArray());
}
