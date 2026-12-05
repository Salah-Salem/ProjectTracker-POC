using System.Reflection;

namespace ProjectTracker.ArchitectureTests;

/// <summary>
/// Enforces the Clean Architecture dependency rule: Domain ← Application ← Infrastructure ← Api.
/// Inner layers must not reference outer layers or web/database frameworks.
/// </summary>
public class LayerDependencyTests
{
    private static readonly Assembly Domain = typeof(ProjectTracker.Domain.Entities.Project).Assembly;
    private static readonly Assembly Application = typeof(ProjectTracker.Application.DependencyInjection).Assembly;
    private static readonly Assembly Infrastructure = typeof(ProjectTracker.Infrastructure.DependencyInjection).Assembly;
    private static readonly Assembly Api = typeof(Program).Assembly;

    private static IReadOnlyList<string> References(Assembly assembly) =>
        assembly.GetReferencedAssemblies().Select(a => a.Name!).ToList();

    private static void AssertNoReference(Assembly assembly, params string[] forbiddenPrefixes)
    {
        var offending = References(assembly)
            .Where(r => forbiddenPrefixes.Any(p => r.StartsWith(p, StringComparison.Ordinal)))
            .ToList();
        Assert.True(offending.Count == 0,
            $"{assembly.GetName().Name} must not reference: {string.Join(", ", offending)}");
    }

    [Fact]
    public void Domain_DependsOnNoOtherLayer_NorOnWebOrDatabaseFrameworks() =>
        AssertNoReference(Domain,
            "ProjectTracker.Application", "ProjectTracker.Infrastructure", "ProjectTracker.Api",
            "Microsoft.AspNetCore", "Microsoft.EntityFrameworkCore", "Microsoft.Data.Sqlite");

    [Fact]
    public void Application_DependsOnlyOnDomain_AndNotOnAspNetCoreOrSqlite() =>
        AssertNoReference(Application,
            "ProjectTracker.Infrastructure", "ProjectTracker.Api",
            "Microsoft.AspNetCore", "Microsoft.EntityFrameworkCore.Sqlite", "Microsoft.Data.Sqlite", "MailKit", "MimeKit");

    [Fact]
    public void Infrastructure_DoesNotDependOnApi() =>
        AssertNoReference(Infrastructure, "ProjectTracker.Api");

    [Fact]
    public void Api_ComposesApplicationAndInfrastructure()
    {
        var refs = References(Api);
        Assert.Contains("ProjectTracker.Application", refs);
        Assert.Contains("ProjectTracker.Infrastructure", refs);
    }

    [Fact]
    public void EveryApplicationAbstraction_IsImplementedInInfrastructure()
    {
        var abstractions = Application.GetTypes()
            .Where(t => t.IsInterface && t.Namespace?.StartsWith("ProjectTracker.Application.Abstractions", StringComparison.Ordinal) == true)
            .ToList();
        Assert.NotEmpty(abstractions);

        var infrastructureTypes = Infrastructure.GetTypes().Where(t => t is { IsClass: true, IsAbstract: false }).ToList();
        var missing = abstractions.Where(i => !infrastructureTypes.Any(i.IsAssignableFrom)).Select(i => i.Name).ToList();
        Assert.True(missing.Count == 0, $"No Infrastructure implementation for: {string.Join(", ", missing)}");
    }

    [Fact]
    public void FeatureServices_LiveInApplication_AndEndpoints_LiveInApi()
    {
        Assert.DoesNotContain(Api.GetTypes(), t => t.IsClass && t.Name.EndsWith("Service", StringComparison.Ordinal)
            && t.Namespace?.StartsWith("ProjectTracker.Api", StringComparison.Ordinal) == true);

        var endpointClasses = Api.GetTypes().Where(t => t.Name.EndsWith("Endpoints", StringComparison.Ordinal)).ToList();
        Assert.NotEmpty(endpointClasses);
        Assert.All(endpointClasses, t => Assert.StartsWith("ProjectTracker.Api.Endpoints.", t.Namespace));

        Assert.DoesNotContain(Application.GetTypes().Concat(Infrastructure.GetTypes()),
            t => t.Name.EndsWith("Endpoints", StringComparison.Ordinal));
    }

    [Fact]
    public void Namespaces_MatchProjectNames()
    {
        foreach (var (assembly, root) in new[]
                 {
                     (Domain, "ProjectTracker.Domain"), (Application, "ProjectTracker.Application"),
                     (Infrastructure, "ProjectTracker.Infrastructure"), (Api, "ProjectTracker.Api"),
                 })
        {
            var stray = assembly.GetTypes()
                .Where(t => t.Namespace is { } ns && ns.StartsWith("ProjectTracker", StringComparison.Ordinal)
                    && !ns.StartsWith(root, StringComparison.Ordinal))
                .Select(t => t.FullName)
                .ToList();
            Assert.True(stray.Count == 0, $"{root} contains types outside its namespace: {string.Join(", ", stray)}");
        }
    }
}
