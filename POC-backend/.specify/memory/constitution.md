<!--
Sync Impact Report
- Version change: 1.0.1 → 2.0.0 (MAJOR: Principle I redefined)
- Modified principles:
  - I. Simplicity First → I. Clean Architecture, Simply Applied (one app project per product
    replaced by four layered projects with an enforced dependency rule; three test projects)
  - III. Test-First: integration tests now named as the ProjectTracker.IntegrationTests project
- Modified sections: Technology Constraints (layer/build layout), Development Workflow ("done"
  now covers unit, integration and architecture tests)
- Added sections: none
- Removed sections: none
- Templates requiring updates: none (templates read the constitution at runtime)
- Follow-up: specs/002-project-tracker-mvp/plan.md Project Structure updated to the new layout
- Deferred TODOs: none
-->
# ASP_POC Constitution

## Core Principles

### I. Clean Architecture, Simply Applied
This is a proof of concept. Each product (e.g. ProjectTracker) MUST be split into four source
projects with the dependency rule Domain ← Application ← Infrastructure ← Api, plus its own
`.slnx` (ProjectTracker keeps `ProjectTracker.slnx`). Shared build settings live in
`Directory.Build.props`.

- **Domain** (`ProjectTracker.Domain`): entities, enums, value objects, events, exceptions,
  business rules (`Specifications/`) and `Result`/`Error`. It MUST NOT reference another layer,
  ASP.NET Core or EF Core.
- **Application** (`ProjectTracker.Application`): use cases in `Features/<Feature>/` (with
  `Commands/`, `Queries/`, `DTOs/`, `Validators/`), the interfaces Infrastructure implements in
  `Abstractions/` (Persistence, Identity, Email, Notifications, FileStorage, CurrentUser),
  `Behaviors/` and `Common/`. It depends only on Domain; it MAY use EF Core query APIs through
  `IAppDbContext` but MUST NOT reference ASP.NET Core or a database provider.
- **Infrastructure** (`ProjectTracker.Infrastructure`): implements every Application
  abstraction — EF Core/SQLite persistence (Context, Configurations, Migrations, Repositories,
  Seed), Identity, Email (Templates, Services), Notifications, BackgroundJobs, FileStorage,
  Services.
- **Api** (`ProjectTracker.Api`): the composition root — Minimal API endpoints per feature in
  `Endpoints/`, Middleware, Filters, Extensions, Configuration. Endpoints stay thin and call
  feature services.

The smallest design that satisfies the spec still wins inside these layers: a feature service
is the unit of use-case logic. MediatR/CQRS handler libraries, pipeline behaviors, and
repository/unit-of-work classes over EF Core MUST NOT be introduced unless a spec requirement
cannot be met without them, and any such addition MUST be justified in the plan's Complexity
Tracking. Until then `Commands/`, `Queries/`, `Behaviors/` and `Repositories/` are reserved,
empty folders.

Rationale: the layers keep business rules independent of web and database details, while the
ban on ceremony keeps the POC small. The dependency rule is checked by
`ProjectTracker.ArchitectureTests`, so a violation fails the build's test run.

### II. Contract-First REST API
Every endpoint MUST be described in a contract (`contracts/` in the feature folder) before it
is implemented. Endpoints MUST follow REST conventions: plural resource nouns, correct HTTP
verbs, and correct status codes (200, 201 + Location, 204, 400, 404). The running app MUST
expose an OpenAPI document that matches the contract.

### III. Test-First (NON-NEGOTIABLE)
Integration tests in `ProjectTracker.IntegrationTests` against the HTTP surface
(WebApplicationFactory) MUST be written before the endpoint they cover and MUST fail
first. Every user story MUST have at least one passing integration test before it is
considered done. `dotnet test` MUST be green before a feature is complete.

### IV. Validation & Consistent Errors
All request input MUST be validated at the API boundary. Every error response MUST use the
RFC 9457 Problem Details format (`application/problem+json`); validation failures MUST list
the offending fields. Internal exception details MUST NOT leak to clients.

### V. Observability
The app MUST use the built-in `ILogger` for structured logging of requests that fail and of
data changes. A health endpoint (`/health`) MUST be exposed.

## Technology Constraints

- Runtime: .NET 11 (`net11.0`), ASP.NET Core Minimal APIs.
- Persistence: Entity Framework Core with SQLite; schema created on startup for the POC.
- Testing: xUnit + `Microsoft.AspNetCore.Mvc.Testing`; tests use an isolated database. Each
  product has three test projects: `ProjectTracker.UnitTests` (`Domain/`, `Application/`),
  `ProjectTracker.IntegrationTests` (by feature folder) and `ProjectTracker.ArchitectureTests`
  (layer dependency rules).
- No external services or paid dependencies.

## Development Workflow

- Every feature follows the Spec Kit flow: specify → (clarify) → plan → tasks → implement.
- Specs describe WHAT and WHY; technology choices live only in plan.md.
- A feature is done when all tasks are checked, `dotnet build` has no warnings-as-errors
  failures, and `dotnet test` passes for all three test projects, including the architecture
  tests.

## Governance

This constitution supersedes ad-hoc practices for this repository. Plans MUST include a
Constitution Check gate; violations MUST be justified in Complexity Tracking or removed.
Amendments are made via `/speckit-constitution`, documented in the Sync Impact Report, and
versioned with semantic versioning (MAJOR: principle removal/redefinition, MINOR: new
principle or section, PATCH: wording). Use `CLAUDE.md` for runtime development guidance.

**Version**: 2.0.0 | **Ratified**: 2026-12-03 | **Last Amended**: 2026-12-05
