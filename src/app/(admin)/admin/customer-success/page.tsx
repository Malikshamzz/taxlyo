// The canonical public control-center URL is /admin. Keep each page as a thin
// route adapter so legacy implementation files remain the single source of UI
// and server-side authorization logic during the route migration.
export { default } from '../../ms-admin/customer-success/page';

