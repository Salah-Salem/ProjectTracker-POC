using System.Text.Json;

namespace ProjectTracker.Api.Extensions;

public static class ProblemMapping
{
    public static IResult ToProblem(this Error error)
    {
        if (error.Kind == ErrorKind.Validation)
        {
            var fields = (error.Fields ?? new Dictionary<string, string[]>())
                .ToDictionary(f => JsonNamingPolicy.CamelCase.ConvertName(f.Key), f => f.Value);
            return TypedResults.ValidationProblem(fields, title: error.Title);
        }

        var status = error.Kind switch
        {
            ErrorKind.Unauthorized => StatusCodes.Status401Unauthorized,
            ErrorKind.Forbidden => StatusCodes.Status403Forbidden,
            ErrorKind.NotFound => StatusCodes.Status404NotFound,
            _ => StatusCodes.Status409Conflict,
        };
        return TypedResults.Problem(statusCode: status, title: error.Title, detail: error.Detail,
            extensions: error.Extensions?.ToDictionary(e => e.Key, e => e.Value));
    }

    /// <summary>Maps a successful value with <paramref name="onSuccess"/>, otherwise to Problem Details.</summary>
    public static IResult ToHttp<T>(this Result<T> result, Func<T, IResult> onSuccess) =>
        result.IsSuccess ? onSuccess(result.Value!) : result.Error!.ToProblem();

    public static IResult ToHttp<T>(this Result<T> result) =>
        result.ToHttp(v => TypedResults.Ok(v));

    public static IResult ToHttp(this Result result, Func<IResult>? onSuccess = null) =>
        result.IsSuccess ? (onSuccess?.Invoke() ?? TypedResults.NoContent()) : result.Error!.ToProblem();

    /// <summary>Rewrites validation error keys to camelCase JSON names (same rule as feature 001).</summary>
    public static void NormalizeValidationKeys(ProblemDetailsContext ctx)
    {
        if (ctx.ProblemDetails is not HttpValidationProblemDetails validation) return;
        var camel = validation.Errors.ToDictionary(
            e => string.Join('.', e.Key.Split('.').Select(JsonNamingPolicy.CamelCase.ConvertName)), e => e.Value);
        validation.Errors.Clear();
        foreach (var (key, messages) in camel) validation.Errors[key] = messages;
    }
}
