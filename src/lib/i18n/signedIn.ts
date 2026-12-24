/**
 * Texts only the sign-in and signed-in screens use. Imported by src/dashboard/screens.ts, so on
 * web they arrive with that chunk and public pages do not download them.
 *
 * A key that a public page or the root layout needs belongs in common.json, never here.
 * signedIn.test.ts checks that.
 */
import signedIn from './locales/en/signedIn.json';

import { i18n } from '.';

i18n.addResourceBundle('en', 'common', signedIn, true, true);
