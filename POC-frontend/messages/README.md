# Messages

`en.json` and `ar.json` hold every UI string. `tests/unit/i18n.test.ts` keeps them in parity (same
keys, same ICU arguments, no untranslated copies). Each language name is written in its own
language.

## Arabic glossary (DRAFT — pending review by an Arabic speaker, task T112)

Use these terms everywhere the concept appears. Change a term here first, then in `ar.json`.

| Group | English | Arabic |
|---|---|---|
| role | Admin | مسؤول النظام |
| role | Project manager | مدير مشروع |
| role | Team leader | قائد فريق |
| role | Member | عضو |
| projectStatus | New | جديد |
| projectStatus | Active | نشط |
| projectStatus | On hold | معلّق |
| projectStatus | Resolved | منجز |
| projectStatus | Closed | مغلق |
| projectStatus | Archived | مؤرشف |
| taskStatus | New | جديدة |
| taskStatus | To do | للتنفيذ |
| taskStatus | In progress | قيد التنفيذ |
| taskStatus | In review | قيد المراجعة |
| taskStatus | Blocked | متوقفة |
| taskStatus | Resolved | منجزة |
| taskStatus | Closed | مغلقة |
| taskStatus | Reopened | أُعيد فتحها |
| priority | Low | منخفضة |
| priority | Medium | متوسطة |
| priority | High | عالية |
| priority | Critical | حرجة |
| dashboardScope | All projects | كل المشاريع |
| dashboardScope | My projects | مشاريعي |
| dashboardScope | My teams | فرقي |
| dashboardScope | My work | عملي |
| statusGroup | New | جديدة |
| statusGroup | Active | نشطة |
| statusGroup | Blocked | متوقفة |
| statusGroup | Resolved | منجزة |
| statusGroup | Closed | مغلقة |
| term | Project | مشروع |
| term | Task | مهمة |
| term | Team | فريق |
| term | Member (of a project) | عضو |
| term | Assignee | المسند إليه |
| term | Time log / logged time | الوقت المسجّل |
| term | Key (project code) | الرمز |
| term | Dashboard | لوحة المعلومات |

## Review checklist

- [ ] Roles, statuses and priorities use the terms above in every message.
- [ ] Phrasing reads naturally (not word-for-word from English).
- [ ] ICU plurals cover Arabic forms (zero, one, two, few, many, other) where counts are shown.
- [ ] Digits stay Western (0–9); dates use `ar-u-nu-latn`.
