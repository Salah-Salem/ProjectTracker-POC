namespace ProjectTracker.Domain.Common;

public enum ErrorKind { Validation, Unauthorized, Forbidden, NotFound, Conflict }

/// <summary>A business-rule failure, mapped to Problem Details by <see cref="ProblemMapping"/> (research R11).</summary>
public sealed record Error(
    ErrorKind Kind,
    string Title,
    string? Detail = null,
    IReadOnlyDictionary<string, string[]>? Fields = null,
    IReadOnlyDictionary<string, object?>? Extensions = null);

public static class Errors
{
    public static Error NotFound(string what) =>
        new(ErrorKind.NotFound, $"{what} not found", $"The {what.ToLowerInvariant()} does not exist or you do not have access to it.");

    public static Error Forbidden(string detail) => new(ErrorKind.Forbidden, "Forbidden", detail);

    public static Error Conflict(string detail, IReadOnlyDictionary<string, object?>? extensions = null) =>
        new(ErrorKind.Conflict, "Conflict", detail, Extensions: extensions);

    public static Error StaleVersion() =>
        Conflict("The record was changed by someone else. Reload it and try again.");

    public static Error Validation(string field, string message) =>
        new(ErrorKind.Validation, "One or more validation errors occurred.",
            Fields: new Dictionary<string, string[]> { [field] = [message] });

    public static Error Validation(IReadOnlyDictionary<string, string[]> fields) =>
        new(ErrorKind.Validation, "One or more validation errors occurred.", Fields: fields);

    public static Error Unauthorized(string detail = "Invalid credentials.") =>
        new(ErrorKind.Unauthorized, "Unauthorized", detail);
}

/// <summary>Either a value or an <see cref="Error"/>.</summary>
public readonly struct Result<T>
{
    private Result(T? value, Error? error) { Value = value; Error = error; }

    public T? Value { get; }
    public Error? Error { get; }
    public bool IsSuccess => Error is null;

    public static implicit operator Result<T>(T value) => new(value, null);
    public static implicit operator Result<T>(Error error) => new(default, error);
}

/// <summary>Result without a value.</summary>
public readonly struct Result
{
    private Result(Error? error) { Error = error; }

    public Error? Error { get; }
    public bool IsSuccess => Error is null;

    public static Result Ok() => new(null);
    public static implicit operator Result(Error error) => new(error);
}
