import { RouteGuard } from '@/features/auth';
import { BookingChatAdminScreen } from '@/features/booking-chat/admin/components/BookingChatAdminScreen';
import { RequirePermission } from '@/features/notifications/components';
import { RequireFeature } from '@/features/plans/components';

/** Add-on "Booking chat": hidden and refused while the add-on is off. */
export default function BookingChatRoute() {
  return (
    <RouteGuard>
      <RequirePermission permission="settings.booking">
        <RequireFeature feature="booking_chat">
          <BookingChatAdminScreen />
        </RequireFeature>
      </RequirePermission>
    </RouteGuard>
  );
}
