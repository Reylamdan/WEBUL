const express = require("express");
const healthRoutes = require("./healthRoutes");
const authRoutes = require("./authRoutes");
const adminAccountRoutes = require("./adminAccountRoutes");
const adminNewsRoutes = require("./adminNewsRoutes");
const adminAnnouncementRoutes = require("./adminAnnouncementRoutes");
const publicAnnouncementRoutes = require("./publicAnnouncementRoutes");
const publicNewsRoutes = require("./publicNewsRoutes");
const adminTranslationRoutes = require("./adminTranslationRoutes");
const adminAccreditationRoutes = require("./adminAccreditationRoutes");
const publicAccreditationRoutes = require("./publicAccreditationRoutes");
const adminBanptRegulationRoutes = require("./adminBanptRegulationRoutes");
const publicBanptRegulationRoutes = require("./publicBanptRegulationRoutes");
const adminLpmArchiveRoutes = require("./adminLpmArchiveRoutes");
const publicLpmArchiveRoutes = require("./publicLpmArchiveRoutes");
const adminLpmBenchmarkingRoutes = require("./adminLpmBenchmarkingRoutes");
const publicLpmBenchmarkingRoutes = require("./publicLpmBenchmarkingRoutes");
const adminLpmActivityRoutes = require("./adminLpmActivityRoutes");
const publicLpmActivityRoutes = require("./publicLpmActivityRoutes");
const adminLpmAuditReportRoutes = require("./adminLpmAuditReportRoutes");
const publicLpmAuditReportRoutes = require("./publicLpmAuditReportRoutes");
const adminHomepageRoutes = require("./adminHomepageRoutes");
const publicHomepageRoutes = require("./publicHomepageRoutes");
const adminLpmRtmRtlReportRoutes = require("./adminLpmRtmRtlReportRoutes");
const publicLpmRtmRtlReportRoutes = require("./publicLpmRtmRtlReportRoutes");
const fileRoutes = require("./fileRoutes");
const adminAcademicCalendarRoutes = require("./adminAcademicCalendarRoutes");
const publicAcademicCalendarRoutes = require("./publicAcademicCalendarRoutes");
const adminAgendaEventRoutes = require("./adminAgendaEventRoutes");
const publicAgendaEventRoutes = require("./publicAgendaEventRoutes");
const adminOrganizationUnitRoutes = require("./adminOrganizationUnitRoutes");
const publicOrganizationUnitRoutes = require("./publicOrganizationUnitRoutes");
const adminProfileRoutes = require("./adminProfileRoutes");
const publicProfileRoutes = require("./publicProfileRoutes");
const adminFacilityRoutes = require("./adminFacilityRoutes");
const publicFacilityRoutes = require("./publicFacilityRoutes");
const adminCurriculumRoutes = require("./adminCurriculumRoutes");
const publicCurriculumRoutes = require("./publicCurriculumRoutes");
const adminRegistrationPeriodRoutes = require("./adminRegistrationPeriodRoutes");
const publicRegistrationPeriodRoutes = require("./publicRegistrationPeriodRoutes");
const adminTuitionFeeRoutes = require("./adminTuitionFeeRoutes");
const publicTuitionFeeRoutes = require("./publicTuitionFeeRoutes");
const adminRplRoutes = require("./adminRplRoutes");
const publicRplRoutes = require("./publicRplRoutes");
const adminPaymentGuideRoutes = require("./adminPaymentGuideRoutes");
const publicPaymentGuideRoutes = require("./publicPaymentGuideRoutes");
const adminResignationRoutes = require("./adminResignationRoutes");
const publicResignationRoutes = require("./publicResignationRoutes");
const adminForeignStudentRoutes = require("./adminForeignStudentRoutes");
const publicForeignStudentRoutes = require("./publicForeignStudentRoutes");
const adminUkmRoutes = require("./adminUkmRoutes");
const publicUkmRoutes = require("./publicUkmRoutes");
const adminRectorReportRoutes = require("./adminRectorReportRoutes");
const publicRectorReportRoutes = require("./publicRectorReportRoutes");
const adminAssistantKnowledgeRoutes = require("./adminAssistantKnowledgeRoutes");
const publicAssistantRoutes = require("./publicAssistantRoutes");
const publicSearchRoutes = require("./publicSearchRoutes");
const publicTracerStudyRoutes = require("./publicTracerStudyRoutes");
const adminTracerStudyRoutes = require("./adminTracerStudyRoutes");
const googleOAuthRoutes = require("./googleOAuthRoutes");
const adminVideoRoutes = require("./adminVideoRoutes");
const publicVideoRoutes = require("./publicVideoRoutes");
const adminCmsRoutes = require("./adminCmsRoutes");
const publicCmsRoutes = require("./publicCmsRoutes");

const router = express.Router();

// Dipasang di app.js dengan prefix /api
router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
// Pengelolaan akun & password admin (khusus admin_utama)
router.use("/admin/admin-accounts", adminAccountRoutes);

router.use("/admin/news", adminNewsRoutes);
router.use("/admin/announcements", adminAnnouncementRoutes);
router.use("/announcements", publicAnnouncementRoutes);
router.use("/news", publicNewsRoutes);
router.use("/admin/translations", adminTranslationRoutes);

router.use("/admin/accreditation", adminAccreditationRoutes);
router.use("/accreditation", publicAccreditationRoutes);

