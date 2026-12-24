import { screens, type ScreenName } from './screens';

/** Native (one bundle): the screen itself. Web has its own file, route.web.tsx. */
export function dashboardRoute(name: ScreenName) {
  return screens[name];
}
