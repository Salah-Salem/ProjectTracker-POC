using System.Globalization;

namespace ProjectTracker.Infrastructure.Email.Templates;

/// <summary>Per-language strings of the email frame and translations of the raw values emails carry.</summary>
public sealed record EmailTexts(
    string Dir,
    string Align,
    string Font,
    string Brand,
    string Signoff,
    string Footer,
    string ButtonFallback,
    string NotSet,
    CultureInfo Culture,
    string DateFormat,
    IReadOnlyDictionary<string, string> Priorities,
    IReadOnlyDictionary<string, string> Roles,
    IReadOnlyDictionary<string, string> DueStates)
{
    private const string LatinFont = "'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
    private const string ArabicFont = "'Segoe UI',Tahoma,'Noto Sans Arabic','Geeza Pro',Arial,sans-serif";

    public static readonly EmailTexts English = new(
        Dir: "ltr",
        Align: "left",
        Font: LatinFont,
        Brand: "Project Tracker",
        Signoff: "Thanks,<br>The Project Tracker team",
        Footer: "You received this email because you have a Project Tracker account. This is an automated message — please don't reply.",
        ButtonFallback: "If the button doesn't work, copy and paste this link into your browser:",
        NotSet: "Not set",
        Culture: CultureInfo.GetCultureInfo("en-US"),
        DateFormat: "dddd, MMMM d, yyyy",
        Priorities: new Dictionary<string, string> { ["Low"] = "Low", ["Medium"] = "Medium", ["High"] = "High", ["Critical"] = "Critical" },
        Roles: new Dictionary<string, string> { ["Admin"] = "Admin", ["ProjectManager"] = "Project manager", ["TeamLeader"] = "Team leader", ["Member"] = "Member" },
        DueStates: new Dictionary<string, string> { ["overdue"] = "is overdue", ["dueToday"] = "is due today" });

    public static readonly EmailTexts Arabic = new(
        Dir: "rtl",
        Align: "right",
        Font: ArabicFont,
        Brand: "متتبع المشاريع",
        Signoff: "مع خالص التحية،<br>فريق متتبع المشاريع",
        Footer: "تصلك هذه الرسالة لأن لديك حسابًا في متتبع المشاريع. هذه رسالة آلية، يُرجى عدم الرد عليها.",
        ButtonFallback: "إذا لم يعمل الزر، انسخ الرابط التالي والصقه في المتصفح:",
        NotSet: "غير محدد",
        Culture: GregorianArabic(),
        DateFormat: "dddd، d MMMM yyyy",
        Priorities: new Dictionary<string, string> { ["Low"] = "منخفضة", ["Medium"] = "متوسطة", ["High"] = "عالية", ["Critical"] = "حرجة" },
        Roles: new Dictionary<string, string> { ["Admin"] = "مسؤول النظام", ["ProjectManager"] = "مدير مشروع", ["TeamLeader"] = "قائد فريق", ["Member"] = "عضو" },
        DueStates: new Dictionary<string, string> { ["overdue"] = "متأخرة عن موعدها", ["dueToday"] = "مستحقة اليوم" });

    public static EmailTexts For(string language) => language == AppLanguages.Arabic ? Arabic : English;

    /// <summary>Arabic month and day names on the Gregorian calendar (some Arabic cultures default to Hijri).</summary>
    private static CultureInfo GregorianArabic()
    {
        var culture = (CultureInfo)CultureInfo.GetCultureInfo("ar-EG").Clone();
        culture.DateTimeFormat.Calendar = new GregorianCalendar();
        return CultureInfo.ReadOnly(culture);
    }
}
