/**
 * The ordered steps. `critical`: a failure skips the later steps (cleanup still runs: `always`).
 * `skip(ctx)` returns a reason to skip, or null. Step 10 (the report) is written by run.mjs.
 */
import { cleanup } from '../cleanup.mjs';
import { bookingChat } from './chat.mjs';
import { demoPage } from './demo.mjs';
import { adminSkip, superAdmin } from './admin.mjs';
import { publicBooking, verifyBooking } from './booking.mjs';
import { confirmationEmail } from './email.mjs';
import { invoiceFlow } from './invoice.mjs';
import { landingCurrency } from './landing.mjs';
import { manageLink } from './manage.mjs';
import { polarCheckout, polarProducts, polarProductsSkip } from './polar.mjs';
import {
  addMeAsStaff,
  addService,
  bookingSettings,
  onboarding,
  openingHours,
  staffHours,
} from './setup.mjs';
import { signup } from './signup.mjs';
import { whatsappActions } from './whatsapp.mjs';

export const STEPS = [
  { id: 0, name: 'Landing: AED for Asia/Dubai, USD + toggle elsewhere', run: landingCurrency },
  { id: 1, name: 'Signup + email confirmation', critical: true, run: signup },
  {
    id: 2,
    name: 'Setup: onboarding, hours, staff, service, booking settings',
    critical: true,
    run: async (ctx) => {
      await onboarding(ctx);
      await openingHours(ctx);
      await addMeAsStaff(ctx);
      await addService(ctx);
      await staffHours(ctx);
      await bookingSettings(ctx);
    },
  },
  { id: '2b', name: 'Polar checkout session (Solo monthly)', run: polarCheckout },
  {
    id: '2c',
    name: 'Polar products match the price list',
    run: polarProducts,
    skip: polarProductsSkip,
  },
  { id: 3, name: 'Public booking (customer, mobile 375)', critical: true, run: publicBooking },
  { id: 4, name: 'Booking in DB + Calendar', critical: true, run: verifyBooking },
  { id: '4b', name: 'WhatsApp click-to-send (UAE number, 3 options)', run: whatsappActions },
  { id: 5, name: 'Confirmation email', run: confirmationEmail },
  { id: 6, name: 'Manage link: reschedule + cancel + emails', run: manageLink },
  { id: 7, name: 'Invoice: completed visit, issue, cash payment', run: invoiceFlow },
  { id: 8, name: 'Super admin sees the business', run: superAdmin, skip: adminSkip },
  { id: '8a', name: 'Booking chat: on, book, leave a message, owner reads it', run: bookingChat },
  {
    id: '8b',
    name: 'Demo page (banner, noindex, WhatsApp, booking blocked, delete)',
    run: demoPage,
  },
  {
    id: 9,
    name: 'Cleanup',
    always: true,
    run: async (ctx) => {
      for (const line of await cleanup(ctx)) ctx.note(line);
    },
  },
];
