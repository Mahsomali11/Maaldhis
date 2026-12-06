const rawSiteUrl = (import.meta.env.VITE_SITE_URL || 'https://maaldhis-landing.test').replace(/\/+$/, '');
const rawAppUrl = (import.meta.env.VITE_APP_URL || 'https://app.maaldhis.com').replace(/\/+$/, '');
const loginPath = import.meta.env.VITE_LOGIN_PATH || '/login';
const registerPath = import.meta.env.VITE_REGISTER_PATH || '/signup';

export const APP_CONFIG = {
  siteUrl: rawSiteUrl,
  appUrl: rawAppUrl,
  loginUrl: `${rawAppUrl}${loginPath.startsWith('/') ? loginPath : `/${loginPath}`}`,
  registerUrl: `${rawAppUrl}${registerPath.startsWith('/') ? registerPath : `/${registerPath}`}`,
};

