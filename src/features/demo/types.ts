/** A live sales demo, as the public pages receive it (`demo` in get_website / get_booking_page). */
export type PublicDemo = {
  businessName: string;
  /** UTC ISO instant the demo page expires. */
  expiresAt: string;
};
