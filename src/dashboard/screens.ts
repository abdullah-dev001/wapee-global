/**
 * The sign-in and signed-in screens, in one file on purpose. On web this module is ONE lazy chunk
 * (route.web.tsx): Metro puts whatever two route chunks share into a file that every page
 * loads, so separate dashboard routes would push that code onto the public pages.
 * Route files under app/ only name their screen here.
 */
// First, so the texts exist before any screen module runs.
import '@/lib/i18n/signedIn';

import AdminBusinessId from './routes/admin/business/[id]';
import AdminIndex from './routes/admin/index';
import AdminPlatform from './routes/admin/platform';
import AdminSignInAgain from './routes/admin/sign-in-again';
import AppLayout from './routes/app/_layout';
import AppCalendar from './routes/app/calendar';
import AppClientsId from './routes/app/clients/[id]';
import AppClientsIndex from './routes/app/clients/index';
import AppCommission from './routes/app/commission';
import AppInventory from './routes/app/inventory';
import AppInvoices from './routes/app/invoices';
import AppMembers from './routes/app/members';
import AppMore from './routes/app/more';
import AppPackages from './routes/app/packages';
import AppReports from './routes/app/reports';
import AppReviews from './routes/app/reviews';
import AppSchedule from './routes/app/schedule';
import AppServices from './routes/app/services';
import AppSettingsAccount from './routes/app/settings/account';
import AppSettingsAdvancedReports from './routes/app/settings/advanced-reports';
import AppSettingsBilling from './routes/app/settings/billing';
import AppSettingsBookingChat from './routes/app/settings/booking-chat';
import AppSettingsBooking from './routes/app/settings/booking';
import AppSettingsBranches from './routes/app/settings/branches';
import AppSettingsDataRequests from './routes/app/settings/data-requests';
import AppSettingsDeleteAccount from './routes/app/settings/delete-account';
import AppSettingsDeleteBusiness from './routes/app/settings/delete-business';
import AppSettingsForms from './routes/app/settings/forms';
import AppSettingsIndex from './routes/app/settings/index';
import AppSettingsLocation from './routes/app/settings/location';
import AppSettingsMessages from './routes/app/settings/messages';
import AppSettingsMyNotifications from './routes/app/settings/my-notifications';
import AppSettingsNotifications from './routes/app/settings/notifications';
import AppSettingsRoles from './routes/app/settings/roles';
import AppSettingsSmsCredits from './routes/app/settings/sms-credits';
import AppStaff from './routes/app/staff';
import AppToday from './routes/app/today';
import AppWebsite from './routes/app/website';
import InvoicePrintId from './routes/invoice-print/[id]';
import ReportPrint from './routes/report-print';
import AuthAcceptInvite from './routes/auth/accept-invite';
import AuthAuthCallback from './routes/auth/auth/callback';
import AuthForgotPassword from './routes/auth/forgot-password';
import AuthLogin from './routes/auth/login';
import AuthOnboarding from './routes/auth/onboarding';
import AuthResetPassword from './routes/auth/reset-password';
import AuthSignup from './routes/auth/signup';
import AuthVerify from './routes/auth/verify';

export const screens = {
  'auth/accept-invite': AuthAcceptInvite,
  'auth/auth/callback': AuthAuthCallback,
  'auth/forgot-password': AuthForgotPassword,
  'auth/login': AuthLogin,
  'auth/onboarding': AuthOnboarding,
  'auth/reset-password': AuthResetPassword,
  'auth/signup': AuthSignup,
  'auth/verify': AuthVerify,
  'admin/business/[id]': AdminBusinessId,
  'admin/index': AdminIndex,
  'admin/platform': AdminPlatform,
  'admin/sign-in-again': AdminSignInAgain,
  'app/_layout': AppLayout,
  'app/calendar': AppCalendar,
  'app/clients/[id]': AppClientsId,
  'app/clients/index': AppClientsIndex,
  'app/commission': AppCommission,
  'app/inventory': AppInventory,
  'app/invoices': AppInvoices,
  'app/members': AppMembers,
  'app/more': AppMore,
  'app/packages': AppPackages,
  'app/reports': AppReports,
  'app/reviews': AppReviews,
  'app/schedule': AppSchedule,
  'app/services': AppServices,
  'app/settings/account': AppSettingsAccount,
  'app/settings/advanced-reports': AppSettingsAdvancedReports,
  'app/settings/billing': AppSettingsBilling,
  'app/settings/booking-chat': AppSettingsBookingChat,
  'app/settings/booking': AppSettingsBooking,
  'app/settings/branches': AppSettingsBranches,
  'app/settings/data-requests': AppSettingsDataRequests,
  'app/settings/delete-account': AppSettingsDeleteAccount,
  'app/settings/delete-business': AppSettingsDeleteBusiness,
  'app/settings/forms': AppSettingsForms,
  'app/settings/index': AppSettingsIndex,
  'app/settings/location': AppSettingsLocation,
  'app/settings/messages': AppSettingsMessages,
  'app/settings/my-notifications': AppSettingsMyNotifications,
  'app/settings/notifications': AppSettingsNotifications,
  'app/settings/roles': AppSettingsRoles,
  'app/settings/sms-credits': AppSettingsSmsCredits,
  'app/staff': AppStaff,
  'app/today': AppToday,
  'app/website': AppWebsite,
  'invoice-print/[id]': InvoicePrintId,
  'report-print': ReportPrint,
};

export type ScreenName = keyof typeof screens;
