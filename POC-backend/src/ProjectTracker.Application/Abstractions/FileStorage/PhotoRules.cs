namespace ProjectTracker.Application.Abstractions.FileStorage;

/// <summary>
/// The rules for profile photos, in one place (research R13). A photo must:
/// <list type="number">
///   <item>be named with an allowed extension (.png, .jpg, .jpeg or .webp, any case);</item>
///   <item>actually be that kind of image, by its content signature (checked by <see cref="IPhotoStorage"/>);</item>
///   <item>be at most <see cref="MaxBytes"/>.</item>
/// </list>
/// The extension alone proves nothing (it is just part of a name the client chooses), so the content is always
/// checked too, and the two must agree.
/// </summary>
public static class PhotoRules
{
    public const long MaxBytes = 2 * 1024 * 1024;

    /// <summary>Allowed file-name extensions, mapped to the image type they declare ("jpg" covers .jpg and .jpeg).</summary>
    private static readonly Dictionary<string, string> Extensions = new(StringComparer.OrdinalIgnoreCase)
    {
        [".png"] = "png",
        [".jpg"] = "jpg",
        [".jpeg"] = "jpg",
        [".webp"] = "webp",
    };

    public static IReadOnlyCollection<string> AllowedExtensions => Extensions.Keys;

    public const string ExtensionError = "Only .png, .jpg, .jpeg or .webp files are accepted.";
    public const string ContentError = "The file is not a valid PNG, JPEG or WebP image.";
    public const string MismatchError = "The file's content does not match its extension.";
    public const string SizeError = "The photo must be 2 MB or smaller.";
    public const string EmptyError = "The file is empty.";

    /// <summary>The image type ("png", "jpg" or "webp") that the file name declares, or null if its extension is not allowed.</summary>
    public static string? DeclaredType(string? fileName)
    {
        if (string.IsNullOrWhiteSpace(fileName)) return null;
        var extension = Path.GetExtension(fileName.Trim());
        return Extensions.GetValueOrDefault(extension);
    }
}
