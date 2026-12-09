
namespace ProjectTracker.Api.Endpoints.Users;

public static partial class UserEndpoints
{
    static partial void MapProfile(RouteGroupBuilder group)
    {
        group.MapGet("/me/profile", async (ProfileService profile) => (await profile.GetAsync()).ToHttp())
            .WithName("GetMyProfile").WithSummary("Your profile").Produces<UserResponse>();

        group.MapPut("/me/profile", async (UpdateProfileRequest request, ProfileService profile, CancellationToken ct) =>
                (await profile.UpdateAsync(request, ct)).ToHttp())
            .WithName("UpdateMyProfile").WithSummary("Edit your profile (not your role or status)").Produces<UserResponse>();

        group.MapPut("/me/language", async (LanguageRequest request, ProfileService profile, CancellationToken ct) =>
                (await profile.SetLanguageAsync(request, ct)).ToHttp())
            .WithName("SetMyLanguage").WithSummary("Remember the language you use the site in (for emails)");

        group.MapPost("/me/email", async (ChangeEmailRequest request, ProfileService profile, CancellationToken ct) =>
                (await profile.RequestEmailChangeAsync(request, ct)).ToHttp(() => TypedResults.Accepted((string?)null)))
            .WithName("RequestEmailChange").WithSummary("Request an email change; confirmation is sent to the new address");

        // Bearer-token API without cookies: antiforgery does not apply to this form upload.
        group.MapPut("/me/photo", async (IFormFile? file, ProfileService profile, CancellationToken ct) =>
            {
                await using var content = file?.OpenReadStream();
                return (await profile.SavePhotoAsync(content, file?.Length ?? 0, file?.FileName, ct)).ToHttp();
            })
            .DisableAntiforgery()
            .WithName("UploadMyPhoto").WithSummary("Upload your photo (.png/.jpg/.jpeg/.webp, content must match, max 2 MB)");

        group.MapDelete("/me/photo", async (ProfileService profile, CancellationToken ct) =>
                (await profile.DeletePhotoAsync(ct)).ToHttp())
            .WithName("DeleteMyPhoto").WithSummary("Remove your photo");

        group.MapGet("/{id}/photo", async (string id, ProfileService profile, CancellationToken ct) =>
                await profile.GetPhotoAsync(id, ct) is { } photo
                    ? TypedResults.PhysicalFile(photo.Path, photo.ContentType)
                    : Errors.NotFound("Photo").ToProblem())
            .WithName("GetUserPhoto").WithSummary("A user's photo (same visibility as the user)");
    }
}
