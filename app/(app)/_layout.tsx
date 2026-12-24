import { NoIndexHead } from '@/components/shared/NoIndexHead';
import { dashboardRoute } from '@/dashboard/route';

const AppArea = dashboardRoute('app/_layout');

export default function AppLayout() {
  return (
    <>
      <NoIndexHead />
      <AppArea />
    </>
  );
}
