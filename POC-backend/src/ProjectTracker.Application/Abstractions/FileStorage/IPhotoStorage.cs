namespace ProjectTracker.Application.Abstractions.FileStorage;

/// <summary>Stores profile photos; see <see cref="PhotoRules"/> for what is accepted (research R13).</summary>
public interface IPhotoStorage
{
    /// <summary>
    /// Checks the size and that the content really is the image type the file name declared
    /// (<paramref name="declaredType"/>, from <see cref="PhotoRules.DeclaredType"/>), then stores it.
    /// Returns the stored file name, or an error message.
    /// </summary>
    Task<(string? FileName, string? Error)> SaveAsync(string userId, Stream content, long length, string declaredType, CancellationToken ct);

    /// <summary>The stored file and its content type, or null when there is none.</summary>
    (string Path, string ContentType)? Open(string? fileName);

    void DeleteAll(string userId);
}
