// Estado compartido de la sesión.
export const ctx = {
  me: null,
  meta: null,
  go: (path) => {
    location.hash = `#/${path}`;
  },
  refreshNav: () => {},
};
export const can = (group) => !!ctx.meta?.can?.[group];
export const isAdmin = () => ctx.me?.role === 'admin';
export const setting = (k) => ctx.meta?.settings?.[k];
