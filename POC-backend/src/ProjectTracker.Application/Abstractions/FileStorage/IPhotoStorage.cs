namespace ProjectTracker.Application.Abstractions.FileStorage;

/// <summary>Stores profile photos, accepted by content signature (JPEG/PNG/WebP) and size (research R13).</summary>
public interface IPhotoStorage
{
    /// <summary>Validates and stores the photo; returns the stored file name, or an error message.</summary>
    Task<(string? FileName, string? Error)> SaveAsync(string userId, Stream content, long length, CancellationToken ct);

    /// <summary>The stored file and its content type, or null when there is none.</summary>
    (string Path, string ContentType)? Open(string? fileName);

    void DeleteAll(string userId);
}