router.use("/admin/banpt-regulations", adminBanptRegulationRoutes);
router.use("/banpt-regulations", publicBanptRegulationRoutes);

// Beranda (FE "/" dan admin /admin/beranda): teks, foto, video
router.use("/admin/homepage", adminHomepageRoutes);
router.use("/homepage", publicHomepageRoutes);

// LPM - Manajemen Arsip
router.use("/admin/lpm-archives", adminLpmArchiveRoutes);
router.use("/lpm-archives", publicLpmArchiveRoutes);

// LPM - Laporan Tahunan Audit Mutu Internal (FE /lpm/laporan-lpm/laporan-tahunan-audit-mutu-internal)
router.use("/admin/lpm-audit-reports", adminLpmAuditReportRoutes);
router.use("/lpm-audit-reports", publicLpmAuditReportRoutes);

// LPM - Laporan Tahunan RTM & RTL (FE /lpm/laporan-lpm/laporan-tahunan-rtm-rtl)
router.use("/admin/lpm-rtm-rtl-reports", adminLpmRtmRtlReportRoutes);
router.use("/lpm-rtm-rtl-reports", publicLpmRtmRtlReportRoutes);

// LPM - Kegiatan LPM (FE /lpm/kegiatan-lpm)
router.use("/admin/lpm-activities", adminLpmActivityRoutes);
router.use("/lpm-activities", publicLpmActivityRoutes);

// LPM - Benchmarking (FE /lpm/kegiatan-lpm/benchmarking)
router.use("/admin/lpm-benchmarkings", adminLpmBenchmarkingRoutes);
router.use("/lpm-benchmarkings", publicLpmBenchmarkingRoutes);

// Video (Cloudinary)
router.use("/admin/videos", adminVideoRoutes);
router.use("/videos", publicVideoRoutes);

router.use("/files", fileRoutes);

router.use("/admin/academic-calendar", adminAcademicCalendarRoutes);
router.use("/academic-calendar", publicAcademicCalendarRoutes);

// Agenda Acara (kehidupan kampus) — terpisah dari Kalender Akademik
router.use("/admin/agenda-events", adminAgendaEventRoutes);
router.use("/agenda-events", publicAgendaEventRoutes);

// Kegiatan Mahasiswa / UKM (kehidupan kampus)
router.use("/admin/ukm", adminUkmRoutes);
router.use("/ukm", publicUkmRoutes);

// Laporan Tahunan Rektor (FE /laporan-tahunan-rektor)
router.use("/admin/rector-reports", adminRectorReportRoutes);
router.use("/rector-reports", publicRectorReportRoutes);

// Struktur Organisasi (profil)
router.use("/admin/organization-units", adminOrganizationUnitRoutes);
router.use("/organization-units", publicOrganizationUnitRoutes);

// Halaman Profil (FE /profil)
router.use("/admin/profile", adminProfileRoutes);
router.use("/profile", publicProfileRoutes);

// Fasilitas Kampus (FE /profil/fasilitas-kampus)
router.use("/admin/facilities", adminFacilityRoutes);
router.use("/facilities", publicFacilityRoutes);

// Kurikulum (FE /akademik/kurikulum)
router.use("/admin/curriculum", adminCurriculumRoutes);
router.use("/curriculum", publicCurriculumRoutes);

// Periode Pendaftaran PMB (FE /pmb/periode-pendaftaran)
router.use("/admin/registration-periods", adminRegistrationPeriodRoutes);
router.use("/registration-periods", publicRegistrationPeriodRoutes);

// Biaya Kuliah PMB (FE /pmb/biaya-kuliah)
router.use("/admin/tuition-fees", adminTuitionFeeRoutes);
router.use("/tuition-fees", publicTuitionFeeRoutes);

// Jalur RPL PMB (FE /pmb/jalur-rpl)
router.use("/admin/rpl", adminRplRoutes);
router.use("/rpl", publicRplRoutes);

// Cara Pembayaran PMB (FE /pmb/cara-pembayaran)
router.use("/admin/payment-guide", adminPaymentGuideRoutes);
router.use("/payment-guide", publicPaymentGuideRoutes);

// Syarat & Ketentuan Pengunduran Diri (FE /pengunduran-diri)
router.use("/admin/resignation", adminResignationRoutes);
router.use("/resignation", publicResignationRoutes);

// Syarat & Ketentuan Mahasiswa Asing (FE /pmb/mahasiswa-asing)
router.use("/admin/foreign-students", adminForeignStudentRoutes);
router.use("/foreign-students", publicForeignStudentRoutes);

// Google Drive OAuth 2.0
router.use("/admin/google-drive", googleOAuthRoutes);

// Assistant Knowledge khusus admin
router.use("/admin/assistant-knowledge", adminAssistantKnowledgeRoutes);

// Public AI Assistant
router.use("/assistant", publicAssistantRoutes);

// Global Search publik
router.use("/search", publicSearchRoutes);

// Tracer Study publik
router.use("/tracer-study", publicTracerStudyRoutes);

// Tracer Study khusus admin (data responden, import)
router.use("/admin/tracer-study", adminTracerStudyRoutes);

// CMS: halaman kustom buatan admin utama + menu dinamis.
// Admin (khusus admin_utama): /api/admin/cms/pages, /api/admin/cms/menu
// Publik (hanya halaman published): /api/pages/:slug dan /api/menu
router.use("/admin/cms", adminCmsRoutes);
router.use(publicCmsRoutes);

module.exports = router;