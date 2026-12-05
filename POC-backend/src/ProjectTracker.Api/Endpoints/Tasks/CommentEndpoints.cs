
namespace ProjectTracker.Api.Endpoints.Tasks;

public static class CommentEndpoints
{
    public static IEndpointRouteBuilder MapCommentEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/tasks/{taskId:int}/comments", async (int taskId, [AsParameters] CommentListQuery query, CommentService comments, CancellationToken ct) =>
                (await comments.ListAsync(taskId, query, ct)).ToHttp())
            .WithTags("Comments").WithName("ListComments").WithSummary("Task comments, oldest first")
            .Produces<PagedResult<CommentResponse>>();

        app.MapPost("/api/tasks/{taskId:int}/comments", async (int taskId, CommentRequest request, CommentService comments, CancellationToken ct) =>
                (await comments.CreateAsync(taskId, request, ct)).ToHttp(c => TypedResults.Created($"/api/comments/{c.Id}", c)))
            .WithTags("Comments").WithName("AddComment").WithSummary("Comment on a task you can see")
            .Produces<CommentResponse>(StatusCodes.Status201Created);

        var group = app.MapGroup("/api/comments").WithTags("Comments");

        group.MapPut("/{commentId:int}", async (int commentId, CommentRequest request, CommentService comments, CancellationToken ct) =>
                (await comments.UpdateAsync(commentId, request, ct)).ToHttp())
            .WithName("EditComment").WithSummary("Edit your comment within 15 minutes").Produces<CommentResponse>();

        group.MapDelete("/{commentId:int}", async (int commentId, CommentService comments, CancellationToken ct) =>
                (await comments.DeleteAsync(commentId, ct)).ToHttp())
            .WithName("DeleteComment").WithSummary("Delete your comment within 15 minutes, or moderate (Admin / project PM)");

        return app;
    }
}
